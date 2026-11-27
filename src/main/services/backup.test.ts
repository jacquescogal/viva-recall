import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { afterEach, describe, expect, it } from 'vitest'
import type { Cipher } from '../config'
import { openDatabase, type DB } from '../db/connection'
import { MIGRATIONS } from '../db/migrations'
import { AppContext } from '../context'
import { solarSystemTemplatePath } from '../templates/template'
import { backupFileName, parseBackupName } from '../db/backup-names'
import { BackupService, planPrune, RestoreRefused } from './backup'

const dirs: string[] = []
const dbs: DB[] = []
afterEach(() => {
  for (const db of dbs.splice(0)) if (db.open) db.close()
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'viva-backup-'))
  dirs.push(d)
  return d
}

/** A file-backed, fully migrated database with `reviews` review_log rows. */
function fileDb(dir: string, reviews = 3): DB {
  const db = openDatabase(join(dir, 'study.db'))
  dbs.push(db)
  db.pragma('foreign_keys = OFF')
  const ins = db.prepare(
    `INSERT INTO review_log (id, card_id, rating, source, state_before_json, state_after_json, reviewed_at) VALUES (?, 'c1', 3, 'auto', '{}', '{}', ?)`
  )
  for (let i = 0; i < reviews; i++) ins.run(`r${i}`, new Date(2026, 10, 1, 9, i).toISOString())
  db.pragma('foreign_keys = ON')
  return db
}

function readOnly(file: string): DB {
  const db = new Database(file, { readonly: true, fileMustExist: true })
  dbs.push(db)
  return db
}

