import { useEffect, useMemo, useRef, useState } from 'react'
import { deriveNoteCards } from '@shared/cardNotes'
import type { CheckSet } from '@shared/checkSet'
import { deckPaths, shortPath } from '@shared/deckTree'
import { DEFAULT_LEECH, isLeech } from '@shared/leech'
import { readTagText, tagKey } from '@shared/tags'
import type { CardStatus, CheckSetRow, NoteDetail, NoteEditResult, QuestionReworkContext, RegressionResult } from '@shared/types'
import { call, type Returns } from '../api'
import type { Nav, Route } from '../App'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { isHeldEnter, keyAction, landOn, nothingFocused, useInlinePanel } from '../components/keyboard'
import { ClozeText } from '../components/ClozeText'
import { Dialog } from '../components/Dialog'
import { McqHint, McqOptionsEditor, type McqOptionsEditorHandle } from '../components/McqOptionsEditor'
import { Segmented } from '../components/Segmented'
import { SuspensionBadge } from '../components/SuspensionBadge'
import { ConfirmPanel, ErrorNotice, fmtDate, Panel, Prob, StatusBadge, useAction, useAsync, VerdictBadge } from '../components/ui'
import { draftChanged, draftErrors, draftFromMcq, newDraft, toInputs } from '../mcqDraft'
import { flagged, isBuried } from '../libraryFilter'
import { reworkPane, type ReworkPaneEvent } from '../reworkPane'
import { clozeSummary } from '../clozeDraft'
import { useGapShortcut } from '../useGapShortcut'
import { QuestionReworkChat, RepairChat } from './Repair'

const SCHEDULE_CHOICES = [
  { value: 'keep', label: 'Keep schedule' },
  { value: 'reset', label: 'Reset schedule' }
] as const
/** A reverse card's edit resets (or keeps) both cards' schedules. */
const REVERSE_SCHEDULE_CHOICES = [
  { value: 'keep', label: 'Keep both schedules' },
  { value: 'reset', label: 'Reset both schedules' }
] as const

const TABS = ['checks', 'run', 'bank', 'edit', 'history', 'appeals'] as const
/** Multiple-choice cards have no generated checks, so no checks, run or bank tabs. */
const MCQ_TABS = ['options', 'history', 'appeals'] as const
type Tab = (typeof TABS)[number] | (typeof MCQ_TABS)[number]
const TAB_LABEL: Record<Tab, string> = {
  options: 'Options',
  checks: 'Checks',
  run: 'Run checks',
  bank: 'Regression bank',
  edit: 'Edit card',
  history: 'Mark history',
  appeals: 'Appeals'
}

/**
 * Coming back from an appeal a tab opened: the row (mark or appeal id) whose button gets focus, taken once. The card
 * page holds it from its route's `focusRow` and hands it only to the tab the route named.
 */
type ReturnRow = React.MutableRefObject<string | undefined>

