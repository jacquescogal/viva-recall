import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { AppContext } from './context'
import { CHANNELS } from '@shared/ipc'
import { MEDIA_MAX_BYTES, MEDIA_TOO_LARGE } from '@shared/media'
import { DEFAULT_FSRS_SETTINGS } from '@shared/types'
import { DEFAULT_CONFIG } from './config'
import { buildHandlers, sourceReadError } from './ipc'
import { SOURCE_EXTENSIONS, SourceError } from './import/sources'
import { liveSourceReaders } from './import/sources/readSource'
import { MEDIA_UNSUPPORTED, MediaService } from './services/media'
import { PackageImportService } from './services/packageImport'
import { PlannerService } from './services/planner'
import { writeLegacyPackage } from './import/package/testing/legacyPackage'
import { memoryRepo } from './testing/helpers'
import { LEGACY_WINDOW_THEME_SETTING, WINDOW_THEME_SETTING } from './windowTheme'

describe('appearance:setTheme handler', () => {
  const setup = () => {
    const repo = memoryRepo()
    // No sender window: the handler stores the choice and skips recolouring.
    const handlers = buildHandlers({ repo } as unknown as AppContext, () => undefined)
    return { repo, handlers }
  }

  it("stores 'dark' under appearance.theme", () => {
    const { repo, handlers } = setup()
    handlers['appearance:setTheme']('dark')
    expect(repo.getSetting(WINDOW_THEME_SETTING)).toBe('dark')
    expect(repo.getSetting(LEGACY_WINDOW_THEME_SETTING)).toBeUndefined()
  })

  it('rejects an invalid value and stores nothing', () => {
    const { repo, handlers } = setup()
    expect(() => handlers['appearance:setTheme']('sepia' as never)).toThrow('Invalid theme')
    expect(repo.getSetting(WINDOW_THEME_SETTING)).toBeUndefined()
    expect(repo.getSetting(LEGACY_WINDOW_THEME_SETTING)).toBeUndefined()
  })
})

describe('backup handlers', () => {
  const temps: string[] = []
  const tempDir = () => {
    const d = mkdtempSync(join(tmpdir(), 'viva-ipc-'))
    temps.push(d)
    return d
  }
  afterEach(() => {
    for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
  })
  const fakeBackups = () => {
    const restored: string[] = []
    const backups = {
      dir: '/data/backups',
      list: () => [{ name: 'study-20261127-090000-manual.db', kind: 'manual', created_at: '2026-11-27T09:00:00.000Z', bytes: 4096 }],
      lastFailure: { at: '2026-11-27T08:00:00.000Z', message: 'Could not take the daily backup: disk full' },
      pathOf: (name: string) => {
        if (!name.startsWith('study-')) throw new Error(`Not a backup: ${name}`)
        return `/data/backups/${name}`
      },
      restore: async (file: string) => void restored.push(file),
      notice: { at: '2026-11-27T09:30:00.000Z', missingImages: 3 } as { at: string; missingImages: number } | null,
      restoreNotice(): { at: string; missingImages: number } | null {
        return this.notice
      },
      dismissRestoreNotice() {
        this.notice = null
      }
    }
    return { backups, restored }
  }

  it('lists backups with the last failure and the restore notice, which can be dismissed', () => {
    const { backups } = fakeBackups()
    const handlers = buildHandlers({ backups } as unknown as AppContext, () => undefined)
    expect(handlers['backup:list']()).toEqual({
      backups: backups.list(),
      lastFailure: backups.lastFailure,
      restoreNotice: { at: '2026-11-27T09:30:00.000Z', missingImages: 3 }
    })
    handlers['backup:dismissRestoreNotice']()
    expect(handlers['backup:list']().restoreNotice).toBeNull()
  })

  it('restores a listed backup by name and refuses anything else', async () => {
    const { backups, restored } = fakeBackups()
    const handlers = buildHandlers({ backups } as unknown as AppContext, () => undefined)
    await expect(handlers['backup:restore']('study-20261127-090000-manual.db')).resolves.toEqual({ restarting: true })
    expect(restored).toEqual(['/data/backups/study-20261127-090000-manual.db'])
    await expect(handlers['backup:restore']('../study.db')).rejects.toThrow(/Not a backup/)
    expect(restored).toHaveLength(1)
  })

  it('restores only the file the dialog picked', async () => {
    const { backups, restored } = fakeBackups()
    const file = join(tempDir(), 'mine.db')
    writeFileSync(file, 'x')
    let pick: string | null = null
    const host = { openPath: async () => '', pickDatabaseFile: async () => pick }
    const handlers = buildHandlers({ backups } as unknown as AppContext, () => undefined, host)
    await expect(handlers['backup:restoreFile']()).rejects.toThrow(/Choose a file/)
    await expect(handlers['backup:pickFile']()).resolves.toBeNull()
    pick = file
    await expect(handlers['backup:pickFile']()).resolves.toMatchObject({ name: 'mine.db', bytes: 1 })
    await handlers['backup:restoreFile']()
    expect(restored).toEqual([file])
  })

  it('opens the backups folder through the host and reports a failure', async () => {
    const dir = join(tempDir(), 'backups')
    const opened: string[] = []
    let error = ''
    const host = { openPath: async (p: string) => (opened.push(p), error), pickDatabaseFile: async () => null }
    const handlers = buildHandlers({ backups: { dir } } as unknown as AppContext, () => undefined, host)
    await handlers['backup:openFolder']()
    expect(opened).toEqual([dir])
    error = 'no file manager'
    await expect(handlers['backup:openFolder']()).rejects.toThrow(/no file manager/)
  })
})

