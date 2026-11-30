import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { shortPath, subdeckDeleteNote } from '@shared/deckTree'
import { DAILY_LIMIT_MAX, type DailyLimits, type Deck, type DeckState } from '@shared/types'
import { call } from '../api'
import { breadcrumb, deckFacts, deckLimits, limitsLine, type Breadcrumb, type DeckFacts, type SubdeckRow } from '../deckPane'
import { badgeText, stateBadge, stateControl } from '../deckStates'
import { DeckPicker } from './DeckPicker'
import { ExamPlanner } from './ExamPlanner'
import { landOn, useInlinePanel } from './keyboard'
import { LIMIT_RANGE_ERROR, LIMITS_EXPLAINED, parseDailyLimit } from './LimitSettings'
import { NumberField } from './NumberField'
import { FUTURE_ONLY, parseRetentionPct, RETENTION_PCT_MAX, RETENTION_PCT_MIN, RETENTION_RANGE_ERROR, retentionPct } from './SchedulingSettings'
import { Segmented } from './Segmented'
import { ConfirmPanel, ErrorNotice, useAction, useAsync } from './ui'
import { WorkloadLine } from './WorkloadEstimate'

/** The deck action form open in the pane header ("newdeck" is All decks' only one; "options" is Study options; "planner" the Exam planner). */
export type DeckForm = 'rename' | 'subdeck' | 'move' | 'delete' | 'newdeck' | 'options' | 'planner'

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/**
 * The Library content pane's header: the current deck's breadcrumb, state badge and counts, and its management actions
 * (or New deck for All decks). Which form is open is kept by the caller, so it can share one slot with other panels.
 * `children` are extra header actions (e.g. Import / Export).
 */