/** Once `ready` (the tab's rows are shown), focus the returned-to row's button, if nothing in particular has focus. */
function useReturnFocus(row: ReturnRow | undefined, ready: boolean) {
  useEffect(() => {
    const id = row?.current
    if (!ready || !row || id === undefined) return
    row.current = undefined
    if (!nothingFocused()) return
    ;[...document.querySelectorAll<HTMLElement>('[data-return-focus]')].find((el) => el.dataset.returnFocus === id)?.focus()
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** The tab ← / → (wrapping), Home and End select from `i` among `n` tabs, or -1 for any other key. */
export function tabKeyIndex(key: string, i: number, n: number): number {
  if (key === 'ArrowRight') return (i + 1) % n
  if (key === 'ArrowLeft') return (i - 1 + n) % n
  if (key === 'Home') return 0
  if (key === 'End') return n - 1
  return -1
}

/**
 * The Move panel's deck list (DeckPicker) takes Esc for itself, closing only the list (focus on its deck button).
 * A capture-phase key handler for the panel: Esc in the list closes the whole panel instead.
 */
const listEscapeCloses = (close: () => void) => (e: React.KeyboardEvent<HTMLElement>) => {
  if (e.key !== 'Escape' || e.nativeEvent.isComposing || e.keyCode === 229) return
  if ((e.target as Element).closest('.picker-pop')) close()
}

export function CardDetail({
  id,
  initialTab,
  back,
  focusRow,
  openRepair,
  nav,
  cardsVersion,
  leechThreshold = DEFAULT_LEECH.threshold
}: {
  id: string
  initialTab?: string
  /** Where the back button goes; the Library when not given. */
  back?: Route
  /** Coming back from an appeal: the row on the `initialTab` whose button gets focus (see the card route). */
  focusRow?: string
  /** Open the repair chat once the card has loaded (coming from Study's leech notice). */
  openRepair?: boolean
  nav: Nav
  cardsVersion: number
  /** The saved leech threshold: a leech card shows the leech notice. */
  leechThreshold?: number
}) {
  const card = useAsync(() => call('cards:get', id), [id, cardsVersion])
  // The card's note (siblings, their tags and the fields), when it has one: Related cards, the tags' cards, the cloze
  // passage and the note edit forms.
  const noteId = card.data?.note?.id ?? null
  const noteQuery = useAsync(() => (noteId ? call('cards:getNote', noteId) : Promise.resolve(null)), [noteId, cardsVersion])
  const note = noteId && noteQuery.data?.id === noteId ? noteQuery.data : null
  // The related cards and their tags (from the note), to say when saving this card's tags would change theirs.
  const siblings = note ? note.cards.filter((s) => s.id !== id) : []
  const siblingIds = siblings.map((s) => s.id)
  // After Add reverse card: the new card, whose related card link takes focus once it is shown.
  const focusRelated = useRef<string | null>(null)
  // Opened from a related card link (which this page's links replace): focus lands on the new card's heading.
  const landOnOpen = useRef<string | null>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const versions = useAsync(() => call('checks:versions', id), [id, cardsVersion])
  const [tab, setTab] = useState<Tab>((initialTab as Tab) ?? 'checks')
  const [draft, setDraft] = useState<CheckSet | null>(null)
  const [repairing, setRepairing] = useState(false)
  // Multiple-choice cards: the question rework chat for an unclear-question decline, and where its answer goes.
  type Rework = { context: QuestionReworkContext; apply: (question: string) => void }
  const [rework, setRework] = useState<Rework | null>(null)
  const pane = (e: ReworkPaneEvent<Rework>) => setRework((r) => reworkPane(r, e))
  // At most one of the move, duplicate and delete panels is open.
  const [panel, setPanel] = useState<'none' | 'move' | 'duplicate' | 'delete'>('none')
  const [dupTarget, setDupTarget] = useState<string | null>(null)
  // The button that opened the panel, noted on its click and handed to the panel's focus handling as its trigger.
  const panelTrigger = useRef<HTMLElement | null>(null)
  const closePanel = () => setPanel('none')
  const moveRef = useInlinePanel(panel === 'move', closePanel, { trigger: panelTrigger.current })
  const dupRef = useInlinePanel<HTMLFormElement>(panel === 'duplicate', closePanel, { trigger: panelTrigger.current })
  const delRef = useInlinePanel(panel === 'delete', closePanel, { trigger: panelTrigger.current })
  // Coming back from an appeal: the row to focus on the tab the route named, once. Another card opened on this
  // screen (a new copy) brings its own route's, and its own route's `openRepair`.
  const returnRow = useRef(focusRow)
  const returnFor = useRef(id)
  // The button that opened a repair chat, for focus to return to.
  const chatOpener = useRef<HTMLElement | null>(null)
  // The leech notice's Fix with assistant, the opener of a chat the route opened (see `openRepair`).
  const leechFix = useRef<HTMLButtonElement>(null)
  const pendingRepair = useRef(!!openRepair)
  const paneRef = useRef<HTMLElement>(null)
  const tabRefs = useRef(new Map<Tab, HTMLButtonElement>())
  const { decks } = useDecks()
  const paths = useMemo(() => deckPaths(decks ?? []), [decks])
  const active = versions.data?.find((v) => v.id === card.data?.active_check_set_id)

  useEffect(() => setDraft(null), [active?.id])
  // Opening another card (e.g. a new copy) reuses this screen, so start it fresh.
  useEffect(() => {
    setPanel('none')
    setRepairing(false)
    setRework(null)
    setAnnounce('')
    if (returnFor.current !== id) {
      returnFor.current = id
      returnRow.current = focusRow
      pendingRepair.current = !!openRepair
    }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  // Opened from Study's leech notice: once the card is shown, open its repair chat (free text only), as if the leech
  // notice's button had been pressed, so Esc in the chat returns focus there.
  useEffect(() => {
    if (!pendingRepair.current || !card.data) return
    pendingRepair.current = false
    if (card.data.kind === 'mcq') return
    chatOpener.current = leechFix.current
    setRepairing(true)
  }, [card.data])
  // A reload remounts the options editor (keyed on updated_at), so a chat still open would hand its
  // question to a draft that no longer exists: close it.
  useEffect(() => pane({ type: 'cardReload' }), [card.data?.updated_at]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleManual = useAction(async (on: boolean) => {
    await call('cards:setManual', id, on)
    card.reload()
  })
  const regenerate = useAction(async () => {
    await call('cards:regenerate', id)
    card.reload()
  })
  const del = useAction(async () => {
    await call('cards:delete', id)
    nav({ name: 'library' })
  })
  const move = useAction(async (deckId: string) => {
    await call('cards:move', [id], deckId)
    setPanel('none')
    card.reload()
  })
  // Suspend and bury are direct toggles: their buttons stay enabled (a press while busy is ignored), so focus stays
  // on the pressed button as its label changes, and `announce` says what happened.
  const [announce, setAnnounce] = useState('')
  const suspend = useAction(async (on: boolean) => {
    await call('cards:suspend', [id], on)
    card.reload()
    setAnnounce(on ? 'Card suspended' : 'Card unsuspended')
  })
  const bury = useAction(async (on: boolean) => {
    if (on) await call('cards:bury', [id], new Date().getTimezoneOffset())
    else await call('cards:unbury', [id])
    card.reload()
    setAnnounce(on ? 'Card buried until tomorrow' : 'Card unburied')
  })
  useEffect(() => {
    if (!landOnOpen.current || card.data?.id !== landOnOpen.current) return
    landOnOpen.current = null
    if (headingRef.current && (nothingFocused() || !document.activeElement?.isConnected)) landOn(headingRef.current)
  }, [card.data, note])
  const addReverse = useAction(async () => {
    const [, reverse] = await call('cards:addReverse', id)
    focusRelated.current = reverse.id
    card.reload()
    setAnnounce('Reverse card added')
  })
  // Add reverse card goes once the card is in a note, so focus moves to the new card's link when it appears.
  useEffect(() => {
    const want = focusRelated.current
    if (!want || !note) return
    const link = [...document.querySelectorAll<HTMLElement>('[data-related-card]')].find((el) => el.dataset.relatedCard === want)
    if (!link) return
    focusRelated.current = null
    link.focus()
  }, [note])
  const duplicate = useAction(async (deckId: string) => {
    const copy = await call('cards:duplicate', id, deckId)
    nav({ name: 'card', id: copy.id, back })
  })
  const openPanel = (p: typeof panel) => {
    move.setError(undefined)
    duplicate.setError(undefined)
    if (p === 'duplicate') setDupTarget(card.data?.deck_id ?? null)
    setPanel(p)
  }
  /** Move, Duplicate and Delete stay enabled: pressing one opens its panel, or closes it when it is open. */
  const togglePanel = (p: Exclude<typeof panel, 'none'>) => (e: React.MouseEvent<HTMLButtonElement>) => {
    panelTrigger.current = e.currentTarget
    if (panel === p) setPanel('none')
    else openPanel(p)
  }

  /**
   * The flagged and leech notices' "Fix with assistant": it stays enabled while the chat is open (so focus never drops
   * to the page), and pressing it again goes to the chat.
   */
  const fixWithAssistant = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (repairing) return paneRef.current?.querySelector<HTMLElement>('input')?.focus()
    chatOpener.current = e.currentTarget
    setRepairing(true)
  }

  if (card.error) return <ErrorNotice error={card.error} />
  const c = card.data
  if (!c) return null
  const isMcq = c.kind === 'mcq'
  const tabs: readonly Tab[] = isMcq ? MCQ_TABS : TABS
  const shown = tabs.includes(tab) ? tab : tabs[0]
  const reworking = isMcq && shown === 'options' && rework !== null
  const buried = isBuried(c)
  const reverse = c.note?.kind === 'reverse'
  const cloze = c.note?.kind === 'cloze'
  // A repair fix to a reverse card's text goes through its note (see the card-notes spec), so say what else changes.
  const reverseRepairNote = reverse && (
    <span className="small" style={{ display: 'block', marginTop: 4 }}>
      A fix to the question or answer also updates the reverse card and regenerates its checks; only this card shows as being fixed.
    </span>
  )

  return (
    <div className={repairing || reworking ? 'with-pane' : undefined}>
    <div className="pane-main">
      <button className="btn small" onClick={() => nav(back ?? { name: 'library' })}>
        ← {back?.name === 'study' ? 'Session summary' : 'Library'}
      </button>
      <h1 ref={headingRef} style={{ marginTop: 12 }}>
        {c.question}
      </h1>
      <div className="row" style={{ marginBottom: 12 }}>
        <StatusBadge status={c.status} manual={c.manual_marking} fixing={c.fixing} />
        <SuspensionBadge card={c} variant="page" />
        <span className="badge" title={paths.get(c.deck_id) ?? 'Deck'}>
          {shortPath(paths.get(c.deck_id) ?? '…')}
        </span>
        {active && <span className="badge">checks v{active.version}</span>}
        {isMcq ? (
          <span className="badge">multiple choice</span>
        ) : (
          <>
            <label style={{ flexDirection: 'row', alignItems: 'center', color: 'var(--ink)' }}>
              <input type="checkbox" checked={c.manual_marking} disabled={toggleManual.busy} onChange={(e) => toggleManual.run(e.target.checked)} />
              Manual marking (I rate myself)
            </label>
            <button className="btn small" disabled={regenerate.busy || c.status === 'generating'} onClick={() => regenerate.run()}>
              Regenerate checks
            </button>
          </>
        )}
        <button className="btn small" onClick={() => !suspend.busy && suspend.run(!c.suspended)}>
          {c.suspended ? 'Unsuspend' : 'Suspend'}
        </button>
        <button className="btn small" onClick={() => !bury.busy && bury.run(!buried)}>
          {buried ? 'Unbury' : 'Bury until tomorrow'}
        </button>
        {!isMcq && !c.note && (
          <button className="btn small" onClick={() => !addReverse.busy && addReverse.run()}>
            Add reverse card
          </button>
        )}
        <button className="btn small" onClick={togglePanel('move')} aria-expanded={panel === 'move'}>
          Move to…
        </button>
        <button className="btn small" onClick={togglePanel('duplicate')} aria-expanded={panel === 'duplicate'}>
          Duplicate
        </button>
        <button className="btn small danger" onClick={togglePanel('delete')} aria-expanded={panel === 'delete'}>
          Delete
        </button>
      </div>
      <span className="visually-hidden" role="status">
        {announce}
      </span>
      {panel === 'move' && (
        <div className="row card-action-panel" ref={moveRef} onKeyDownCapture={listEscapeCloses(closePanel)}>
          <span className="small">Move this card to</span>
          <DeckPicker mode="single" value={null} onChange={(d) => d && !move.busy && move.run(d)} exclude={[c.deck_id]} autoOpen />
          <button className="btn small" onClick={() => setPanel('none')}>
            Cancel
          </button>
        </div>
      )}
      {panel === 'duplicate' && (
        <form
          className="row card-action-panel"
          ref={dupRef}
          onSubmit={(e) => {
            e.preventDefault()
            if (dupTarget && !duplicate.busy) duplicate.run(dupTarget)
          }}
        >
          <span className="small">Duplicate into</span>
          <DeckPicker mode="single" value={dupTarget} onChange={setDupTarget} />
          <button className="btn small primary" type="submit" disabled={!dupTarget || duplicate.busy}>
            Duplicate
          </button>
          <button className="btn small" type="button" onClick={() => setPanel('none')}>
            Cancel
          </button>
          <span className="small muted">The copy keeps the checks and starts a fresh schedule.</span>
        </form>
      )}
      {panel === 'delete' && (
        <div ref={delRef}>
          <ConfirmPanel
            message="Delete this card? Its checks, marks, appeals and review history are deleted too. This can't be undone."
            confirmLabel="Delete card"
            busy={del.busy}
            onConfirm={() => del.run()}
            onCancel={() => setPanel('none')}
          />
        </div>
      )}
      {cloze && note && <ClozeText className="card-cloze" text={note.fields.text ?? ''} extra={note.fields.extra} n={c.note!.ord} />}
      <div className="card-meta">
        {(!c.note || note) && (
          <CardTags
            cardId={c.id}
            tags={c.tags}
            siblings={siblingIds}
            siblingsDiffer={siblings.some((s) => !sameTagSet(s.tags, c.tags))}
            onSaved={() => {
              card.reload()
              noteQuery.reload()
              setAnnounce('Tags saved')
            }}
          />
        )}
        {note && (
          <RelatedCards
            note={note}
            cardId={c.id}
            onOpen={(sibling) => {
              landOnOpen.current = sibling
              nav({ name: 'card', id: sibling, back })
            }}
          />
        )}
      </div>
      {!isMcq && flagged(c) && (
        <div className="notice bad spread">
          <span>
            {c.status === 'needs_attention' && <span className="bang">!</span>} {c.status_reason}
            <span className="small" style={{ display: 'block', marginTop: 4 }}>
              This card stays out of study until it&apos;s fixed.
            </span>
            {reverseRepairNote}
          </span>
          <button className="btn primary" aria-expanded={repairing} onClick={fixWithAssistant}>
            {repairing ? 'Assistant open' : 'Fix with assistant'}
          </button>
        </div>
      )}
      {!c.fixing && isLeech(c, leechThreshold) && (
        <div className="notice warn spread leech-notice">
          <span>
            This card has lapsed {c.lapses} times — it may be badly worded.
            {c.suspended === 'leech' && (
              <span className="small" style={{ display: 'block', marginTop: 4 }}>
                Suspended as a leech: it stays out of study until you unsuspend it.
              </span>
            )}
            {!isMcq && reverseRepairNote}
          </span>
          {isMcq ? (
            <button className="btn" onClick={() => setTab('options')}>
              Edit options
            </button>
          ) : (
            <button ref={leechFix} className="btn primary" aria-expanded={repairing} onClick={fixWithAssistant}>
              {repairing ? 'Assistant open' : 'Fix with assistant'}
            </button>
          )}
        </div>
      )}
      <ErrorNotice error={toggleManual.error || regenerate.error || del.error || move.error || duplicate.error || suspend.error || bury.error || addReverse.error} />

      {/* An ARIA tab list: one Tab stop (the selected tab); ← / → / Home / End select and focus, like the segmented bars. */}
      <div
        className="tabs"
        role="tablist"
        aria-label="Card sections"
        onKeyDown={(e) => {
          if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
          const j = tabKeyIndex(e.key, tabs.indexOf(shown), tabs.length)
          if (j < 0) return
          // The arrow keys belong to the tab list here, not to screen-level shortcuts.
          e.preventDefault()
          e.stopPropagation()
          setTab(tabs[j])
          tabRefs.current.get(tabs[j])?.focus()
        }}
      >
        {tabs.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`card-tab-${t}`}
            aria-selected={shown === t}
            aria-controls="card-tabpanel"
            tabIndex={shown === t ? 0 : -1}
            className={shown === t ? 'active' : ''}
            ref={(el) => {
              if (el) tabRefs.current.set(t, el)
              else tabRefs.current.delete(t)
            }}
            onClick={() => setTab(t)}
          >
            {TAB_LABEL[t]}
            {t === 'checks' && draft ? ' •' : ''}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="card-tabpanel" aria-labelledby={`card-tab-${shown}`}>
        {shown === 'options' && (
          <McqEditCard
            key={c.updated_at}
            card={c}
            onSaved={() => {
              pane({ type: 'cardReload' })
              card.reload()
            }}
            onFixQuestion={(context, apply, opener) => {
              // The multiple-choice "Fix with assistant" disables itself while the chat is open: remember it now.
              chatOpener.current = opener
              pane({ type: 'open', rework: { context, apply } })
            }}
            onQuestionEdit={() => pane({ type: 'questionEdit' })}
            fixing={reworking}
          />
        )}
        {shown === 'checks' &&
          (active ? (
            <CheckEditor
              cardId={id}
              base={active}
              draft={draft ?? active.json}
              dirty={!!draft}
              onDraft={setDraft}
              onSaved={() => {
                setDraft(null)
                versions.reload()
                card.reload()
              }}
            />
          ) : (
            <p className="muted">No checks yet.</p>
          ))}
        {shown === 'run' && <RunChecks cardId={id} draft={draft} activeVersion={active?.version} />}
        {shown === 'bank' && <Bank cardId={id} />}
        {shown === 'edit' &&
          (cloze ? (
            note && (
              <ClozeEditCard
                key={note.id}
                card={c}
                note={note}
                hasSchedule={!!active}
                onSaved={(r) => {
                  // This card's gap was removed: show a card of the note that remains.
                  if (!r.note.cards.some((s) => s.id === c.id)) {
                    const first = r.note.cards[0]
                    if (first) {
                      landOnOpen.current = first.id
                      nav({ name: 'card', id: first.id, back, tab: 'edit' })
                    } else nav(back ?? { name: 'library' })
                    return
                  }
                  card.reload()
                  noteQuery.reload()
                }}
              />
            )
          ) : reverse ? (
            note && (
              <EditCard
                key={c.id}
                card={c}
                note={note}
                hasSchedule={!!active}
                onSaved={() => {
                  card.reload()
                  noteQuery.reload()
                }}
              />
            )
          ) : (
            <EditCard card={c} hasSchedule={!!active} onSaved={card.reload} />
          ))}
        {shown === 'history' && (
          <History cardId={id} versions={versions.data ?? []} nav={nav} back={back} returnRow={initialTab === 'history' ? returnRow : undefined} />
        )}
        {shown === 'appeals' && <Appeals cardId={id} nav={nav} back={back} returnRow={initialTab === 'appeals' ? returnRow : undefined} />}
      </div>
    </div>
      {repairing && !isMcq && (
        <aside className="repair-pane" ref={paneRef}>
          <RepairChat
            cardId={id}
            currentChecks={active?.json}
            onApplied={(label, status) => nav({ name: 'library', flash: appliedMessage(label, status) })}
            onClose={() => setRepairing(false)}
            opener={chatOpener.current}
          />
        </aside>
      )}
      {reworking && (
        <aside className="repair-pane" ref={paneRef}>
          <QuestionReworkChat
            opener={chatOpener.current}
            context={rework.context}
            onAccept={(q) => {
              rework.apply(q)
              pane({ type: 'accept' })
            }}
            onClose={() => pane({ type: 'close' })}
          />
        </aside>
      )}
    </div>
  )
}

/** Library flash after a repair is applied, saying what happens next for the card's new status. */
export function appliedMessage(label: string, status: CardStatus): string {
  const next =
    status === 'queued' || status === 'generating'
      ? 'new checks are being generated, and the card will be retested'
      : status === 'ready'
        ? 'the card is ready to study'
        : 'the card still needs attention'
  return `Applied: ${label} · ${next}`
}

// ---------------- check editor ----------------

type AnyCheck = { id: string; instructions: string; criteria: { true: string; false: string }; why_wrong?: string; grounded?: boolean }

function groupIndex(cs: CheckSet): Record<string, number> {
  const out: Record<string, number> = {}
  cs.rule.groups.forEach((g, i) => g.any_of.forEach((id) => (out[id] = i + 1)))
  return out
}

function withGroups(cs: CheckSet, idx: Record<string, number>): CheckSet {
  const nums = [...new Set(cs.key_points.map((k) => idx[k.id] ?? 1))].sort((a, b) => a - b)
  const groups = nums.map((n) => ({ any_of: cs.key_points.filter((k) => (idx[k.id] ?? 1) === n).map((k) => k.id) }))
  const min = cs.rule.min_groups && cs.rule.min_groups <= groups.length ? cs.rule.min_groups : undefined
  return { ...cs, rule: { groups, ...(min ? { min_groups: min } : {}) } }
}

function nextId(cs: CheckSet, prefix: string) {
  const ids = new Set([...cs.key_points, ...cs.misconceptions, ...cs.off_target].map((c) => c.id))
  let i = 1
  while (ids.has(`${prefix}${i}`)) i++
  return `${prefix}${i}`
}

function CheckFields({ c, onChange, onRemove, extra }: { c: AnyCheck; onChange: (c: AnyCheck) => void; onRemove: () => void; extra?: React.ReactNode }) {
  return (
    <div className="check">
      <div className="spread">
        <span className="mono">{c.id}</span>
        <div className="row">
          {extra}
          <button className="btn small danger" onClick={onRemove}>
            Remove
          </button>
        </div>
      </div>
      <label>
        Question for the marker
        <input value={c.instructions} onChange={(e) => onChange({ ...c, instructions: e.target.value })} />
      </label>
      <div className="grid2" style={{ marginTop: 6 }}>
        <label>
          Counts as yes
          <textarea value={c.criteria.true} onChange={(e) => onChange({ ...c, criteria: { ...c.criteria, true: e.target.value } })} />
        </label>
        <label>
          Counts as no
          <textarea value={c.criteria.false} onChange={(e) => onChange({ ...c, criteria: { ...c.criteria, false: e.target.value } })} />
        </label>
      </div>
      {c.why_wrong !== undefined && (
        <label style={{ marginTop: 6 }}>
          Why it&apos;s wrong (shown to you as feedback)
          <input value={c.why_wrong} onChange={(e) => onChange({ ...c, why_wrong: e.target.value })} />
        </label>
      )}
    </div>
  )
}

export function RegressionTable({ r }: { r: RegressionResult }) {
  return (
    <table>
      <thead>
        <tr>
          <th>Answer</th>
          <th>Expected</th>
          <th>Before</th>
          <th>Now</th>
        </tr>
      </thead>
      <tbody>
        {r.entries.map((e, i) => (
          <tr key={i} style={e.agrees ? undefined : { background: 'var(--bad-bg)' }}>
            <td className="small">
              {e.entry.answer} <span className="muted">({e.entry.source})</span>
            </td>
            <td>{e.entry.expected}</td>
            <td>{e.previous ?? '—'}</td>
            <td>
              <VerdictBadge verdict={e.decision.verdict} subtype={e.decision.subtype} />
              {!e.agrees && <div className="small" style={{ color: 'var(--bad)' }}>now {e.decision.verdict} (expected {e.entry.expected})</div>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function CheckEditor({
  cardId,
  base,
  draft,
  dirty,
  onDraft,
  onSaved
}: {
  cardId: string
  base: CheckSetRow
  draft: CheckSet
  dirty: boolean
  onDraft: (d: CheckSet | null) => void
  onSaved: () => void
}) {
  const [idx, setIdx] = useState(() => groupIndex(draft))
  const [blocked, setBlocked] = useState<RegressionResult | null>(null)
  const [invalid, setInvalid] = useState<string[] | null>(null)
  useEffect(() => setIdx(groupIndex(draft)), [base.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const update = (next: CheckSet, nextIdx = idx) => {
    setIdx(nextIdx)
    onDraft(withGroups(next, nextIdx))
    setBlocked(null)
    setInvalid(null)
  }
  const save = useAction(async (saveAnyway: boolean) => {
    const r = await call('checks:save', cardId, withGroups(draft, idx), saveAnyway)
    if (r.status === 'invalid') setInvalid(r.errors)
    else if (r.status === 'blocked') setBlocked(r.regression)
    else {
      setBlocked(null)
      onSaved()
    }
  })

  const groupCount = Math.max(...Object.values(idx), 1)
  const set = <K extends 'key_points' | 'misconceptions' | 'off_target'>(k: K, i: number, c: AnyCheck) => {
    const list = [...draft[k]] as AnyCheck[]
    list[i] = c
    update({ ...draft, [k]: list } as CheckSet)
  }
  const remove = <K extends 'key_points' | 'misconceptions' | 'off_target'>(k: K, i: number) =>
    update({ ...draft, [k]: (draft[k] as AnyCheck[]).filter((_, j) => j !== i) } as CheckSet)

  return (
    <div>
      <p className="muted small">
        Version {base.version} by {base.author}
        {base.fix_type ? ` (${base.fix_type})` : ''}
        {base.saved_anyway ? ' · saved despite regression failures' : ''}. Each save creates a new version and must keep every regression-bank
        verdict.
      </p>
      <Panel
        title="Key points (what counts as correct)"
        actions={
          <button
            className="btn small"
            onClick={() => {
              const nid = nextId(draft, 'kp')
              update(
                { ...draft, key_points: [...draft.key_points, { id: nid, instructions: 'Does `learner_answer` say …?', criteria: { true: '', false: '' }, grounded: true }] },
                { ...idx, [nid]: groupCount + 1 }
              )
            }}
          >
            + Key point
          </button>
        }
      >
        <p className="small muted">
          Key points with the same group number are alternatives: the group passes if any one of them passes.
        </p>
        {draft.key_points.map((k, i) => (
          <CheckFields
            key={k.id}
            c={k}
            onChange={(c) => set('key_points', i, c)}
            onRemove={() => remove('key_points', i)}
            extra={
              <label style={{ flexDirection: 'row', alignItems: 'center' }}>
                group
                <select value={idx[k.id] ?? 1} onChange={(e) => update(draft, { ...idx, [k.id]: Number(e.target.value) })}>
                  {Array.from({ length: groupCount + 1 }, (_, n) => (
                    <option key={n + 1} value={n + 1}>
                      {n + 1}
                    </option>
                  ))}
                </select>
              </label>
            }
          />
        ))}
        <label style={{ flexDirection: 'row', alignItems: 'center' }}>
          Groups needed:
          <select
            value={draft.rule.min_groups ?? 0}
            onChange={(e) => {
              const v = Number(e.target.value)
              const { min_groups: _, ...rest } = draft.rule
              update({ ...draft, rule: v ? { ...rest, min_groups: v } : rest })
            }}
          >
            <option value={0}>all</option>
            {Array.from({ length: Math.max(0, draft.rule.groups.length - 1) }, (_, n) => (
              <option key={n + 1} value={n + 1}>
                any {n + 1}
              </option>
            ))}
          </select>
        </label>
      </Panel>
      <Panel
        title="Misconceptions (what counts as wrong)"
        actions={
          <button
            className="btn small"
            onClick={() =>
              update({
                ...draft,
                misconceptions: [...draft.misconceptions, { id: nextId(draft, 'mc'), instructions: 'Does `learner_answer` claim …?', criteria: { true: '', false: '' }, why_wrong: '' }]
              })
            }
          >
            + Misconception
          </button>
        }
      >
        {draft.misconceptions.length === 0 && <p className="muted small">None.</p>}
        {draft.misconceptions.map((m, i) => (
          <CheckFields key={m.id} c={m} onChange={(c) => set('misconceptions', i, c)} onRemove={() => remove('misconceptions', i)} />
        ))}
      </Panel>
      <Panel
        title="Off-target"
        actions={
          draft.off_target.length < 2 && (
            <button
              className="btn small"
              onClick={() =>
                update({ ...draft, off_target: [...draft.off_target, { id: nextId(draft, 'ot'), instructions: 'Is `learner_answer` mainly about …?', criteria: { true: '', false: '' } }] })
              }
            >
              + Off-target
            </button>
          )
        }
      >
        {draft.off_target.length === 0 && <p className="muted small">None.</p>}
        {draft.off_target.map((o, i) => (
          <CheckFields key={o.id} c={o} onChange={(c) => set('off_target', i, c)} onRemove={() => remove('off_target', i)} />
        ))}
      </Panel>
      {draft.quality_warnings.length > 0 && (
        <div className="notice warn">Generator warnings: {draft.quality_warnings.join('; ')}</div>
      )}
      {invalid && (
        <div className="notice bad">
          Not saved:
          <ul>
            {invalid.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {blocked && (
        <Panel title="Regression gate failed">
          <p className="small">These settled answers would change verdict. Revise the edit, or save anyway (recorded on the version).</p>
          <RegressionTable r={blocked} />
          <button className="btn danger" style={{ marginTop: 10 }} disabled={save.busy} onClick={() => save.run(true)}>
            Save anyway
          </button>
        </Panel>
      )}
      <ErrorNotice error={save.error} />
      <div className="row">
        <button className="btn primary" disabled={!dirty || save.busy} onClick={() => save.run(false)}>
          {save.busy ? 'Running regression bank…' : 'Save as new version'}
        </button>
        {dirty && (
          <button className="btn" onClick={() => onDraft(null)}>
            Discard changes
          </button>
        )}
      </div>
    </div>
  )
}

// ---------------- run checks ----------------

function RunChecks({ cardId, draft, activeVersion }: { cardId: string; draft: CheckSet | null; activeVersion?: number }) {
  const [answer, setAnswer] = useState('')
  const [useDraft, setUseDraft] = useState(!!draft)
  const run = useAction(() => call('checks:run', cardId, useDraft && draft ? draft : null, answer))
  const [res, setRes] = useState<Returns<'checks:run'> | null>(null)

  return (
    <div>
      <Panel>
        <p className="muted small">Marks a sample answer and shows every check. Nothing is saved and your schedule is not touched.</p>
        <textarea style={{ width: '100%' }} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type a sample answer…" />
        <div className="row" style={{ marginTop: 8 }}>
          {draft && (
            <select value={useDraft ? 'draft' : 'active'} onChange={(e) => setUseDraft(e.target.value === 'draft')}>
              <option value="draft">Unsaved draft</option>
              <option value="active">Active version (v{activeVersion})</option>
            </select>
          )}
          <button className="btn primary" disabled={run.busy} onClick={async () => setRes((await run.run()) ?? null)}>
            {run.busy ? 'Marking…' : 'Run checks'}
          </button>
        </div>
        <ErrorNotice error={run.error} />
      </Panel>
      {res && (
        <Panel title={<>Verdict: <VerdictBadge verdict={res.decision.verdict} subtype={res.decision.subtype} /></>}>
          {!res.calibrated && <div className="notice warn small">Uncalibrated: using default thresholds 0.7 / 0.3.</div>}
          {res.decision.reason && <p>{res.decision.reason}</p>}
          <table>
            <tbody>
              {Object.entries(res.results).map(([cid, r]) => (
                <tr key={cid}>
                  <td className="mono" style={{ width: 140 }}>
                    {cid}
                  </td>
                  <td>
                    <Prob r={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  )
}

// ---------------- bank ----------------

function Bank({ cardId }: { cardId: string }) {
  const bank = useAsync(() => call('checks:bank', cardId), [cardId])
  const [answer, setAnswer] = useState('')
  const [expected, setExpected] = useState<'correct' | 'wrong'>('correct')
  const add = useAction(async () => {
    await call('checks:addBank', cardId, answer, expected)
    setAnswer('')
    bank.reload()
  })
  const del = useAction(async (eid: string) => {
    await call('checks:deleteBank', eid)
    bank.reload()
  })
  return (
    <div>
      <Panel title="Settled answers">
        <p className="muted small">Every check edit is tested against these. An edit that flips any of them is blocked.</p>
        <table>
          <tbody>
            {bank.data?.map((b) => (
              <tr key={b.id}>
                <td>{b.answer}</td>
                <td>
                  <span className={`badge ${b.expected_verdict === 'correct' ? 'ok' : 'bad'}`}>{b.expected_verdict}</span>
                </td>
                <td className="small muted">{b.source}</td>
                <td>
                  {b.source === 'user' && (
                    <button className="btn small" onClick={() => del.run(b.id)}>
                      Remove
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <Panel title="Add an answer">
        <div className="row">
          <input className="grow" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="e.g. loans cost more so folks buy less" />
          <select value={expected} onChange={(e) => setExpected(e.target.value as 'correct' | 'wrong')}>
            <option value="correct">should be correct</option>
            <option value="wrong">should be wrong</option>
          </select>
          <button className="btn" disabled={!answer.trim() || add.busy} onClick={() => add.run()}>
            Add
          </button>
        </div>
        <ErrorNotice error={add.error || del.error} />
      </Panel>
    </div>
  )
}

// ---------------- edit card ----------------

/**
 * The Edit card tab. A standalone card edits its own question and answer; a reverse card (`note` given) edits its
 * note's front and back, which saving writes to both cards.
 */
function EditCard({
  card,
  note,
  hasSchedule,
  onSaved
}: {
  card: NonNullable<Returns<'cards:get'>>
  /** The card's reverse note: the form edits its front and back. */
  note?: NoteDetail
  hasSchedule: boolean
  onSaved: () => void
}) {
  const initialQ = note ? note.fields.front : card.question
  const initialA = note ? note.fields.back : card.answer
  const [q, setQ] = useState(initialQ)
  const [a, setA] = useState(initialA)
  const [keep, setKeep] = useState(true)
  // A reverse note's save says both cards were updated, until the text is changed again.
  const [savedBoth, setSavedBoth] = useState(false)
  const save = useAction(async () => {
    if (note) {
      await call('cards:editNote', note.id, { front: q, back: a }, keep)
      setSavedBoth(true)
    } else await call('cards:editText', card.id, q, a, keep)
    onSaved()
  })
  const changed = q !== initialQ || a !== initialA
  const qRef = useRef<HTMLTextAreaElement>(null)
  const aRef = useRef<HTMLTextAreaElement>(null)
  // The Write cards keys: Enter in Question goes to Answer, Enter in Answer saves; Shift+Enter is a new line.
  const onQuestionKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (q.trim()) aRef.current?.focus()
  }
  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!a.trim()) return
    if (!q.trim()) qRef.current?.focus()
    else if (changed && !save.busy) save.run()
  }
  const edit = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    set(e.target.value)
    setSavedBoth(false)
  }
  return (
    <Panel>
      <div className="col">
        <label>
          {note ? 'Front' : 'Question'}
          <textarea ref={qRef} value={q} onChange={edit(setQ)} onKeyDown={onQuestionKey} />
        </label>
        <label>
          {note ? 'Back' : 'Answer'}
          <textarea ref={aRef} value={a} onChange={edit(setA)} onKeyDown={onAnswerKey} />
        </label>
        {hasSchedule && (
          <div>
            <Segmented
              name="edit-schedule"
              label={note ? 'Schedule of both cards' : 'Schedule'}
              value={keep ? 'keep' : 'reset'}
              options={note ? REVERSE_SCHEDULE_CHOICES : SCHEDULE_CHOICES}
              onChange={(v) => setKeep(v === 'keep')}
            />
          </div>
        )}
        <p className="small muted">
          {note
            ? 'This card and its reverse share this front and back: saving updates both cards and regenerates their checks as new versions.'
            : 'Saving regenerates the checks as a new version.'}
        </p>
        <ErrorNotice error={save.error} />
        <div className="row">
          <button className="btn primary" disabled={!changed || save.busy} onClick={() => save.run()}>
            {note ? 'Save both cards' : 'Save and regenerate'}
          </button>
          <span className="small" role="status">
            {savedBoth ? 'Both cards were updated.' : ''}
          </span>
        </div>
      </div>
    </Panel>
  )
}

const cardsWord = (n: number) => `${n} card${n === 1 ? '' : 's'}`
const gapList = (ords: number[]) => ords.map((n) => `gap ${n}`).join(', ')

/** What a cloze note save did, for the form's status line. */
export function clozeSavedMessage(r: Pick<NoteEditResult, 'added' | 'changed' | 'removed'>): string {
  const parts = [
    r.added.length && `${cardsWord(r.added.length)} added`,
    r.changed.length && `${cardsWord(r.changed.length)} updated`,
    r.removed.length && `${cardsWord(r.removed.length)} deleted`
  ].filter(Boolean)
  return parts.length ? `Saved: ${parts.join(', ')}.` : 'Saved.'
}

/**
 * The Edit card tab of a cloze card: its note's passage and extra. The gap shortcuts and the writing keys work as on
 * Write cards (Enter in Passage goes to Extra, Enter in Extra saves). While valid, the line beside Save says how many
 * cards the passage makes (from cards:previewCloze); a save that drops gap numbers asks first, in a dialog naming how
 * many cards would be deleted.
 */
function ClozeEditCard({
  card,
  note,
  hasSchedule,
  onSaved
}: {
  card: NonNullable<Returns<'cards:get'>>
  note: NoteDetail
  hasSchedule: boolean
  onSaved: (result: NoteEditResult) => void
}) {
  const savedText = note.fields.text ?? ''
  const savedExtra = note.fields.extra ?? ''
  const [passage, setPassage] = useState(savedText)
  const [extra, setExtra] = useState(savedExtra)
  const [keep, setKeep] = useState(true)
  // The gap numbers a save would remove, while the confirmation is open.
  const [removing, setRemoving] = useState<number[] | null>(null)
  const [status, setStatus] = useState('')
  const pRef = useRef<HTMLTextAreaElement>(null)
  const xRef = useRef<HTMLTextAreaElement>(null)
  const gapKey = useGapShortcut(pRef, passage, setPassage)
  const summary = clozeSummary(passage)
  const preview = useAsync(
    async () => (summary.ok ? { passage, preview: await call('cards:previewCloze', passage, note.id) } : null),
    [passage, summary.ok, note.id, note.updated_at]
  )
  const fresh = preview.data?.passage === passage ? preview.data.preview : null
  const changed = passage.trim() !== savedText || extra.trim() !== savedExtra
  const canSave = summary.ok && changed

  const commit = useAction(async () => {
    const r = await call('cards:editCloze', note.id, passage, extra, keep)
    setRemoving(null)
    setPassage(r.note.fields.text ?? '')
    setExtra(r.note.fields.extra ?? '')
    setStatus(clozeSavedMessage(r))
    onSaved(r)
  })
  // A fresh preview at save time, so the confirmation counts exactly what this save removes.
  const save = useAction(async () => {
    const p = await call('cards:previewCloze', passage, note.id)
    if (p.removed.length) setRemoving(p.removed)
    else await commit.run()
  })
  const trySave = () => {
    if (canSave && !save.busy && !commit.busy && !removing) void save.run()
  }

  const onPassageKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (gapKey(e)) return
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (passage.trim()) xRef.current?.focus()
  }
  const onExtraKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!summary.ok) pRef.current?.focus()
    else trySave()
  }
  const edit = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    set(e.target.value)
    setStatus('')
  }
  const thisCardGoes = !!removing && !!card.note && removing.includes(card.note.ord)
  return (
    <Panel>
      <div className="col">
        <label>
          Passage
          <textarea
            ref={pRef}
            className="cloze-passage"
            value={passage}
            onChange={edit(setPassage)}
            onKeyDown={onPassageKey}
            aria-describedby="card-cloze-hint"
            aria-invalid={!summary.ok || undefined}
          />
        </label>
        <label>
          Extra (optional)
          <textarea ref={xRef} className="cloze-extra" value={extra} onChange={edit(setExtra)} onKeyDown={onExtraKey} />
        </label>
        {hasSchedule && (
          <div>
            <Segmented
              name="edit-schedule"
              label="Schedule of cards whose gaps change"
              value={keep ? 'keep' : 'reset'}
              options={SCHEDULE_CHOICES}
              onChange={(v) => setKeep(v === 'keep')}
            />
          </div>
        )}
        <p className="small muted">
          Every card of this passage follows the edit. Cards whose own gaps change regenerate their checks; the others keep
          theirs. A gap number you remove deletes its card.
        </p>
        <ErrorNotice error={save.error || (removing ? undefined : commit.error) || preview.error} />
        <div className="row">
          <button className="btn primary" aria-disabled={!canSave || undefined} onClick={trySave}>
            Save passage
          </button>
          <span id="card-cloze-hint" aria-live="polite">
            {!summary.ok ? (
              <McqHint errors={summary.errors} />
            ) : (
              <span className="muted small">
                {fresh ? `Makes ${cardsWord(fresh.cards.length)}` : summary.message}
                {fresh?.removed.length ? ` · saving deletes ${cardsWord(fresh.removed.length)} (${gapList(fresh.removed)})` : ''}
              </span>
            )}
          </span>
          <span className="small" role="status">
            {status}
          </span>
        </div>
      </div>
      {removing && (
        <Dialog
          title={`Delete ${cardsWord(removing.length)}?`}
          onClose={() => {
            if (!commit.busy) setRemoving(null)
          }}
          className="cloze-delete-dialog"
        >
          <p>
            The passage no longer has {gapList(removing)}, so saving deletes {removing.length === 1 ? 'its card' : 'their cards'} with
            {removing.length === 1 ? ' its' : ' their'} checks, marks and review history. This can&apos;t be undone.
            {thisCardGoes && ' This card is one of them.'}
          </p>
          <ErrorNotice error={commit.error} />
          <div className="dialog-actions">
            <button className="btn" aria-disabled={commit.busy || undefined} onClick={() => !commit.busy && setRemoving(null)}>
              Cancel
            </button>
            <button className="btn danger" aria-disabled={commit.busy || undefined} onClick={() => !commit.busy && void commit.run()}>
              {commit.busy ? 'Saving…' : `Delete ${cardsWord(removing.length)} and save`}
            </button>
          </div>
        </Dialog>
      )}
    </Panel>
  )
}

// ---------------- tags and related cards ----------------

/**
 * The card's tags as space-separated text. Enter, or leaving the field after a change, saves them (tag rules in
 * src/shared/tags.ts) on the card and its `siblings`; a broken rule is shown by the field and saves nothing.
 */
function CardTags({
  cardId,
  tags,
  siblings,
  siblingsDiffer = false,
  onSaved
}: {
  cardId: string
  tags: string[]
  siblings: string[]
  /** Some related card has other tags than this one: saving gives them all this card's tags. */
  siblingsDiffer?: boolean
  onSaved: () => void
}) {
  const saved = tags.join(' ')
  const [text, setText] = useState(saved)
  const [problem, setProblem] = useState<string | null>(null)
  // The field's text, for the reset effect; the tags last saved (or being or about to be saved), so Enter followed by
  // leaving the field saves once; and a save in flight with the latest list typed meanwhile, saved after it.
  const textNow = useRef(saved)
  textNow.current = text
  const savedNow = useRef(saved)
  savedNow.current = saved
  const last = useRef(saved)
  const shownFor = useRef(cardId)
  const saving = useRef(false)
  const queued = useRef<string[] | null>(null)
  // Another card, or tags changed elsewhere: show them. Not while saving (a reload between saves would undo what
  // was typed meanwhile) or over text typed since the last save.
  useEffect(() => {
    const otherCard = shownFor.current !== cardId
    shownFor.current = cardId
    if (!otherCard && (saving.current || textNow.current !== last.current)) return
    if (otherCard) queued.current = null
    setText(saved)
    setProblem(null)
    last.current = saved
  }, [cardId, saved])
  const save = useAction(async (list: string[]) => {
    await call('cards:setTags', [cardId, ...siblings], list)
    onSaved()
    return true
  })
  /** Saves the queued lists one after another; on a failure `last` goes back to the saved tags, so Enter retries. */
  const drain = async () => {
    saving.current = true
    try {
      for (let list = queued.current; list; list = queued.current) {
        queued.current = null
        if (!(await save.run(list))) {
          last.current = savedNow.current
          queued.current = null
        }
      }
    } finally {
      saving.current = false
    }
  }
  const commit = () => {
    const read = readTagText(text)
    setProblem(read.problem)
    if (!read.tags) return
    const list = read.tags
    const next = list.join(' ')
    setText(next)
    textNow.current = next
    if (next === last.current) return
    last.current = next
    queued.current = list
    if (!saving.current) void drain()
  }
  const hint = siblingsDiffer
    ? 'The related cards have other tags: saving gives every card in the note this card’s tags.'
    : siblings.length
      ? 'Separate tags with spaces; Enter saves them on this card and its related cards.'
      : 'Separate tags with spaces; Enter saves them.'
  return (
    <div className="card-tags">
      <label htmlFor="card-tags-input">Tags</label>
      <input
        id="card-tags-input"
        className="grow"
        value={text}
        spellCheck={false}
        aria-invalid={!!problem}
        aria-describedby="card-tags-hint"
        onChange={(e) => {
          setText(e.target.value)
          setProblem(null)
        }}
        onKeyDown={(e) => {
          if (keyAction(e) !== 'enter') return
          e.preventDefault()
          if (!isHeldEnter(e)) commit()
        }}
        onBlur={() => commit()}
      />
      <span id="card-tags-hint" className={problem ? 'small bad-text' : 'small muted'}>
        {problem ?? hint}
      </span>
      <ErrorNotice error={save.error} />
    </div>
  )
}

/** Whether two tag lists hold the same tags (case-insensitively, as the tag rules compare them). */
export function sameTagSet(a: readonly string[], b: readonly string[]): boolean {
  const key = (t: readonly string[]) => [...new Set(t.map(tagKey))].sort().join(' ')
  return key(a) === key(b)
}

/** How a related card is named: a reverse card by its question, a cloze card by its gap number. */
export function relatedLabel(note: Pick<NoteDetail, 'kind' | 'fields'>, ord: number): string {
  if (note.kind === 'cloze') return `gap ${ord}`
  const question = deriveNoteCards(note.kind, note.fields).find((d) => d.ord === ord)?.question
  return question ? `Reverse: ${question}` : 'Reverse card'
}

/**
 * The other cards of `cardId`'s note, as links that open their pages (`onOpen`). Shared by every note kind; nothing
 * is shown when the note has no other card. A cloze note lists every gap in order, this card's unlinked as "(this
 * card)", so the list names all the note's cards.
 */
export function RelatedCards({ note, cardId, onOpen }: { note: NoteDetail; cardId: string; onOpen: (id: string) => void }) {
  const others = note.cards.filter((c) => c.id !== cardId)
  if (!others.length) return null
  const listed = note.kind === 'cloze' ? note.cards : others
  return (
    <div className="related-cards">
      <span className="small muted" id="related-cards-label">
        Related cards
      </span>
      <ul aria-labelledby="related-cards-label">
        {listed.map((c) => (
          <li key={c.id}>
            {c.id === cardId ? (
              <span className="related-self" aria-current="page">
                {relatedLabel(note, c.ord)} (this card)
              </span>
            ) : (
              <button type="button" className="link" data-related-card={c.id} onClick={() => onOpen(c.id)}>
                {relatedLabel(note, c.ord)}
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------- multiple-choice options ----------------

function McqEditCard({
  card,
  onSaved,
  onFixQuestion,
  onQuestionEdit,
  fixing
}: {
  card: NonNullable<Returns<'cards:get'>>
  onSaved: () => void
  /** The user typed in the question: the rework chat, opened for the old wording, closes. */
  onQuestionEdit: () => void
  /** Opens the question rework chat; `apply` puts the chosen question in this unsaved draft, `opener` is the button. */
  onFixQuestion: (context: QuestionReworkContext, apply: (question: string) => void, opener: HTMLElement) => void
  fixing: boolean
}) {
  const [q, setQ] = useState(card.question)
  const [draft, setDraft] = useState(() => (card.mcq ? draftFromMcq(card.mcq) : newDraft()))
  // Generate is filling rows: the question and Save are locked so a late result can't land on a saved card.
  const [generating, setGenerating] = useState(false)
  const errors = draftErrors(q, draft)
  const changed = draftChanged(q, draft, card.question, card.mcq)
  const save = useAction(async () => {
    await call('cards:editMcq', card.id, q, toInputs(draft))
    onSaved()
  })
  const canSave = changed && errors.length === 0 && !save.busy && !generating
  const qRef = useRef<HTMLTextAreaElement>(null)
  const optionsRef = useRef<McqOptionsEditorHandle>(null)
  // The Write cards keys: Enter in Question goes to the first option; the option rows' Enter can save.
  const onQuestionKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (q.trim()) optionsRef.current?.focus(0)
  }
  return (
    <Panel>
      <div className="col">
        <label>
          Question
          <textarea
            ref={qRef}
            value={q}
            disabled={generating}
            onKeyDown={onQuestionKey}
            onChange={(e) => {
              setQ(e.target.value)
              onQuestionEdit()
            }}
          />
        </label>
        <McqOptionsEditor
          ref={optionsRef}
          onSubmit={() => canSave && save.run()}
          question={q}
          draft={draft}
          onChange={setDraft}
          valid={errors.length === 0}
          onBusyChange={setGenerating}
          onFixQuestion={(context, opener) =>
            onFixQuestion(
              context,
              (question) => {
                setQ(question)
                qRef.current?.focus()
              },
              opener
            )
          }
          fixing={fixing}
        />
        <ErrorNotice error={save.error} />
        <div className="row">
          <button className="btn primary" disabled={!canSave} onClick={() => save.run()}>
            Save
          </button>
          {errors.length ? <McqHint errors={errors} /> : <span className="small muted">Saving keeps the schedule and review history.</span>}
        </div>
      </div>
    </Panel>
  )
}

// ---------------- history ----------------

/** The route back to this card page from an appeal opened on `tab`: its own Back kept, `row`'s button to be focused. */
const appealBack = (cardId: string, tab: Tab, back: Route | undefined, row: string): Route => ({ name: 'card', id: cardId, tab, back, focusRow: row })

type TabProps = { cardId: string; nav: Nav; back?: Route; returnRow?: ReturnRow }

function History({ cardId, versions, nav, back, returnRow }: TabProps & { versions: CheckSetRow[] }) {
  const marks = useAsync(() => call('history:marks', cardId), [cardId])
  const log = useAsync(() => call('history:log', cardId), [cardId])
  const vnum = (id: string) => versions.find((v) => v.id === id)?.version
  const ids = [...new Set(marks.data?.flatMap((m) => Object.keys(m.results)) ?? [])]
  const dispute = useAction(async (markId: string) => {
    const a = await call('appeals:open', markId)
    nav({ name: 'appeal', appealId: a.id, back: appealBack(cardId, 'history', back, markId) })
  })
  useReturnFocus(returnRow, !!marks.data)

  return (
    <div>
      <Panel title="Marks">
        <ErrorNotice error={marks.error || dispute.error} />
        {marks.data?.length === 0 && <p className="muted">No marks yet.</p>}
        {marks.data && marks.data.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>When</th>
                  <th>Answer</th>
                  <th>Verdict</th>
                  <th>Checks</th>
                  {ids.map((i) => (
                    <th key={i} className="mono">
                      {i}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
              <tbody>
                {marks.data.map((m) => (
                  <tr key={m.id}>
                    <td className="small">{fmtDate(m.created_at)}</td>
                    <td className="small">{m.learner_answer}</td>
                    <td>
                      <VerdictBadge verdict={m.verdict} subtype={m.subtype} />
                      {m.overridden && <div className="badge warn">overridden</div>}
                      {m.suspect && <div className="badge warn">suspect: question changed</div>}
                    </td>
                    <td>{m.check_set_id ? `v${vnum(m.check_set_id)}` : <span className="muted">—</span>}</td>
                    {ids.map((i) => (
                      <td key={i}>{m.results[i] ? <Prob r={m.results[i]} /> : <span className="muted">—</span>}</td>
                    ))}
                    <td>
                      {/* Multiple-choice marks (no check set) are deterministic and can't be disputed. */}
                      {m.check_set_id && (
                        <button className="btn small" data-return-focus={m.id} onClick={() => dispute.run(m.id)}>
                          Dispute
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <Panel title="Review log">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Rating</th>
              <th>Source</th>
              <th>Due after</th>
            </tr>
          </thead>
          <tbody>
            {log.data?.map((l) => (
              <tr
                key={l.id}
                style={
                  l.superseded_by ? { opacity: 0.5, textDecoration: 'line-through' } : l.undone_at ? { opacity: 0.5 } : undefined
                }
              >
                <td className="small">{fmtDate(l.reviewed_at)}</td>
                <td>
                  {['', 'Again', 'Hard', 'Good', 'Easy'][l.rating]}
                  {l.undone_at && (
                    <span className="badge" style={{ marginLeft: 6 }}>
                      Undone
                    </span>
                  )}
                </td>
                <td className="small">{l.source}</td>
                {/* An undone rating set no due date. */}
                <td className="small">{l.undone_at ? '—' : fmtDate((l.state_after as { due: string }).due)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  )
}

function Appeals({ cardId, nav, back, returnRow }: TabProps) {
  const appeals = useAsync(() => call('history:appeals', cardId), [cardId])
  useReturnFocus(returnRow, !!appeals.data)
  if (!appeals.data?.length) return <p className="muted">No appeals.</p>
  return (
    <Panel>
      <table>
        <thead>
          <tr>
            <th>Opened</th>
            <th>Source</th>
            <th>Outcome</th>
            <th>Explanation</th>
            <th>Checks</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {appeals.data.map((a) => (
            <tr key={a.id}>
              <td className="small">{fmtDate(a.created_at)}</td>
              <td>
                <span className="badge">{a.exam_id ? 'Exam' : 'Study'}</span>
              </td>
              <td>{a.fix_type ? <span className="badge info">{a.fix_type}</span> : <span className="badge">open</span>}</td>
              <td className="small">{a.proposal?.explanation}</td>
              <td className="small">{a.new_check_set_id ? 'new version' : '—'}</td>
              <td>
                <button
                  className="btn small"
                  data-return-focus={a.id}
                  onClick={() => nav({ name: 'appeal', appealId: a.id, back: appealBack(cardId, 'appeals', back, a.id) })}
                >
                  {a.closed_at ? 'Transcript' : 'Continue'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