describe('daily limit channels', () => {
  it('decks:setLimits sets and clears overrides; its schema allows 0–9999 or null', () => {
    const repo = memoryRepo()
    const handlers = buildHandlers({ repo } as unknown as AppContext, () => undefined)
    const bio = repo.createDeck('Bio')
    expect(handlers['decks:setLimits'](bio.id, { newPerDay: 5, reviewsPerDay: null })).toMatchObject({ new_per_day: 5, reviews_per_day: null })
    const schema = CHANNELS['decks:setLimits']
    expect(schema.safeParse([bio.id, { newPerDay: null, reviewsPerDay: 9999 }]).success).toBe(true)
    expect(schema.safeParse([bio.id, { newPerDay: 10000, reviewsPerDay: null }]).success).toBe(false)
    expect(schema.safeParse([bio.id, { newPerDay: -1, reviewsPerDay: null }]).success).toBe(false)
  })

  it('decks:setRetention sets and clears an override; its schema allows 0.70–0.97 or null', () => {
    const repo = memoryRepo()
    const handlers = buildHandlers({ repo } as unknown as AppContext, () => undefined)
    const bio = repo.createDeck('Bio')
    expect(handlers['decks:setRetention'](bio.id, 0.8)).toMatchObject({ desired_retention: 0.8 })
    expect(handlers['decks:setRetention'](bio.id, null)).toMatchObject({ desired_retention: null })
    const schema = CHANNELS['decks:setRetention']
    expect(schema.safeParse([bio.id, 0.7]).success).toBe(true)
    expect(schema.safeParse([bio.id, 0.97]).success).toBe(true)
    expect(schema.safeParse([bio.id, null]).success).toBe(true)
    expect(schema.safeParse([bio.id, 0.69]).success).toBe(false)
    expect(schema.safeParse([bio.id, 0.98]).success).toBe(false)
    expect(schema.safeParse([bio.id]).success).toBe(false)
  })

  it('decks:inheritedRetention names the ancestor override, else falls back to the global setting', () => {
    const repo = memoryRepo()
    const config = { get: () => ({ fsrs: { desiredRetention: 0.85, maximumInterval: 36500, enableFuzz: true } }) }
    const handlers = buildHandlers({ repo, config } as unknown as AppContext, () => undefined)
    const bio = repo.createDeck('Bio')
    const cell = repo.createDeck('Cell', bio.id)
    expect(handlers['decks:inheritedRetention'](cell.id)).toEqual({ value: 0.85, from: null })
    repo.setDeckRetention(bio.id, 0.8)
    expect(handlers['decks:inheritedRetention'](cell.id)).toEqual({ value: 0.8, from: bio.id })
    expect(handlers['decks:inheritedRetention'](bio.id)).toEqual({ value: 0.85, from: null })
  })

  it('study:workload takes deck ids and 1–7 retentions from 0.70 to 0.97', () => {
    const schema = CHANNELS['study:workload']
    expect(schema.safeParse([[], [0.9]]).success).toBe(true)
    expect(schema.safeParse([['a'], [0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 0.97]]).success).toBe(true)
    expect(schema.safeParse([[], []]).success).toBe(false)
    expect(schema.safeParse([[], [0.5]]).success).toBe(false)
    expect(schema.safeParse([[], [0.98]]).success).toBe(false)
    expect(schema.safeParse([[], [0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 0.97, 0.9]]).success).toBe(false)
    const workload = { reviewCards: 0, newPerDay: 0, points: [{ retention: 0.9, reviewsPerDay: 0 }] }
    const seen: unknown[] = []
    const studyStats = { workload: (...a: unknown[]) => (seen.push(a), workload) }
    const handlers = buildHandlers({ studyStats } as unknown as AppContext, () => undefined)
    expect(handlers['study:workload'](['d'], [0.9])).toBe(workload)
    expect(seen).toEqual([[['d'], [0.9]]])
  })

  it('study:due accepts an optional options argument', () => {
    const schema = CHANNELS['study:due']
    expect(schema.safeParse([[], undefined, 0]).success).toBe(true)
    expect(schema.safeParse([[], undefined, 0, { ignoreLimits: true }]).success).toBe(true)
    expect(schema.safeParse([[], undefined, 0, { ignoreLimits: 'yes' }]).success).toBe(false)
  })

  it('config:save accepts an older payload without limits and refuses limits outside 0–9999', () => {
    const { limits: _, ...older } = DEFAULT_CONFIG
    expect(CHANNELS['config:save'].safeParse([older]).success).toBe(true)
    expect(CHANNELS['config:save'].safeParse([{ ...DEFAULT_CONFIG, limits: { newPerDay: 10000, reviewsPerDay: 1 } }]).success).toBe(false)
  })
})

