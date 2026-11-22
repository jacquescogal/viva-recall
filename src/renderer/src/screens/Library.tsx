import { useEffect, useState } from 'react'
import type { Card, Deck } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { ConfirmPanel, ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'
import { EMPTY_FILTERS, filterCards, flagged, type LibraryFilters } from '../libraryFilter'

export { EMPTY_FILTERS, type LibraryFilters } from '../libraryFilter'

export function CardTable({ cards, nav, deckNames }: { cards: Card[]; nav: Nav; deckNames?: Map<string, string> }) {
  if (!cards.length) return <p className="muted">No cards.</p>
  return (
    <table>
      <thead>
        <tr>
          <th>Question</th>
          {deckNames && <th style={{ width: 160 }}>Deck</th>}
          <th style={{ width: 150 }}>Status</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((c) => (
          <tr key={c.id} className="clickable" onClick={() => nav({ name: 'card', id: c.id })}>
            <td>
              {c.question}
              {c.status_reason && flagged(c) && (
                <div className="small" style={{ color: 'var(--bad)' }}>
                  {c.status_reason}
                </div>
              )}
            </td>
            {deckNames && <td className="muted">{deckNames.get(c.deck_id) ?? ''}</td>}
            <td>
              <StatusBadge status={c.status} manual={c.manual_marking} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function LibraryScreen({
  nav,
  cardsVersion,
  filters,
  setFilters,
  flash
}: {
  nav: Nav
  cardsVersion: number
  filters: LibraryFilters
  setFilters: (f: LibraryFilters) => void
  flash?: string
}) {
  const cards = useAsync(() => call('cards:list', undefined), [cardsVersion])
  const { decks } = useDecks()
  const [managing, setManaging] = useState(false)
  const deckNames = new Map((decks ?? []).map((d) => [d.id, d.name]))
  const set = (patch: Partial<LibraryFilters>) => setFilters({ ...filters, ...patch })

  const all = cards.data ?? []
  const inDecks = filterCards(all, { ...filters, q: '', attentionOnly: false })
  const attention = inDecks.filter(flagged).length
  const shown = filterCards(all, filters)
  const filtering = filters.deckIds.length > 0 || !!filters.q.trim() || filters.attentionOnly

  // Once nothing needs attention (e.g. right after a repair), the attention-only filter would just show an empty list.
  useEffect(() => {
    if (cards.data && filters.attentionOnly && attention === 0) setFilters({ ...filters, attentionOnly: false })
  }, [cards.data, attention]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="spread">
        <h1>Library</h1>
        <button className="btn small" onClick={() => setManaging(!managing)}>
          {managing ? 'Done managing' : 'Manage decks'}
        </button>
      </div>

      {flash && (
        <div className="notice ok spread">
          <span>{flash}</span>
          <button className="btn small" onClick={() => nav({ name: 'library' })} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      {managing && <ManageDecks />}

      <div className="toolbar">
        <DeckPicker mode="multi" value={filters.deckIds} onChange={(deckIds) => set({ deckIds })} create showDue />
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
          (shown.length || !filtering ? (
            <CardTable cards={shown} nav={nav} deckNames={deckNames} />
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
  )
}

function ManageDecks() {
  const { decks, stats } = useDecks()
  return (
    <Panel title="Manage decks">
      {decks && decks.length === 0 && <p className="muted">No decks yet. Create one from the deck picker below or on Write cards.</p>}
      <table>
        <tbody>
          {decks?.map((d) => (
            <DeckRow key={d.id} deck={d} stats={stats[d.id]} others={decks.filter((x) => x.id !== d.id)} />
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

function DeckRow({ deck, stats, others }: { deck: Deck; stats?: { cards: number; due: number }; others: Deck[] }) {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view')
  const [name, setName] = useState(deck.name)
  const [deleteMode, setDeleteMode] = useState<'move' | 'delete_cards'>(others.length ? 'move' : 'delete_cards')
  const [moveTo, setMoveTo] = useState<string | null>(null)
  const cards = stats?.cards ?? 0

  const rename = useAction(async () => {
    await call('decks:rename', deck.id, name)
    setMode('view')
  })
  const del = useAction(async () => {
    if (!cards) await call('decks:delete', deck.id, undefined)
    else if (deleteMode === 'move') await call('decks:delete', deck.id, { mode: 'move', to: moveTo! })
    else await call('decks:delete', deck.id, { mode: 'delete_cards' })
  })

  return (
    <tr>
      <td>
        {mode === 'rename' ? (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              if (name.trim()) rename.run()
            }}
          >
            <input className="grow" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            <button className="btn small primary" type="submit" disabled={rename.busy || !name.trim()}>
              Save
            </button>
            <button
              className="btn small"
              type="button"
              onClick={() => {
                setMode('view')
                setName(deck.name)
                rename.setError(undefined)
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <b>{deck.name}</b>
        )}
        <ErrorNotice error={rename.error} />
        {mode === 'delete' &&
          (cards === 0 ? (
            <ConfirmPanel message={`Delete the empty deck “${deck.name}”?`} busy={del.busy} onConfirm={() => del.run()} onCancel={() => setMode('view')} />
          ) : (
            <ConfirmPanel
              message={
                <>
                  “{deck.name}” has {cards} card{cards > 1 ? 's' : ''}. What should happen to {cards > 1 ? 'them' : 'it'}?
                </>
              }
              confirmLabel={deleteMode === 'move' ? 'Move and delete deck' : `Delete deck and ${cards} card${cards > 1 ? 's' : ''}`}
              typeToConfirm={deleteMode === 'delete_cards' ? deck.name : undefined}
              disabled={deleteMode === 'move' && !moveTo}
              busy={del.busy}
              onConfirm={() => del.run()}
              onCancel={() => setMode('view')}
            >
              <div className="col">
                {others.length > 0 && (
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
                      exclude={[deck.id]}
                      placeholder="Choose a deck"
                    />
                    <span className="small">then delete the deck (default; history and schedules are kept)</span>
                  </div>
                )}
                <label className="inline">
                  <input type="radio" checked={deleteMode === 'delete_cards'} onChange={() => setDeleteMode('delete_cards')} />
                  Delete the deck and its cards, including their marks, appeals and review history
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
      <td style={{ width: 160, textAlign: 'right' }}>
        {mode === 'view' && (
          <span className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn small" onClick={() => setMode('rename')}>
              Rename
            </button>
            <button className="btn small danger" onClick={() => setMode('delete')}>
              Delete
            </button>
          </span>
        )}
      </td>
    </tr>
  )
}
