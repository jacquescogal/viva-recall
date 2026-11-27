import { existsSync, mkdirSync, renameSync, statSync, unlinkSync } from 'node:fs'
import Database from 'better-sqlite3'
import { freshBackupPath } from '../services/backup'
import { MIGRATIONS, type Migration } from './migrations'

export type DB = Database.Database

export interface OpenDatabaseOptions {
  /** Where a pre-migration backup goes. Without it, no backup is taken. */
  backupsDir?: string
  /** A failed pre-migration backup is reported here (and never stops the database opening). */
  onBackupError?: (e: unknown) => void
  migrations?: Migration[]
  now?: () => Date
}

export function openDatabase(file: string, opts: OpenDatabaseOptions = {}): DB {
  const migrations = opts.migrations ?? MIGRATIONS
  const existed = file !== ':memory:' && existsSync(file) && statSync(file).size > 0
  const db = new Database(file)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  if (existed && opts.backupsDir && pendingMigrations(db, migrations).length > 0) {
    try {
      backupBeforeMigrating(db, opts.backupsDir, opts.now?.() ?? new Date())
    } catch (e) {
      ;(opts.onBackupError ?? ((err) => console.error('Could not back up before migrating:', (err as Error).message)))(e)
    }
  }
  migrate(db, migrations)
  return db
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
 * name and renamed, so a half-written file never looks like a backup.
 */
function backupBeforeMigrating(db: DB, dir: string, at: Date): void {
  mkdirSync(dir, { recursive: true })
  const dest = freshBackupPath(dir, 'pre-migration', at)
  const tmp = `${dest}.tmp`
  try {
    db.prepare('VACUUM INTO ?').run(tmp)
    renameSync(tmp, dest)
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
