import { mkdirSync, statSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { BrowserWindow, dialog, ipcMain, nativeTheme, shell, type WebContents } from 'electron'
import { CHANNELS, EVENTS, type Args, type Channel, type IpcError } from '@shared/ipc'
import { validateCheckSet } from '@shared/checkSet'
import { MEDIA_MAX_BYTES, MEDIA_TOO_LARGE } from '@shared/media'
import type { PickedSource, SourceFormats } from '@shared/sources'
import type { AppConfig, BackupOverview, CreateCardOptions, DisputedAnswer, McqGeneratedOptions, NotesGenerated, PackageImportOpened, PickedBackupFile } from '@shared/types'
import type { AppContext } from './context'
import { effectiveRetention } from './domain/scheduler'
import { MAX_SOURCE_BYTES, MAX_SOURCE_CHARACTERS, readSource, SOURCE_EXTENSIONS, SourceError } from './import/sources'
import { generateMcqOptions } from './services/mcqOptions'
import { generateCardsFromNotes } from './services/notesCards'
import { reworkQuestionTurn } from './services/repair'
import { isWindowTheme, WINDOW_THEME_SETTING, windowBackground } from './windowTheme'

type Handlers = { [C in Channel]: (...args: Args<C>) => unknown }

/** What the handlers need from the desktop beyond the app context; e2e and tests pass stand-ins. */
export interface IpcHost {
  /** Opens a folder in the system file manager; resolves to an error message, or '' on success (shell.openPath). */
  openPath: (path: string) => Promise<string>
  /** Asks for one .db file to restore; resolves to its path or null when cancelled. */
  pickDatabaseFile: (win: BrowserWindow | null) => Promise<string | null>
  /** Asks for one image file to add to a card (Insert image…); resolves to its path or null when cancelled. Defaults to DESKTOP_HOST's. */
  pickImageFile?: (win: BrowserWindow | null) => Promise<string | null>
  /** Asks for one deck package (.apkg) to import; resolves to its path or null when cancelled. Defaults to DESKTOP_HOST's. */
  pickPackageFile?: (win: BrowserWindow | null) => Promise<string | null>
  /** Asks for one source file to write cards from (From file…); resolves to its path or null when cancelled. Defaults to DESKTOP_HOST's. */
  pickSourceFile?: (win: BrowserWindow | null) => Promise<string | null>
}

export const DESKTOP_HOST: IpcHost = {
  openPath: (path) => shell.openPath(path),
  pickDatabaseFile: async (win) => {
    const opts = { title: 'Restore from file', properties: ['openFile' as const], filters: [{ name: 'Viva Recall backup', extensions: ['db'] }] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
  },
  pickImageFile: async (win) => {
    const opts = { title: 'Insert image', properties: ['openFile' as const], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
  },
  pickPackageFile: async (win) => {
    const opts = { title: 'Import deck package', properties: ['openFile' as const], filters: [{ name: 'Deck package', extensions: ['apkg'] }] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
  },
  pickSourceFile: async (win) => {
    const extensions = SOURCE_EXTENSIONS.map((e) => e.replace(/^\./, ''))
    const opts = { title: 'Write cards from a file', properties: ['openFile' as const], filters: [{ name: 'Notes, documents and slides', extensions }] }
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts)
    return res.canceled || !res.filePaths[0] ? null : res.filePaths[0]
  }
}

/** What a failed source read shows: a refusal's message and code, never its cause; anything else as a plain failure. */
export function sourceReadError(e: unknown): SourceError {
  if (e instanceof SourceError) return new SourceError(e.code, e.message)
  console.error('Reading a source file failed:', e)
  return new SourceError('failed', 'This file can’t be read.')
}

export function buildHandlers(ctx: AppContext, sender: () => WebContents | undefined, host: IpcHost = DESKTOP_HOST) {
  /** The file Restore from file… picked, kept here so the renderer never sends a path. */
  let pickedFile: string | null = null
  /** The From file… open in progress (dialog or read), which sources:cancel and a newer open abort. */
  let sourceOpen: AbortController | null = null
  const senderWindow = () => {
    const wc = sender()
    return wc ? BrowserWindow.fromWebContents(wc) : null
  }
  const draftOrActive = (cardId: string, draft: unknown) => {
    if (draft !== null && draft !== undefined) {
      const v = validateCheckSet(draft)
      if (!v.ok) throw new Error(`Invalid check set: ${v.errors.join('; ')}`)
      return v.value
    }
    const active = ctx.repo.activeCheckSet(cardId)
    if (!active) throw new Error('card has no checks yet')
    return active.json
  }

  /** Deck changes affect every deck list and the Library; reuse the cards-changed broadcast. */
  const decksChanged = <T>(result: T): T => {
    sender()?.send(EVENTS.cardsChanged, null)
    return result
  }

  return {
    'config:get': () => ctx.config.getMasked(),
    'config:save': (cfg) => {
      const wasComplete = ctx.config.get().setupComplete
      ctx.config.save(cfg as AppConfig)
      if (!wasComplete && cfg.setupComplete) ctx.queue.start()
      return ctx.config.getMasked()
    },
    'config:setKey': (target, key) => {
      ctx.config.setKey(target, key)
      return ctx.config.getMasked()
    },
    'config:test': () => ctx.testConnections(),

    'appearance:setTheme': (choice) => {
      // registerIpc already validates the payload; checked again so nothing but a known choice is ever stored.
      if (!isWindowTheme(choice)) throw new Error(`Invalid theme: ${String(choice)}`)
      ctx.repo.setSetting(WINDOW_THEME_SETTING, choice)
      const wc = sender()
      const win = wc && BrowserWindow.fromWebContents(wc)
      win?.setBackgroundColor(windowBackground(choice, nativeTheme.shouldUseDarkColors))
    },

    'marker:status': async () => {
      const m = ctx.config.get().marker
      try {
        const marker = ctx.marker()
        const modelVersion = await marker.modelVersion()
        const profile = ctx.calibration.profileFor(marker.kind, modelVersion)
        return { kind: m.kind, modelVersion, profile: profile ?? null, error: null }
      } catch (e) {
        return { kind: m.kind, modelVersion: null, profile: null, error: (e as Error).message }
      }
    },
    'calibration:run': async (includeUserBank) => {
      const wc = sender()
      return ctx.calibration.run(ctx.marker(), {
        includeUserBank,
        onProgress: (done, total) => wc?.send(EVENTS.calibrationProgress, { done, total })
      })
    },
    'calibration:accept': (modelVersion, report) => ctx.calibration.accept(ctx.marker().kind, modelVersion, report),
    'calibration:profiles': () => ctx.repo.listMarkerProfiles(),

    'decks:list': (opts?: { includeArchived?: boolean }) => ctx.repo.listDecks(opts),
    'decks:setState': (deckId, state) => decksChanged(ctx.repo.setDeckState(deckId, state)),
    'decks:create': (name, parentId) => decksChanged(ctx.repo.createDeck(name, parentId ?? null)),
    'decks:move': (deckId, parentId) => decksChanged(ctx.repo.moveDeck(deckId, parentId)),
    'decks:rename': (deckId, name) => decksChanged(ctx.repo.renameDeck(deckId, name)),
    'decks:delete': (deckId, opts) => decksChanged(ctx.repo.deleteDeck(deckId, opts)),
    'decks:setLimits': (deckId, limits) => decksChanged(ctx.repo.setDeckLimits(deckId, limits)),
    'decks:setRetention': (deckId, value) => decksChanged(ctx.repo.setDeckRetention(deckId, value)),
    'decks:inheritedRetention': (deckId): { value: number; from: string | null } => {
      const r = ctx.repo.inheritedRetention(deckId)
      return { value: effectiveRetention(r?.value, ctx.config.get().fsrs!), from: r?.deckId ?? null }
    },
    'decks:setExamDate': (deckId, date) => decksChanged(ctx.planner.setExamDate(deckId, date)),
    'planner:plan': (deckId: string, tz: number, bufferDays?: number) => ctx.planner.plan(deckId, tz, bufferDays),
    'planner:apply': (deckId: string, tz: number, bufferDays?: number) => decksChanged(ctx.planner.apply(deckId, tz, bufferDays)),
    'decks:stats': () => ctx.repo.deckStats(new Date().toISOString()),

    'cards:list': (deckId?: string, opts?: { includeArchived?: boolean }) => ctx.repo.listCards(deckId, opts),
    'cards:get': (cardId) => ctx.repo.getCard(cardId) ?? null,
    'cards:create': (deckId: string, q: string, a: string, tags?: string[], opts?: CreateCardOptions) => ctx.cards.create(deckId, q, a, tags, opts),
    'cards:createMcq': (deckId: string, q: string, options: Args<'cards:createMcq'>[2], tags?: string[]) => ctx.cards.createMcq(deckId, q, options, tags),
    'cards:editMcq': (cardId, q, options) => ctx.cards.editMcq(cardId, q, options),
    'variants:list': (cardId) => ctx.variants.list(cardId),
    'variants:inProgress': (cardId) => ctx.variants.inProgress(cardId),
    'variants:generate': (cardId: string, n?: number) => ctx.variants.generate(cardId, n),
    'variants:recheck': (variantId) => ctx.variants.recheck(variantId),
    'variants:delete': (variantId) => ctx.variants.delete(variantId),
    'variants:setUse': (cardId, on) => ctx.variants.setUseVariants(cardId, on),
    'mcq:generateOptions': (request): Promise<McqGeneratedOptions> => generateMcqOptions(ctx.llm('generator'), request),
    'cards:regenerate': (cardId) => ctx.cards.regenerate(cardId),
    'cards:editText': (cardId, q, a, keep) => ctx.cards.editText(cardId, q, a, keep),
    'cards:setManual': (cardId, manual) => ctx.cards.setManual(cardId, manual),
    'cards:delete': (cardId) => ctx.repo.deleteCard(cardId),
    'cards:move': (cardIds, deckId) => ctx.cards.move(cardIds, deckId),
    'cards:suspend': (cardIds, on) => ctx.cards.suspend(cardIds, on),
    'cards:bury': (cardIds, tz) => ctx.cards.bury(cardIds, tz),
    'cards:unbury': (cardIds) => ctx.cards.unbury(cardIds),
    'cards:duplicate': (cardId, deckId) => ctx.cards.duplicate(cardId, deckId),
    'cards:since': (since) => ctx.repo.listCardsSince(since),
    'cards:importPreview': (text, options) => ctx.cards.previewImport(text, options),
    'cards:import': (text, options, mode) => ctx.cards.import(text, options, mode),
    'cards:export': async (cardIds) => {
      const { csv, count } = ctx.cards.exportCsv(cardIds)
      const d = new Date()
      const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      const opts = { defaultPath: `viva-recall-cards-${today}.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }] }
      const wc = sender()
      const win = wc ? BrowserWindow.fromWebContents(wc) : null
      const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
      if (res.canceled || !res.filePath) return { saved: false, count }
      await writeFile(res.filePath, csv, 'utf8')
      return { saved: true, count }
    },
    'cards:search': (query: string, opts?: { includeArchived?: boolean }) => ctx.cards.search(query, opts),
    'cards:setTags': (cardIds, tags) => ctx.tags.setTags(cardIds, tags),
    'cards:addTags': (cardIds, tags) => ctx.tags.addTags(cardIds, tags),
    'cards:removeTags': (cardIds, tags) => ctx.tags.removeTags(cardIds, tags),
    'tags:list': () => ctx.tags.listTags(),

    'checks:versions': (cardId) => ctx.repo.listCheckSets(cardId),
    'checks:bank': (cardId) => ctx.repo.listBank(cardId),
    'checks:addBank': (cardId, answer, expected) => ctx.repo.addBankEntry(cardId, answer, expected, 'user'),
    'checks:deleteBank': (entryId) => ctx.repo.deleteBankEntry(entryId),
    'checks:save': (cardId, draft, saveAnyway) => ctx.cards.saveChecks(cardId, draft, { saveAnyway }),
    'checks:run': (cardId, draft, answer) => {
      const card = ctx.repo.getCard(cardId)
      if (!card) throw new Error('card not found')
      return ctx.marking.runChecks(card.question, draftOrActive(cardId, draft), answer)
    },
    'checks:validate': (draft) => validateCheckSet(draft),

    'study:due': (deckIds, aheadTo, tz, opts?: { ignoreLimits?: boolean }) => ctx.study.due(deckIds, aheadTo, tz, opts),
    // The 4th argument is the id of the reworded question shown; main looks its text up (never the renderer's).
    'study:submit': (cardId, answer, thinkMs, variantId) => ctx.study.submit(cardId, answer, thinkMs, variantId ?? null),
    'study:easy': (logId) => ctx.study.upgradeEasy(logId),
    'study:manualRate': (cardId, g, thinkMs) => ctx.study.manualRate(cardId, g, thinkMs),
    'study:selfRate': (cardId, markId, g, thinkMs) => ctx.study.selfRate(cardId, markId, g, thinkMs),
    'study:undo': (logId) => ctx.study.undo(logId),
    'study:stats': (deckIds, tz) => ctx.studyStats.stats(deckIds, tz),
    'study:forecast': (deckIds, month, tz, after) => ctx.studyStats.forecast(deckIds, month, tz, after),
    'study:dueNext': (deckIds, tz) => ctx.studyStats.dueNext(deckIds, tz),
    'study:history': (deckIds, tz) => ctx.studyStats.history(deckIds, tz),
    'study:workload': (deckIds, retentions) => ctx.studyStats.workload(deckIds, retentions),

    'exam:start': (deckIds, size, timeLimitMs) => ctx.exams.start(deckIds, size, timeLimitMs),
    'exam:answer': (examId, position, answer, thinkMs) => ctx.exams.answer(examId, position, answer, thinkMs),
    'exam:flag': (examId, position, flagged) => ctx.exams.flag(examId, position, flagged),
    'exam:submit': (examId) => ctx.exams.submit(examId),
    'exam:retryMark': (examId, position) => ctx.exams.retryMark(examId, position),
    'exam:list': () => ctx.exams.list(),
    'exam:get': (examId) => ctx.exams.get(examId),

    'history:marks': (cardId) => ctx.repo.listMarks(cardId),
    'history:appeals': (cardId) => ctx.repo.listAppealsForCard(cardId),
    'history:log': (cardId) => ctx.repo.listReviewLog(cardId, true),

    'appeals:open': (markId) => ctx.appeals.open(markId),
    'appeals:get': (appealId) => ctx.repo.getAppeal(appealId) ?? null,
    'appeals:openExam': (examId, position) => ctx.appeals.openExam(examId, position),
    'appeals:context': (appealId) => {
      const appeal = ctx.repo.getAppeal(appealId)
      if (!appeal) throw new Error('appeal not found')
      const { disputed, card, shown } = ctx.appeals.context(appeal)
      const { card_id: _card, check_set_id: _cs, ...mark } = disputed
      return {
        mark: mark satisfies DisputedAnswer,
        card,
        // The question the answer was given to, when it differs from the card's question.
        shown,
        old: appeal.old_check_set_id ? (ctx.repo.getCheckSet(appeal.old_check_set_id) ?? null) : null
      }
    },
    'appeals:send': (appealId, text) => ctx.appeals.send(appealId, text),
    'appeals:confirm': (appealId, saveAnyway) => ctx.appeals.confirm(appealId, { saveAnyway }),

    'repair:open': (cardId) => ctx.repair.open(cardId),
    'repair:send': (sessionId, text) => ctx.repair.send(sessionId, text),
    'repair:apply': (sessionId, index, applyAnyway) => ctx.repair.apply(sessionId, index, { applyAnyway }),
    'repair:reworkQuestion': (context, transcript) => reworkQuestionTurn(ctx.llm('appeal'), context, transcript),

    'notes:generateCards': (request): Promise<NotesGenerated> =>
      generateCardsFromNotes(ctx.llm('generator'), request, ctx.config.get().mcqDefaultOptions),

    'backup:list': (): BackupOverview => ({ backups: ctx.backups.list(), lastFailure: ctx.backups.lastFailure, restoreNotice: ctx.backups.restoreNotice() }),
    'backup:create': () => ctx.backups.create('manual'),
    'backup:restore': async (name) => {
      await ctx.backups.restore(ctx.backups.pathOf(name))
      return { restarting: true }
    },
    'backup:pickFile': async (): Promise<PickedBackupFile | null> => {
      const path = await host.pickDatabaseFile(senderWindow())
      pickedFile = path
      if (!path) return null
      const st = statSync(path)
      return { name: basename(path), modified_at: st.mtime.toISOString(), bytes: st.size }
    },
    'backup:restoreFile': async () => {
      if (!pickedFile) throw new Error('Choose a file to restore first.')
      await ctx.backups.restore(pickedFile)
      return { restarting: true }
    },
    'backup:openFolder': async () => {
      mkdirSync(ctx.backups.dir, { recursive: true })
      const error = await host.openPath(ctx.backups.dir)
      if (error) throw new Error(`Could not open the backups folder: ${error}`)
    },
    'backup:dismissRestoreNotice': () => ctx.backups.dismissRestoreNotice(),

    'media:add': (bytes): string => ctx.media.add(bytes),
    // The renderer never sends a path: main asks for the file, refuses one over the limit unread, and stores it.
    'media:pickImage': async (): Promise<string | null> => {
      const path = await (host.pickImageFile ?? DESKTOP_HOST.pickImageFile!)(senderWindow())
      if (!path) return null
      if (statSync(path).size > MEDIA_MAX_BYTES) throw new Error(MEDIA_TOO_LARGE)
      return ctx.media.add(new Uint8Array(await readFile(path)))
    },

    'packageImport:open': async (): Promise<PackageImportOpened | null> => {
      // A cancel while the dialog is showing finds nothing running; the ticket makes the open that follows refuse.
      const ticket = ctx.packageImport.openTicket()
      // Refused before the dialog while a commit runs: opening would close the package it still reads.
      ctx.packageImport.assertCanOpen()
      const path = await (host.pickPackageFile ?? DESKTOP_HOST.pickPackageFile!)(senderWindow())
      if (!path) return null
      return ctx.packageImport.open(path, ticket)
    },
    'packageImport:preview': (options) => ctx.packageImport.preview(options),
    'packageImport:commit': (options, commit) => ctx.packageImport.commit(options, commit),
    'packageImport:cancel': (token?: string) => ctx.packageImport.cancel(token),
    'packageImport:close': () => ctx.packageImport.close(),
    'packageImport:image': (hash) => ctx.packageImport.image(hash),

    'sources:formats': (): SourceFormats => ({ extensions: [...SOURCE_EXTENSIONS], maxBytes: MAX_SOURCE_BYTES, maxCharacters: MAX_SOURCE_CHARACTERS }),
    // The renderer never sends a path: main asks for the file, reads it where it is in the killable reader, and passes
    // on its name (no folder) and sections. Nothing about the file is kept here once the call settles.
    'sources:open': async (): Promise<PickedSource | null> => {
      sourceOpen?.abort()
      const open = new AbortController()
      sourceOpen = open
      try {
        const path = await (host.pickSourceFile ?? DESKTOP_HOST.pickSourceFile!)(senderWindow())
        if (!path) return null
        // A cancel made while the dialog was showing: read nothing, not even the file's size.
        if (open.signal.aborted) throw new SourceError('cancelled', 'Reading this file was cancelled.')
        const got = await readSource(path, { signal: open.signal })
        return { name: basename(path), kind: got.kind, sections: got.sections.map((s) => ({ label: s.label, text: s.text })), characters: got.characters }
      } catch (e) {
        throw sourceReadError(e)
      } finally {
        if (sourceOpen === open) sourceOpen = null
      }
    },
    'sources:cancel': () => {
      sourceOpen?.abort()
      sourceOpen = null
    }
  } satisfies Handlers
}

/** Serialises a thrown error for the renderer, keeping a string `code` when the error has one. */
export function toIpcError(e: unknown): IpcError {
  const message = e instanceof Error ? e.message : String(e)
  const code = e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : undefined
  return code ? { __ipcError: true, message, code } : { __ipcError: true, message }
}

/** Registers every channel; payloads are zod-validated and errors are returned as values. */
export function registerIpc(ctx: AppContext, sender: () => WebContents | undefined, host: IpcHost = DESKTOP_HOST): void {
  const handlers = buildHandlers(ctx, sender, host)
  ctx.exams.onMarkProgress((p) => sender()?.send(EVENTS.examMarkProgress, p))
  for (const channel of Object.keys(CHANNELS) as Channel[]) {
    ipcMain.handle(channel, async (_e, args: unknown) => {
      const parsed = CHANNELS[channel].safeParse(args)
      if (!parsed.success) {
        return { __ipcError: true, message: `Invalid arguments for ${channel}: ${parsed.error.message}` } satisfies IpcError
      }
      try {
        return await (handlers[channel] as (...a: unknown[]) => unknown)(...(parsed.data as unknown[]))
      } catch (e) {
        return toIpcError(e)
      }
    })
  }
}