describe('exam planner channels', () => {
  const setup = () => {
    const repo = memoryRepo()
    const planner = new PlannerService(repo, () => new Date('2026-11-28T04:00:00Z'))
    const sent: string[] = []
    const sender = { send: (event: string) => sent.push(event) }
    const handlers = buildHandlers({ repo, planner } as unknown as AppContext, () => sender as never)
    return { repo, handlers, sent }
  }

  it('decks:setExamDate takes a calendar date or null, and announces the deck change', () => {
    const { repo, handlers, sent } = setup()
    const bio = repo.createDeck('Bio')
    expect(handlers['decks:setExamDate'](bio.id, '2026-12-10')).toMatchObject({ exam_date: '2026-12-10' })
    expect(handlers['decks:setExamDate'](bio.id, null)).toMatchObject({ exam_date: null })
    expect(sent).toHaveLength(2)
    const schema = CHANNELS['decks:setExamDate']
    expect(schema.safeParse([bio.id, '2026-12-10']).success).toBe(true)
    expect(schema.safeParse([bio.id, null]).success).toBe(true)
    expect(schema.safeParse([bio.id, '2026-02-30']).success).toBe(false)
    expect(schema.safeParse([bio.id, '10/12/2026']).success).toBe(false)
    expect(schema.safeParse([bio.id]).success).toBe(false)
  })

  it('planner:plan and planner:apply take a deck, tz and an optional 0–30 day buffer', () => {
    const { repo, handlers, sent } = setup()
    for (const c of ['planner:plan', 'planner:apply'] as const) {
      const schema = CHANNELS[c]
      expect(schema.safeParse(['d', -480]).success).toBe(true)
      expect(schema.safeParse(['d', -480, 0]).success).toBe(true)
      expect(schema.safeParse(['d', -480, 30]).success).toBe(true)
      expect(schema.safeParse(['d', -480, 31]).success).toBe(false)
      expect(schema.safeParse(['d', -480, 1.5]).success).toBe(false)
      expect(schema.safeParse(['d']).success).toBe(false)
    }
    const bio = repo.createDeck('Bio')
    expect(handlers['planner:plan'](bio.id, -480)).toBeNull()
    for (let k = 0; k < 20; k++) {
      const c = repo.createCard(bio.id, 'q', 'a')
      repo.setCardStatus(c.id, 'ready')
      repo.setFsrsState(c.id, { state: 0, due: '2026-11-01T00:00:00.000Z', stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0, reps: 0, lapses: 0 }, '2026-11-01T00:00:00.000Z')
    }
    repo.setDeckExamDate(bio.id, '2026-12-10')
    expect(handlers['planner:plan'](bio.id, -480)).toMatchObject({ daysLeft: 12, suggestedNewPerDay: 2 })
    expect(handlers['planner:plan'](bio.id, -480, 10)).toMatchObject({ startDays: 2, suggestedNewPerDay: 10 })
    expect(handlers['planner:apply'](bio.id, -480, 10)).toMatchObject({ new_per_day: 10 })
    expect(sent).toHaveLength(1)
  })
})

