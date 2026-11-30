import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { Deck, Grade, LeechOutcome } from '@shared/types'
import { call, type Returns } from '../api'
import type { Nav } from '../App'
import { ErrorNotice, Panel, Prob, useAction, useAsync, VerdictBadge } from '../components/ui'
import { RichText } from '../components/RichText'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { examCountdownFor, localToday } from '../components/ExamPlanner'
import { deckPaths, shortPath } from '@shared/deckTree'
import { ForecastCalendar, ProgressPanel, StudyHistoryPanel } from '../components/StudyStats'
import { SessionProgress } from '../components/SessionProgress'
import { appealOutcome, estimateText, fmtDay, heldBackText, heldBackTotal, limitScopeText, type SessionEntry, type SessionRecord } from '../studyStats'
import { AppealScreen } from './Appeal'
import { SessionSummaryView } from './StudySummary'
import { isHeldEnter, isTypingTarget, Kbd, keyAction, MAC, nothingFocused, useActionRow, useKey } from '../components/keyboard'
import { choiceKey, RESULT_GUARD_MS } from '../keys'
import { requeue, unrequeue, withoutCard, type QueueItem } from '../studyQueue'
import { MOD, shortcutKeys } from '../shortcuts'

const GRADES: [Grade, string][] = [
  [1, 'Again'],
  [2, 'Hard'],
  [3, 'Good'],
  [4, 'Easy']
]

function RateButtons({ onRate, busy }: { onRate: (g: Grade) => void; busy: boolean }) {
  return (
    <div className="row">
      {GRADES.map(([g, l]) => (
        <button key={g} className="btn" disabled={busy} onClick={() => onRate(g)}>
          {l}
          <Kbd>{g}</Kbd>
        </button>
      ))}
    </div>
  )
}

const KeyHelp = () => <span className="small muted key-help">Press 1–4 to rate, or ← → then ↵</span>

type Result = Returns<'study:submit'>

/**
 * A rating recorded in this session, newest last, so it can be undone. `index` is the card's place in the queue,
 * `entries` the number of summary entries before its own, `requeued` whether moving on put a retry of it in the
 * queue. A disputed item (its mark was disputed; `logId` is null when the card had no rating yet) stops undo.
 */
type Undoable = { logId: string | null; cardId: string; index: number; entries: number; requeued: boolean; disputed: boolean }

const UNDO_HINT = shortcutKeys(`${MOD}+Z`, MAC)

/** Taking the current card out of the session: bury it until tomorrow, or suspend it. */
type SetAside = 'bury' | 'suspend'

const tz = () => new Date().getTimezoneOffset()