export function DeckHeader({
  deckId,
  decks,
  stats,
  defaultLimits,
  form,
  setForm,
  onCreated,
  onMoved,
  onDeleted,
  onNavigate,
  children
}: {
  /** The current deck, or null for All decks. */
  deckId: string | null
  /** Every deck, archived ones included, so counts, the delete dialog and name clashes cover them. */
  decks: Deck[]
  /** Rolled-up per-deck counts. */
  stats: Record<string, { cards: number; due: number } | undefined>
  /** The Settings daily limits, for decks without their own. */
  defaultLimits: DailyLimits
  form: DeckForm | null
  setForm: (f: DeckForm | null) => void
  onCreated: (deck: Deck) => void
  onMoved: (deck: Deck) => void
  onDeleted: (deckId: string, mode: 'move' | 'delete_cards') => void
  /** A breadcrumb ancestor was clicked: make it the current deck. */
  onNavigate: (deckId: string) => void
  children?: ReactNode
}) {
  const deck = deckId ? decks.find((d) => d.id === deckId) : undefined
  const facts = deck ? deckFacts(decks, stats, deck.id) : null
  const crumbs = deck ? breadcrumb(decks, deck.id) : null
  const badge = deck ? stateBadge(deck, decks) : null
  const limits = deck ? limitsLine(deck, defaultLimits) : null
  const setState = useAction(async (state: DeckState) => {
    if (deck) await call('decks:setState', deck.id, state)
  })
  const control = deck ? stateControl(deck) : null
  const close = () => setForm(null)
  const header = useRef<HTMLDivElement>(null)
  // A change of current deck can remove the focused control (a breadcrumb link, a subdeck, New deck after creating
  // one): when focus fell to the page, the pane heading takes it. Not on mount, so opening the app moves nothing.
  const shownDeck = useRef(deckId)
  useEffect(() => {
    if (shownDeck.current === deckId) return
    shownDeck.current = deckId
    const at = document.activeElement
    const h1 = header.current?.querySelector<HTMLElement>('h1')
    if ((!at || at === document.body) && h1) landOn(h1)
  }, [deckId])
  // One form at a time, keyed so switching form or deck opens a fresh one (taking focus) and closes the last.
  const slot = (children: ReactNode) => (
    <InlineForm key={`${form}-${deck?.id ?? ''}`} header={header} onClose={close}>
      {children}
    </InlineForm>
  )

  return (
    <div className="deck-header" ref={header}>
      <div className="deck-header-top">
        <div className="deck-header-title">
          {crumbs ? <BreadcrumbTitle crumbs={crumbs} onNavigate={onNavigate} /> : <h1>All decks</h1>}
          {badge && (
            <span className={`badge state ${badge.state}`} title={badgeText(badge, true)}>
              {badgeText(badge)}
            </span>
          )}
          {facts && (
            <span className="muted small">
              {plural(facts.cards, 'card')}
              {facts.due ? ` · ${facts.due} due` : ''}
            </span>
          )}
          {limits && <span className="muted small deck-limits">{limits}</span>}
        </div>
        <div className="row deck-actions">
          {deck && control && (
            <>
              {control.kind === 'unarchive' ? (
                <button className="btn small" disabled={setState.busy} onClick={() => setState.run('active')}>
                  Unarchive
                </button>
              ) : (
                <label className="deck-state-control small">
                  <select
                    value={deck.state}
                    disabled={setState.busy}
                    onChange={(e) => setState.run(e.target.value as DeckState)}
                    aria-label={`State of ${facts?.path ?? deck.name}`}
                  >
                    {control.options.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button className="btn small" onClick={() => setForm('rename')}>
                Rename
              </button>
              <button className="btn small" onClick={() => setForm('subdeck')}>
                New subdeck
              </button>
              <button className="btn small" onClick={() => setForm('move')}>
                Move to…
              </button>
              <button className="btn small" onClick={() => setForm('options')}>
                Study options
              </button>
              <button className="btn small" onClick={() => setForm('planner')}>
                Exam planner
              </button>
              <button className="btn small danger" onClick={() => setForm('delete')}>
                Delete
              </button>
            </>
          )}
          {!deck && (
            <button className="btn small" onClick={() => setForm('newdeck')}>
              New deck
            </button>
          )}
          {children}
        </div>
      </div>
      <ErrorNotice error={setState.error} />

      {!deck && form === 'newdeck' && slot(<CreateForm parent={null} onCreated={onCreated} onCancel={close} />)}
      {deck && facts && form === 'subdeck' && slot(<CreateForm parent={{ id: deck.id, path: facts.path }} onCreated={onCreated} onCancel={close} />)}
      {deck && facts && form === 'rename' && slot(<RenameForm deck={deck} path={facts.path} onDone={close} />)}
      {deck && facts && form === 'move' && slot(<MoveForm deck={deck} facts={facts} onMoved={onMoved} onCancel={close} />)}
      {deck && facts && form === 'options' && slot(<StudyOptionsForm deck={deck} decks={decks} path={facts.path} defaults={defaultLimits} onDone={close} />)}
      {deck && facts && form === 'planner' && slot(<ExamPlanner deck={deck} path={facts.path} onDone={close} />)}
      {deck && facts && form === 'delete' && slot(<DeleteDialog deck={deck} facts={facts} onDeleted={onDeleted} onCancel={close} />)}
    </div>
  )
}

/**
 * A deck header form's container (see `useInlinePanel`): focus moves to its first field when it opens, Esc cancels
 * (also on the button that opened it), and focus goes back to that button when it closes. The trigger is noted while
 * rendering, before any autoFocus inside the form (the delete confirmation's typed name) can take focus from it, and
 * handed to the hook; when it is gone (a new or deleted deck changed the current deck), the pane heading takes focus
 * instead of the page.
 */
function InlineForm({ header, onClose, children }: { header: RefObject<HTMLDivElement | null>; onClose: () => void; children: ReactNode }) {
  const [trigger] = useState(() => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null))
  const panel = useInlinePanel(true, onClose, { trigger })
  // Runs after the hook's own clean-up, which has already given focus back to a trigger still on the page.
  useEffect(
    () => () => {
      const at = document.activeElement
      if (at && at !== document.body) return
      const h1 = header.current?.querySelector<HTMLElement>('h1')
      if (h1) landOn(h1)
    },
    [header]
  )
  return <div ref={panel}>{children}</div>
}

/** The deck's path as the pane title, e.g. "… / B / C / D": ancestors are links, the full path is the tooltip. */
function BreadcrumbTitle({ crumbs, onNavigate }: { crumbs: Breadcrumb; onNavigate: (deckId: string) => void }) {
  return (
    <h1 className="breadcrumb" title={crumbs.path}>
      {crumbs.truncated && (
        <>
          <span className="crumb-more">…</span>
          <span className="crumb-sep"> / </span>
        </>
      )}
      {crumbs.crumbs.map((c, i) => (
        <Fragment key={c.id}>
          {i > 0 && <span className="crumb-sep"> / </span>}
          {c.current ? (
            <span aria-current="page">{c.name}</span>
          ) : (
            <button type="button" className="link crumb" onClick={() => onNavigate(c.id)}>
              {c.name}
            </button>
          )}
        </Fragment>
      ))}
    </h1>
  )
}

/**
 * The pane's Subdecks list (for All decks, its Decks list): each deck with its card and due counts and state badge;
 * clicking one makes it current. `empty` is shown when there are none, beside its create control.
 */
export function SubdeckList({
  rows,
  decks,
  onOpen,
  empty
}: {
  rows: SubdeckRow[]
  /** Every deck, for inherited state badges. */
  decks: Deck[]
  onOpen: (deckId: string) => void
  empty: { text: string; action: string; onAction: () => void }
}) {
  if (!rows.length)
    return (
      <div className="row">
        <span className="muted">{empty.text}</span>
        <button className="btn small" onClick={empty.onAction}>
          {empty.action}
        </button>
      </div>
    )
  return (
    <table className="subdeck-list">
      <thead>
        <tr>
          <th>Deck</th>
          <th className="num">Cards</th>
          <th className="num">Due</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const badge = stateBadge(r.deck, decks)
          return (
            <tr key={r.deck.id} className={`clickable${badge ? ` deck-${badge.state}` : ''}`} onClick={() => onOpen(r.deck.id)}>
              <td title={r.path}>
                {/* The row is clickable; the button gives keyboard users the same action. */}
                <button type="button" className="link subdeck-name" onClick={(e) => {
                    e.stopPropagation()
                    onOpen(r.deck.id)
                  }}>
                  {r.deck.name}
                </button>
                {badge && (
                  <span className={`badge state ${badge.state}`} title={badgeText(badge, true)}>
                    {badgeText(badge)}
                  </span>
                )}
              </td>
              <td className="num">{r.cards}</td>
              <td className="num">{r.due || ''}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** New deck (top level) or New subdeck (under `parent`). */
function CreateForm({ parent, onCreated, onCancel }: { parent: { id: string; path: string } | null; onCreated: (d: Deck) => void; onCancel: () => void }) {
  const [name, setName] = useState('')
  const create = useAction(async () => onCreated(await call('decks:create', name.trim(), parent?.id ?? null)))
  return (
    <>
      <form
        className="row deck-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && !create.busy) create.run()
        }}
      >
        <span className="small" title={parent?.path}>
          {parent ? `New subdeck in “${shortPath(parent.path)}”:` : 'New top-level deck:'}
        </span>
        <input
          className="grow"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={parent ? 'Subdeck name' : 'Deck name'}
          aria-label={parent ? `New subdeck name in ${parent.path}` : 'New deck name'}
        />
        <button className="btn small primary" type="submit" disabled={create.busy || !name.trim()}>
          Create
        </button>
        <button className="btn small" type="button" onClick={onCancel}>
          Cancel
        </button>
      </form>
      <ErrorNotice error={create.error} />
    </>
  )
}

function RenameForm({ deck, path, onDone }: { deck: Deck; path: string; onDone: () => void }) {
  const [name, setName] = useState(deck.name)
  const rename = useAction(async () => {
    await call('decks:rename', deck.id, name)
    onDone()
  })
  return (
    <>
      <form
        className="row deck-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() && !rename.busy) rename.run()
        }}
      >
        <span className="small" title={path}>
          Rename “{shortPath(path)}” to
        </span>
        <input className="grow" value={name} onChange={(e) => setName(e.target.value)} aria-label={`New name for ${path}`} />
        <button className="btn small primary" type="submit" disabled={rename.busy || !name.trim()}>
          Save
        </button>
        <button className="btn small" type="button" onClick={onDone}>
          Cancel
        </button>
      </form>
      <ErrorNotice error={rename.error} />
    </>
  )
}

function MoveForm({ deck, facts, onMoved, onCancel }: { deck: Deck; facts: DeckFacts; onMoved: (d: Deck) => void; onCancel: () => void }) {
  const [target, setTarget] = useState<string | null>(deck.parent_id)
  const move = useAction(async () => onMoved(await call('decks:move', deck.id, target)))
  return (
    <>
      <form
        className="row deck-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (target !== deck.parent_id && !move.busy) move.run()
        }}
      >
        <span className="small" title={facts.path}>
          Move “{shortPath(facts.path)}” to
        </span>
        {/* A deck can't move into itself or any of its subdecks. */}
        <DeckPicker mode="single" topLevel value={target} onChange={setTarget} exclude={facts.notTargets} />
        <button className="btn small primary" type="submit" disabled={move.busy || target === deck.parent_id}>
          Move
        </button>
        <button className="btn small" type="button" onClick={onCancel}>
          Cancel
        </button>
      </form>
      <ErrorNotice error={move.error} />
    </>
  )
}

