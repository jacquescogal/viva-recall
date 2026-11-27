import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { deckPaths, shortPath } from '@shared/deckTree'
import { DEFAULT_LEECH, isLeech } from '@shared/leech'
import type { Card, DailyLimits, ImportMode, ImportResult } from '@shared/types'
import { call } from '../api'
import type { Nav, Route } from '../App'
import { DeckNav, useCardSearch } from '../components/DeckNav'
import { DeckHeader, SubdeckList, type DeckForm } from '../components/DeckPane'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { landOn, nothingFocused, useInlinePanel } from '../components/keyboard'
import { SuspensionBadge } from '../components/SuspensionBadge'
import { ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'
import { commonAncestor, currentDeck, expandTo, importedInto, navRows, searchRows, selectFromSearch, subtreeCounts, toggleExpanded } from '../deckNav'
import {
  afterCreate,
  afterDelete,
  afterMove,
  clearSearch,
  importDefaults,
  navigateTo,
  paneSections,
  relativeDeckNames,
  searching,
  sectionCount,
  sectionEmpty,
  subdeckRows,
  type PaneSelection
} from '../deckPane'
import { archivedNote, archivedPaths, isArchived } from '../deckStates'
import { filterCards, flagged, visibleCards, type LibraryFilters } from '../libraryFilter'
import { bulkMessage, filtersKey, movedMessage, moveExclude, NO_SELECTION, selectAllState, selectedShown, toggleAllShown, toggleId, type Selection } from '../librarySelection'
import { ImportPanel } from './ImportPanel'

export { EMPTY_FILTERS, type LibraryFilters } from '../libraryFilter'

type RowSelection = { selected: Selection; onChange: (s: Selection) => void }

/** A card's page, opened from the Library: Back returns to the Library with focus on that card's row. */
export const cardRoute = (id: string): Route => ({ name: 'card', id, back: { name: 'library', focusCard: id } })

export function CardTable({
  cards,
  nav,
  deckNames,
  deckLabels,
  selection,
  archivedDecks,
  leechThreshold = DEFAULT_LEECH.threshold
}: {
  cards: Card[]
  nav: Nav
  /** Full deck paths by id: shows the Deck column, with the full path as each cell's tooltip. */
  deckNames?: Map<string, string>
  /** What the Deck column shows instead of the full path (e.g. paths relative to the current deck); shortened like it. */
  deckLabels?: Map<string, string>
  selection?: RowSelection
  /** Ids of effectively archived decks, tagged "archived" in the deck column. */
  archivedDecks?: ReadonlySet<string>
  /** Lapses that make a ready card a leech: its row shows a "Leech" badge. */
  leechThreshold?: number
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
          <tr key={c.id} className="clickable" onClick={() => nav(cardRoute(c.id))}>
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
              {/* The row is clickable; the question gives keyboard users the same action. */}
              <button
                type="button"
                className="link card-link"
                data-card-link={c.id}
                onClick={(e) => {
                  e.stopPropagation()
                  nav(cardRoute(c.id))
                }}
              >
                {c.question}
              </button>
              {c.status_reason && flagged(c) && (
                <div className="small" style={{ color: 'var(--bad)' }}>
                  {c.status_reason}
                </div>
              )}
            </td>
            {deckNames && (
              <td className="muted" title={deckNames.get(c.deck_id)}>
                {shortPath(deckLabels?.get(c.deck_id) ?? deckNames.get(c.deck_id) ?? '')}
                {archivedDecks?.has(c.deck_id) && <span className="badge state archived">archived</span>}
              </td>
            )}
            <td>
              <StatusBadge status={c.status} manual={c.manual_marking} fixing={c.fixing} />
              <SuspensionBadge card={c} variant="row" />
              {isLeech(c, leechThreshold) && <span className="badge leech">Leech</span>}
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

/** The library has no cards at all: offer writing or importing some. */
function EmptyLibrary({ nav, onImport }: { nav: Nav; onImport: () => void }) {
  return (
    <div className="row">
      <span className="muted">No cards yet. Write your first, or import them from a CSV or Anki export.</span>
      <button className="btn small" onClick={() => nav({ name: 'author' })}>
        Write cards
      </button>
      <button className="btn small" onClick={onImport}>
        Import
      </button>
    </div>
  )
}

function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="row">
      <span className="muted">No cards match.</span>
      <button className="btn small" onClick={onClear}>
        Clear search
      </button>
    </div>
  )
}

/** One of the current deck's card sections: its title and count, and its table or empty state. */
function CardSection({
  title,
  kind,
  cards,
  total,
  narrowing,
  onClear,
  empty: emptyState,
  children
}: {
  title: string
  kind: 'own' | 'sub'
  cards: Card[]
  /** The section's cards before the search and attention filter. */
  total: number
  narrowing: boolean
  onClear: () => void
  /** Replaces the section's own empty message (e.g. the empty-library offer). */
  empty?: ReactNode
  children: ReactNode
}) {
  const empty = sectionEmpty(kind, cards.length, total)
  return (
    <Panel title={`${title} · ${sectionCount(cards.length, total, narrowing)}`}>
      {!empty ? children : empty.offerClear ? <NoMatch onClear={onClear} /> : (emptyState ?? <p className="muted">{empty.text}</p>)}
    </Panel>
  )
}

export function LibraryScreen({
  nav,
  cardsVersion,
  filters,
  setFilters,
  expanded,
  setExpanded,
  flash,
  focusCard,
  defaultLimits,
  leechThreshold = DEFAULT_LEECH.threshold
}: {
  nav: Nav
  cardsVersion: number
  filters: LibraryFilters
  setFilters: (f: LibraryFilters) => void
  /** Decks expanded in the deck navigation panel; kept by the caller with the filters. */
  expanded: string[]
  setExpanded: (ids: string[]) => void
  flash?: string
  /** The card whose row gets focus once listed (coming Back from its page, see `cardRoute`). */
  focusCard?: string
  /** The Settings daily limits, for the deck header's Study options. */
  defaultLimits: DailyLimits
  /** The saved leech threshold: leech rows get a badge, and "Leeches only" lists them. */
  leechThreshold?: number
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
  const inDeck = filterCards(all, { ...applied, q: '', attentionOnly: false, suspendedOnly: false, leechOnly: false }, decks ?? [])
  const attention = inDeck.filter(flagged).length
  const shown = filterCards(all, applied, decks ?? [], leechThreshold)
  // A search, the attention, suspended or leech filter is narrowing the card sections (their counts read "N of M").
  const narrowing = searching(filters)
  const sections = paneSections(shown, inDeck, current)
  const labels = useMemo(() => relativeDeckNames(decks ?? [], current), [decks, current])
  // The panel's deck search shows its results instead of the tree, leaving `expanded` as it was.
  const [deckQuery, setDeckQuery] = useState('')
  const rows = useMemo(
    () => (deckQuery.trim() ? searchRows(decks ?? [], deckQuery, filters.showArchived) : navRows(decks ?? [], expanded, filters.showArchived)),
    [decks, expanded, filters.showArchived, deckQuery]
  )
  const counts = subtreeCounts(all, decks ?? [])
  // Card text matches for the panel search arrive from main a moment after typing pauses; deck matches don't wait.
  const cardResults = useCardSearch(deckQuery, filters.showArchived, cardsVersion)
  // A card picked from the search opens; its deck becomes current (and stays listed), so Back shows it with the card.
  const openCard = (cardId: string, deckId: string) => {
    setFilters({ ...filters, deckId })
    setExpanded(selectFromSearch(decks ?? [], expanded, deckId, true))
    nav(cardRoute(cardId))
  }
  const subRows = subdeckRows(decks ?? [], current, filters.showArchived, counts, stats)
  // A deck action form belongs to the deck it was opened on; the import panel stays open.
  useEffect(() => setPanel((p) => (p === 'import' ? p : 'none')), [current])
  const select = (next: PaneSelection) => {
    setPanel('none')
    setFilters({ ...filters, deckId: next.deckId })
    setExpanded(next.expanded)
  }
  // A breadcrumb ancestor or a subdeck: like selecting it in the panel (filters kept, the import panel stays open).
  // The panel's deck search is cleared, so the tree shows and marks the new current deck.
  const go = (deckId: string) => {
    setDeckQuery('')
    const next = navigateTo(decks ?? [], expanded, deckId)
    setFilters({ ...filters, deckId: next.deckId })
    setExpanded(next.expanded)
  }

  // Back from a card: focus its row's question once it is listed, unless focus has moved on to something by then.
  const refocus = useRef(focusCard)
  useEffect(() => {
    const id = refocus.current
    if (!id || !cards.data || !decks) return
    const link = [...document.querySelectorAll<HTMLElement>('[data-card-link]')].find((el) => el.dataset.cardLink === id)
    refocus.current = undefined
    if (link && nothingFocused()) link.focus()
  })

  // Only shown cards can be selected; changing a filter starts a fresh selection.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION)
  const [picking, setPicking] = useState(false)
  const selectedIds = selectedShown(selection, shown.map((c) => c.id))
  const key = filtersKey(applied)
  useEffect(() => setSelection(NO_SELECTION), [key])
  useEffect(() => {
    if (!selectedIds.length) setPicking(false)
  }, [selectedIds.length])
  // The bulk picker: focus into it, Esc cancels. "Move to…" is replaced by the picker while it is open, so the hook's
  // trigger is gone by the time it closes: focus goes to the "Move to…" shown again here.
  const picker = useInlinePanel<HTMLSpanElement>(picking, () => setPicking(false))
  const moveButton = useRef<HTMLButtonElement>(null)
  const wasPicking = useRef(false)
  useEffect(() => {
    const closed = wasPicking.current && !picking
    wasPicking.current = picking
    const at = document.activeElement
    if (closed && (!at || at === document.body) && moveButton.current && !moveButton.current.disabled) moveButton.current.focus()
  }, [picking])

  const moveCards = useAction(async (deckId: string) => {
    await call('cards:move', selectedIds, deckId)
    setSelection(NO_SELECTION)
    setPicking(false)
    nav({ name: 'library', flash: movedMessage(selectedIds.length, deckNames.get(deckId) ?? 'the deck') })
  })

  // Bulk suspend, unsuspend and bury: like Move, the selection is cleared and a flash says what happened. The buttons
  // are then disabled, so focus moves to the flash (as a landing spot) before the route change would put it elsewhere.
  const flashRef = useRef<HTMLDivElement>(null)
  const focusFlash = useRef(false)
  useEffect(() => {
    if (!focusFlash.current || !flashRef.current) return
    focusFlash.current = false
    landOn(flashRef.current)
  })
  const bulk = useAction(async (action: 'suspend' | 'unsuspend' | 'bury') => {
    if (action === 'bury') await call('cards:bury', selectedIds, new Date().getTimezoneOffset())
    else await call('cards:suspend', selectedIds, action === 'suspend')
    setSelection(NO_SELECTION)
    focusFlash.current = true
    nav({ name: 'library', flash: bulkMessage(action, selectedIds.length) })
  })
  const runBulk = (action: 'suspend' | 'unsuspend' | 'bury') => () => !bulk.busy && selectedIds.length > 0 && bulk.run(action)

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
    setFilters({ deckId: target, q: '', attentionOnly: false, suspendedOnly: false, leechOnly: false, showArchived: filters.showArchived || archived.length > 0 })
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
        cardResults={cardResults}
        onOpenCard={(hit) => openCard(hit.id, hit.deck_id)}
      />
      <div className="library-pane">
        <DeckHeader
          deckId={current}
          decks={decks ?? []}
          stats={stats}
          defaultLimits={defaultLimits}
          form={panel === 'none' || panel === 'import' ? null : panel}
          setForm={(f) => setPanel(f ?? 'none')}
          onCreated={(d) => select(afterCreate(decks ?? [], expanded, d))}
          onMoved={(d) => select(afterMove(decks ?? [], expanded, d))}
          onDeleted={(id, mode) => select(afterDelete(decks ?? [], expanded, id, mode))}
          onNavigate={go}
        >
          <button className="btn small" onClick={() => setPanel(panel === 'import' ? 'none' : 'import')} title={importTitle}>
            {panel === 'import' ? 'Close import' : 'Import'}
          </button>
          <button className="btn small" disabled={!shown.length || exportCards.busy} onClick={() => exportCards.run()}>
            Export {shown.length} card{shown.length === 1 ? '' : 's'}…
          </button>
        </DeckHeader>
        <ErrorNotice error={exportCards.error || moveCards.error || bulk.error} />

        {flash && (
          <div className="notice ok spread" role="status" ref={flashRef}>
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
            <input type="checkbox" checked={filters.suspendedOnly} onChange={(e) => set({ suspendedOnly: e.target.checked })} />
            Suspended only
          </label>
          <label className="inline">
            <input type="checkbox" checked={filters.leechOnly} onChange={(e) => set({ leechOnly: e.target.checked })} />
            Leeches only
          </label>
          <label className="inline">
            <input type="checkbox" checked={filters.showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
          <span className="row selection-actions">
            {selectedIds.length > 0 && <span className="small">{selectedIds.length} selected</span>}
            {picking ? (
              <span className="row" ref={picker}>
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
              </span>
            ) : (
              <button ref={moveButton} className="btn small" disabled={!selectedIds.length} onClick={() => setPicking(true)}>
                Move to…
              </button>
            )}
            <button className="btn small" disabled={!selectedIds.length} onClick={runBulk('suspend')}>
              Suspend
            </button>
            <button className="btn small" disabled={!selectedIds.length} onClick={runBulk('unsuspend')}>
              Unsuspend
            </button>
            <button className="btn small" disabled={!selectedIds.length} onClick={runBulk('bury')}>
              Bury
            </button>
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

        <ErrorNotice error={cards.error} />
        {/* The deck's sections, below the header: Subdecks, In this deck, In subdecks (Decks and Cards for All decks). */}
        {decks && (
          <Panel title={`${current ? 'Subdecks' : 'Decks'} · ${subRows.length}`}>
            <SubdeckList
              rows={subRows}
              decks={decks}
              onOpen={go}
              empty={
                current
                  ? { text: 'No subdecks.', action: 'New subdeck', onAction: () => setPanel('subdeck') }
                  : { text: 'No decks yet.', action: 'New deck', onAction: () => setPanel('newdeck') }
              }
            />
          </Panel>
        )}

        {cards.data &&
          decks &&
          (current ? (
            <>
              <CardSection
                title="In this deck"
                kind="own"
                cards={sections.own}
                total={sections.ownTotal}
                narrowing={narrowing}
                onClear={() => setFilters(clearSearch(filters))}
                empty={!fetched.length ? <EmptyLibrary nav={nav} onImport={() => setPanel('import')} /> : undefined}
              >
                <CardTable cards={sections.own} nav={nav} selection={{ selected: selection, onChange: setSelection }}
                  leechThreshold={leechThreshold} />
              </CardSection>
              <CardSection title="In subdecks" kind="sub" cards={sections.sub} total={sections.subTotal} narrowing={narrowing} onClear={() => setFilters(clearSearch(filters))}>
                <CardTable
                  cards={sections.sub}
                  nav={nav}
                  deckNames={deckNames}
                  deckLabels={labels}
                  archivedDecks={archivedDecks}
                  selection={{ selected: selection, onChange: setSelection }}
                  leechThreshold={leechThreshold}
                />
              </CardSection>
            </>
          ) : (
            <Panel title={`Cards · ${sectionCount(shown.length, all.length, narrowing)}`}>
              {!fetched.length ? (
                <EmptyLibrary nav={nav} onImport={() => setPanel('import')} />
              ) : !all.length ? (
                <div className="row">
                  <span className="muted">Every card is in an archived deck.</span>
                  <button className="btn small" onClick={() => setShowArchived(true)}>
                    Show archived
                  </button>
                </div>
              ) : shown.length ? (
                <CardTable
                  cards={shown}
                  nav={nav}
                  deckNames={deckNames}
                  archivedDecks={archivedDecks}
                  selection={{ selected: selection, onChange: setSelection }}
                  leechThreshold={leechThreshold}
                />
              ) : (
                <NoMatch onClear={() => setFilters(clearSearch(filters))} />
              )}
            </Panel>
          ))}
      </div>
    </div>
  )
}