export function StudyScreen({
  nav,
  calibrated,
  session,
  setSession,
  focusMissed
}: {
  nav: Nav
  calibrated: boolean
  /** The last finished session, kept above this screen so it survives opening a missed card. */
  session: SessionRecord | null
  setSession: (s: SessionRecord | null) => void
  /** Coming back from a missed card the summary opened: the index of its link, to focus (see the study route). */
  focusMissed?: number
}) {
  // The route's focusMissed belongs to the summary shown when this screen opened (coming back from a missed card):
  // only that session's summary gets it, and not after Back to the lobby, so a later session's summary keeps Back.
  const missedReturn = useRef(focusMissed !== undefined && session ? { session, index: focusMissed } : null)
  const { decks, stats } = useDecks()
  const [selected, setSelected] = useState<string[]>([])
  // Empty means all decks; main resolves that to the effectively active ones.
  const deckIds = selected
  // Ratings don't announce card changes, so returning to the lobby bumps this to refetch its figures.
  const [lobbyVersion, setLobbyVersion] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- stats and lobbyVersion are refetch triggers, not inputs
  const statsVersion = useMemo(() => ({}), [stats, lobbyVersion])
  const lobbyStats = useAsync(
    () => (decks ? call('study:stats', deckIds, tz()) : Promise.resolve(undefined)),
    [deckIds.join(','), statsVersion]
  )
  const [queue, setQueue] = useState<QueueItem[] | null>(null)
  const [aheadTo, setAheadTo] = useState<string | null>(null)
  /** The session was started with "Study them anyway": every due card, the daily limits ignored. */
  const [beyondLimits, setBeyondLimits] = useState(false)
  const [i, setI] = useState(0)
  const [answer, setAnswer] = useState('')
  /** Multiple choice: index into the item's displayed `choices`. */
  const [choice, setChoice] = useState<number | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [rated, setRated] = useState(false)
  const [appealId, setAppealId] = useState<string | null>(null)
  const [guardUntil, setGuardUntil] = useState(0)
  const answerRef = useRef<HTMLTextAreaElement>(null)
  const choicesRef = useRef<HTMLDivElement>(null)
  const cardPanelRef = useRef<HTMLDivElement>(null)
  // Answer timing: when the current question was shown, and the thinking time sent at submit.
  const shownAt = useRef(0)
  const thinkMs = useRef(0)

  // Session record: one entry per finished card, plus what happened to the current one.
  const entries = useRef<SessionEntry[]>([])
  const startedAt = useRef(0)
  // `leechSuspended`: the rating suspended the card as a leech, so it isn't retried in this session.
  const cur = useRef<{ grade: Grade | null; disputed: boolean; changed: boolean; leechSuspended?: boolean }>({ grade: null, disputed: false, changed: false })
  // The session's undo stack (see `Undoable`); `undoVersion` re-renders the control when it changes.
  const undoStack = useRef<Undoable[]>([])
  const [, setUndoVersion] = useState(0)
  const bumpUndo = () => setUndoVersion((v) => v + 1)
  // Cards buried or suspended in this session: they left it, and their summary entries outlive an undo.
  const aside = useRef({ buried: 0, suspended: 0, ids: new Set<string>() })
  // Set while an undo, bury or suspend request is in flight, before React re-renders: the session can't move on.
  const locked = useRef(false)
  // Set while a submit, rating or dispute request is in flight, before React re-renders: the card can't be set aside.
  const answering = useRef(false)
  // The current card's rating made it a leech: its lapses now, and whether it was suspended as one (see LeechNotice).
  const [leech, setLeech] = useState<{ lapses: number; suspended: boolean } | null>(null)

  const start = useAction(async (ahead: string | null = null, opts: { ignoreLimits?: boolean } = {}) => {
    const q = opts.ignoreLimits
      ? await call('study:due', deckIds, ahead ?? undefined, tz(), { ignoreLimits: true })
      : await call('study:due', deckIds, ahead ?? undefined, tz())
    setSession(null)
    entries.current = []
    undoStack.current = []
    aside.current = { buried: 0, suspended: 0, ids: new Set() }
    bumpUndo()
    startedAt.current = Date.now()
    setAheadTo(ahead)
    setBeyondLimits(!!opts.ignoreLimits)
    setQueue(q)
    setI(0)
    reset()
  })
  const reset = () => {
    setAnswer('')
    setChoice(null)
    setResult(null)
    setRated(false)
    setLeech(null)
    cur.current = { grade: null, disputed: false, changed: false }
    // An error from the previous card's bury, suspend or undo doesn't belong to the next one.
    setAside.setError(undefined)
    undo.setError(undefined)
  }
  /** Notes a rating's leech crossing for the result's notice (lapses from the rating's new schedule). */
  const noteLeech = (o: LeechOutcome & { state_after?: unknown }) => {
    if (o.becameLeech) setLeech({ lapses: (o.state_after as { lapses?: number } | null)?.lapses ?? 0, suspended: !!o.leechSuspended })
  }
  /** Runs a submit, rating or dispute request with `answering` set, so Bury and Suspend wait for it. */
  const whileAnswering = async <T,>(fn: () => Promise<T>): Promise<T> => {
    answering.current = true
    try {
      return await fn()
    } finally {
      answering.current = false
    }
  }
  const item = queue?.[i]
  const choices = item?.choices
  /** The current card's summary entry, from its result and what happened to it. */
  const currentEntry = (shown: QueueItem): SessionEntry => ({
    cardId: shown.card.id,
    question: shown.variant?.text ?? shown.card.question,
    // Only the marker's verdicts: a multiple-choice answer is checked locally, so it has none.
    auto: result?.kind === 'marked' ? { verdict: result.decision.verdict, subtype: result.decision.subtype } : null,
    grade: cur.current.grade,
    disputed: cur.current.disputed,
    changedByAppeal: cur.current.changed,
    retry: !!shown.retry
  })
  const finish = () =>
    setSession({
      entries: entries.current,
      startedAt: startedAt.current,
      endedAt: Date.now(),
      aheadTo,
      deckIds,
      buried: aside.current.buried,
      suspended: aside.current.suspended
    })
  const next = () => {
    if (locked.current) return
    if (item && queue) {
      entries.current.push(currentEntry(item))
      // A card that ends on Again comes back a few cards later, as a normal review; the total grows by one.
      const q = cur.current.grade === 1 && !cur.current.leechSuspended ? requeue(queue, i) : queue
      if (q !== queue) setQueue(q)
      const top = undoStack.current.at(-1)
      if (top?.index === i && q !== queue) top.requeued = true
      if (i + 1 >= q.length) finish()
    }
    reset()
    setI(i + 1)
  }
  /**
   * End the session now and show its summary. A rated current card counts, as Next would count it; an unrated one
   * (unanswered, or a result still waiting for the learner's rating) gets no rating and stays due. A submit, rating,
   * dispute, undo, bury or suspend still in flight is waited for: End session is unavailable until it settles, so a
   * submitted answer is never lost.
   */
  const endSession = () => {
    if (!queue || !item || locked.current || answering.current) return
    if (rated) entries.current.push(currentEntry(item))
    finish()
    reset()
    setI(queue.length)
  }
  const backToLobby = () => {
    missedReturn.current = null
    setSession(null)
    setQueue(null)
    setLobbyVersion((v) => v + 1)
  }

  const submit = useAction(async () => {
    if (locked.current) return
    thinkMs.current = Math.max(0, Math.round(performance.now() - shownAt.current))
    // A multiple-choice answer is sent as the chosen option itself, not its displayed position.
    const sent = choices ? choices[choice!] : answer
    const r = await whileAnswering(() => call('study:submit', item!.card.id, sent, thinkMs.current, item!.variant?.id ?? null))
    setGuardUntil(performance.now() + RESULT_GUARD_MS)
    setResult(r)
    setRated((r.kind === 'marked' && !!r.log) || r.kind === 'choice')
    if ((r.kind === 'marked' || r.kind === 'choice') && r.log) {
      cur.current.grade = r.log.rating
      cur.current.leechSuspended = !!r.leechSuspended
      noteLeech({ ...r, state_after: r.log.state_after })
      recordRating(r.log.id)
    }
  })
  /** The current card's item on the undo stack, if it has one. */
  const currentUndoable = () => {
    const top = undoStack.current.at(-1)
    return top && top.index === i && top.entries === entries.current.length ? top : undefined
  }
  /** A rating for the current card: a replacement (the Easy upgrade) takes the place of the card's earlier one. */
  const recordRating = (logId: string) => {
    const own = currentUndoable()
    if (own) own.logId = logId
    else undoStack.current.push({ logId, cardId: item!.card.id, index: i, entries: entries.current.length, requeued: false, disputed: false })
    bumpUndo()
  }
  const rate = useAction(async (fn: () => Promise<{ id: string; rating: Grade; state_after?: unknown } & LeechOutcome>) => {
    if (locked.current) return
    const log = await whileAnswering(fn)
    cur.current.grade = log.rating
    cur.current.leechSuspended = !!log.leechSuspended
    noteLeech(log)
    recordRating(log.id)
    setRated(true)
  })
  const dispute = useAction(async (markId: string) => {
    if (locked.current) return
    const a = await whileAnswering(() => call('appeals:open', markId))
    cur.current.disputed = true
    // An appeal decides this mark's rating, so undo stops at this card.
    const own = currentUndoable()
    if (own) own.disputed = true
    else undoStack.current.push({ logId: null, cardId: item!.card.id, index: i, entries: entries.current.length, requeued: false, disputed: true })
    bumpUndo()
    setAppealId(a.id)
  })

  const undoTop = undoStack.current.at(-1)
  const canUndo = !!queue && !!undoTop?.logId && !undoTop.disputed
  /**
   * Undo the session's newest rating, then show that card unanswered again: on its result, back to the question;
   * a card already left (or the summary), back to its place, dropping its summary entry and any retry it caused.
   */
  const undo = useAction(async () => {
    const top = undoStack.current.at(-1)
    if (!queue || !top?.logId || top.disputed || locked.current) return
    locked.current = true
    try {
      await call('study:undo', top.logId)
    } finally {
      locked.current = false
    }
    undoStack.current.pop()
    bumpUndo()
    if (top.index !== i || !item) {
      // A card set aside is not shown again, so its entries stay.
      entries.current = [
        ...entries.current.slice(0, top.entries),
        ...entries.current.slice(top.entries).filter((e) => aside.current.ids.has(e.cardId))
      ]
      if (top.requeued) setQueue(unrequeue(queue, top.index))
      setI(top.index)
      setSession(null)
    }
    reset()
    shownAt.current = performance.now()
  })
  /**
   * Bury or suspend the current card, then take every presentation of it out of the session: its retries go and
   * the total shrinks. A rated presentation keeps its summary entry; the card's ratings leave the undo stack.
   */
  const setAside = useAction(async (how: SetAside) => {
    if (!queue || !item || locked.current || answering.current) return
    const id = item.card.id
    locked.current = true
    try {
      if (how === 'bury') await call('cards:bury', [id], tz())
      // A card the rating suspended as a leech is already suspended: suspending it again would replace the leech reason
      // (which an undo or appeal can lift) with the learner's, so it only leaves the session.
      else if (!cur.current.leechSuspended) await call('cards:suspend', [id], true)
    } finally {
      locked.current = false
    }
    if (rated) entries.current.push(currentEntry(item))
    aside.current.ids.add(id)
    if (how === 'bury') aside.current.buried++
    else aside.current.suspended++
    const { queue: q, shift } = withoutCard(queue, id)
    undoStack.current = undoStack.current.filter((u) => u.cardId !== id).map((u) => ({ ...u, index: shift(u.index) }))
    bumpUndo()
    const at = shift(i)
    setQueue(q)
    if (at >= q.length) finish()
    reset()
    setI(at)
  })
  const undoBusy = undo.busy || submit.busy || rate.busy || dispute.busy || setAside.busy
  /** An undo, bury or suspend request is in flight: the session waits for it. */
  const sessionLocked = undo.busy || setAside.busy
  const runUndo = () => {
    if (canUndo && !undoBusy && !locked.current) undo.run()
  }
  const runSetAside = (how: SetAside) => {
    if (!undoBusy && !locked.current && !answering.current) setAside.run(how)
  }
  const runEndSession = () => {
    if (!undoBusy) endSession()
  }
  // Esc ends the session, unless something inside handled it first (a dialog, a list) or the answer box holds typed
  // text, which Esc would otherwise throw away (End session still can).
  useKey(!!queue && !!item && !appealId, (e) => {
    if (keyAction(e) !== 'escape') return
    const at = document.activeElement
    if (isTypingTarget(at) && (at as HTMLInputElement | HTMLTextAreaElement).value?.trim()) return
    e.preventDefault()
    runEndSession()
  })
  // Ctrl/⌘+Z undoes a rating, except in a text field, where it undoes typing. With nothing to undo the key is
  // left alone.
  useKey(!!queue && !appealId, (e) => {
    if (keyAction(e) !== 'undo' || isTypingTarget(document.activeElement)) return
    if (!canUndo || undoBusy || locked.current) return
    e.preventDefault()
    runUndo()
  })
  // Small in the session tools row, full size beside the summary's Back: one button size per row.
  const undoControl = (small: boolean) => queue && (
    <UndoControl
      small={small}
      canUndo={canUndo}
      busy={undoBusy}
      stopped={!!undoTop?.disputed}
      error={undo.error}
      onUndo={runUndo}
    />
  )
  // A card suspended as a leech by its rating offers no Suspend: it is suspended already (the notice says so).
  const setAsideButtons = (small: boolean) => (
    <SetAsideButtons small={small} busy={undoBusy} onSetAside={runSetAside} noSuspend={!!leech?.suspended} />
  )
  /**
   * The leech notice's action: end the session at this card (counted in the summary; the cards left stay due) and open
   * its page, with the repair chat open (multiple choice: its Options tab). Back from the page shows the summary.
   */
  const fixLeech = () => {
    if (!item || locked.current || answering.current) return
    entries.current.push(currentEntry(item))
    finish()
    const back = { name: 'study' } as const
    nav(item.card.kind === 'mcq' ? { name: 'card', id: item.card.id, tab: 'options', back } : { name: 'card', id: item.card.id, back, repair: true })
  }
  const leechNotice = leech && <LeechNotice lapses={leech.lapses} suspended={leech.suspended} />
  const leechButton = leech && (
    <button className="btn" onClick={fixLeech} title="Ends this session and opens the card">
      {item?.card.kind === 'mcq' ? 'Edit card' : 'Fix with assistant'}
    </button>
  )
  const nextButton = <NextButton onClick={next} busy={sessionLocked} />
  /**
   * After a confirmed appeal: the card isn't retried while suspended as a leech, and the notice follows the outcome
   * (shown when the correction made the card a leech, gone when it took the lapses back below the earlier crossing).
   */
  const afterLeechAppeal = async (cardId: string, outcome: LeechOutcome) => {
    const card = await call('cards:get', cardId)
    if (!card) return
    cur.current.leechSuspended = card.suspended === 'leech'
    if (outcome.becameLeech) setLeech({ lapses: card.lapses, suspended: card.suspended === 'leech' })
    else setLeech((l) => (l && card.lapses < l.lapses ? null : l && { ...l, suspended: card.suspended === 'leech' }))
  }
  /** After an appeal closes, the card's live log entry for the mark holds the final rating. */
  const afterAppeal = async (cardId: string, markId: string) => {
    const o = appealOutcome(cur.current.grade, await call('history:log', cardId), markId)
    cur.current.grade = o.grade
    if (o.changed) cur.current.changed = true
  }

  // Ratings from the number keys, wherever rating buttons are shown.
  const rateKey: ((g: Grade) => void) | undefined =
    !item || !result || rated || rate.busy
      ? undefined
      : result.kind === 'manual'
        ? (g) => rate.run(() => call('study:manualRate', item.card.id, g, thinkMs.current))
        : result.kind === 'choice'
          ? undefined
          : result.kind === 'marker_error'
          ? (g) => rate.run(() => call('study:selfRate', item.card.id, null, g, thinkMs.current))
          : result.decision.verdict === 'unsure'
            ? (g) => rate.run(() => call('study:selfRate', item.card.id, result.mark.id, g, thinkMs.current))
            : undefined
  const rowRef = useActionRow({
    active: !!item && !!result && !appealId,
    guardUntil,
    onRate: rateKey,
    focusKey: `${i}:${result?.kind}:${rated}:${submit.busy}`
  })

  // The clock starts when a card's question is shown.
  useEffect(() => {
    shownAt.current = performance.now()
  }, [queue, i])

  // A fresh answer box (or the option list) for every card.
  useEffect(() => {
    if (item && !result && !appealId) (choices ? choicesRef.current : answerRef.current)?.focus()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- choices is derived from item, already a dependency
  }, [i, item, result, appealId])

  // Multiple choice, before submitting: number keys choose an option and Enter submits the choice.
  // Once the result shows, the action row takes over and number keys rate again.
  useKey(!!choices && !result && !appealId, (e) => {
    const inCard = nothingFocused() || !!cardPanelRef.current?.contains(document.activeElement)
    if (!inCard) return
    const k = choiceKey(e, choices!.length)
    if (k !== null) {
      e.preventDefault()
      setChoice(k)
      return
    }
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (choice !== null && !submit.busy) submit.run()
  })

  const showSummary = !!session && (!queue || !item)

  // Enter starts a session from the deck screen, and leaves the finished screen.
  useKey(!queue || (!!queue && !item), (e) => {
    if (keyAction(e) !== 'enter' || !nothingFocused()) return
    e.preventDefault()
    if (showSummary || queue) backToLobby()
    else start.run()
  })

  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (answer.trim() && !submit.busy && !result) submit.run()
  }

  if (appealId) {
    return (
      <AppealScreen
        appealId={appealId}
        onClose={async (outcome?: LeechOutcome) => {
          // Settle the final rating before the result (and its Next button) comes back,
          // so a quick Enter can't record the pre-appeal grade.
          if (item && result?.kind === 'marked') await afterAppeal(item.card.id, result.mark.id).catch(() => {})
          // A confirmed appeal may have made the card a leech, suspended it as one, or lifted that: read the card.
          if (item && outcome) await afterLeechAppeal(item.card.id, outcome).catch(() => {})
          setAppealId(null)
          // An appeal on an unsure mark applies the rating itself.
          setRated(true)
        }}
      />
    )
  }

  if (showSummary) return (
      <SessionSummaryView
        session={session!}
        nav={nav}
        onBack={backToLobby}
        actions={undoControl(false)}
        focusMissed={missedReturn.current?.session === session ? missedReturn.current.index : undefined}
      />
    )

  if (!queue) {
    const st = lobbyStats.data
    const held = st?.heldBack ? heldBackTotal(st.heldBack) : 0
    return (
      <div>
        <h1>Study</h1>
        {!calibrated && (
          <div className="notice warn">
            The marker isn&apos;t calibrated yet, so answers can&apos;t be auto-marked.{' '}
            <button className="btn small" onClick={() => nav({ name: 'calibration' })}>
              Calibrate
            </button>
          </div>
        )}
        <Panel title="Decks">
          <div className="row">
            <DeckPicker mode="multi" value={selected} onChange={setSelected} showDue />
            {st && (
              <span className="muted small" data-testid="lobby-counts">
                {st.toStudy} to study today · {st.due} due
                {st.toStudy > 0 && (
                  <>
                    {' · '}
                    <span title={`Time for the ${st.toStudy} card${st.toStudy === 1 ? '' : 's'} to study today`}>{estimateText(st.toStudy, st.perCard)}</span>
                    {st.perCard.estimated && (
                      <span title="Based on 45 seconds per card until 20 answers have been timed"> (estimate)</span>
                    )}
                  </>
                )}
              </span>
            )}
          </div>
          {decks && <ExamCountdown selected={deckIds} decks={decks} />}
          {st && held > 0 && decks && <HeldBackNote heldBack={st.heldBack} selected={deckIds} decks={decks} />}
          <p className="small muted">Leave it on “All decks” to study every deck.</p>
          <ErrorNotice error={start.error} />
          <div className="row">
            <button className="btn primary" autoFocus onClick={() => start.run()}>
              Start session<Kbd>↵</Kbd>
            </button>
            {st && held > 0 && (
              <button
                className="btn"
                onClick={() => start.run(null, { ignoreLimits: true })}
                title={`Start a session with all ${st.due} due cards, beyond today's daily limits`}
              >
                Study them anyway
              </button>
            )}
          </div>
        </Panel>
        <ErrorNotice error={lobbyStats.error} />
        {st && <ProgressPanel stats={st} />}
        {decks && <ForecastCalendar deckIds={deckIds} decks={decks} version={statsVersion} onStudyAhead={(d) => start.run(d)} />}
        {decks && <StudyHistoryPanel deckIds={deckIds} decks={decks} version={statsVersion} />}
      </div>
    )
  }

  if (!item) {
    return (
      <div>
        <h1>Study</h1>
        <Panel>
          <p>{aheadTo ? `Nothing is due by the end of ${fmtDay(aheadTo)}.` : 'Nothing is due.'}</p>
          <button className="btn" autoFocus onClick={backToLobby}>
            Back<Kbd>↵</Kbd>
          </button>
        </Panel>
      </div>
    )
  }


  return (
    <div>
      <h1 style={{ margin: 0 }}>
        Study
        {aheadTo && <span className="badge info" style={{ marginLeft: 10, verticalAlign: 'middle' }}>Studying ahead to {fmtDay(aheadTo)}</span>}
        {beyondLimits && (
          <span className="badge info" style={{ marginLeft: 10, verticalAlign: 'middle' }} title="Every due card, today's daily limits ignored">
            Beyond daily limits
          </span>
        )}
      </h1>
      {/* A card is finished once its outcome is recorded (rated), so the last card fills the bar before the summary. */}
      <SessionProgress done={i + (rated ? 1 : 0)} current={i + 1} total={queue.length} />
      {/* Session-level actions, outside the result's action row (its arrow keys and default focus). */}
      <div className="row study-session-tools">
        {undoControl(true)}
        {!result && setAsideButtons(true)}
        <button className="btn small" aria-disabled={undoBusy || undefined} title="Shows the summary of what you have rated so far" onClick={runEndSession}>
          End session<Kbd>Esc</Kbd>
        </button>
        {!!setAside.error && (
          <div role="alert">
            <ErrorNotice error={setAside.error} />
          </div>
        )}
      </div>
      <div className="panel" ref={cardPanelRef}>
        {(!!item.retry || !!item.variant) && (
          <div className="row" style={{ marginBottom: 6 }}>
            {!!item.retry && (
              <span className="badge warn" title="You missed this card earlier in this session">
                Retry
              </span>
            )}
            {/* The question below is one of the card's reworded questions (question-variants spec). */}
            {!!item.variant && (
              <span className="badge info reworded-badge" title="A reworded version of this card's question, asking for the same answer">
                Reworded
              </span>
            )}
          </div>
        )}
        <RichText className="question" text={item.variant?.text ?? item.card.question} />
        {choices ? (
          <div className="mcq-choices" ref={choicesRef} tabIndex={-1} role="radiogroup" aria-label="Options">
            {choices.map((text, k) => {
              const outcome =
                result?.kind === 'choice'
                  ? text === result.correct
                    ? ' correct'
                    : text === result.chosen
                      ? ' wrong'
                      : ''
                  : ''
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={choice === k}
                  className={`btn mcq-choice${choice === k ? ' chosen' : ''}${outcome}`}
                  disabled={!!result || submit.busy}
                  onClick={() => setChoice(k)}
                >
                  <Kbd>{k + 1}</Kbd>
                  <RichText inline text={text} />
                </button>
              )
            })}
          </div>
        ) : (
          <textarea
            ref={answerRef}
            style={{ width: '100%', minHeight: 110 }}
            value={answer}
            disabled={!!result}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={onAnswerKey}
            placeholder="Answer from memory… (Shift+↵ for a new line)"
            autoFocus
          />
        )}
        {!result && (
          <div className="row" style={{ marginTop: 8 }}>
            <button
              className="btn primary"
              disabled={submit.busy || (choices ? choice === null : !answer.trim())}
              onClick={() => submit.run()}
            >
              {submit.busy ? 'Marking…' : 'Submit'}
              {!submit.busy && <Kbd>↵</Kbd>}
            </button>
            {choices && <span className="small muted">Press 1–{choices.length} to choose, then ↵</span>}
            {!choices && item.card.manual_marking && <span className="small muted">Self-marked: you&apos;ll rate yourself.</span>}
          </div>
        )}
        <ErrorNotice error={submit.error} />
      </div>

      {result?.kind === 'choice' && (
        <Panel title={<VerdictBadge verdict={result.verdict} />}>
          {/* Correct needs no line of its own: the badge says it. */}
          {result.verdict !== 'correct' && (
            <p>
              The correct option is “<RichText inline text={result.correct} />”.
            </p>
          )}
          <ErrorNotice error={rate.error} />
          {leechNotice}
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {result.verdict === 'correct' && (
              <button className="btn" disabled={rate.busy} onClick={() => rate.run(() => call('study:easy', result.log.id)).then(next)}>
                That was easy
              </button>
            )}
            {leechButton}
            {nextButton}
            {setAsideButtons(false)}
          </div>
        </Panel>
      )}

      {result?.kind === 'manual' && (
        <Panel title="Compare with your card">
          <RichText className="answer-text" text={result.answerKey} />
          {leechNotice}
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {!rated ? (
              <>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:manualRate', item.card.id, g, thinkMs.current))} />
                <KeyHelp />
              </>
            ) : (
              <>
                {leechButton}
                {nextButton}
              </>
            )}
            {setAsideButtons(false)}
          </div>
        </Panel>
      )}

      {result?.kind === 'marker_error' && (
        <Panel title="The marker could not mark this answer">
          <div className="notice bad">{result.message}</div>
          <p className="small muted">No verdict was recorded. Retry, or rate yourself against your card:</p>
          <RichText className="answer-text" text={item.card.answer} />
          {leechNotice}
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {!rated ? (
              <>
                <button className="btn" disabled={submit.busy} onClick={() => submit.run()}>
                  Retry
                </button>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:selfRate', item.card.id, null, g, thinkMs.current))} />
                <KeyHelp />
              </>
            ) : (
              <>
                {leechButton}
                {nextButton}
              </>
            )}
            {setAsideButtons(false)}
          </div>
        </Panel>
      )}

      {result?.kind === 'marked' && (
        <Panel title={<VerdictBadge verdict={result.decision.verdict} subtype={result.decision.subtype} />}>
          {result.decision.subtype === 'misconception' && <p>{result.decision.reason}</p>}
          {result.decision.subtype === 'incomplete' && (
            <>
              <p>On the right track, but missing:</p>
              <ul>
                {result.decision.missing.map((g, k) => (
                  <li key={k}>{g.join(' or ')}</li>
                ))}
              </ul>
            </>
          )}
          {result.decision.verdict === 'wrong' && result.decision.subtype !== 'misconception' && result.decision.subtype !== 'incomplete' && (
            <p>{result.decision.reason}</p>
          )}
          {result.decision.verdict === 'unsure' && (
            <>
              <p>The marker wasn&apos;t sure ({result.decision.reason}). No rating has been applied.</p>
              <table>
                <tbody>
                  {Object.entries(result.mark.results)
                    .filter(([, r]) => r.band === 'unsure' || result.decision.subtype === 'marker_instruction')
                    .map(([id, r]) => (
                      <tr key={id}>
                        <td className="mono">{id}</td>
                        <td>
                          <Prob r={r} />
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </>
          )}
          <details style={{ margin: '8px 0' }}>
            <summary className="small muted">Your card&apos;s answer</summary>
            <RichText className="answer-text" text={result.answerKey} />
          </details>
          <ErrorNotice error={rate.error || dispute.error} />
          {leechNotice}
          <div className="row action-row" ref={rowRef} tabIndex={-1}>
            {result.decision.verdict === 'unsure' && !rated && (
              <>
                <span className="small muted">Rate yourself:</span>
                <RateButtons busy={rate.busy} onRate={(g) => rate.run(() => call('study:selfRate', item.card.id, result.mark.id, g, thinkMs.current))} />
                <span className="small muted">or</span>
                <button className="btn" onClick={() => dispute.run(result.mark.id)}>
                  Ask the appeal agent
                </button>
                <KeyHelp />
              </>
            )}
            {result.decision.verdict === 'correct' && result.log && rated && (
              <button className="btn" disabled={rate.busy} onClick={() => rate.run(() => call('study:easy', result.log!.id)).then(next)}>
                That was easy
              </button>
            )}
            {result.decision.verdict !== 'unsure' && (
              <button className="btn" onClick={() => dispute.run(result.mark.id)}>
                Dispute
              </button>
            )}
            {rated && leechButton}
            {rated && nextButton}
            {setAsideButtons(false)}
          </div>
        </Panel>
      )}
    </div>
  )
}

/**
 * "Exam in N days" for the selected decks with an exam date (none for All decks), worked out from the local day;
 * with several, each is named by its short path. Advice only: no plan is asked for.
 */
function ExamCountdown({ selected, decks }: { selected: string[]; decks: Deck[] }) {
  const today = localToday()
  const paths = deckPaths(decks)
  const dated = selected.flatMap((id) => {
    const d = decks.find((x) => x.id === id)
    // Named by short path, so same-named subdecks of different parents stay apart.
    return d?.exam_date ? [{ name: shortPath(paths.get(d.id) ?? d.name), text: examCountdownFor(d.exam_date, today) }] : []
  })
  if (!dated.length) return null
  const text = dated.length === 1 ? dated[0].text : dated.map((d) => `${d.name}: ${d.text.replace(/^Exam/, 'exam')}`).join(' · ')
  return (
    <p className="small" data-testid="exam-countdown">
      {text}
    </p>
  )
}

/**
 * How many due cards today's daily limits hold back, and which limit applies. The Settings defaults (for a deck
 * without its own limit) are read only when this is shown; without them the figures are left out.
 */
function HeldBackNote({ heldBack, selected, decks }: { heldBack: { new: number; review: number }; selected: string[]; decks: Deck[] }) {
  const config = useAsync(() => call('config:get'), [])
  const deck = selected.length === 1 ? decks.find((d) => d.id === selected[0]) : undefined
  const defaults = config.data?.limits
  const limits =
    deck && defaults
      ? { newPerDay: deck.new_per_day ?? defaults.newPerDay, reviewsPerDay: deck.reviews_per_day ?? defaults.reviewsPerDay }
      : undefined
  return (
    <p className="small" data-testid="held-back">
      {heldBackText(heldBack)} held back by daily limits. <span className="muted">{limitScopeText(selected, decks, limits)}</span>
    </p>
  )
}

function UndoControl({
  small,
  canUndo,
  busy,
  stopped,
  error,
  onUndo
}: {
  /** In a toolbar row (`.btn.small`), or a row of main-flow buttons (`.btn`). */
  small: boolean
  canUndo: boolean
  busy: boolean
  /** The newest answer was disputed: undo stops there. */
  stopped: boolean
  error: unknown
  onUndo: () => void
}) {
  const reasonId = useId()
  return (
    <>
      <button
        className={`btn${small ? ' small' : ''}`}
        disabled={!canUndo}
        aria-disabled={busy || undefined}
        aria-describedby={stopped ? reasonId : undefined}
        onClick={onUndo}
      >
        Undo last answer<Kbd>{UNDO_HINT}</Kbd>
      </button>
      {stopped && (
        <span className="small muted" id={reasonId}>
          Undo stops at a disputed answer.
        </span>
      )}
      {!!error && (
        <div role="alert">
          <ErrorNotice error={error} />
        </div>
      )}
    </>
  )
}

/**
 * Bury (until tomorrow) and Suspend for the current card. While another request runs they are marked
 * unavailable but stay focusable, and a press does nothing.
 */
function SetAsideButtons({
  small,
  busy,
  onSetAside,
  noSuspend
}: {
  small: boolean
  busy: boolean
  onSetAside: (how: SetAside) => void
  /** Leave Suspend out (the card is suspended already). */
  noSuspend?: boolean
}) {
  const cls = `btn${small ? ' small' : ''}`
  return (
    <span className="row study-set-aside">
      <button className={cls} aria-disabled={busy || undefined} title="Hide this card until tomorrow" onClick={() => onSetAside('bury')}>
        Bury
      </button>
      {!noSuspend && (
        <button className={cls} aria-disabled={busy || undefined} title="Hide this card until you unsuspend it" onClick={() => onSetAside('suspend')}>
          Suspend
        </button>
      )}
    </span>
  )
}

/** The rating made this card a leech: say so, and whether it was suspended automatically. */
function LeechNotice({ lapses, suspended }: { lapses: number; suspended: boolean }) {
  return (
    <div className="notice warn leech-notice" role="status">
      This card has now lapsed {lapses} times — it may be badly worded.
      {suspended && ' Suspended automatically as a leech: it stays out of study until you unsuspend it.'}
      <span className="small muted" style={{ display: 'block', marginTop: 4 }}>
        Fixing it now ends this session; the cards left stay due.
      </span>
    </div>
  )
}

function NextButton({ onClick, busy }: { onClick: () => void; busy: boolean }) {
  return (
    <button className="btn primary" data-default aria-disabled={busy || undefined} onClick={onClick}>
      Next<Kbd>↵</Kbd>
    </button>
  )
}
