import { useEffect, useMemo, useRef, useState } from 'react'
import { deckPaths, shortPath } from '@shared/deckTree'
import type { Card, ImportMode, ImportResult } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckNav } from '../components/DeckNav'
import { DeckHeader, type DeckForm } from '../components/DeckPane'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'
import { commonAncestor, currentDeck, expandTo, importedInto, navRows, searchRows, selectFromSearch, subtreeCounts, toggleExpanded } from '../deckNav'
import { afterCreate, afterDelete, afterMove, importDefaults, type PaneSelection } from '../deckPane'
import { archivedNote, archivedPaths, isArchived } from '../deckStates'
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
  // Archived decks are loaded too, so the header's counts, delete dialog and name clashes cover them.
  const { decks, stats } = useDecks({ includeArchived: true })
  // The header's one inline slot: the import panel or one deck action form.
  const [panel, setPanel] = useState<'none' | 'import' | DeckForm>('none')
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
  // The panel's deck search shows its results instead of the tree, leaving `expanded` as it was.
  const [deckQuery, setDeckQuery] = useState('')
  const rows = useMemo(
    () => (deckQuery.trim() ? searchRows(decks ?? [], deckQuery, filters.showArchived) : navRows(decks ?? [], expanded, filters.showArchived)),
    [decks, expanded, filters.showArchived, deckQuery]
  )
  const counts = subtreeCounts(all, decks ?? [])
  // A deck action form belongs to the deck it was opened on; the import panel stays open.
  useEffect(() => setPanel((p) => (p === 'import' ? p : 'none')), [current])
  const select = (next: PaneSelection) => {
    setPanel('none')
    setFilters({ ...filters, deckId: next.deckId })
    setExpanded(next.expanded)
  }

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
  const importTitle = current ? `Import cards; those without a deck go into ${deckNames.get(current) ?? 'this deck'}` : undefined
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
        onSelect={(deckId) => {
          set({ deckId })
          // A deck picked from search results stays listed once the search is cleared.
          if (deckId && deckQuery.trim()) setExpanded(selectFromSearch(decks ?? [], expanded, deckId, true))
        }}
        onToggle={(id) => setExpanded(toggleExpanded(expanded, id))}
        query={deckQuery}
        onQuery={setDeckQuery}
      />
      <div className="library-pane">
        <DeckHeader
          deckId={current}
          decks={decks ?? []}
          stats={stats}
          form={panel === 'none' || panel === 'import' ? null : panel}
          setForm={(f) => setPanel(f ?? 'none')}
          onCreated={(d) => select(afterCreate(decks ?? [], expanded, d))}
          onMoved={(d) => select(afterMove(decks ?? [], expanded, d))}
          onDeleted={(id, mode) => select(afterDelete(decks ?? [], expanded, id, mode))}
        >
          <button className="btn small" onClick={() => setPanel(panel === 'import' ? 'none' : 'import')} title={importTitle}>
            {panel === 'import' ? 'Close import' : 'Import'}
          </button>
          <button className="btn small" disabled={!shown.length || exportCards.busy} onClick={() => exportCards.run()}>
            Export {shown.length} card{shown.length === 1 ? '' : 's'}…
          </button>
        </DeckHeader>
        <ErrorNotice error={exportCards.error || moveCards.error} />

        {flash && (
          <div className="notice ok spread">
            <span>{flash}</span>
            <button className="btn small" onClick={() => nav({ name: 'library' })} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}

        {panel === 'import' && (
          <ImportPanel
            cardsVersion={cardsVersion}
            defaults={importDefaults(current, filters.showArchived)}
            onClose={() => setPanel('none')}
            onImported={onImported}
          />
        )}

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
