import { existsSync, mkdirSync, readdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import type { BackupInfo, BackupKind } from '@shared/types'
import type { DB } from '../db/connection'

export const BACKUP_KINDS: readonly BackupKind[] = ['daily', 'quit', 'manual', 'pre-migration', 'pre-restore']
/** Kinds the app takes on its own; one per local day is kept. */
export const AUTOMATIC_KINDS: readonly BackupKind[] = ['daily', 'quit']
/** How many pre-migration backups retention keeps. */
export const PRE_MIGRATION_KEEP = 3
/** How often the open app re-checks that today has a daily backup. */
export const DAILY_CHECK_MS = 60 * 60 * 1000

const NAME_RE = /^study-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(daily|quit|manual|pre-migration|pre-restore)(?:-(\d+))?\.db$/

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** The local-date part of a backup name, YYYYMMDD. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

/** `study-<YYYYMMDD-HHMMSS>-<kind>.db` in local time, with `-N` when `seq` > 1. */
export function backupFileName(kind: BackupKind, at: Date, seq = 1): string {
  const time = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
  return `study-${localDay(at)}-${time}-${kind}${seq > 1 ? `-${seq}` : ''}.db`
}

/** A name in `dir` for a new backup that doesn't overwrite an existing one. */
export function freshBackupPath(dir: string, kind: BackupKind, at: Date): string {
  for (let seq = 1; ; seq++) {
    const p = join(dir, backupFileName(kind, at, seq))
    if (!existsSync(p) && !existsSync(`${p}.tmp`)) return p
  }
}

export interface ParsedBackupName {
  kind: BackupKind
  /** Local day, YYYYMMDD. */
  day: string
  createdAt: Date
  seq: number
}

/** Kind and time from a backup file name, or null for anything else in the folder. */
export function parseBackupName(name: string): ParsedBackupName | null {
  const m = NAME_RE.exec(name)
  if (!m) return null
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number)
  const createdAt = new Date(y, mo - 1, d, h, mi, s)
  if (Number.isNaN(createdAt.getTime())) return null
  return { kind: m[7] as BackupKind, day: `${m[1]}${m[2]}${m[3]}`, createdAt, seq: m[8] ? Number(m[8]) : 1 }
}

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

export interface BackupFailure {
  at: string
  message: string
}

export interface BackupServiceOptions {
  /** The backups folder, created on first use. */
  dir: string
  db: DB
  keepDays: () => number
  now?: () => Date
  log?: (message: string) => void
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

  constructor(opts: BackupServiceOptions) {
    this.dir = opts.dir
    this.db = opts.db
    this.keepDays = opts.keepDays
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