function DeleteDialog({
  deck,
  facts,
  onDeleted,
  onCancel
}: {
  deck: Deck
  facts: DeckFacts
  onDeleted: (deckId: string, mode: 'move' | 'delete_cards') => void
  onCancel: () => void
}) {
  const { cards, ownCards, subdecks, archivedSubdecks, otherDecks, notTargets, path, parentPath } = facts
  // "Move" needs a target only for the deck's own cards; with none, it just lifts the subdecks.
  const canMove = ownCards > 0 ? otherDecks > 0 : subdecks > 0
  const [deleteMode, setDeleteMode] = useState<'move' | 'delete_cards'>(canMove ? 'move' : 'delete_cards')
  const [moveTo, setMoveTo] = useState<string | null>(null)
  const empty = cards === 0 && subdecks === 0
  const del = useAction(async () => {
    if (empty) await call('decks:delete', deck.id, undefined)
    else if (deleteMode === 'move') await call('decks:delete', deck.id, ownCards > 0 ? { mode: 'move', to: moveTo! } : { mode: 'move' })
    else await call('decks:delete', deck.id, { mode: 'delete_cards' })
    onDeleted(deck.id, empty ? 'move' : deleteMode)
  })
  const name = shortPath(path)

  return (
    <>
      {empty ? (
        <ConfirmPanel message={`Delete the empty deck “${name}”?`} busy={del.busy} onConfirm={() => del.run()} onCancel={onCancel} />
      ) : (
        <ConfirmPanel
          message={
            <>
              {ownCards > 0 ? (
                <>
                  “{name}” has {ownCards} card{ownCards > 1 ? 's' : ''}. What should happen to {ownCards > 1 ? 'them' : 'it'}?
                </>
              ) : (
                <>“{name}” has no cards of its own.</>
              )}
              {subdecks > 0 && <> {subdeckDeleteNote(subdecks, parentPath && shortPath(parentPath), archivedSubdecks)}</>}
            </>
          }
          confirmLabel={
            deleteMode === 'move'
              ? ownCards > 0
                ? 'Move and delete deck'
                : 'Move subdecks up and delete deck'
              : `Delete deck${subdecks ? ', subdecks' : ''} and ${cards} card${cards === 1 ? '' : 's'}`
          }
          typeToConfirm={deleteMode === 'delete_cards' ? deck.name : undefined}
          disabled={deleteMode === 'move' && ownCards > 0 && !moveTo}
          busy={del.busy}
          onConfirm={() => del.run()}
          onCancel={onCancel}
        >
          <div className="col">
            <Segmented
              name={`delete-deck-${deck.id}`}
              label="Delete choice"
              stacked
              value={deleteMode}
              options={[
                ...(canMove
                  ? [
                      {
                        value: 'move' as const,
                        label:
                          ownCards > 0
                            ? `Move the cards to another deck, then delete the deck${subdecks ? ' and move its subdecks up a level' : ''} (default; history and schedules are kept)`
                            : 'Move the subdecks up a level, then delete the deck (default)'
                      }
                    ]
                  : []),
                {
                  value: 'delete_cards' as const,
                  label: subdecks
                    ? 'Delete the deck, all its subdecks and their cards, including their marks, appeals and review history'
                    : 'Delete the deck and its cards, including their marks, appeals and review history'
                }
              ]}
              onChange={setDeleteMode}
            />
            {canMove && ownCards > 0 && deleteMode === 'move' && (
              <div className="field">
                <span className="field-label">Move the cards to</span>
                <DeckPicker mode="single" value={moveTo} onChange={setMoveTo} exclude={notTargets} placeholder="Choose a deck" />
              </div>
            )}
          </div>
        </ConfirmPanel>
      )}
      <ErrorNotice error={del.error} />
    </>
  )
}