describe('media:add', () => {
  const temps: string[] = []
  afterEach(() => {
    for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
  })
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), 'viva-ipc-media-'))
    temps.push(dir)
    const repo = memoryRepo()
    const media = new MediaService(repo, join(dir, 'media'), () => {})
    const handlers = buildHandlers({ repo, media } as unknown as AppContext, () => undefined)
    // As registerIpc does: validate with the channel schema, then call the handler.
    const invoke = (bytes: unknown) => {
      const parsed = CHANNELS['media:add'].safeParse([bytes])
      if (!parsed.success) throw new Error(parsed.error.issues.map((i) => i.message).join('; '))
      return handlers['media:add'](...parsed.data)
    }
    const rows = () => (repo.db.prepare('SELECT COUNT(*) AS n FROM media').get() as { n: number }).n
    const files = () => (existsSync(join(dir, 'media')) ? readdirSync(join(dir, 'media')) : [])
    return { invoke, rows, files }
  }
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

  it('stores PNG bytes added twice as one file and one row with the same hash', () => {
    const { invoke, rows, files } = setup()
    const a = invoke(png)
    const b = invoke(png)
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(b).toBe(a)
    expect(files()).toEqual([a])
    expect(rows()).toBe(1)
  })

  it('refuses non-images, non-byte payloads and images over 5 MB with a readable message, writing nothing', () => {
    const { invoke, rows, files } = setup()
    expect(() => invoke(new TextEncoder().encode('<svg/>'))).toThrow(MEDIA_UNSUPPORTED)
    expect(() => invoke('iVBORw0KGgo=')).toThrow()
    expect(() => invoke([0x89, 0x50])).toThrow()
    const big = new Uint8Array(MEDIA_MAX_BYTES + 1)
    big.set(png)
    expect(() => invoke(big)).toThrow(MEDIA_TOO_LARGE)
    expect(rows()).toBe(0)
    expect(files()).toEqual([])
  })
})

describe('media:pickImage', () => {
  const temps: string[] = []
  afterEach(() => {
    for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
  })
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 4, 5, 6])
  const setup = () => {
    const dir = mkdtempSync(join(tmpdir(), 'viva-ipc-pick-'))
    temps.push(dir)
    const repo = memoryRepo()
    const media = new MediaService(repo, join(dir, 'media'), () => {})
    let pick: string | null = null
    const host = { openPath: async () => '', pickDatabaseFile: async () => null, pickImageFile: async () => pick }
    const handlers = buildHandlers({ repo, media } as unknown as AppContext, () => undefined, host)
    const files = () => (existsSync(join(dir, 'media')) ? readdirSync(join(dir, 'media')) : [])
    const file = (name: string, bytes: Uint8Array) => {
      const p = join(dir, name)
      writeFileSync(p, bytes)
      return p
    }
    return { handlers, files, file, setPick: (p: string | null) => (pick = p) }
  }

  it('takes no arguments from the renderer', () => {
    expect(CHANNELS['media:pickImage'].safeParse([]).success).toBe(true)
    expect(CHANNELS['media:pickImage'].safeParse(['/etc/passwd']).success).toBe(false)
  })

  it('stores the chosen image and returns its hash; a cancelled dialog stores nothing', async () => {
    const { handlers, files, file, setPick } = setup()
    await expect(handlers['media:pickImage']()).resolves.toBeNull()
    expect(files()).toEqual([])
    setPick(file('shape.png', png))
    const hash = await handlers['media:pickImage']()
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(files()).toEqual([hash])
  })

  it('refuses a non-image or an image over 5 MB, writing nothing', async () => {
    const { handlers, files, file, setPick } = setup()
    setPick(file('notes.pdf', new TextEncoder().encode('%PDF-1.7')))
    await expect(handlers['media:pickImage']()).rejects.toThrow(MEDIA_UNSUPPORTED)
    const big = new Uint8Array(MEDIA_MAX_BYTES + 1)
    big.set(png)
    setPick(file('big.png', big))
    await expect(handlers['media:pickImage']()).rejects.toThrow(MEDIA_TOO_LARGE)
    expect(files()).toEqual([])
  })
})

