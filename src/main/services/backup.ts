import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import type { BackupFailure, BackupInfo, BackupKind } from '@shared/types'
import { freshBackupPath, localDay, parseBackupName, type ParsedBackupName } from '../db/backup-names'
import type { DB } from '../db/connection'
import { MIGRATIONS } from '../db/migrations'

export const BACKUP_KINDS: readonly BackupKind[] = ['daily', 'quit', 'manual', 'pre-migration', 'pre-restore']
/** Kinds the app takes on its own; one per local day is kept. */
export const AUTOMATIC_KINDS: readonly BackupKind[] = ['daily', 'quit']
/** How many pre-migration backups retention keeps. */
export const PRE_MIGRATION_KEEP = 3
/** Tables a restorable file must have besides schema_migrations. */
export const CORE_TABLES = ['decks', 'cards', 'review_log'] as const
/** How often the open app re-checks that today has a daily backup. */
export const DAILY_CHECK_MS = 60 * 60 * 1000

type Entry = { name: string } & ParsedBackupName

const newestFirst = (a: Entry, b: Entry) => b.createdAt.getTime() - a.createdAt.getTime() || b.seq - a.seq || (a.name < b.name ? 1 : -1)

/**
 * Names retention deletes: automatic backups beyond the newest one per local day for the newest
 * `keepDays` days that have any, and pre-migration backups beyond the newest three. Manual and
 * pre-restore backups are never returned.
 */
export function planPrune(names: string[], keepDays: number): string[] {
  const entries = names.flatMap((name) => {
    const p = parseBackupName(name)
    return p ? [{ name, ...p }] : []
  })
  const remove: string[] = []
  const auto = entries.filter((e) => AUTOMATIC_KINDS.includes(e.kind)).sort(newestFirst)
  const keptDays = new Set<string>()
  for (const e of auto) {
    if (!keptDays.has(e.day) && keptDays.size < keepDays) keptDays.add(e.day)
    else remove.push(e.name)
  }
  const pre = entries.filter((e) => e.kind === 'pre-migration').sort(newestFirst)
  remove.push(...pre.slice(PRE_MIGRATION_KEEP).map((e) => e.name))
  return remove
}

export interface BackupServiceOptions {
  /** The backups folder, created on first use. */
  dir: string
  db: DB
  keepDays: () => number
  /** The live study database file; needed only for restore. */
  dbFile?: string
  /** Restarts the app after a restore (production: app.relaunch + app.exit). */
  relaunch?: () => void
  /** Moves the checked copy over the study database; tests use it to simulate a failed rename. Defaults to renameSync. */
  replaceFile?: (from: string, to: string) => void
  /** The newest migration id this app knows; a newer backup is refused. Defaults to the newest in MIGRATIONS. */
  latestMigration?: number
  now?: () => Date
  log?: (message: string) => void
}

/** A restore refused before anything was changed; the message is meant for the user. */
export class RestoreRefused extends Error {}

const SIDE_FILES = ['-wal', '-shm'] as const

/** Where restore puts the checked copy of a backup before renaming it over the study database. */
export const stagedRestorePath = (dbFile: string) => `${dbFile}.restoring`

function removeSideFiles(file: string): void {
  for (const ext of SIDE_FILES) rmSync(`${file}${ext}`, { force: true })
}

/**
 * Opens `file` (a private copy), checks it can stand in for the study database and closes it again, which
 * checkpoints and removes its -wal/-shm. Throws RestoreRefused with a readable message otherwise.
 */
export function checkRestorable(file: string, latestMigration: number): void {
  const damaged = 'This file can’t be restored: it is damaged or isn’t a Viva Recall backup.'
  let db: DB | undefined
  try {
    try {
      db = new Database(file, { fileMustExist: true })
      const rows = db.pragma('integrity_check') as { integrity_check: string }[]
      if (rows.length !== 1 || rows[0].integrity_check !== 'ok') throw new RestoreRefused(damaged)
      const tables = new Set(
        (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name)
      )
      if (!tables.has('schema_migrations') || CORE_TABLES.some((t) => !tables.has(t))) throw new RestoreRefused(damaged)
      const newest = (db.prepare('SELECT MAX(id) AS id FROM schema_migrations').get() as { id: number | null }).id ?? 0
      if (newest > latestMigration) {
        throw new RestoreRefused('This backup was made by a newer version of Viva Recall and can’t be restored here. Update the app first.')
      }
    } catch (e) {
      throw e instanceof RestoreRefused ? e : new RestoreRefused(damaged)
    }
  } finally {
    if (db?.open) db.close()
    removeSideFiles(file)
  }
}