type OptionChoice = { choice: 'default' | 'custom'; text: string }

/**
 * One option in Study options: the inherited value (`defaultLabel`, e.g. "Use default (30)") or Custom, and the custom
 * value's field while Custom is chosen, with its error while the value is refused.
 */
function OptionRow({
  name,
  label,
  defaultLabel,
  value,
  onChange,
  min,
  max,
  error,
  note,
  describedBy,
  children
}: {
  name: string
  label: string
  defaultLabel: string
  value: OptionChoice
  onChange: (v: OptionChoice) => void
  min: number
  max: number
  /** Why the custom value is refused, or null. */
  error: string | null
  note?: string
  /** Id of an element that describes the row's choice and field (read with them). */
  describedBy?: string
  /** Shown after the note, e.g. the element `describedBy` names. */
  children?: ReactNode
}) {
  return (
    <div className="deck-option">
      <span className="field-label">{label}</span>
      <div className="row">
        <Segmented
          name={name}
          label={label}
          value={value.choice}
          options={[
            { value: 'default', label: defaultLabel },
            { value: 'custom', label: 'Custom' }
          ]}
          onChange={(choice) => onChange({ ...value, choice })}
          describedBy={describedBy}
        />
        {value.choice === 'custom' && (
          <NumberField
            hideLabel
            label={`Custom ${label.toLowerCase()}`}
            className="deck-option-value"
            text={value.text}
            onText={(text) => onChange({ ...value, text })}
            min={min}
            max={max}
            error={error}
            describedBy={describedBy}
          />
        )}
      </div>
      {note && <p className="small muted">{note}</p>}
      {children}
    </div>
  )
}

