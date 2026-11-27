import { writeFile } from 'node:fs/promises'
import { BrowserWindow, dialog, ipcMain, nativeTheme, type WebContents } from 'electron'
import { CHANNELS, EVENTS, type Args, type Channel, type IpcError } from '@shared/ipc'
import { validateCheckSet } from '@shared/checkSet'
import type { AppConfig, DisputedAnswer, McqGeneratedOptions, NotesGenerated } from '@shared/types'
import type { AppContext } from './context'
import { generateMcqOptions } from './services/mcqOptions'
import { generateCardsFromNotes } from './services/notesCards'
import { reworkQuestionTurn } from './services/repair'
import { isWindowTheme, WINDOW_THEME_SETTING, windowBackground } from './windowTheme'

type Handlers = { [C in Channel]: (...args: Args<C>) => unknown }

export function buildHandlers(ctx: AppContext, sender: () => WebContents | undefined) {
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
    'decks:stats': () => ctx.repo.deckStats(new Date().toISOString()),

    'cards:list': (deckId?: string, opts?: { includeArchived?: boolean }) => ctx.repo.listCards(deckId, opts),
    'cards:get': (cardId) => ctx.repo.getCard(cardId) ?? null,
    'cards:create': (deckId, q, a) => ctx.cards.create(deckId, q, a),
    'cards:createMcq': (deckId, q, options) => ctx.cards.createMcq(deckId, q, options),
    'cards:editMcq': (cardId, q, options) => ctx.cards.editMcq(cardId, q, options),
    'mcq:generateOptions': (request): Promise<McqGeneratedOptions> => generateMcqOptions(ctx.llm('generator'), request),
    'cards:regenerate': (cardId) => ctx.cards.regenerate(cardId),
    'cards:editText': (cardId, q, a, keep) => ctx.cards.editText(cardId, q, a, keep),
    'cards:setManual': (cardId, manual) => ctx.cards.setManual(cardId, manual),
    'cards:delete': (cardId) => ctx.repo.deleteCard(cardId),
    'cards:move': (cardIds, deckId) => ctx.cards.move(cardIds, deckId),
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
    'study:submit': (cardId, answer, thinkMs) => ctx.study.submit(cardId, answer, thinkMs),
    'study:easy': (logId) => ctx.study.upgradeEasy(logId),
    'study:manualRate': (cardId, g, thinkMs) => ctx.study.manualRate(cardId, g, thinkMs),
    'study:selfRate': (cardId, markId, g, thinkMs) => ctx.study.selfRate(cardId, markId, g, thinkMs),
    'study:undo': (logId) => ctx.study.undo(logId),
    'study:stats': (deckIds, tz) => ctx.studyStats.stats(deckIds, tz),
    'study:forecast': (deckIds, month, tz, after) => ctx.studyStats.forecast(deckIds, month, tz, after),
    'study:dueNext': (deckIds, tz) => ctx.studyStats.dueNext(deckIds, tz),
    'study:history': (deckIds, tz) => ctx.studyStats.history(deckIds, tz),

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
      const { disputed, card } = ctx.appeals.context(appeal)
      const { card_id: _card, check_set_id: _cs, ...mark } = disputed
      return {
        mark: mark satisfies DisputedAnswer,
        card,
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
      generateCardsFromNotes(ctx.llm('generator'), request, ctx.config.get().mcqDefaultOptions)
  } satisfies Handlers
}

/** Serialises a thrown error for the renderer, keeping a string `code` when the error has one. */
export function toIpcError(e: unknown): IpcError {
  const message = e instanceof Error ? e.message : String(e)
  const code = e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : undefined
  return code ? { __ipcError: true, message, code } : { __ipcError: true, message }
}

/** Registers every channel; payloads are zod-validated and errors are returned as values. */
export function registerIpc(ctx: AppContext, sender: () => WebContents | undefined): void {
  const handlers = buildHandlers(ctx, sender)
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
