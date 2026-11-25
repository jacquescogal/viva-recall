import { useEffect, useMemo, useRef, useState } from 'react'
import { deckPaths, deckTree, descendantIds, shortPath, subdeckDeleteNote } from '@shared/deckTree'
import type { Card, Deck, DeckState, ImportMode, ImportResult } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckNav } from '../components/DeckNav'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { ConfirmPanel, ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'
import { commonAncestor, currentDeck, expandTo, importedInto, navRows, subtreeCounts, toggleExpanded } from '../deckNav'
import { archivedNote, archivedPaths, badgeText, isArchived, stateBadge, stateControl } from '../deckStates'
import { EMPTY_FILTERS, filterCards, flagged, visibleCards, type LibraryFilters } from '../libraryFilter'
import { filtersKey, movedMessage, moveExclude, NO_SELECTION, selectAllState, selectedShown, toggleAllShown, toggleId, type Selection } from '../librarySelection'
import { ImportPanel } from './ImportPanel'

export { EMPTY_FILTERS, type LibraryFilters } from '../libraryFilter'

type RowSelection = { selected: Selection; onChange: (s: Selection) => void }

export function CardTable({
  cards,
  nav,
  deckNames,
  selection,
  archivedDecks
}: {
  cards: Card[]
  nav: Nav
  deckNames?: Map<string, string>
  selection?: RowSelection
  /** Ids of effectively archived decks, tagged "archived" in the deck column. */
  archivedDecks?: ReadonlySet<string>
}) {
  if (!cards.length) return <p className="muted">No cards.</p>
  const ids = cards.map((c) => c.id)
  return (
    <table>
      <thead>
        <tr>
          {selection && (
            <th className="select-col">
              <SelectAll state={selectAllState(selection.selected, ids)} onClick={() => selection.onChange(toggleAllShown(selection.selected, ids))} />
            </th>
          )}
          <th>Question</th>
          {deckNames && <th style={{ width: 160 }}>Deck</th>}
          <th style={{ width: 150 }}>Status</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((c) => (
          <tr key={c.id} className="clickable" onClick={() => nav({ name: 'card', id: c.id })}>
            {selection && (
              // The checkbox cell selects without opening the card.
              <td className="select-col" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  checked={selection.selected.has(c.id)}
                  onChange={() => selection.onChange(toggleId(selection.selected, c.id))}
                  aria-label={`Select “${c.question}”`}
                />
              </td>
            )}
            <td>
              {c.question}
              {c.status_reason && flagged(c) && (
                <div className="small" style={{ color: 'var(--bad)' }}>
                  {c.status_reason}
                </div>
              )}
            </td>
            {deckNames && (
              <td className="muted" title={deckNames.get(c.deck_id)}>
                {shortPath(deckNames.get(c.deck_id) ?? '')}
                {archivedDecks?.has(c.deck_id) && <span className="badge state archived">archived</span>}
              </td>
            )}
            <td>
              <StatusBadge status={c.status} manual={c.manual_marking} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SelectAll({ state, onClick }: { state: 'none' | 'some' | 'all'; onClick: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some'
  }, [state])
  return <input ref={ref} type="checkbox" checked={state === 'all'} onChange={onClick} aria-label="Select all shown cards" />
}

export function LibraryScreen({
  nav,
  cardsVersion,
  filters,
  setFilters,
  expanded,
  setExpanded,
  flash
}: {
  nav: Nav
  cardsVersion: number
  filters: LibraryFilters
  setFilters: (f: LibraryFilters) => void
  /** Decks expanded in the deck navigation panel; kept by the caller with the filters. */
  expanded: string[]
  setExpanded: (ids: string[]) => void
  flash?: string
}) {
  // Archived decks' cards are always fetched; the Show archived filter decides whether they are listed.
  const cards = useAsync(() => call('cards:list', undefined, { includeArchived: true }), [cardsVersion])
  const { decks } = useDecks({ includeArchived: true })
  const [panel, setPanel] = useState<'none' | 'import' | 'manage'>('none')
  const toggle = (p: 'import' | 'manage') => setPanel(panel === p ? 'none' : p)
  const deckNames = useMemo(() => deckPaths(decks ?? []), [decks])
  const set = (patch: Partial<LibraryFilters>) => setFilters({ ...filters, ...patch })

  const archivedDecks = useMemo(() => new Set((decks ?? []).filter(isArchived).map((d) => d.id)), [decks])
  // Until decks load, which cards are archived is unknown: show none rather than flash hidden ones.
  const fetched = decks ? (cards.data ?? []) : []
  const all = visibleCards(fetched, decks ?? [], filters.showArchived)
  // The current deck as used: All decks when it is gone (or, until decks load, unknown); never a hidden archived deck.
  const current = currentDeck(decks ?? [], filters.deckId, filters.showArchived)
  const applied: LibraryFilters = { ...filters, deckId: current }
  const inDeck = filterCards(all, { ...applied, q: '', attentionOnly: false }, decks ?? [])
  const attention = inDeck.filter(flagged).length
  const shown = filterCards(all, applied, decks ?? [])
  const filtering = current !== null || !!filters.q.trim() || filters.attentionOnly
  const rows = useMemo(() => navRows(decks ?? [], expanded, filters.showArchived), [decks, expanded, filters.showArchived])
  const counts = subtreeCounts(all, decks ?? [])

  // Only shown cards can be selected; changing a filter starts a fresh selection.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION)
  const [picking, setPicking] = useState(false)
  const selectedIds = selectedShown(selection, shown.map((c) => c.id))
  const key = filtersKey(applied)
  useEffect(() => setSelection(NO_SELECTION), [key])
  useEffect(() => {
    if (!selectedIds.length) setPicking(false)
  }, [selectedIds.length])

  const moveCards = useAction(async (deckId: string) => {
    await call('cards:move', selectedIds, deckId)
    setSelection(NO_SELECTION)
    setPicking(false)
    nav({ name: 'library', flash: movedMessage(selectedIds.length, deckNames.get(deckId) ?? 'the deck') })
  })

  // Once nothing needs attention (e.g. right after a repair), the attention-only filter would just show an empty list.
  useEffect(() => {
    if (cards.data && filters.attentionOnly && attention === 0) setFilters({ ...filters, attentionOnly: false })
  }, [cards.data, attention]) // eslint-disable-line react-hooks/exhaustive-deps

  const exportCards = useAction(async () => {
    const res = await call('cards:export', shown.map((c) => c.id))
    if (res.saved) nav({ name: 'library', flash: `Exported ${res.count} card${res.count === 1 ? '' : 's'}` })
  })

  const onImported = async (res: ImportResult, mode: ImportMode) => {
    setPanel('none')
    // The import may have created decks the loaded list doesn't have yet.
    const fresh = await call('decks:list', { includeArchived: true }).catch(() => decks ?? [])
    // Cards imported into an archived deck would otherwise be hidden: show archived decks and say why.
    const archived = archivedPaths(res.deckIds, fresh)
    const target = commonAncestor(fresh, res.deckIds)
    setFilters({ deckId: target, q: '', attentionOnly: false, showArchived: filters.showArchived || archived.length > 0 })
    // Expand down to the target and the target itself, so the decks that received cards are listed.
    if (target) setExpanded(expandTo(fresh, expanded, target, { includeSelf: true }))
    const what = mode === 'generate' ? 'checks are being generated' : 'marked manually'
    const into = importedInto(res.deckIds, fresh)
    nav({ name: 'library', flash: `Imported ${res.imported} card${res.imported === 1 ? '' : 's'}${into} · ${what}${archivedNote(archived)}` })
  }
  // Turning it off on an archived current deck moves up to its nearest listed ancestor, or All decks.
  const setShowArchived = (showArchived: boolean) =>
    set(showArchived ? { showArchived } : { showArchived, deckId: currentDeck(decks ?? [], filters.deckId, false) })

  return (
    <div className="library">
      <DeckNav
        rows={rows}
        decks={decks ?? []}
        counts={counts}
        total={all.length}
        current={current}
        onSelect={(deckId) => set({ deckId })}
        onToggle={(id) => setExpanded(toggleExpanded(expanded, id))}
      />
      <div className="library-pane">
        <div className="spread">
          <h1>Library</h1>
          <div className="row">
            <button className="btn small" onClick={() => toggle('import')}>
              {panel === 'import' ? 'Close import' : 'Import'}
            </button>
            <button className="btn small" disabled={!shown.length || exportCards.busy} onClick={() => exportCards.run()}>
              Export {shown.length} card{shown.length === 1 ? '' : 's'}…
            </button>
            <button className="btn small" onClick={() => toggle('manage')}>
              {panel === 'manage' ? 'Done managing' : 'Manage decks'}
            </button>
          </div>
        </div>
        <ErrorNotice error={exportCards.error || moveCards.error} />

        {flash && (
          <div className="notice ok spread">
            <span>{flash}</span>
            <button className="btn small" onClick={() => nav({ name: 'library' })} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}

        {panel === 'manage' && <ManageDecks />}
        {panel === 'import' && <ImportPanel cardsVersion={cardsVersion} onClose={() => setPanel('none')} onImported={onImported} />}

        <div className="toolbar">
          <input
            className="grow"
            type="search"
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Search questions and answers…"
          />
          <label className="inline">
            <input type="checkbox" checked={filters.attentionOnly} onChange={(e) => set({ attentionOnly: e.target.checked })} />
            Needs attention only
          </label>
          <label className="inline">
            <input type="checkbox" checked={filters.showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
          <span className="row selection-actions">
            {selectedIds.length > 0 && <span className="small">{selectedIds.length} selected</span>}
            {picking ? (
              <>
                <DeckPicker
                  mode="single"
                  value={null}
                  onChange={(id) => id && !moveCards.busy && moveCards.run(id)}
                  exclude={moveExclude(all, selectedIds)}
                  placeholder={`Move ${selectedIds.length} to…`}
                  autoOpen
                />
                <button className="btn small" onClick={() => setPicking(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button className="btn small" disabled={!selectedIds.length} onClick={() => setPicking(true)}>
                Move to…
              </button>
            )}
          </span>
        </div>

        {attention > 0 && !filters.attentionOnly && (
          <div className="notice bad spread">
            <span>
              <span className="bang">!</span> {attention} card{attention > 1 ? 's need' : ' needs'} attention and {attention > 1 ? 'are' : 'is'} held out of
              study until resolved.
            </span>
            <button className="btn small" onClick={() => set({ attentionOnly: true })}>
              Show only these
            </button>
          </div>
        )}

        <Panel title={filtering ? `Cards · ${shown.length} of ${all.length}` : `Cards · ${all.length}`}>
          <ErrorNotice error={cards.error} />
          {cards.data &&
            decks &&
            (!fetched.length ? (
              <div className="row">
                <span className="muted">No cards yet. Write your first, or import them from a CSV or Anki export.</span>
                <button className="btn small" onClick={() => nav({ name: 'author' })}>
                  Write cards
                </button>
                <button className="btn small" onClick={() => setPanel('import')}>
                  Import
                </button>
              </div>
            ) : !all.length ? (
              <div className="row">
                <span className="muted">Every card is in an archived deck.</span>
                <button className="btn small" onClick={() => setShowArchived(true)}>
                  Show archived
                </button>
              </div>
            ) : shown.length || !filtering ? (
              <CardTable
                cards={shown}
                nav={nav}
                deckNames={deckNames}
                archivedDecks={archivedDecks}
                selection={{ selected: selection, onChange: setSelection }}
              />
            ) : (
              <div className="row">
                <span className="muted">No cards match.</span>
                <button className="btn small" onClick={() => setFilters(EMPTY_FILTERS)}>
                  Clear filters
                </button>
              </div>
            ))}
        </Panel>
      </div>
    </div>
  )
}

function ManageDecks() {
  // Archived decks are listed too, so counts, the delete dialog and name clashes cover them.
  const { decks, stats } = useDecks({ includeArchived: true })
  const rows = useMemo(() => deckTree(decks ?? []), [decks])
  const children = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const d of decks ?? []) if (d.parent_id) m.set(d.parent_id, [...(m.get(d.parent_id) ?? []), d.id])
    return m
  }, [decks])
  const paths = useMemo(() => new Map(rows.map((r) => [r.deck.id, r.path])), [rows])
  const archived = useMemo(() => new Set((decks ?? []).filter(isArchived).map((d) => d.id)), [decks])
  return (
    <Panel title="Manage decks">
      {decks && decks.length === 0 && <p className="muted">No decks yet. Create one on Write cards.</p>}
      <table>
        <tbody>
          {decks &&
            rows.map((r) => {
              const subdecks = children.get(r.deck.id) ?? []
              // Counts are rolled up, so a deck's own cards are its total minus its direct subdecks' totals.
              const ownCards = (stats[r.deck.id]?.cards ?? 0) - subdecks.reduce((n, id) => n + (stats[id]?.cards ?? 0), 0)
              // A deck can't move into itself or any of its subdecks, nor send its cards there when deleted.
              const subtree = [...descendantIds(decks, r.deck.id)]
              const inSubtree = new Set(subtree)
              // Move targets come from a picker, which hides archived decks.
              const otherDecks = decks.filter((d) => !inSubtree.has(d.id) && !isArchived(d)).length
              const badge = stateBadge(r.deck, decks)
              return (
                <DeckRow
                  key={r.deck.id}
                  deck={r.deck}
                  depth={r.depth}
                  path={r.path}
                  parentPath={r.deck.parent_id ? (paths.get(r.deck.parent_id) ?? null) : null}
                  stats={stats[r.deck.id]}
                  subdecks={subdecks.length}
                  archivedSubdecks={subdecks.filter((id) => archived.has(id)).length}
                  ownCards={ownCards}
                  otherDecks={otherDecks}
                  notTargets={subtree}
                  badge={badge ? { text: badgeText(badge), title: badgeText(badge, true), state: badge.state } : null}
                />
              )
            })}
        </tbody>
      </table>
    </Panel>
  )
}

type RowMode = 'view' | 'rename' | 'subdeck' | 'move' | 'delete'

function DeckRow({
  deck,
  depth,
  path,
  parentPath,
  stats,
  subdecks,
  archivedSubdecks,
  ownCards,
  otherDecks,
  notTargets,
  badge
}: {
  deck: Deck
  depth: number
  path: string
  parentPath: string | null
  stats?: { cards: number; due: number }
  /** Number of direct subdecks. */
  subdecks: number
  /** How many of those direct subdecks are effectively archived. */
  archivedSubdecks: number
  /** Cards in this deck itself, not in its subdecks. */
  ownCards: number
  /** Decks outside this deck's subtree (possible targets for its cards). */
  otherDecks: number
  notTargets: string[]
  /** State badge for an effectively inactive or archived deck. */
  badge: { text: string; title: string; state: Exclude<DeckState, 'active'> } | null
}) {
  const [mode, setMode] = useState<RowMode>('view')
  const [name, setName] = useState(deck.name)
  const [subName, setSubName] = useState('')
  const [target, setTarget] = useState<string | null>(deck.parent_id)
  const cards = stats?.cards ?? 0
  // "Move" needs a target only for the deck's own cards; with none, it just lifts the subdecks.
  const canMove = ownCards > 0 ? otherDecks > 0 : subdecks > 0
  const [deleteMode, setDeleteMode] = useState<'move' | 'delete_cards'>(canMove ? 'move' : 'delete_cards')
  const [moveTo, setMoveTo] = useState<string | null>(null)

  const rename = useAction(async () => {
    await call('decks:rename', deck.id, name)
    setMode('view')
  })
  const addSubdeck = useAction(async () => {
    await call('decks:create', subName.trim(), deck.id)
    setSubName('')
    setMode('view')
  })
  const move = useAction(async () => {
    await call('decks:move', deck.id, target)
    setMode('view')
  })
  const setState = useAction(async (state: DeckState) => {
    await call('decks:setState', deck.id, state)
  })
  const control = stateControl(deck)
  const del = useAction(async () => {
    if (!cards && !subdecks) await call('decks:delete', deck.id, undefined)
    else if (deleteMode === 'move') await call('decks:delete', deck.id, ownCards > 0 ? { mode: 'move', to: moveTo! } : { mode: 'move' })
    else await call('decks:delete', deck.id, { mode: 'delete_cards' })
  })
  const open = (m: RowMode) => {
    rename.setError(undefined)
    addSubdeck.setError(undefined)
    move.setError(undefined)
    del.setError(undefined)
    setName(deck.name)
    setSubName('')
    setTarget(deck.parent_id)
    setDeleteMode(canMove ? 'move' : 'delete_cards')
    setMoveTo(null)
    setMode(m)
  }
  const cancel = () => open('view')

  return (
    <tr>
      <td>
        <div className="deck-tree-name" style={{ '--depth': depth } as React.CSSProperties}>
          {depth > 0 && (
            <span className="twig" aria-hidden>
              └
            </span>
          )}
          {mode === 'rename' ? (
            <form
              className="row grow"
              onSubmit={(e) => {
                e.preventDefault()
                if (name.trim()) rename.run()
              }}
            >
              <input className="grow" value={name} onChange={(e) => setName(e.target.value)} autoFocus aria-label={`New name for ${path}`} />
              <button className="btn small primary" type="submit" disabled={rename.busy || !name.trim()}>
                Save
              </button>
              <button className="btn small" type="button" onClick={cancel}>
                Cancel
              </button>
            </form>
          ) : (
            <b title={path}>{deck.name}</b>
          )}
          {badge && (
            <span className={`badge state ${badge.state}`} title={badge.title}>
              {badge.text}
            </span>
          )}
        </div>
        <ErrorNotice error={setState.error} />
        <ErrorNotice error={rename.error} />

        {mode === 'subdeck' && (
          <form
            className="row"
            style={{ marginTop: 6 }}
            onSubmit={(e) => {
              e.preventDefault()
              if (subName.trim()) addSubdeck.run()
            }}
          >
            <span className="small" title={path}>
              New subdeck in “{shortPath(path)}”:
            </span>
            <input className="grow" value={subName} onChange={(e) => setSubName(e.target.value)} autoFocus placeholder="Subdeck name" aria-label={`New subdeck name in ${path}`} />
            <button className="btn small primary" type="submit" disabled={addSubdeck.busy || !subName.trim()}>
              Create
            </button>
            <button className="btn small" type="button" onClick={cancel}>
              Cancel
            </button>
          </form>
        )}
        <ErrorNotice error={addSubdeck.error} />

        {mode === 'move' && (
          <form
            className="row"
            style={{ marginTop: 6 }}
            onSubmit={(e) => {
              e.preventDefault()
              if (target !== deck.parent_id) move.run()
            }}
          >
            <span className="small" title={path}>
              Move “{shortPath(path)}” to
            </span>
            <DeckPicker mode="single" topLevel value={target} onChange={setTarget} exclude={notTargets} />
            <button className="btn small primary" type="submit" disabled={move.busy || target === deck.parent_id}>
              Move
            </button>
            <button className="btn small" type="button" onClick={cancel}>
              Cancel
            </button>
          </form>
        )}
        <ErrorNotice error={move.error} />

        {mode === 'delete' &&
          (cards === 0 && subdecks === 0 ? (
            <ConfirmPanel message={`Delete the empty deck “${shortPath(path)}”?`} busy={del.busy} onConfirm={() => del.run()} onCancel={cancel} />
          ) : (
            <ConfirmPanel
              message={
                <>
                  {ownCards > 0 ? (
                    <>
                      “{shortPath(path)}” has {ownCards} card{ownCards > 1 ? 's' : ''}. What should happen to {ownCards > 1 ? 'them' : 'it'}?
                    </>
                  ) : (
                    <>“{shortPath(path)}” has no cards of its own.</>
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
              onCancel={cancel}
            >
              <div className="col">
                {canMove &&
                  (ownCards > 0 ? (
                    <div className="row">
                      <label className="inline">
                        <input type="radio" checked={deleteMode === 'move'} onChange={() => setDeleteMode('move')} />
                        Move the cards to
                      </label>
                      <DeckPicker
                        mode="single"
                        value={moveTo}
                        onChange={(id) => {
                          setMoveTo(id)
                          setDeleteMode('move')
                        }}
                        exclude={notTargets}
                        placeholder="Choose a deck"
                      />
                      <span className="small">
                        then delete the deck{subdecks ? ' and move its subdecks up a level' : ''} (default; history and schedules are kept)
                      </span>
                    </div>
                  ) : (
                    <label className="inline">
                      <input type="radio" checked={deleteMode === 'move'} onChange={() => setDeleteMode('move')} />
                      Move the subdecks up a level, then delete the deck (default)
                    </label>
                  ))}
                <label className="inline">
                  <input type="radio" checked={deleteMode === 'delete_cards'} onChange={() => setDeleteMode('delete_cards')} />
                  {subdecks
                    ? 'Delete the deck, all its subdecks and their cards, including their marks, appeals and review history'
                    : 'Delete the deck and its cards, including their marks, appeals and review history'}
                </label>
              </div>
            </ConfirmPanel>
          ))}
        <ErrorNotice error={del.error} />
      </td>
      <td className="muted small" style={{ width: 150 }}>
        {cards} card{cards === 1 ? '' : 's'}
        {stats?.due ? ` · ${stats.due} due` : ''}
      </td>
      <td style={{ width: 280, textAlign: 'right' }}>
        {mode === 'view' && (
          <span className="row deck-actions">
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
                  aria-label={`State of ${path}`}
                >
                  {control.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="btn small" onClick={() => open('rename')}>
              Rename
            </button>
            <button className="btn small" onClick={() => open('subdeck')}>
              New subdeck
            </button>
            <button className="btn small" onClick={() => open('move')}>
              Move to…
            </button>
            <button className="btn small danger" onClick={() => open('delete')}>
              Delete
            </button>
          </span>
        )}
      </td>
    </tr>
  )
}
