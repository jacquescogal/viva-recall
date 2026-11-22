import { useEffect, useRef, useState } from 'react'
import type { Card, CardStatus } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { ErrorNotice, Panel, useAction, useAsync } from '../components/ui'
import { CardTable } from './Library'

const GROUPS: { title: string; statuses: CardStatus[] }[] = [
  { title: 'Needs attention', statuses: ['needs_attention'] },
  { title: 'Failed', statuses: ['failed'] },
  { title: 'Still generating', statuses: ['queued', 'generating'] },
  { title: 'Ready', statuses: ['ready'] }
]

export function AuthorScreen({ nav, cardsVersion }: { nav: Nav; cardsVersion: number }) {
  const [since] = useState(() => new Date().toISOString())
  const decks = useAsync(() => call('decks:list'), [])
  const [deckId, setDeckId] = useState('')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [ended, setEnded] = useState(false)
  const qRef = useRef<HTMLTextAreaElement>(null)
  const session = useAsync(() => call('cards:since', since), [cardsVersion])

  useEffect(() => {
    if (!deckId && decks.data?.length) setDeckId(decks.data[0].id)
  }, [decks.data, deckId])

  const submit = useAction(async () => {
    await call('cards:create', deckId, question, answer)
    setQuestion('')
    setAnswer('')
    qRef.current?.focus()
    session.reload()
  })
  const newDeck = useAction(async () => {
    const d = await call('decks:create', 'My deck')
    decks.reload()
    setDeckId(d.id)
  })
  const retry = useAction(async (c: Card) => {
    await call('cards:regenerate', c.id)
    session.reload()
  })

  const cards = session.data ?? []
  const pending = cards.filter((c) => c.status === 'queued' || c.status === 'generating').length

  return (
    <div>
      <h1>Write cards</h1>
      {!ended && (
        <Panel>
          {decks.data && decks.data.length === 0 ? (
            <div className="row">
              <span className="muted">Create a deck first.</span>
              <button className="btn" onClick={() => newDeck.run()}>
                Create &quot;My deck&quot;
              </button>
            </div>
          ) : (
            <form
              className="col"
              onSubmit={(e) => {
                e.preventDefault()
                if (question.trim() && answer.trim() && deckId) submit.run()
              }}
            >
              <label>
                Deck
                <select value={deckId} onChange={(e) => setDeckId(e.target.value)}>
                  {decks.data?.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Question
                <textarea ref={qRef} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask one thing, in words that make sense weeks from now." />
              </label>
              <label>
                Answer (the authority for marking)
                <textarea value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Write the complete answer you expect, in 2–4 points." />
              </label>
              <ErrorNotice error={submit.error} />
              <div className="row">
                <button className="btn primary" type="submit" disabled={submit.busy || !question.trim() || !answer.trim() || !deckId}>
                  Submit and write the next
                </button>
                {cards.length > 0 && (
                  <button className="btn" type="button" onClick={() => setEnded(true)}>
                    End session
                  </button>
                )}
                <span className="muted small">Checks are generated in the background; keep writing.</span>
              </div>
            </form>
          )}
        </Panel>
      )}

      {ended && (
        <div className="notice info spread">
          <span>
            Session review: {cards.length} card{cards.length === 1 ? '' : 's'}
            {pending > 0 ? ` · waiting for ${pending} to finish generating…` : ' · all generated'}
          </span>
          <button className="btn small" onClick={() => setEnded(false)}>
            Keep writing
          </button>
        </div>
      )}

      <ErrorNotice error={retry.error} />
      {GROUPS.map((g) => {
        const list = cards.filter((c) => g.statuses.includes(c.status))
        if (!list.length) return null
        return (
          <Panel
            key={g.title}
            title={`${g.title} (${list.length})`}
            actions={
              g.title === 'Failed' ? (
                <button className="btn small" onClick={() => list.forEach((c) => retry.run(c))}>
                  Retry all
                </button>
              ) : undefined
            }
          >
            <CardTable cards={list} nav={nav} />
          </Panel>
        )
      })}
    </div>
  )
}
