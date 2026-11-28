import { existsSync, mkdirSync, renameSync, rmSync, statSync, unlinkSync } from 'node:fs'
import Database from 'better-sqlite3'
import { freshBackupPath } from './backup-names'
import { MIGRATIONS, type Migration } from './migrations'

export type DB = Database.Database

export interface OpenDatabaseOptions {
  /** Where a pre-migration backup goes. Without it, no backup is taken (and a pending destructive migration refuses). */
  backupsDir?: string
  /** A failed pre-migration backup is reported here when no pending migration is destructive (it never stops opening then). */
  onBackupError?: (e: unknown) => void
  migrations?: Migration[]
  now?: () => Date
  /** Checks a written pre-migration backup before a destructive migration; throws if unusable. Tests replace it. */
  checkBackup?: (backupFile: string, db: DB) => void
}

/**
 * The database was not opened because a pending destructive migration needs a safety backup that could not be
 * written or checked. Nothing in the database was changed; opening again (after fixing the cause) retries.
 */
export class SafetyBackupError extends Error {
  constructor(
    readonly migration: Migration,
    readonly cause: unknown
  ) {
    super(`Couldn’t make a safety backup before ${migration.destructive?.what ?? 'changing your data'}, so nothing was changed.`)
    this.name = 'SafetyBackupError'
  }
  /** Why the backup failed, for the details line. */
  get reason(): string {
    return this.cause instanceof Error ? this.cause.message : String(this.cause)
  }
}

/**
 * Opens (creating if needed) and migrates the database. An existing file with pending migrations gets a pre-migration
 * backup first. A backup failure is reported and never stops opening, unless a pending migration is destructive: then
 * the backup must have been written and pass `checkBackup` (default `verifyBackup`), or nothing is migrated at all and
 * `SafetyBackupError` is thrown with the database closed. A new database has nothing to lose, so it needs no backup.
 */
export function openDatabase(file: string, opts: OpenDatabaseOptions = {}): DB {
  const migrations = opts.migrations ?? MIGRATIONS
  const existed = file !== ':memory:' && existsSync(file) && statSync(file).size > 0
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  const pending = existed ? pendingMigrations(db, migrations) : []
  const destructive = migrations.filter((m) => m.destructive && pending.includes(m.id)).sort((a, b) => a.id - b.id)[0]
  if (pending.length > 0 && (opts.backupsDir || destructive)) {
    let backup: string | null = null
    try {
      if (!opts.backupsDir) throw new Error('no backups folder is set')
      backup = backupBeforeMigrating(db, opts.backupsDir, opts.now?.() ?? new Date())
      if (destructive) (opts.checkBackup ?? verifyBackup)(backup, db)
    } catch (e) {
      if (destructive) {
        // A backup that failed its check must not pass for a good one (listed, restorable, or counted by retention).
        if (backup) discardFailedBackup(backup)
        db.close()
        throw new SafetyBackupError(destructive, e)
      }
      ;(opts.onBackupError ?? ((err) => console.error('Could not back up before migrating:', (err as Error).message)))(e)
    }
  }
  migrate(db, migrations)
  return db
}

/** Suffix of a backup that failed its check and could not be deleted: no backup name, so never listed or kept. */
export const FAILED_BACKUP_SUFFIX = '.failed'

/**
 * Deletes a pre-migration backup that failed its check, with any SQLite side files. If it can't be deleted, it is
 * renamed with FAILED_BACKUP_SUFFIX, which the backup list and retention ignore. Never throws.
 */
export function discardFailedBackup(file: string): void {
  for (const side of ['-wal', '-shm', '-journal']) {
    try {
      rmSync(`${file}${side}`, { force: true })
    } catch {
      // A side file left behind has no backup name, so it is never listed or kept.
    }
  }
  try {
    unlinkSync(file)
  } catch {
    try {
      renameSync(file, `${file}${FAILED_BACKUP_SUFFIX}`)
    } catch (e) {
      console.error('Could not remove or set aside a failed safety backup:', (e as Error).message)
    }
  }
}

/**
 * Throws unless `backupFile` is a usable copy of `db` taken just now: the file exists, SQLite's integrity check
 * passes, and it holds as many cards as the live database.
 */
export function verifyBackup(backupFile: string, db: DB): void {
  if (!existsSync(backupFile)) throw new Error('the backup file is missing')
  const copy = new Database(backupFile, { readonly: true, fileMustExist: true })
  try {
    const integrity = copy.pragma('integrity_check', { simple: true })
    if (integrity !== 'ok') throw new Error(`the backup failed its integrity check (${String(integrity)})`)
    const count = (d: DB) => d.prepare('SELECT count(*) FROM cards').pluck().get() as number
    const inCopy = count(copy)
    const live = count(db)
    if (inCopy !== live) throw new Error(`the backup holds ${inCopy} cards but the database holds ${live}`)
  } finally {
    copy.close()
  }
}

/** Ids in `migrations` not yet recorded in schema_migrations (all of them when the table is missing). */
export function pendingMigrations(db: DB, migrations: Migration[] = MIGRATIONS): number[] {
  const table = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'").get()
  const applied = new Set(
    table ? (db.prepare('SELECT id FROM schema_migrations').all() as { id: number }[]).map((r) => r.id) : []
  )
  return migrations.map((m) => m.id).filter((id) => !applied.has(id))
}

/**
 * A pre-migration snapshot with VACUUM INTO, synchronous because opening is. Written under a temporary
 * name and renamed, so a half-written file never looks like a backup. Returns the backup's path.
 */
function backupBeforeMigrating(db: DB, dir: string, at: Date): string {
  mkdirSync(dir, { recursive: true })
  const dest = freshBackupPath(dir, 'pre-migration', at)
  const tmp = `${dest}.tmp`
  try {
    db.prepare('VACUUM INTO ?').run(tmp)
    renameSync(tmp, dest)
    return dest
  } catch (e) {
    try {
      unlinkSync(tmp)
    } catch {
      // nothing was written
    }
    throw e
  }
}

export function migrate(db: DB, migrations: Migration[] = MIGRATIONS): void {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (id INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at TEXT NOT NULL)')
  const applied = new Set(
    (db.prepare('SELECT id FROM schema_migrations').all() as { id: number }[]).map((r) => r.id)
  )
  for (const m of [...migrations].sort((a, b) => a.id - b.id)) {
    if (applied.has(m.id)) continue
    // cards references check_sets before it exists; defer FK checks inside the migration.
    db.pragma('foreign_keys = OFF')
    const run = db.transaction(() => {
      if (m.sql) db.exec(m.sql)
      m.run?.(db)
      db.prepare('INSERT INTO schema_migrations (id, name, applied_at) VALUES (?, ?, ?)').run(
        m.id,
        m.name,
        new Date().toISOString()
      )
    })
    try {
      run()
    } finally {
      db.pragma('foreign_keys = ON')
    }
  }
}