describe('packageImport channels', () => {
  it('take no path from the renderer and check the options', () => {
    expect(CHANNELS['packageImport:open'].safeParse([]).success).toBe(true)
    expect(CHANNELS['packageImport:open'].safeParse(['/etc/passwd']).success).toBe(false)
    const preview = CHANNELS['packageImport:preview']
    expect(preview.safeParse([{}]).success).toBe(true)
    expect(preview.safeParse([{ mappings: { '17': { question: 1, answer: 0 } }, fallbackDeckId: 'd' }]).success).toBe(true)
    expect(preview.safeParse([{ mappings: { '17': { question: -1, answer: 0 } } }]).success).toBe(false)
    expect(preview.safeParse([{ mappings: { '17': { question: 0.5, answer: 0 } } }]).success).toBe(false)
    const commit = CHANNELS['packageImport:commit']
    expect(commit.safeParse([{}, { history: true, mode: 'manual' }]).success).toBe(true)
    expect(commit.safeParse([{}, { history: 'yes', mode: 'manual' }]).success).toBe(false)
    expect(commit.safeParse([{}, { history: true, mode: 'auto' }]).success).toBe(false)
    const image = CHANNELS['packageImport:image']
    expect(image.safeParse(['a'.repeat(64)]).success).toBe(true)
    expect(image.safeParse(['../etc/passwd']).success).toBe(false)
    expect(image.safeParse(['A'.repeat(64)]).success).toBe(false)
  })

  it('open asks the host for the file and returns null when the dialog is cancelled', async () => {
    const opened: string[] = []
    const packageImport = { openTicket: () => 0, assertCanOpen: () => undefined, open: async (p: string) => (opened.push(p), { fileName: 'x.apkg', plan: {} }) }
    let pick: string | null = null
    const host = { openPath: async () => '', pickDatabaseFile: async () => null, pickPackageFile: async () => pick }
    const handlers = buildHandlers({ repo: memoryRepo(), packageImport } as unknown as AppContext, () => undefined, host)
    await expect(handlers['packageImport:open']()).resolves.toBeNull()
    expect(opened).toEqual([])
    pick = '/somewhere/x.apkg'
    await expect(handlers['packageImport:open']()).resolves.toMatchObject({ fileName: 'x.apkg' })
    expect(opened).toEqual(['/somewhere/x.apkg'])
  })

  it('refuses the open before showing the file dialog while a commit runs', async () => {
    let dialogs = 0
    const busy = new Error('A deck package (.apkg) import is still being committed.')
    const packageImport = {
      openTicket: () => 0,
      assertCanOpen: () => {
        throw busy
      },
      open: async () => ({ fileName: 'x.apkg', plan: {} })
    }
    const host = { openPath: async () => '', pickDatabaseFile: async () => null, pickPackageFile: async () => (dialogs++, '/x.apkg') }
    const handlers = buildHandlers({ repo: memoryRepo(), packageImport } as unknown as AppContext, () => undefined, host)
    await expect(handlers['packageImport:open']()).rejects.toBe(busy)
    expect(dialogs).toBe(0)
  })

  it('refuses the open after a cancel made while the file dialog was showing', async () => {
    const work = mkdtempSync(join(tmpdir(), 'vr-ipc-pkg-'))
    try {
      const started: number[] = []
      const service = new PackageImportService({
        repo: memoryRepo(),
        cards: {} as never,
        media: { add: () => '', has: () => false },
        fsrs: () => DEFAULT_FSRS_SETTINGS,
        session: { tempDir: work, onWorker: { start: (id) => started.push(id) } }
      })
      const path = writeLegacyPackage(work, { notes: [{ id: 1, fields: ['Q', 'A'] }], cards: [{ id: 11, noteId: 1 }] })
      const host = {
        openPath: async () => '',
        pickDatabaseFile: async () => null,
        pickPackageFile: async () => {
          // The panel's Cancel arrives while the dialog is showing.
          await handlers['packageImport:cancel']()
          return path
        }
      }
      const handlers = buildHandlers({ repo: memoryRepo(), packageImport: service } as unknown as AppContext, () => undefined, host)
      await expect(handlers['packageImport:open']()).rejects.toMatchObject({ code: 'cancelled' })
      expect(started).toEqual([])
      expect(service.isOpen).toBe(false)
      // The next open, with no cancel during its dialog, goes ahead.
      host.pickPackageFile = async () => path
      await expect(handlers['packageImport:open']()).resolves.toMatchObject({ fileName: 'deck.apkg' })
      service.close()
    } finally {
      rmSync(work, { recursive: true, force: true })
    }
  }, 30_000)
})

