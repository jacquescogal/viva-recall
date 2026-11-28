import { readFileSync, truncateSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { App, Session } from 'electron'
import { writeLegacyPackage } from '../import/package/testing/legacyPackage'
import { guardMainFetch, StubLlm, StubMarker, type BlockedRequest } from './stubs'
import { loadFixture, seedE2eFixture, type SeedTarget } from './seed'
import type { E2eSwitch } from './switch'

/** What the e2e runner reads back with `electronApp.evaluate(() => globalThis.__vivaRecallE2e)`. */
export interface E2eProbe {
  blocked: BlockedRequest[]
  markerCalls: () => number
  llmCalls: () => number
  /** Holds the stub marker's requests until released (the exam marking screen mid-way). */
  holdMarker: () => void
  releaseMarker: () => void
  /** Folders the app would have opened in the file manager (Open backups folder). */
  opened: string[]
  /** How many times the app asked to restart (after a restore); it never really restarts in e2e. */
  relaunches: () => number
  /** How many times Restore from file… asked for a file; no native dialog opens in e2e and the pick is cancelled. */
  filePicks: () => number
  /** How many times Insert image… asked for a file; no native dialog opens in e2e and the fixture image is picked. */
  imagePicks: () => number
  /** How many times a deck package import asked for a file; no native dialog opens and E2E_PACKAGE is picked. */
  packagePicks: () => number
  /** Makes the next deck package pick (only) a file over the size limit or one that isn't a deck package. */
  nextPackagePick: (kind: E2ePackagePick) => void
  /** How many times From file… asked for a file; no native dialog opens and E2E_NOTES_FILE is picked. */
  sourcePicks: () => number
  /** Makes the next From file… pick (only) a file over 20 MB, one with too much text, or a cancelled dialog. */
  nextSourcePick: (kind: E2eSourcePick) => void
}

/** What a From file… pick answers with: E2E_NOTES_FILE, a sparse .md over 20 MB, a .md of 20,001 characters, or null. */
export type E2eSourcePick = 'notes' | 'tooLarge' | 'tooLong' | 'cancel'

/** The Markdown file From file… picks in e2e runs: three sections, each a heading and a line. */
export const E2E_NOTES_FILE = {
  name: 'e2e-notes.md',
  text: '# Cells\nCells are the smallest unit of life.\n\n# Energy\nMitochondria make ATP for the cell.\n\n# Genes\nDNA in the nucleus carries the genes.\n'
}

/** What a deck package pick answers with: E2E_PACKAGE, a sparse file over 500 MB, or a text file named .apkg. */
export type E2ePackagePick = 'fixture' | 'tooLarge' | 'unreadable'

export interface E2eRun {
  stubs: { marker: StubMarker; llm: StubLlm }
  guardRenderer(s: Session): void
  seed(t: SeedTarget): void
  /** Records a link the app would open in the system browser, instead of opening it. */
  blockExternal(url: string): void
  /** Records a folder the app would open in the file manager, instead of opening it. */
  blockOpenPath(path: string): void
  /** Records a restart request instead of restarting. */
  relaunch(): void
  /** Records a Restore from file… pick and answers as if the dialog were cancelled. */
  pickDatabaseFile(): Promise<string | null>
  /** Records an Insert image… pick and answers with the fixture image (fixture-shapes.png beside the fixture file). */
  pickImageFile(): Promise<string | null>
  /** Records a deck package pick and answers with a small package written into the user-data folder (E2E_PACKAGE). */
  pickPackageFile(): Promise<string | null>
  /** Records a From file… pick and answers with E2E_NOTES_FILE written into the user-data folder (or the next pick asked for). */
  pickSourceFile(): Promise<string | null>
}

/**
 * The deck package a package import picks in e2e runs: two notes in Bio::Cells, one with a three-answer history,
 * maths and an image (the fixture PNG beside the fixture file, so it can be drawn), the other with a reverse card.
 * Written on each pick so the run needs no binary fixture; `media` here is a stand-in replaced by the fixture PNG.
 */
export const E2E_PACKAGE = {
  notes: [
    { id: 1, fields: ['Which molecule stores energy?', 'ATP, releasing \\(\\Delta G = -30.5\\) kJ/mol <img src="atp.png">'], tags: 'ch4' },
    { id: 2, fields: ['What carries genes?', 'DNA'] }
  ],
  cards: [
    { id: 11, noteId: 1, type: 2, queue: 2 },
    { id: 12, noteId: 2 },
    { id: 21, noteId: 2, ord: 1 }
  ],
  reviews: [
    { id: Date.UTC(2025, 0, 1), cardId: 11, ease: 1, type: 0 },
    { id: Date.UTC(2025, 0, 2), cardId: 11, ease: 3, type: 0 },
    { id: Date.UTC(2025, 0, 5), cardId: 11, ease: 3, type: 1 }
  ],
  media: { 'atp.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]) }
}

/** The image Insert image… picks in e2e runs, next to the fixture file. */
export const E2E_PICKED_IMAGE = 'fixture-shapes.png'

/** Where the e2e switch keeps its guard: `fetch` is replaced, `__vivaRecallE2e` is the runner's probe. */
type Host = { fetch: typeof fetch; __vivaRecallE2e?: E2eProbe }

/**
 * Applies the e2e switch: a throwaway user-data directory, stubbed marker and agents, and every outbound
 * HTTP(S) request refused and recorded. Only called when readE2eSwitch returned a switch.
 */
export function startE2e(app: Pick<App, 'setPath'>, sw: E2eSwitch, host: Host = globalThis as Host): E2eRun {
  app.setPath('userData', sw.userDataDir)
  const blocked: BlockedRequest[] = []
  guardMainFetch(host, blocked)
  const stubs = { marker: new StubMarker(), llm: new StubLlm() }
  const opened: string[] = []
  let relaunches = 0
  let filePicks = 0
  let imagePicks = 0
  let packagePicks = 0
  let nextPick: E2ePackagePick = 'fixture'
  let sourcePicks = 0
  let nextSource: E2eSourcePick = 'notes'
  host.__vivaRecallE2e = {
    opened,
    relaunches: () => relaunches,
    filePicks: () => filePicks,
    imagePicks: () => imagePicks,
    packagePicks: () => packagePicks,
    nextPackagePick: (kind) => void (nextPick = kind),
    blocked,
    markerCalls: () => stubs.marker.calls,
    llmCalls: () => stubs.llm.calls,
    holdMarker: () => stubs.marker.hold(),
    releaseMarker: () => stubs.marker.release(),
    sourcePicks: () => sourcePicks,
    nextSourcePick: (kind) => void (nextSource = kind)
  }
  return {
    blockExternal(url) {
      blocked.push({ via: 'external', url })
    },
    blockOpenPath(path) {
      opened.push(path)
    },
    relaunch() {
      relaunches++
    },
    async pickDatabaseFile() {
      filePicks++
      return null
    },
    async pickImageFile() {
      imagePicks++
      return join(dirname(sw.fixtureFile), E2E_PICKED_IMAGE)
    },
    async pickPackageFile() {
      packagePicks++
      const kind = nextPick
      nextPick = 'fixture'
      if (kind === 'tooLarge') {
        // Sparse: refused by its size before anything is read.
        const path = join(sw.userDataDir, 'huge-deck.apkg')
        writeFileSync(path, '')
        truncateSync(path, 501 * 1024 * 1024)
        return path
      }
      if (kind === 'unreadable') {
        const path = join(sw.userDataDir, 'notes.apkg')
        writeFileSync(path, 'Just some notes, not a deck package.\n')
        return path
      }
      // The fixture PNG with one byte after its end (decoders ignore it): drawable, but a different image from the one
      // the fixture and Insert image… store, so the preview has to read it from the package.
      const png = new Uint8Array([...readFileSync(join(dirname(sw.fixtureFile), E2E_PICKED_IMAGE)), 0])
      return writeLegacyPackage(sw.userDataDir, { ...E2E_PACKAGE, media: { 'atp.png': png } }, 'e2e-deck.apkg')
    },
    async pickSourceFile() {
      sourcePicks++
      const kind = nextSource
      nextSource = 'notes'
      if (kind === 'cancel') return null
      if (kind === 'tooLarge') {
        // Sparse: refused by its size before anything is read.
        const path = join(sw.userDataDir, 'huge-notes.md')
        writeFileSync(path, '')
        truncateSync(path, 21 * 1024 * 1024)
        return path
      }
      if (kind === 'tooLong') {
        const path = join(sw.userDataDir, 'long-notes.md')
        writeFileSync(path, 'x'.repeat(20_001))
        return path
      }
      const path = join(sw.userDataDir, E2E_NOTES_FILE.name)
      writeFileSync(path, E2E_NOTES_FILE.text)
      return path
    },
    stubs,
    guardRenderer(s) {
      s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, cb) => {
        blocked.push({ via: 'renderer', url: details.url })
        cb({ cancel: true })
      })
    },
    seed(t) {
      seedE2eFixture(t, loadFixture(sw.fixtureFile))
    }
  }
}
