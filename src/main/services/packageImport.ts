/**
 * Deck package (.apkg) import (deck-package-import spec): one import session at a time, whose package work runs in a
 * worker (`PackageSession`), and the commit: images stored first, then `CardService.importPackage`'s transaction.
 * The import panel (PackageImport.tsx) uses this through the packageImport:* channels.
 */
import { basename } from 'node:path'
import { mediaUrl } from '@shared/media'
import type { FsrsSettings, PackageImportCommitOptions, PackageImportOpened, PackageImportOptions, PackageImportPlan, PackageImportResult } from '@shared/types'
import type { Repo } from '../db/repo'
import type { ExistingCards } from '../import/plan'
import { mediaBudgetMs, mediaTooSlow } from '../import/package/media'
import type { PackageSchedule } from '../import/package/prepare'
import { cancelled } from '../import/package/readCollectionInChild'
import { PackageSession, type OpenOptions } from '../import/package/session'
import { PackageError } from '../import/package/types'
import type { CardService } from './cards'
import type { MediaService } from './media'

/** Time allowed to read one sample image again for the preview. */
export const PREVIEW_IMAGE_TIMEOUT_MS = 30_000

const cancelledOpen = (): PackageError => new PackageError('cancelled', 'The deck package (.apkg) import was cancelled.')
const notOpen = (): PackageError => new PackageError('cancelled', 'No deck package (.apkg) is open. Choose one to import.')

export interface PackageImportDeps {
  repo: Repo
  cards: CardService
  media: Pick<MediaService, 'add' | 'has'>
  /** The global scheduling settings now. */
  fsrs: () => FsrsSettings
  /** Session options (time limits, temp folder, test hooks). */
  session?: Omit<OpenOptions, 'signal'>
}

export class PackageImportService {
  private session: PackageSession | null = null
  private fileName = ''
  /** Controllers of the calls in progress; `cancel()` aborts them all. */
  private readonly running = new Set<AbortController>()
  /** The controller of the latest open while it runs; a newer open aborts it, so only one worker remains. */
  private opening: AbortController | null = null
  /** Counts `cancel()` calls: an open whose ticket was taken before a cancel (during its file dialog) is refused. */
  private cancels = 0

  constructor(private readonly d: PackageImportDeps) {}

  /** Whether a package is open now. */
  get isOpen(): boolean {
    return !!this.session && !this.session.closed
  }

  /**
   * Opens the package at `path` (closing any open one), reads it and checks its images in a worker, and returns its
   * preview with default options. Rejects with a readable `PackageError` (`cancelled` after `cancel()`, or when a
   * newer open superseded it: that open's worker is stopped and closed, so only the newest open's remains).
   */
  async open(path: string, ticket?: number): Promise<PackageImportOpened> {
    if (ticket !== undefined && ticket !== this.cancels) throw cancelledOpen()
    this.opening?.abort(new Error('cancelled'))
    this.close()
    return this.run(async (signal, controller) => {
      this.opening = controller
      try {
        const session = await PackageSession.open(path, { ...this.d.session, signal })
        if (signal.aborted) {
          session.close()
          throw cancelled(signal.reason)
        }
        this.session = session
        this.fileName = basename(path)
        const plan = await session.plan({}, this.existing(), { signal })
        return { fileName: this.fileName, plan }
      } finally {
        if (this.opening === controller) this.opening = null
      }
    })
  }

  /** The preview with these options (mappings, fallback deck), against the data stored now. */
  async preview(options: PackageImportOptions): Promise<PackageImportPlan> {
    const session = this.current()
    return this.run((signal) => session.plan(options, this.existing(), { signal }))
  }

