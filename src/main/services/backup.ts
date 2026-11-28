import { randomBytes } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { isMediaHash } from '@shared/richText'
import type { BackupFailure, BackupInfo, BackupKind, RestoreNotice } from '@shared/types'
import { freshBackupPath, localDay, parseBackupName, type ParsedBackupName } from '../db/backup-names'
import type { DB } from '../db/connection'
import { MIGRATIONS } from '../db/migrations'
import { Repo } from '../db/repo'
import { fileHoldsHash, referencedHashesIn } from './media'

export const BACKUP_KINDS: readonly BackupKind[] = ['daily', 'quit', 'manual', 'pre-migration', 'pre-restore']
/** Kinds the app takes on its own; one per local day is kept. */
export const AUTOMATIC_KINDS: readonly BackupKind[] = ['daily', 'quit']
/** How many pre-migration backups retention keeps. */
export const PRE_MIGRATION_KEEP = 3
/** Tables a restorable file must have besides schema_migrations. */
export const CORE_TABLES = ['decks', 'cards', 'review_log'] as const
/** How often the open app re-checks that today has a daily backup. */
export const DAILY_CHECK_MS = 60 * 60 * 1000

/** The backups' shared image store, `<backups>/media/<hash>`: every image some backup's media table lists. */
export const MEDIA_STORE_DIR = 'media'
/** Temporary files of an image being placed; the same prefix the media folder uses, so its sweep clears crashed ones. */
const MEDIA_TEMP_PREFIX = '.tmp-'
/** A temporary file in the image store this old is a crashed copy. */
const MEDIA_TEMP_GRACE_MS = 60 * 60 * 1000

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
  /** The card image folder (userData/media). Without it, backups and restores leave images alone. */
  mediaDir?: string
  /** Restarts the app after a restore (production: app.relaunch + app.exit). */
  relaunch?: () => void
  /** Moves the checked copy over the study database; tests use it to simulate a failed rename. Defaults to renameSync. */
  replaceFile?: (from: string, to: string) => void
  /** Deletes one file from the image store; tests use it to simulate a failed delete. Defaults to unlinkSync. */
  removeFile?: (file: string) => void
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

/** Where restore keeps the missing-image count across the restart (data-backup spec). */
export const restoreNoticePath = (dbFile: string) => `${dbFile}.restore-notice.json`

/**
 * The hashes `file`'s media table lists, through a read-only open; none for a file made before images existed.
 * Throws when the file can't be read.
 */
export function listedMediaHashes(file: string): string[] {
  // A read-only open of a WAL file leaves -wal/-shm behind; remove the ones this open created, and only those.
  const created = SIDE_FILES.filter((ext) => !existsSync(`${file}${ext}`))
  let db: DB | undefined
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
    if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'media'").get()) return []
    const rows = db.prepare('SELECT hash FROM media').all() as { hash: unknown }[]
    return rows.flatMap((r) => (typeof r.hash === 'string' && isMediaHash(r.hash) ? [r.hash] : []))
  } finally {
    if (db?.open) db.close()
    for (const ext of created) rmSync(`${file}${ext}`, { force: true })
  }
}

/**
 * The hashes the cards and exam answers of `file` reference as images (the media sweep's scan), through a read-only
 * open. Throws when the file or its references can't be read (an older schema without those tables, for one).
 */
export function referencedMediaHashes(file: string): Set<string> {
  const created = SIDE_FILES.filter((ext) => !existsSync(`${file}${ext}`))
  let db: DB | undefined
  try {
    db = new Database(file, { readonly: true, fileMustExist: true })
    return referencedHashesIn(new Repo(db).mediaReferenceTexts())
  } finally {
    if (db?.open) db.close()
    for (const ext of created) rmSync(`${file}${ext}`, { force: true })
  }
}

/** Whether `a` and `b` are the same file (a hard link). Never throws. */
function sameFile(a: string, b: string): boolean {
  try {
    const x = lstatSync(a)
    const y = lstatSync(b)
    return x.isFile() && y.isFile() && x.ino === y.ino && x.dev === y.dev
  } catch {
    return false
  }
}

function isRegularFile(file: string): boolean {
  try {
    return lstatSync(file).isFile()
  } catch {
    return false
  }
}

/**
 * Puts `src` at `<dir>/<hash>`: hard-linked where the file system allows, else copied, under a temporary name renamed
 * into place so the hash-named file is absent or complete. Media files are never changed in place, so a link is safe.
 */
