/**
 * Deck package (.apkg) import (deck-package-import spec): one import session at a time, whose package work runs in a
 * worker (`PackageSession`), and the commit: images stored first, then `CardService.importPackage`'s transaction.
 * No UI; the import panel (T-105) uses this through the packageImport:* channels.
 */
import { basename } from 'node:path'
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

const notOpen = (): PackageError => new PackageError('cancelled', 'No deck package (.apkg) is open. Choose one to import.')

export interface PackageImportDeps {
  repo: Repo
  cards: CardService
  media: Pick<MediaService, 'add'>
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

  constructor(private readonly d: PackageImportDeps) {}

  /** Whether a package is open now. */
  get isOpen(): boolean {
    return !!this.session && !this.session.closed
  }

  /**
   * Opens the package at `path` (closing any open one), reads it and checks its images in a worker, and returns its
   * preview with default options. Rejects with a readable `PackageError` (`cancelled` after `cancel()`).
   */
  async open(path: string): Promise<PackageImportOpened> {
    this.close()
    return this.run(async (signal) => {
      const session = await PackageSession.open(path, { ...this.d.session, signal })
      if (signal.aborted) {
        session.close()
        throw cancelled(signal.reason)
      }
      this.session = session
      this.fileName = basename(path)
      const plan = await session.plan({}, this.existing(), { signal })
      return { fileName: this.fileName, plan }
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
      return this.d.cards.importPackage(prepared, { mode: commit.mode, history: commit.history, fsrs: this.d.fsrs() })
    })
  }

  /**
   * Cancels every call in progress (each rejects as cancelled) and closes the session. A session stopped mid-call
   * closes itself once its worker has stopped its own work (killing the collection reader), or after a grace period.
   */
  cancel(): void {
    if (!this.running.size) return this.close()
    for (const c of this.running) c.abort(new Error('cancelled'))
    this.session = null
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

  private async run<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const controller = new AbortController()
    this.running.add(controller)
    try {
      return await fn(controller.signal)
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