/**
 * Writes, lists and prunes snapshots of the study database. Work is serialised so two backups never
 * overlap. Automatic paths never throw: they log and keep the failure in `lastFailure`.
 */
export class BackupService {
  readonly dir: string
  private db: DB
  private keepDays: () => number
  private now: () => Date
  private log: (message: string) => void
  private chain: Promise<unknown> = Promise.resolve()
  private timer?: ReturnType<typeof setInterval>
  private failure: BackupFailure | null = null
  private dbFile?: string
  private relaunch?: () => void
  private replaceFile: (from: string, to: string) => void
  private latestMigration: number

  constructor(opts: BackupServiceOptions) {
    this.dir = opts.dir
    this.db = opts.db
    this.keepDays = opts.keepDays
    this.dbFile = opts.dbFile
    this.relaunch = opts.relaunch
    this.replaceFile = opts.replaceFile ?? renameSync
    this.latestMigration = opts.latestMigration ?? Math.max(...MIGRATIONS.map((m) => m.id))
    this.now = opts.now ?? (() => new Date())
    this.log = opts.log ?? ((m) => console.error(m))
  }

  /** The most recent backup failure (including a failed pre-migration copy), or null. */
  get lastFailure(): BackupFailure | null {
    return this.failure
  }

  recordFailure(what: string, e: unknown): void {
    const message = `${what}: ${e instanceof Error ? e.message : String(e)}`
    this.failure = { at: this.now().toISOString(), message }
    this.log(message)
  }

  /** Every backup in the folder, newest first. */
  list(): BackupInfo[] {
    if (!existsSync(this.dir)) return []
    const entries: (BackupInfo & { e: Entry })[] = []
    for (const name of readdirSync(this.dir)) {
      const p = parseBackupName(name)
      if (!p) continue
      let bytes: number
      try {
        const st = statSync(join(this.dir, name))
        if (!st.isFile()) continue
        bytes = st.size
      } catch {
        continue
      }
      entries.push({ name, kind: p.kind, created_at: p.createdAt.toISOString(), bytes, e: { name, ...p } })
    }
    return entries.sort((a, b) => newestFirst(a.e, b.e)).map(({ e: _, ...info }) => info)
  }

  /** Absolute path of a listed backup; throws for anything that isn't a backup name. */
  pathOf(name: string): string {
    if (!parseBackupName(name)) throw new Error(`Not a backup: ${name}`)
    return join(this.dir, name)
  }

  /**
   * Writes a consistent snapshot with SQLite's online backup (in steps, so the main process stays
   * responsive), under a temporary name renamed into place. Automatic kinds prune afterwards.
   * Rejects on failure; callers on automatic paths catch.
   */
  create(kind: BackupKind): Promise<BackupInfo> {
    return this.serial(() => this.write(kind))
  }

  /** Deletes what retention no longer keeps; returns the deleted names. */
  prune(): string[] {
    try {
      return this.pruneNow()
    } catch (e) {
      this.recordFailure('Could not prune backups', e)
      return []
    }
  }

  /** True when an automatic backup exists for the clock's local day. */
  hasAutomaticToday(): boolean {
    const today = localDay(this.now())
    return this.list().some((b) => AUTOMATIC_KINDS.includes(b.kind) && parseBackupName(b.name)?.day === today)
  }

  /** Takes today's daily backup if there is no automatic one yet. Never rejects. */
  ensureDaily(): Promise<BackupInfo | null> {
    return this.serial(() => (this.hasAutomaticToday() ? Promise.resolve(null) : this.write('daily'))).catch((e) => {
      this.recordFailure('Could not take the daily backup', e)
      return null
    })
  }

  /** Prunes, takes today's daily backup if needed and re-checks every hour. The timer never keeps the app alive. */
  startDaily(): Promise<BackupInfo | null> {
    this.stop()
    this.removeStaleTemp()
    this.prune()
    this.timer = setInterval(() => void this.ensureDaily(), DAILY_CHECK_MS)
    this.timer.unref?.()
    return this.ensureDaily()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }

  /** The quit backup: stops the hourly check and takes a quit backup within `timeoutMs`. Never rejects. */
  async backupOnQuit(timeoutMs = 10_000): Promise<BackupInfo | null> {
    this.stop()
    let timeout: ReturnType<typeof setTimeout> | undefined
    const timer = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new Error(`timed out after ${timeoutMs} ms`)), timeoutMs)
    })
    try {
      return await Promise.race([this.create('quit'), timer])
    } catch (e) {
      this.recordFailure('Could not take the quit backup', e)
      return null
    } finally {
      clearTimeout(timeout)
    }
  }

  /**
   * Replaces the study database with the backup at `file`, then restarts the app. The file is checked on a
   * private copy first (a refused file changes nothing and takes no backup); then a pre-restore backup is
   * taken, the live database is closed and the checked copy is renamed over it, leaving no -wal/-shm files.
   * The backup itself is never opened.
   */
  restore(file: string): Promise<void> {
    return this.serial(async () => {
      const dbFile = this.dbFile
      const relaunch = this.relaunch
      if (!dbFile || !relaunch) throw new Error('Restore is not available')
      if (!existsSync(file) || !statSync(file).isFile()) throw new RestoreRefused('That backup file no longer exists.')
      const staged = stagedRestorePath(dbFile)
      const discard = () => {
        rmSync(staged, { force: true })
        removeSideFiles(staged)
      }
      discard()
      try {
        copyFileSync(file, staged)
        // A file copied while another app had it open may keep recent changes in its -wal; bring that along.
        if (existsSync(`${file}-wal`)) copyFileSync(`${file}-wal`, `${staged}-wal`)
        checkRestorable(staged, this.latestMigration)
      } catch (e) {
        discard()
        throw e
      }
      try {
        await this.write('pre-restore')
      } catch (e) {
        discard()
        throw new Error(`Could not take a safety backup first, so nothing was restored: ${e instanceof Error ? e.message : String(e)}`)
      }
      this.stop()
      this.db.close()
      try {
        removeSideFiles(dbFile)
        this.replaceFile(staged, dbFile)
      } catch (e) {
        // The live file is unchanged (rename is all-or-nothing) but closed: restart on it.
        discard()
        relaunch()
        throw e
      }
      relaunch()
    })
  }

  /** Resolves once queued backup work has finished. */
  whenIdle(): Promise<void> {
    return this.chain.then(
      () => undefined,
      () => undefined
    )
  }

  private async write(kind: BackupKind): Promise<BackupInfo> {
    mkdirSync(this.dir, { recursive: true })
    const at = this.now()
    const dest = freshBackupPath(this.dir, kind, at)
    const tmp = `${dest}.tmp`
    try {
      await this.db.backup(tmp)
      renameSync(tmp, dest)
    } catch (e) {
      try {
        unlinkSync(tmp)
      } catch {
        // nothing was written
      }
      throw e
    }
    if (AUTOMATIC_KINDS.includes(kind)) this.prune()
    const name = dest.slice(this.dir.length + 1)
    return { name, kind, created_at: at.toISOString(), bytes: statSync(dest).size }
  }

  /**
   * Deletes temporary files an interrupted backup left behind (a crash, or a quit backup that timed out), and the
   * checked copy of an interrupted restore with its side files.
   */
  private removeStaleTemp(): void {
    try {
      if (this.dbFile) {
        const staged = stagedRestorePath(this.dbFile)
        rmSync(staged, { force: true })
        removeSideFiles(staged)
      }
      if (!existsSync(this.dir)) return
      for (const name of readdirSync(this.dir)) {
        if (name.endsWith('.tmp') && parseBackupName(name.slice(0, -'.tmp'.length))) unlinkSync(join(this.dir, name))
      }
    } catch (e) {
      this.recordFailure('Could not remove leftover backup files', e)
    }
  }

  private pruneNow(): string[] {
    if (!existsSync(this.dir)) return []
    const remove = planPrune(readdirSync(this.dir), this.keepDays())
    for (const name of remove) unlinkSync(join(this.dir, name))
    return remove
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.chain.then(work, work)
    this.chain = next.catch(() => undefined)
    return next
  }
}
