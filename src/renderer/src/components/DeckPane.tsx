import { Fragment, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { shortPath, subdeckDeleteNote } from '@shared/deckTree'
import type { Deck, DeckState } from '@shared/types'
import { call } from '../api'
import { breadcrumb, deckFacts, type Breadcrumb, type DeckFacts, type SubdeckRow } from '../deckPane'
import { badgeText, stateBadge, stateControl } from '../deckStates'
import { DeckPicker } from './DeckPicker'
import { landOn, useInlinePanel } from './keyboard'
import { Segmented } from './Segmented'
import { ConfirmPanel, ErrorNotice, useAction } from './ui'

/** The deck action form open in the pane header ("newdeck" is All decks' only one). */
export type DeckForm = 'rename' | 'subdeck' | 'move' | 'delete' | 'newdeck'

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
      <div className="spread">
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