function placeImage(src: string, dir: string, hash: string): void {
  mkdirSync(dir, { recursive: true })
  const temp = join(dir, `${MEDIA_TEMP_PREFIX}${hash}-${randomBytes(6).toString('hex')}`)
  try {
    try {
      linkSync(src, temp)
    } catch {
      copyFileSync(src, temp)
    }
    renameSync(temp, join(dir, hash))
  } catch (e) {
    rmSync(temp, { force: true })
    throw e
  }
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
  private mediaDir?: string
  private relaunch?: () => void
  private replaceFile: (from: string, to: string) => void
  private removeFile: (file: string) => void
  private latestMigration: number

  constructor(opts: BackupServiceOptions) {
    this.dir = opts.dir
    this.db = opts.db
    this.keepDays = opts.keepDays
    this.dbFile = opts.dbFile
    this.mediaDir = opts.mediaDir
    this.relaunch = opts.relaunch
    this.replaceFile = opts.replaceFile ?? renameSync
    this.removeFile = opts.removeFile ?? unlinkSync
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
    return this.scan().backups
  }

  /**
   * The backups in the folder, newest first, and the backup-named entries that couldn't be examined (with why). An
   * entry that is examined and isn't a regular file isn't a backup and is in neither.
   */
  private scan(): { backups: BackupInfo[]; unreadable: { name: string; error: unknown }[] } {
    if (!existsSync(this.dir)) return { backups: [], unreadable: [] }
    const entries: (BackupInfo & { e: Entry })[] = []
    const unreadable: { name: string; error: unknown }[] = []
    for (const name of readdirSync(this.dir)) {
      const p = parseBackupName(name)
      if (!p) continue
      let bytes: number
      try {
        const st = statSync(join(this.dir, name))
        if (!st.isFile()) continue
        bytes = st.size
      } catch (error) {
        unreadable.push({ name, error })
        continue
      }
      entries.push({ name, kind: p.kind, created_at: p.createdAt.toISOString(), bytes, e: { name, ...p } })
    }
    return { backups: entries.sort((a, b) => newestFirst(a.e, b.e)).map(({ e: _, ...info }) => info), unreadable }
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

  /**
   * Deletes what retention no longer keeps and returns the deleted names; then brings the image store up to date with
   * the remaining backups (copies in what they list and it lacks, deletes what none lists).
   */
  prune(): string[] {
    let removed: string[] = []
    try {
      removed = this.pruneNow()
    } catch (e) {
      this.recordFailure('Could not prune backups', e)
    }
    this.syncMediaStore()
    return removed
  }

  /** The image store's folder. */
  get mediaStoreDir(): string {
    return join(this.dir, MEDIA_STORE_DIR)
  }

  /** The missing-image count of the last restore, until dismissed; null when there is none or it can't be read. */
  restoreNotice(): RestoreNotice | null {
    if (!this.dbFile) return null
    try {
      const v = JSON.parse(readFileSync(restoreNoticePath(this.dbFile), 'utf8')) as Partial<RestoreNotice>
      if (typeof v.at !== 'string' || !Number.isInteger(v.missingImages) || v.missingImages! <= 0) return null
      return { at: v.at, missingImages: v.missingImages! }
    } catch {
      return null
    }
  }

  /** Forgets the last restore's missing-image count. */
  dismissRestoreNotice(): void {
    if (this.dbFile) rmSync(restoreNoticePath(this.dbFile), { force: true })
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
   * taken, the images the file's media table lists are placed in the media folder (from there or the image store;
   * none is ever deleted), the live database is closed and the checked copy is renamed over it, leaving no -wal/-shm
   * files. Images found nowhere are counted into the restore notice. The backup itself is never opened.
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
      let missingImages: number
      try {
        missingImages = this.placeRestoredImages(staged)
      } catch (e) {
        discard()
        throw new Error(`Could not read the images in this backup, so nothing was restored: ${e instanceof Error ? e.message : String(e)}`)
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
      this.writeRestoreNotice(dbFile, missingImages)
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
    // The snapshot is a good backup even if its images can't be stored: record that, as any backup failure.
    if (this.mediaDir) {
      try {
        this.storeImages(listedMediaHashes(dest))
      } catch (e) {
        this.recordFailure('Could not copy images into the backup', e)
      }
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

  /**
   * Copies each of `hashes` into the image store from the media folder when the store lacks it or its store copy
   * doesn't match its hash. An image the media folder doesn't hold intact is skipped (there is nothing better to keep,
   * so a store copy stays as it is). Throws after trying every image if any copy failed.
   */
  private storeImages(hashes: Iterable<string>): void {
    if (!this.mediaDir) return
    const store = this.mediaStoreDir
    let failed = 0
    let first: unknown
    for (const hash of new Set(hashes)) {
      const src = join(this.mediaDir, hash)
      if (!fileHoldsHash(src, hash)) continue
      const stored = join(store, hash)
      // A hard link to the intact live file holds the same bytes; anything else is read and checked.
      if (sameFile(src, stored) || fileHoldsHash(stored, hash)) continue
      try {
        placeImage(src, store, hash)
      } catch (e) {
        failed++
        first ??= e
      }
    }
    if (failed) throw new Error(`${failed} image${failed === 1 ? '' : 's'} not copied: ${first instanceof Error ? first.message : String(first)}`)
  }

  /**
   * Brings the image store up to date with every listed backup: copies in what they list and it lacks (the
   * pre-migration backup is written before this service exists), then deletes what none lists and crashed copies. A
   * backup that can't be read (or a backup-named file that can't even be examined) doesn't stop the others' images
   * being copied in, but then nothing is deleted. Each store file is examined and deleted on its own.
   */
  private syncMediaStore(): void {
    if (!this.mediaDir) return
    const listed = new Set<string>()
    let unreadable: unknown
    let scan: ReturnType<BackupService['scan']>
    try {
      scan = this.scan()
    } catch (e) {
      return this.recordFailure('Could not read the images the backups list', e)
    }
    for (const u of scan.unreadable) {
      unreadable ??= new Error(`${u.name}: ${u.error instanceof Error ? u.error.message : String(u.error)}`)
    }
    for (const b of scan.backups) {
      try {
        for (const h of listedMediaHashes(join(this.dir, b.name))) listed.add(h)
      } catch (e) {
        unreadable ??= new Error(`${b.name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (unreadable) this.recordFailure('Could not read the images the backups list', unreadable)
    try {
      this.storeImages(listed)
    } catch (e) {
      this.recordFailure('Could not copy images into the backups', e)
    }
    if (unreadable) return
    const store = this.mediaStoreDir
    let names: string[]
    try {
      if (!existsSync(store)) return
      names = readdirSync(store)
    } catch (e) {
      return this.recordFailure('Could not prune the backups’ images', e)
    }
    const cutoff = this.now().getTime() - MEDIA_TEMP_GRACE_MS
    let failed = 0
    let first: unknown
    for (const name of names) {
      if (isMediaHash(name) ? listed.has(name) : !name.startsWith(MEDIA_TEMP_PREFIX)) continue
      const file = join(store, name)
      // One file that vanished or can't be deleted doesn't stop the others.
      try {
        const st = lstatSync(file)
        if (!st.isFile() || (!isMediaHash(name) && !(st.mtimeMs < cutoff))) continue
        this.removeFile(file)
      } catch (e) {
        failed++
        first ??= new Error(`${name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (failed) this.recordFailure('Could not prune the backups’ images', new Error(`${failed} file${failed === 1 ? '' : 's'} not removed: ${(first as Error).message}`))
  }

  /**
   * Places every image `file`'s media table lists in the media folder, from there or the image store (whose copy must
   * match its hash). Returns how many of those `file`'s cards or exam answers reference were found in neither; one that
   * can't be copied counts as not found. When the references can't be read, every image not found counts. Never
   * deletes a file from the media folder. Throws only when `file`'s media table can't be read.
   */
  private placeRestoredImages(file: string): number {
    if (!this.mediaDir) return 0
    let hashes: string[]
    let referenced: Set<string> | null = null
    try {
      hashes = listedMediaHashes(file)
      try {
        referenced = referencedMediaHashes(file)
      } catch (e) {
        this.log(`Could not read the images this backup's cards use, so every missing image is counted: ${e instanceof Error ? e.message : String(e)}`)
      }
    } finally {
      removeSideFiles(file)
    }
    let missing = 0
    const notFound = (hash: string) => {
      if (!referenced || referenced.has(hash)) missing++
    }
    for (const hash of new Set(hashes)) {
      if (isRegularFile(join(this.mediaDir, hash))) continue
      const src = join(this.mediaStoreDir, hash)
      if (!fileHoldsHash(src, hash)) {
        notFound(hash)
        continue
      }
      try {
        placeImage(src, this.mediaDir, hash)
      } catch (e) {
        notFound(hash)
        this.log(`Could not restore image ${hash}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return missing
  }

  /** Keeps the missing-image count for after the restart, or removes an older count when none is missing. Never throws. */
  private writeRestoreNotice(dbFile: string, missingImages: number): void {
    const file = restoreNoticePath(dbFile)
    try {
      if (missingImages > 0) writeFileSync(file, JSON.stringify({ at: this.now().toISOString(), missingImages } satisfies RestoreNotice))
      else rmSync(file, { force: true })
    } catch (e) {
      this.log(`Could not keep the restore notice: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.chain.then(work, work)
    this.chain = next.catch(() => undefined)
    return next
  }
}
