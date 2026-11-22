import { useState } from 'react'
import type { Card } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'

export function CardTable({ cards, nav }: { cards: Card[]; nav: Nav }) {
  if (!cards.length) return <p className="muted">No cards.</p>
  return (
    <table>
      <thead>
        <tr>
          <th>Question</th>
          <th style={{ width: 150 }}>Status</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((c) => (
          <tr key={c.id} className="clickable" onClick={() => nav({ name: 'card', id: c.id })}>
            <td>
              {c.question}
              {c.status_reason && (c.status === 'needs_attention' || c.status === 'failed') && (
                <div className="small" style={{ color: 'var(--bad)' }}>
                  {c.status_reason}
                </div>
              )}
            </td>
            <td>
              <StatusBadge status={c.status} manual={c.manual_marking} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function LibraryScreen({ nav, cardsVersion }: { nav: Nav; cardsVersion: number }) {
  const decks = useAsync(() => call('decks:list'), [])
  const due = useAsync(() => call('decks:dueCounts'), [cardsVersion])
  const [deckId, setDeckId] = useState<string | undefined>()
  const cards = useAsync(() => call('cards:list', deckId), [deckId, cardsVersion])
  const [name, setName] = useState('')
  const create = useAction(async () => {
    await call('decks:create', name.trim())
    setName('')
    decks.reload()
  })
  const attention = cards.data?.filter((c) => c.status === 'needs_attention') ?? []

  return (
    <div>
      <h1>Library</h1>
      <div className="grid2" style={{ gridTemplateColumns: '240px 1fr' }}>
        <Panel title="Decks">
          <div className="col">
            <button className={`btn small ${!deckId ? 'primary' : ''}`} onClick={() => setDeckId(undefined)}>
              All decks
            </button>
            {decks.data?.map((d) => (
              <button key={d.id} className={`btn small ${deckId === d.id ? 'primary' : ''}`} onClick={() => setDeckId(d.id)}>
                <span className="spread">
                  {d.name}
                  {due.data?.[d.id] ? <span className="badge info">{due.data[d.id]} due</span> : null}
                </span>
              </button>
            ))}
            <div className="row" style={{ marginTop: 8 }}>
              <input className="grow" placeholder="New deck" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn small" disabled={!name.trim()} onClick={() => create.run()}>
                Add
              </button>
            </div>
            <ErrorNotice error={create.error} />
          </div>
        </Panel>
        <div>
          {attention.length > 0 && (
            <div className="notice bad">
              <span className="bang">!</span> {attention.length} card{attention.length > 1 ? 's need' : ' needs'} attention and{' '}
              {attention.length > 1 ? 'are' : 'is'} held out of study until resolved.
            </div>
          )}
          <Panel title="Cards">
            <ErrorNotice error={cards.error} />
            {cards.data && <CardTable cards={cards.data} nav={nav} />}
          </Panel>
        </div>
      </div>
    </div>
  )
}
