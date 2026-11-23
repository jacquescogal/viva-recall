import { useEffect, useRef, useState } from 'react'
import type { Card, CardStatus } from '@shared/types'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useKey } from '../components/keyboard'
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
  const { decks } = useDecks()
  const [deckId, setDeckId] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [ended, setEnded] = useState(false)
  const qRef = useRef<HTMLTextAreaElement>(null)
  const aRef = useRef<HTMLTextAreaElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const session = useAsync(() => call('cards:since', since), [cardsVersion])

  useEffect(() => {
    if (!deckId && decks?.length) setDeckId(decks[0].id)
  }, [decks, deckId])

  const submit = useAction(async () => {
    await call('cards:create', deckId!, question, answer)
    setQuestion('')
    setAnswer('')
    qRef.current?.focus()
    session.reload()
  })
  const retry = useAction(async (c: Card) => {
    await call('cards:regenerate', c.id)
    session.reload()
  })

  const cards = session.data ?? []
  const pending = cards.filter((c) => c.status === 'queued' || c.status === 'generating').length

  // Back on the form (first load or after the session review): start in the Question.
  useEffect(() => {
    if (!ended) qRef.current?.focus()
  }, [ended])

  // Esc ends the session once a card exists; on the review, Esc (or Enter with nothing focused) goes back.
  useKey(!ended && cards.length > 0, (e) => {
    if (keyAction(e) === 'escape') setEnded(true)
  })
  useKey(ended, (e) => {
    const a = keyAction(e)
    if (a === 'escape' || (a === 'enter' && nothingFocused())) {
      e.preventDefault()
      setEnded(false)
    }
  })

  const onQuestionKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (question.trim()) aRef.current?.focus()
  }
  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!answer.trim()) return
    if (!question.trim()) qRef.current?.focus()
    else formRef.current?.requestSubmit()
  }

  return (
    <div>
      <h1>Write cards</h1>
      {!ended && (
        <Panel>
            <form
              ref={formRef}
              className="col"
              onSubmit={(e) => {
                e.preventDefault()
                if (question.trim() && answer.trim() && deckId && !submit.busy) submit.run()
              }}
            >
              <div className="field">
                <span className="field-label">Deck</span>
                <DeckPicker mode="single" value={deckId} onChange={setDeckId} create />
                {decks?.length === 0 && <span className="small muted">Type a name in the deck box to create your first deck.</span>}
              </div>
              <label>
                Question
                <textarea ref={qRef} value={question} onChange={(e) => setQuestion(e.target.value)} onKeyDown={onQuestionKey} placeholder="Ask one thing, in words that make sense weeks from now." />
              </label>
              <label>
                Answer (the authority for marking)
                <textarea ref={aRef} value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={onAnswerKey} placeholder="Write the complete answer you expect, in 2–4 points." />
              </label>
              <ErrorNotice error={submit.error} />
              <div className="row">
                <button className="btn primary" type="submit" disabled={submit.busy || !question.trim() || !answer.trim() || !deckId}>
                  Submit and write the next<Kbd>↵</Kbd>
                </button>
                {cards.length > 0 && (
                  <button className="btn" type="button" onClick={() => setEnded(true)}>
                    End session<Kbd>Esc</Kbd>
                  </button>
                )}
                <span className="muted small">Checks are generated in the background; keep writing. Shift+↵ for a new line.</span>
              </div>
            </form>
        </Panel>
      )}

      {ended && (
        <div className="notice info spread">
          <span>
            Session review: {cards.length} card{cards.length === 1 ? '' : 's'}
            {pending > 0 ? ` · waiting for ${pending} to finish generating…` : ' · all generated'}
          </span>
          <button className="btn small" autoFocus onClick={() => setEnded(false)}>
            Keep writing<Kbd>↵</Kbd>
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