/** One daily limit's row: "Use default (N)" or a custom whole number from 0 to DAILY_LIMIT_MAX. */
function LimitRow({ name, label, fallback, value, onChange }: { name: string; label: string; fallback: number; value: OptionChoice; onChange: (v: OptionChoice) => void }) {
  return (
    <OptionRow
      name={name}
      label={label}
      defaultLabel={`Use default (${fallback})`}
      value={value}
      onChange={onChange}
      min={0}
      max={DAILY_LIMIT_MAX}
      error={value.choice === 'custom' && parseDailyLimit(value.text) === null ? LIMIT_RANGE_ERROR : null}
    />
  )
}

/**
 * The current deck's Study options: its own daily limits, each the Settings default or a custom value, and its desired
 * retention, inherited (from the nearest ancestor deck with its own, else the Settings default) or custom. Saving sends
 * the overrides (null for the inherited or default choice).
 */
function StudyOptionsForm({ deck, decks, path, defaults, onDone }: { deck: Deck; decks: Deck[]; path: string; defaults: DailyLimits; onDone: () => void }) {
  const start = deckLimits(deck, defaults)
  const [newCards, setNewCards] = useState<OptionChoice>({ choice: start.new.source, text: String(start.new.value) })
  const [reviews, setReviews] = useState<OptionChoice>({ choice: start.review.source, text: String(start.review.value) })
  const [retention, setRetention] = useState<OptionChoice>({
    choice: deck.desired_retention === null ? 'default' : 'custom',
    text: deck.desired_retention === null ? '' : retentionPct(deck.desired_retention)
  })
  // What the deck gets without its own retention, resolved in the main process (see Repo.deckRetention).
  const inherited = useAsync(() => call('decks:inheritedRetention', deck.id), [deck.id])
  const form = useRef<HTMLFormElement>(null)
  const pick = (v: OptionChoice) => (v.choice === 'default' ? null : parseDailyLimit(v.text))
  const invalid = (v: OptionChoice) => v.choice === 'custom' && parseDailyLimit(v.text) === null
  const badRetention = retention.choice === 'custom' && parseRetentionPct(retention.text) === null
  const blocked = invalid(newCards) || invalid(reviews) || badRetention
  const save = useAction(async () => {
    // Two calls, not one transaction: if the second fails the limits are already saved, but each call just sets the
    // values shown, so pressing Save again finishes the job without doubling anything.
    await call('decks:setLimits', deck.id, { newPerDay: pick(newCards), reviewsPerDay: pick(reviews) })
    await call('decks:setRetention', deck.id, retention.choice === 'default' ? null : parseRetentionPct(retention.text))
    onDone()
  })
  // The panel focuses its first field, which is a group's first radio even when the other one is chosen: move to the
  // chosen one, so arrow keys start from the deck's current choice.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const at = document.activeElement
      if (!(at instanceof HTMLInputElement) || at.type !== 'radio' || at.checked || !form.current?.contains(at)) return
      const checked = [...form.current.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')].find((r) => r.name === at.name)
      checked?.focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  const id = `deck-options-${deck.id}`
  const got = inherited.data
  const from = got?.from ? decks.find((d) => d.id === got.from) : undefined
  return (
    <>
      <form
        ref={form}
        className="deck-form deck-options"
        aria-label={`Study options for ${path}`}
        onSubmit={(e) => {
          e.preventDefault()
          if (!blocked && !save.busy) save.run()
        }}
      >
        <span className="small" title={path}>
          Study options for “{shortPath(path)}”
        </span>
        <LimitRow name={`${id}-new`} label="New cards per day" fallback={defaults.newPerDay} value={newCards} onChange={setNewCards} />
        <LimitRow name={`${id}-reviews`} label="Reviews per day" fallback={defaults.reviewsPerDay} value={reviews} onChange={setReviews} />
        <p className="small muted">{LIMITS_EXPLAINED}</p>
        {got && (
          <OptionRow
            name={`${id}-retention`}
            label="Desired retention"
            defaultLabel={from ? `Inherit from “${from.name}” (${retentionPct(got.value)}%)` : `Use default (${retentionPct(got.value)}%)`}
            value={retention}
            onChange={(v) =>
              // Custom starts from the inherited value, so switching without typing keeps the same retention.
              setRetention(v.choice === 'custom' && retention.choice === 'default' && v.text === '' ? { ...v, text: retentionPct(got.value) } : v)
            }
            min={RETENTION_PCT_MIN}
            max={RETENTION_PCT_MAX}
            error={badRetention ? RETENTION_RANGE_ERROR : null}
            note={`A custom value is a percent from ${RETENTION_PCT_MIN} to ${RETENTION_PCT_MAX}. ${FUTURE_ONLY}`}
            describedBy={`${id}-workload`}
          >
            {/* The deck with its subdecks, at the retention Save would set (a valid custom value, else the inherited one). */}
            <WorkloadLine id={`${id}-workload`} deckIds={[deck.id]} retention={(retention.choice === 'custom' && parseRetentionPct(retention.text)) || got.value} />
          </OptionRow>
        )}
        <ErrorNotice error={inherited.error} />
        <div className="row">
          <button className="btn small primary" type="submit" disabled={save.busy || blocked}>
            Save
          </button>
          <button className="btn small" type="button" onClick={onDone}>
            Cancel
          </button>
        </div>
      </form>
      <ErrorNotice error={save.error} />
    </>
  )
}