describe('sources channels', () => {
  const temps: string[] = []
  afterEach(() => {
    for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true })
  })
  const file = (name: string, text: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'viva-ipc-source-'))
    temps.push(dir)
    const p = join(dir, name)
    writeFileSync(p, text)
    return p
  }
  const setup = (pickSourceFile: () => Promise<string | null>) => {
    const host = { openPath: async () => '', pickDatabaseFile: async () => null, pickSourceFile }
    return buildHandlers({ repo: memoryRepo() } as unknown as AppContext, () => undefined, host)
  }

  it('take no path from the renderer', () => {
    for (const c of ['sources:formats', 'sources:open', 'sources:cancel'] as const) {
      expect(CHANNELS[c].safeParse([]).success).toBe(true)
      expect(CHANNELS[c].safeParse(['/etc/passwd']).success).toBe(false)
    }
  })

  it('formats lists the readable extensions and the stated limits', () => {
    const handlers = setup(async () => null)
    expect(handlers['sources:formats']()).toEqual({ extensions: [...SOURCE_EXTENSIONS], maxBytes: 20 * 1024 * 1024, maxCharacters: 20_000 })
  })

  it('open returns null for a cancelled dialog, and the name, kind and sections of a chosen file (no path)', async () => {
    let pick: string | null = null
    const handlers = setup(async () => pick)
    await expect(handlers['sources:open']()).resolves.toBeNull()
    pick = file('notes.md', '# One\nfirst\n# Two\nsecond\n# Three\nthird\n')
    const got = await handlers['sources:open']()
    expect(got).toMatchObject({ name: 'notes.md', kind: 'md' })
    expect(got?.sections.map((s) => s.label)).toEqual(['One', 'Two', 'Three'])
    expect(JSON.stringify(got)).not.toContain(join(pick, '..'))
  }, 30_000)

  it('a cancel while the dialog shows reads nothing; the next open goes ahead', async () => {
    const path = file('notes.txt', 'Some notes.')
    let handlers = setup(async () => {
      await handlers['sources:cancel']()
      return path
    })
    await expect(handlers['sources:open']()).rejects.toMatchObject({ code: 'cancelled' })
    handlers = setup(async () => path)
    await expect(handlers['sources:open']()).resolves.toMatchObject({ name: 'notes.txt' })
  }, 30_000)

  it('a cancel while reading refuses the read as cancelled', async () => {
    const path = file('notes.txt', 'Some notes.')
    // The read is held: a reader that, once it has the request, says so through a file and never answers. The cancel
    // is sent only then, so it always lands mid-read, however slowly the reader starts.
    const started = join(dirname(path), 'started')
    const reader = join(dirname(path), 'hold-reader.cjs')
    writeFileSync(reader, `process.once('message', () => require('node:fs').writeFileSync(${JSON.stringify(started)}, '')); setInterval(() => {}, 1000)`)
    const saved = process.env.VR_SOURCE_READER
    process.env.VR_SOURCE_READER = reader
    try {
      const handlers = setup(async () => path)
      const opened = handlers['sources:open']()
      opened.catch(() => {})
      await expect.poll(() => existsSync(started), { timeout: 20_000 }).toBe(true)
      handlers['sources:cancel']()
      await expect(opened).rejects.toMatchObject({ code: 'cancelled', message: 'Reading this file was cancelled.' })
    } finally {
      if (saved === undefined) delete process.env.VR_SOURCE_READER
      else process.env.VR_SOURCE_READER = saved
    }
    await expect.poll(liveSourceReaders, { timeout: 20_000 }).toBe(0)
  }, 30_000)

  it('passes on a refusal’s message and code only, and hides any other failure', async () => {
    const big = file('long.txt', 'x'.repeat(20_001))
    const handlers = setup(async () => big)
    const e = await handlers['sources:open']().catch((x: unknown) => x)
    expect(e).toBeInstanceOf(SourceError)
    expect((e as SourceError).code).toBe('too_long')
    expect((e as Error).message).toMatch(/20,000 characters/)
    expect((e as Error).cause).toBeUndefined()

    const caused = sourceReadError(new SourceError('damaged', 'This file is damaged.', { cause: new Error('inflate at /secret/x.docx') }))
    expect([caused.code, caused.message, caused.cause]).toEqual(['damaged', 'This file is damaged.', undefined])
    const err = console.error
    console.error = () => {}
    try {
      const other = sourceReadError(new Error('The source reader is missing: /opt/app/sourceReader.js'))
      expect([other.code, other.message]).toEqual(['failed', 'This file can’t be read.'])
    } finally {
      console.error = err
    }
  }, 30_000)
})
