import { useEffect, useMemo, useState } from 'react'
import { deckPaths, deckTree, descendantIds } from '@shared/deckTree'
import type { Card, Deck, ImportMode, ImportResult } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { ConfirmPanel, ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'
import { EMPTY_FILTERS, filterCards, flagged, type LibraryFilters } from '../libraryFilter'
import { ImportPanel } from './ImportPanel'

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
  const [panel, setPanel] = useState<'none' | 'import' | 'manage'>('none')
  const toggle = (p: 'import' | 'manage') => setPanel(panel === p ? 'none' : p)
  const deckNames = useMemo(() => deckPaths(decks ?? []), [decks])
  const set = (patch: Partial<LibraryFilters>) => setFilters({ ...filters, ...patch })

  const all = cards.data ?? []
  const inDecks = filterCards(all, { ...filters, q: '', attentionOnly: false }, decks ?? [])
  const attention = inDecks.filter(flagged).length
  const shown = filterCards(all, filters, decks ?? [])
  const filtering = filters.deckIds.length > 0 || !!filters.q.trim() || filters.attentionOnly

  // Once nothing needs attention (e.g. right after a repair), the attention-only filter would just show an empty list.
  useEffect(() => {
    if (cards.data && filters.attentionOnly && attention === 0) setFilters({ ...filters, attentionOnly: false })
  }, [cards.data, attention]) // eslint-disable-line react-hooks/exhaustive-deps

  const exportCards = useAction(async () => {
    const res = await call('cards:export', shown.map((c) => c.id))
    if (res.saved) nav({ name: 'library', flash: `Exported ${res.count} card${res.count === 1 ? '' : 's'}` })
  })

  const onImported = (res: ImportResult, mode: ImportMode) => {
    setPanel('none')
    setFilters({ deckIds: res.deckIds, q: '', attentionOnly: false })
    const what = mode === 'generate' ? 'checks are being generated' : 'marked manually'
    nav({ name: 'library', flash: `Imported ${res.imported} card${res.imported === 1 ? '' : 's'} · ${what}` })
  }

  return (
    <div>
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
      <ErrorNotice error={exportCards.error} />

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
          (!all.length ? (
            <div className="row">
              <span className="muted">No cards yet. Write your first, or import them from a CSV or Anki export.</span>
              <button className="btn small" onClick={() => nav({ name: 'author' })}>
                Write cards
              </button>
              <button className="btn small" onClick={() => setPanel('import')}>
                Import
              </button>
            </div>
          ) : shown.length || !filtering ? (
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
  const rows = useMemo(() => deckTree(decks ?? []), [decks])
  const parents = useMemo(() => new Set((decks ?? []).map((d) => d.parent_id).filter(Boolean)), [decks])
  return (
    <Panel title="Manage decks">
      {decks && decks.length === 0 && <p className="muted">No decks yet. Create one from the deck picker below or on Write cards.</p>}
      <table>
        <tbody>
          {decks &&
            rows.map((r) => (
              <DeckRow
                key={r.deck.id}
                deck={r.deck}
                depth={r.depth}
                path={r.path}
                stats={stats[r.deck.id]}
                hasSubdecks={parents.has(r.deck.id)}
                otherDecks={decks.length - 1}
                // A deck can't move into itself or any of its subdecks.
                notTargets={[...descendantIds(decks, r.deck.id)]}
              />
            ))}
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
  stats,
  hasSubdecks,
  otherDecks,
  notTargets
}: {
  deck: Deck
  depth: number
  path: string
  stats?: { cards: number; due: number }
  hasSubdecks: boolean
  otherDecks: number
  notTargets: string[]
}) {
  const [mode, setMode] = useState<RowMode>('view')
  const [name, setName] = useState(deck.name)
  const [subName, setSubName] = useState('')
  const [target, setTarget] = useState<string | null>(deck.parent_id)
  const [deleteMode, setDeleteMode] = useState<'move' | 'delete_cards'>(otherDecks ? 'move' : 'delete_cards')
  const [moveTo, setMoveTo] = useState<string | null>(null)
  const cards = stats?.cards ?? 0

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
  const del = useAction(async () => {
    if (!cards) await call('decks:delete', deck.id, undefined)
    else if (deleteMode === 'move') await call('decks:delete', deck.id, { mode: 'move', to: moveTo! })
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
        </div>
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
            <span className="small">New subdeck in “{path}”:</span>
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
            <span className="small">Move “{path}” to</span>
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
          (hasSubdecks ? (
            <div className="notice bad spread" role="alert">
              <span>“{path}” has subdecks. Move or delete its subdecks first, then delete it.</span>
              <button className="btn small" onClick={cancel}>
                OK
              </button>
            </div>
          ) : cards === 0 ? (
            <ConfirmPanel message={`Delete the empty deck “${path}”?`} busy={del.busy} onConfirm={() => del.run()} onCancel={cancel} />
          ) : (
            <ConfirmPanel
              message={
                <>
                  “{path}” has {cards} card{cards > 1 ? 's' : ''}. What should happen to {cards > 1 ? 'them' : 'it'}?
                </>
              }
              confirmLabel={deleteMode === 'move' ? 'Move and delete deck' : `Delete deck and ${cards} card${cards > 1 ? 's' : ''}`}
              typeToConfirm={deleteMode === 'delete_cards' ? deck.name : undefined}
              disabled={deleteMode === 'move' && !moveTo}
              busy={del.busy}
              onConfirm={() => del.run()}
              onCancel={cancel}
            >
              <div className="col">
                {otherDecks > 0 && (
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
      <td style={{ width: 280, textAlign: 'right' }}>
        {mode === 'view' && (
          <span className="row deck-actions">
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