  /**
   * Commits the import: re-plans in the worker against the data stored now (replaying history when on), stores the
   * planned images (each read again and checked against its hash, within the media budget), then writes everything
   * else in one transaction. Cancelling before the transaction stops it with a `cancelled` error; images stored by
   * then are unreferenced and later swept.
   */
  async commit(options: PackageImportOptions, commit: PackageImportCommitOptions): Promise<PackageImportResult> {
    const session = this.current()
    return this.run(async (signal) => {
      const fsrs = this.d.fsrs()
      const prepared = await session.prepare(options, this.existing(), this.schedule(fsrs, commit.history), { signal })
      const deadline = Date.now() + mediaBudgetMs(prepared.images.reduce((n, i) => n + i.bytes, 0))
      for (const image of prepared.images) {
        if (signal.aborted) throw cancelled(signal.reason)
        const left = deadline - Date.now()
        if (left <= 0) throw mediaTooSlow()
        let bytes: Uint8Array
        try {
          bytes = await session.readImage(image, { signal, timeoutMs: left })
        } catch (e) {
          if (e instanceof PackageError && e.code === 'unsupported' && Date.now() >= deadline) throw mediaTooSlow()
          throw e
        }
        if (this.d.media.add(bytes) !== image.hash) throw new PackageError('damaged', 'This deck package (.apkg) changed since it was checked: one of its images no longer matches. Open it again.')
      }
      if (signal.aborted) throw cancelled(signal.reason)
      // Synchronous from here: nothing else runs until the transaction has committed or rolled back.
      const result = this.d.cards.importPackage(prepared, { mode: commit.mode, history: commit.history, fsrs: this.d.fsrs() })
      // Done with the package: stop its worker so the contents it holds are released (a failed commit keeps it open).
      if (this.session === session) this.close()
      return result
    })
  }

  /**
   * A sample image for the preview, by hash: the media store's URL when it is stored already, else a `data:` URL of
   * the open package's checked image, read again and checked against its hash. Nothing is stored. Null when the
   * package has no such image, can't give it back, or no package is open. Rejects as `cancelled` (with the reason)
   * when the read closed the package, e.g. by passing its time limit.
   */
  async image(hash: string): Promise<string | null> {
    if (this.d.media.has(hash)) return mediaUrl(hash)
    if (!this.session || this.session.closed) return null
    const session = this.session
    try {
      const image = await this.run((signal) => session.previewImage(hash, { signal, timeoutMs: PREVIEW_IMAGE_TIMEOUT_MS }))
      return image ? `data:${image.mime};base64,${Buffer.from(image.bytes).toString('base64')}` : null
    } catch (e) {
      // A read that passed its time limit (or crashed the worker) closed the package: say so, so the panel shows it
      // closed now. A read that merely failed leaves it open and the image is just not shown.
      if (session.closed) throw new PackageError('cancelled', e instanceof Error ? e.message : String(e))
      return null
    }
  }

  /**
   * Cancels every call in progress (each rejects as cancelled) and closes the session. A session stopped mid-call
   * closes itself once its worker has stopped its own work (killing the collection reader), or after a grace period.
   */
  cancel(): void {
    this.cancels++
    if (!this.running.size) return this.close()
    for (const c of this.running) c.abort(new Error('cancelled'))
    this.session = null
  }

  /**
   * A ticket for an open that first shows a file dialog: pass it to `open`, which refuses as cancelled when
   * `cancel()` was called meanwhile (a Cancel pressed while the dialog was showing).
   */
  openTicket(): number {
    return this.cancels
  }

  /** Closes the open package, stopping its worker. */
  close(): void {
    this.session?.close()
    this.session = null
  }

  private current(): PackageSession {
    if (!this.session || this.session.closed) throw notOpen()
    return this.session
  }

  private async run<T>(fn: (signal: AbortSignal, controller: AbortController) => Promise<T>): Promise<T> {
    const controller = new AbortController()
    this.running.add(controller)
    try {
      return await fn(controller.signal, controller)
    } finally {
      this.running.delete(controller)
    }
  }

  private existing(): ExistingCards {
    return { decks: this.d.repo.listDecks({ includeArchived: true }), questions: this.d.repo.listQuestions() }
  }

  private schedule(fsrs: FsrsSettings, history: boolean): PackageSchedule {
    const retentions: Record<string, number | null> = {}
    for (const deck of this.d.repo.listDecks({ includeArchived: true })) retentions[deck.id] = this.d.repo.deckRetention(deck.id)?.value ?? null
    return { fsrs, retentions, history }
  }
}