const count = (db: DB, table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
const migrationIds = (db: DB) => (db.prepare('SELECT id FROM schema_migrations ORDER BY id').all() as { id: number }[]).map((r) => r.id)

/** A clock the test moves by hand. */
function clock(start: Date) {
  let t = start.getTime()
  return { now: () => new Date(t), set: (d: Date) => (t = d.getTime()) }
}

function service(dir: string, db: DB, opts: { now?: () => Date; keepDays?: number } = {}) {
  const logs: string[] = []
  const svc = new BackupService({ dir: join(dir, 'backups'), db, keepDays: () => opts.keepDays ?? 7, now: opts.now, log: (m) => logs.push(m) })
  return { svc, logs }
}

describe('backup names', () => {
  it('round-trips kind and local time, and ignores other files', () => {
    const at = new Date(2026, 10, 27, 8, 5, 9)
    expect(backupFileName('pre-migration', at)).toBe('study-20261127-080509-pre-migration.db')
    expect(backupFileName('manual', at, 2)).toBe('study-20261127-080509-manual-2.db')
    const p = parseBackupName('study-20261127-080509-pre-restore.db')!
    expect(p).toMatchObject({ kind: 'pre-restore', day: '20261127', seq: 1 })
    expect(p.createdAt.getTime()).toBe(new Date(2026, 10, 27, 8, 5, 9).getTime())
    expect(parseBackupName('study-20261127-080509-daily.db.tmp')).toBeNull()
    expect(parseBackupName('study-20261127-080509-weekly.db')).toBeNull()
    expect(parseBackupName('notes.txt')).toBeNull()
  })
})

describe('BackupService.create', () => {
  it('writes a consistent copy with the same reviews and migrations', async () => {
    const dir = tempDir()
    const db = fileDb(dir, 5)
    const { svc } = service(dir, db, { now: () => new Date(2026, 10, 27, 10, 0, 0) })
    const info = await svc.create('manual')
    expect(info).toMatchObject({ name: 'study-20261127-100000-manual.db', kind: 'manual' })
    expect(info.bytes).toBeGreaterThan(0)
    const copy = readOnly(svc.pathOf(info.name))
    expect(count(copy, 'review_log')).toBe(5)
    expect(migrationIds(copy)).toEqual(migrationIds(db))
    expect(readdirSync(svc.dir).filter((n) => n.endsWith('.tmp'))).toEqual([])
  })

  it('never overwrites a backup taken in the same second', async () => {
    const dir = tempDir()
    const { svc } = service(dir, fileDb(dir), { now: () => new Date(2026, 10, 27, 10, 0, 0) })
    const [a, b] = await Promise.all([svc.create('manual'), svc.create('manual')])
    expect(new Set([a.name, b.name]).size).toBe(2)
    expect(svc.list()).toHaveLength(2)
  })

  it('leaves no file behind when the copy fails', async () => {
    const dir = tempDir()
    const db = fileDb(dir)
    const { svc } = service(dir, db)
    db.close()
    await expect(svc.create('manual')).rejects.toThrow()
    expect(svc.list()).toEqual([])
    expect(readdirSync(svc.dir)).toEqual([])
  })

  it('rejects names that are not backups', () => {
    const dir = tempDir()
    const { svc } = service(dir, fileDb(dir))
    expect(() => svc.pathOf('../study.db')).toThrow(/Not a backup/)
  })
})

describe('BackupService.list', () => {
  it('lists backups newest first with kind, time and size, ignoring other files', async () => {
    const dir = tempDir()
    const c = clock(new Date(2026, 10, 26, 9, 0, 0))
    const { svc } = service(dir, fileDb(dir), { now: c.now })
    await svc.create('daily')
    c.set(new Date(2026, 10, 27, 9, 30, 0))
    await svc.create('manual')
    writeFileSync(join(svc.dir, 'readme.txt'), 'x')
    writeFileSync(join(svc.dir, 'study-20261127-093001-daily.db.tmp'), 'x')
    const list = svc.list()
    expect(list.map((b) => [b.name, b.kind])).toEqual([
      ['study-20261127-093000-manual.db', 'manual'],
      ['study-20261126-090000-daily.db', 'daily']
    ])
    expect(list[0].created_at).toBe(new Date(2026, 10, 27, 9, 30, 0).toISOString())
    expect(list.every((b) => b.bytes > 0)).toBe(true)
  })

  it('is empty before the folder exists', () => {
    const dir = tempDir()
    expect(service(dir, fileDb(dir)).svc.list()).toEqual([])
  })
})

describe('retention', () => {
  const day = (d: number, kind: string, h = 9) => `study-202611${String(d).padStart(2, '0')}-${String(h).padStart(2, '0')}0000-${kind}.db`

  it('keeps the newest automatic backup of each of the newest keepDays days and never manual or pre-restore', () => {
    const autos = Array.from({ length: 9 }, (_, i) => day(i + 1, i % 2 ? 'quit' : 'daily'))
    const keep = [day(1, 'manual', 10), day(2, 'pre-restore', 10)]
    const removed = planPrune([...autos, ...keep, 'other.db'], 7)
    expect(removed.sort()).toEqual([day(1, 'daily'), day(2, 'quit')])
  })

  it('keeps one automatic backup per day, the newest', () => {
    expect(planPrune([day(5, 'daily', 8), day(5, 'quit', 22), day(5, 'daily', 12)], 7).sort()).toEqual([day(5, 'daily', 8), day(5, 'daily', 12)])
  })

  it('keeps the newest three pre-migration backups', () => {
    const pre = [1, 2, 3, 4, 5].map((d) => day(d, 'pre-migration'))
    expect(planPrune(pre, 7).sort()).toEqual([day(1, 'pre-migration'), day(2, 'pre-migration')])
  })

  it('prunes files on disk after an automatic backup', async () => {
    const dir = tempDir()
    const c = clock(new Date(2026, 10, 1, 9, 0, 0))
    const { svc } = service(dir, fileDb(dir), { now: c.now, keepDays: 7 })
    for (let d = 1; d <= 9; d++) {
      c.set(new Date(2026, 10, d, 9, 0, 0))
      await svc.create('daily')
    }
    c.set(new Date(2026, 10, 9, 12, 0, 0))
    await svc.create('manual')
    c.set(new Date(2026, 10, 1, 12, 0, 0))
    await svc.create('pre-restore')
    const names = svc.list().map((b) => b.name)
    expect(names.filter((n) => n.endsWith('-daily.db'))).toEqual([9, 8, 7, 6, 5, 4, 3].map((d) => day(d, 'daily')))
    expect(names).toContain(day(9, 'manual', 12))
    expect(names).toContain(day(1, 'pre-restore', 12))
  })
})

describe('daily and quit backups', () => {
  it('takes one daily backup per local day', async () => {
    const dir = tempDir()
    const c = clock(new Date(2026, 10, 27, 8, 0, 0))
    const { svc } = service(dir, fileDb(dir), { now: c.now })
    expect(await svc.ensureDaily()).toMatchObject({ kind: 'daily' })
    c.set(new Date(2026, 10, 27, 20, 0, 0))
    expect(await svc.ensureDaily()).toBeNull()
    c.set(new Date(2026, 10, 28, 0, 30, 0))
    expect(await svc.ensureDaily()).toMatchObject({ kind: 'daily' })
    expect(svc.list()).toHaveLength(2)
  })

  it('a quit backup replaces the day’s daily backup', async () => {
    const dir = tempDir()
    const c = clock(new Date(2026, 10, 27, 8, 0, 0))
    const { svc } = service(dir, fileDb(dir), { now: c.now })
    await svc.ensureDaily()
    c.set(new Date(2026, 10, 27, 18, 0, 0))
    expect(await svc.backupOnQuit()).toMatchObject({ kind: 'quit' })
    expect(svc.list().map((b) => b.name)).toEqual(['study-20261127-180000-quit.db'])
    // A same-day restart after the quit backup takes nothing.
    expect(await svc.ensureDaily()).toBeNull()
  })

  it('a failing quit backup is logged and recorded, never thrown', async () => {
    const dir = tempDir()
    const db = fileDb(dir)
    const { svc, logs } = service(dir, db)
    db.close()
    await expect(svc.backupOnQuit()).resolves.toBeNull()
    expect(logs[0]).toMatch(/quit backup/)
    expect(svc.lastFailure?.message).toMatch(/quit backup/)
  })

  it('a quit backup that takes too long gives up', async () => {
    const dir = tempDir()
    const { svc } = service(dir, fileDb(dir))
    svc.create = () => new Promise(() => {})
    await expect(svc.backupOnQuit(20)).resolves.toBeNull()
    expect(svc.lastFailure?.message).toMatch(/timed out/)
  })

  it('a quit backup to an unwritable backups path is recorded and resolves', async () => {
    const dir = tempDir()
    const db = fileDb(dir)
    writeFileSync(join(dir, 'backups'), 'not a folder')
    const { svc, logs } = service(dir, db)
    await expect(svc.backupOnQuit()).resolves.toBeNull()
    expect(svc.lastFailure?.message).toMatch(/quit backup/)
    expect(logs).toHaveLength(1)
  })

  it('startup deletes temporary files an interrupted backup left behind', async () => {
    const dir = tempDir()
    const c = clock(new Date(2026, 10, 27, 8, 0, 0))
    const { svc } = service(dir, fileDb(dir), { now: c.now })
    await svc.create('manual')
    writeFileSync(join(svc.dir, 'study-20261126-220000-quit.db.tmp'), 'half a backup')
    writeFileSync(join(svc.dir, 'notes.tmp'), 'not ours')
    await svc.startDaily()
    svc.stop()
    const files = readdirSync(svc.dir)
    expect(files).not.toContain('study-20261126-220000-quit.db.tmp')
    expect(files).toContain('notes.tmp')
    expect(svc.list().map((b) => b.kind).sort()).toEqual(['daily', 'manual'])
  })

  it('a failing daily backup is recorded and resolves', async () => {
    const dir = tempDir()
    const db = fileDb(dir)
    writeFileSync(join(dir, 'backups'), 'not a folder')
    const { svc } = service(dir, db)
    await expect(svc.ensureDaily()).resolves.toBeNull()
    expect(svc.lastFailure?.message).toMatch(/daily backup/)
  })
})

describe('pre-migration backup', () => {
  const extra = { id: 9999, name: 'test_extra', sql: 'CREATE TABLE test_extra (a INTEGER)' }
  const all = [...MIGRATIONS, extra]

  it('snapshots the unmigrated file before applying a pending migration', () => {
    const dir = tempDir()
    const file = join(dir, 'study.db')
    openDatabase(file).close()
    const before = Math.max(...MIGRATIONS.map((m) => m.id))
    const backupsDir = join(dir, 'backups')
    const db = openDatabase(file, { backupsDir, migrations: all, now: () => new Date(2026, 10, 27, 7, 0, 0) })
    dbs.push(db)
    expect(migrationIds(db)).toContain(9999)
    expect(readdirSync(backupsDir)).toEqual(['study-20261127-070000-pre-migration.db'])
    const copy = readOnly(join(backupsDir, 'study-20261127-070000-pre-migration.db'))
    expect((copy.prepare('SELECT MAX(id) AS id FROM schema_migrations').get() as { id: number }).id).toBe(before)
  })

  it('writes nothing when no migration is pending or the file is new', () => {
    const dir = tempDir()
    const file = join(dir, 'study.db')
    const backupsDir = join(dir, 'backups')
    openDatabase(file, { backupsDir }).close()
    openDatabase(file, { backupsDir }).close()
    expect(existsSync(backupsDir)).toBe(false)
  })

  it('still migrates when the backup cannot be written', () => {
    const dir = tempDir()
    const file = join(dir, 'study.db')
    openDatabase(file).close()
    const backupsDir = join(dir, 'backups')
    writeFileSync(backupsDir, 'not a folder')
    const errors: unknown[] = []
    const db = openDatabase(file, { backupsDir, migrations: all, onBackupError: (e) => errors.push(e) })
    dbs.push(db)
    expect(migrationIds(db)).toContain(9999)
    expect(errors).toHaveLength(1)
  })
})

describe('BackupService.restore', () => {
  /** A live database with `reviews` reviews, and a service that restores over it with a counting relaunch. */
  function live(reviews: number, opts: { now?: () => Date; replaceFile?: (from: string, to: string) => void } = {}) {
    const dir = tempDir()
    const db = fileDb(dir, reviews)
    const file = join(dir, 'study.db')
    let relaunched = 0
    const svc = new BackupService({
      dir: join(dir, 'backups'),
      db,
      dbFile: file,
      keepDays: () => 7,
      now: opts.now,
      log: () => {},
      relaunch: () => relaunched++,
      replaceFile: opts.replaceFile
    })
    return { dir, db, file, svc, relaunches: () => relaunched }
  }
  const sideFiles = (dir: string) => readdirSync(dir).filter((n) => /-(wal|shm)$/.test(n) || n.endsWith('.restoring'))
  const reviews = (file: string) => {
    const db = readOnly(file)
    const n = count(db, 'review_log')
    db.close()
    return n
  }

  it('takes a pre-restore backup, swaps in the backup’s data, leaves no side files and relaunches once', async () => {
    const c = clock(new Date(2026, 10, 26, 9, 0, 0))
    const { dir, db, file, svc, relaunches } = live(2, { now: c.now })
    const old = await svc.create('manual')
    db.pragma('foreign_keys = OFF')
    db.prepare(
      `INSERT INTO review_log (id, card_id, rating, source, state_before_json, state_after_json, reviewed_at) VALUES ('later', 'c1', 3, 'auto', '{}', '{}', ?)`
    ).run(new Date().toISOString())
    c.set(new Date(2026, 10, 27, 9, 0, 0))
    await svc.restore(svc.pathOf(old.name))
    expect(relaunches()).toBe(1)
    expect(db.open).toBe(false)
    expect(sideFiles(dir)).toEqual([])
    expect(sideFiles(svc.dir)).toEqual([])
    expect(reviews(file)).toBe(2)
    const pre = svc.list().find((b) => b.kind === 'pre-restore')!
    expect(pre.name).toBe('study-20261127-090000-pre-restore.db')
    expect(reviews(svc.pathOf(pre.name))).toBe(3)
    // The restored file opens as the study database.
    const reopened = openDatabase(file)
    dbs.push(reopened)
    expect(count(reopened, 'review_log')).toBe(2)
  })

  it('refuses a damaged file and changes nothing', async () => {
    const { dir, file, svc, relaunches } = live(3)
    const bad = join(dir, 'broken.db')
    writeFileSync(bad, 'SQLite format 3\0 but not really a database'.padEnd(4096, 'x'))
    await expect(svc.restore(bad)).rejects.toThrow(RestoreRefused)
    await expect(svc.restore(bad)).rejects.toThrow(/damaged/)
    expect(relaunches()).toBe(0)
    expect(svc.list()).toEqual([])
    expect(reviews(file)).toBe(3)
    expect(readdirSync(dir).filter((n) => n.endsWith('.restoring'))).toEqual([])
  })

  it('refuses a database without the study tables', async () => {
    const { dir, file, svc } = live(3)
    const other = join(dir, 'other.db')
    const o = new Database(other)
    o.exec('CREATE TABLE schema_migrations (id INTEGER PRIMARY KEY, name TEXT, applied_at TEXT); CREATE TABLE notes (x)')
    o.close()
    await expect(svc.restore(other)).rejects.toThrow(/isn’t a Viva Recall backup/)
    expect(reviews(file)).toBe(3)
  })

  it('refuses a backup made by a newer version and changes nothing', async () => {
    const { dir, file, svc, relaunches } = live(3)
    const newer = join(dir, 'newer.db')
    const n = openDatabase(newer, { migrations: [...MIGRATIONS, { id: 9999, name: 'from_the_future', sql: 'CREATE TABLE future (a)' }] })
    n.close()
    await expect(svc.restore(newer)).rejects.toThrow(/newer version/)
    expect(relaunches()).toBe(0)
    expect(svc.list()).toEqual([])
    expect(reviews(file)).toBe(3)
  })

  it('a restored backup from an older version is migrated, with a pre-migration backup, when it is opened', async () => {
    const latest = MIGRATIONS[MIGRATIONS.length - 1]
    const older = MIGRATIONS.filter((m) => m.id !== latest.id)
    const { dir, file, svc, relaunches } = live(3)
    const oldFile = join(dir, 'old-version.db')
    openDatabase(oldFile, { migrations: older }).close()
    await svc.restore(oldFile)
    expect(relaunches()).toBe(1)
    const backupsDir = join(dir, 'backups')
    const db = openDatabase(file, { backupsDir, now: () => new Date(2026, 10, 28, 7, 0, 0) })
    dbs.push(db)
    expect(migrationIds(db)).toContain(latest.id)
    expect(readdirSync(backupsDir)).toContain('study-20261128-070000-pre-migration.db')
  })

  it('refuses when the safety backup fails, and changes nothing', async () => {
    const { dir, db, svc, relaunches } = live(3)
    const source = join(dir, 'source.db')
    openDatabase(source).close()
    db.backup = () => Promise.reject(new Error('disk full'))
    await expect(svc.restore(source)).rejects.toThrow(/safety backup.*disk full/)
    expect(relaunches()).toBe(0)
    expect(db.open).toBe(true)
    expect(count(db, 'review_log')).toBe(3)
    expect(svc.list()).toEqual([])
    expect(readdirSync(dir).filter((n) => n.startsWith('study.db.restoring'))).toEqual([])
  })

  it('relaunches once on the untouched old file when the swap fails after the database closed', async () => {
    const { dir, db, file, svc, relaunches } = live(3, {
      replaceFile: () => {
        throw new Error('rename refused')
      }
    })
    const old = await svc.create('manual')
    db.pragma('foreign_keys = OFF')
    db.prepare(
      `INSERT INTO review_log (id, card_id, rating, source, state_before_json, state_after_json, reviewed_at) VALUES ('later', 'c1', 3, 'auto', '{}', '{}', ?)`
    ).run(new Date().toISOString())
    await expect(svc.restore(svc.pathOf(old.name))).rejects.toThrow(/rename refused/)
    expect(relaunches()).toBe(1)
    expect(db.open).toBe(false)
    expect(reviews(file)).toBe(4)
    expect(readdirSync(dir).filter((n) => n.startsWith('study.db.restoring'))).toEqual([])
  })

  it('startup removes the checked copy an interrupted restore left behind', async () => {
    const { dir, svc } = live(1)
    for (const n of ['study.db.restoring', 'study.db.restoring-wal', 'study.db.restoring-shm']) writeFileSync(join(dir, n), 'x')
    await svc.startDaily()
    svc.stop()
    expect(readdirSync(dir).filter((n) => n.startsWith('study.db.restoring'))).toEqual([])
    expect(existsSync(join(dir, 'study.db'))).toBe(true)
  })

  it('takes no backup and changes nothing when the file is gone', async () => {
    const { dir, file, svc } = live(1)
    await expect(svc.restore(join(dir, 'missing.db'))).rejects.toThrow(/no longer exists/)
    expect(svc.list()).toEqual([])
    expect(reviews(file)).toBe(1)
  })
})

describe('AppContext backups', () => {
  const cipher: Cipher = { isAvailable: () => true, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString() }
  function context(dir: string) {
    const ctx = new AppContext({
      dbFile: join(dir, 'study.db'),
      backupsDir: join(dir, 'backups'),
      fixturesFile: join(__dirname, '../../../resources/fixtures/fixtures.json'),
      solarSystemTemplateFile: solarSystemTemplatePath(),
      cipher,
      onCardChanged: () => {}
    })
    dbs.push(ctx.repo.db)
    return ctx
  }

  it('takes one daily backup on the first start of the day and none on the next', async () => {
    const dir = tempDir()
    const first = context(dir)
    first.start()
    await first.backups.whenIdle()
    first.backups.stop()
    first.repo.db.close()
    expect(readdirSync(join(dir, 'backups')).filter((n) => n.endsWith('-daily.db'))).toHaveLength(1)

    const second = context(dir)
    second.start()
    await second.backups.whenIdle()
    second.backups.stop()
    expect(second.backups.list()).toHaveLength(1)
  })
})
