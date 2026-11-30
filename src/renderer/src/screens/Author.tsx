import { useEffect, useRef, useState } from 'react'
import type { Card, QuestionReworkContext } from '@shared/types'
import { readTagText } from '@shared/tags'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { ImageTools, useImageInsert, type ImageField } from '../components/ImageInsert'
import { isHeldEnter, Kbd, keyAction, nothingFocused, useKey } from '../components/keyboard'
import { McqHint, McqOptionsEditor, type McqOptionsEditorHandle } from '../components/McqOptionsEditor'
import { NotesDrafts } from '../components/NotesDrafts'
import { Segmented } from '../components/Segmented'
import { StickyOption } from '../components/StickyOption'
import { ErrorNotice, ModelCallNote, Panel, useAction, useAsync } from '../components/ui'
import { draftErrors, freeTextHints, newDraft, toInputs } from '../mcqDraft'
import { flagged } from '../libraryFilter'
import { reworkPane, type ReworkPaneEvent } from '../reworkPane'
import { CardTable } from './Library'
import { QuestionReworkChat } from './Repair'

const SOURCES = [
  { value: 'write', label: 'Write' },
  { value: 'notes', label: 'From notes' }
] as const
const CARD_MODES = [
  { value: 'free', label: 'Free text' },
  { value: 'mcq', label: 'Multiple choice' }
] as const
type CardMode = (typeof CARD_MODES)[number]['value']

/** Beside Submit for a free-text card that gets generated checks: what Submit asks for, and what it costs. */
export const SUBMIT_COST_NOTE = "Submitting asks the check generator for this card's checks (one model call per card)."

/** Beside "Also make 2 reworded questions": what it asks for, and what it costs. */
export const VARIANTS_COST_NOTE = 'Asks the check generator for 2 reworded questions (one more model call per card).'

/** The status line after a free-text card is saved with Mark these myself checked. */
export const SELF_MARKED_SAVED = 'Saved as self-marked: no checks will be generated.'

/** Still being worked on: queued or generating checks, or being fixed by the repair assistant (whatever its status). */
const inProgress = (c: Card) => !!c.fixing || c.status === 'queued' || c.status === 'generating'

const GROUPS: { title: string; has: (c: Card) => boolean }[] = [
  { title: 'Needs attention', has: (c) => flagged(c) && c.status === 'needs_attention' },
  { title: 'Failed', has: (c) => flagged(c) && c.status === 'failed' },
  { title: 'Still generating', has: inProgress },
  { title: 'Ready', has: (c) => !c.fixing && c.status === 'ready' }
]

export function AuthorScreen({ nav, cardsVersion, mcqRows }: { nav: Nav; cardsVersion: number; /** Rows a new multiple-choice draft starts with (the setting). */ mcqRows: number }) {
  const [since] = useState(() => new Date().toISOString())
  const { decks } = useDecks()
  const [deckId, setDeckId] = useState<string | null>(null)
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')
  const [mode, setMode] = useState<CardMode>('free')
  // Kept across cards and card types until the user changes it.
  const [tagsText, setTagsText] = useState('')
  // Mark these myself: free-text cards are saved self-marked (no generation). Kept like Tags; free text only.
  const [selfMark, setSelfMark] = useState(false)
  // Also make 2 reworded questions: free-text cards ask for them when saved (one more model call each). Kept like Tags.
  const [variants, setVariants] = useState(false)
  // The status line after a save (set only by a self-marked save, cleared by any other). `n` counts saves, so each
  // self-marked save puts a new text node in the live region and is announced again, even with the same text.
  const [saved, setSaved] = useState<{ text: string; n: number }>({ text: '', n: 0 })
  const announceSaved = (text: string) => setSaved((s) => ({ text, n: s.n + 1 }))
  // Write one card at a time, or draft cards from pasted notes.
  const [source, setSource] = useState<'write' | 'notes'>('write')
  const [mcq, setMcq] = useState(() => newDraft(mcqRows))
  const [ended, setEnded] = useState(false)
  // Generate is filling the multiple-choice rows: the question, card type and Submit are locked.
  const [generating, setGenerating] = useState(false)
  // The question rework chat for an unclear-question decline, on the unsaved draft.
  const [rework, setRework] = useState<QuestionReworkContext | null>(null)
  const pane = (e: ReworkPaneEvent<QuestionReworkContext>) => setRework((r) => reworkPane(r, e))
  const qRef = useRef<HTMLTextAreaElement>(null)
  const aRef = useRef<HTMLTextAreaElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const optionsRef = useRef<McqOptionsEditorHandle>(null)
  // "Fix with assistant" (reading "Close assistant" while the chat is open) is handed over by the editor when pressed,
  // and the chat returns focus to it on close.
  const chatOpener = useRef<HTMLElement | null>(null)
  const session = useAsync(() => call('cards:since', since), [cardsVersion])

  useEffect(() => {
    if (!deckId && decks?.length) setDeckId(decks[0].id)
  }, [decks, deckId])

  const mcqErrors = mode === 'mcq' ? draftErrors(question, mcq) : []
  // What Submit waits for, said beside it while it is disabled (an invalid tag says so at the Tags field).
  const hints = [...(deckId ? [] : ['Choose a deck']), ...(mode === 'mcq' ? mcqErrors : freeTextHints(question, answer))]
  // One read of the Tags text gives both the inline problem and the tags Submit saves.
  const tagRead = readTagText(tagsText)
  const tagIssue = tagRead.problem
  const cardReady = mode === 'mcq' ? mcqErrors.length === 0 : !!question.trim() && !!answer.trim()
  const canSubmit = !generating && !!deckId && !tagIssue && cardReady

  const submit = useAction(async () => {
    // Cleared as the save starts, so a failed save never shows the last save's line next to its error.
    announceSaved('')
    const tags = tagRead.tags ?? []
    if (mode === 'mcq') {
      await call('cards:createMcq', deckId!, question, toInputs(mcq), tags)
      setMcq(newDraft(mcqRows))
      pane({ type: 'submit' })
    } else {
      // Options only when there is one to send, so a plain card is the same 4-argument call as before.
      const opts = { ...(selfMark && { manual: true }), ...(variants && { variants: true }) }
      if (selfMark || variants) await call('cards:create', deckId!, question, answer, tags, opts)
      else await call('cards:create', deckId!, question, answer, tags)
      setAnswer('')
      if (selfMark) announceSaved(SELF_MARKED_SAVED)
    }
    setQuestion('')
    qRef.current?.focus()
    session.reload()
  })
  const retry = useAction(async (c: Card) => {
    await call('cards:regenerate', c.id)
    session.reload()
  })

  const cards = session.data ?? []
  const pending = cards.filter(inProgress).length

  // Back on the form (first load or after the session review): start in the Question.
  useEffect(() => {
    // Only on returning to the form: switching card type leaves focus on the card type bar.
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
    if (!question.trim()) return
    if (mode === 'mcq') optionsRef.current?.focus(0)
    else aRef.current?.focus()
  }
  const onAnswerKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!answer.trim()) return
    if (!question.trim()) qRef.current?.focus()
    else formRef.current?.requestSubmit()
  }

  const onTagsKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    // Always handled here, so the form's own Enter submission can't bypass these rules.
    e.preventDefault()
    if (canSubmit) formRef.current?.requestSubmit()
    else if (!tagIssue) qRef.current?.focus()
  }

  const reworking = source === 'write' && mode === 'mcq' && !ended && rework !== null
  // The rework chat belongs to the question it was opened for: switching card type or editing the
  // question discards it, so switching back can't start a new chat and a late choice can't overwrite an edit.
  const switchMode = (m: CardMode) => {
    pane({ type: 'modeSwitch', from: mode, to: m })
    setMode(m)
  }
  const switchSource = (s: 'write' | 'notes') => {
    if (s === 'notes') pane({ type: 'close' })
    setSource(s)
  }
  const editQuestion = (q: string) => {
    setQuestion(q)
    pane({ type: 'questionEdit' })
  }
  // The card type's text fields take pasted, dropped and picked images.
  const imageFields: ImageField[] = [
    { key: 'question', label: 'Question', ref: qRef, value: question, set: editQuestion },
    ...(mode === 'free' ? [{ key: 'answer', label: 'Answer', ref: aRef, value: answer, set: setAnswer }] : [])
  ]
  const images = useImageInsert(imageFields)

  return (
    <div className={reworking ? 'with-pane' : undefined}>
    <div className="pane-main">
      <h1>Write cards</h1>
      {!ended && (
        <div style={{ marginBottom: 8 }}>
          <Segmented name="author-source" label="Source" value={source} options={SOURCES} disabled={generating} onChange={switchSource} />
        </div>
      )}
      {/* Hidden rather than unmounted, so unkept drafts survive switching to Write or ending the session. */}
      <div hidden={ended || source !== 'notes'}>
        <Panel>
          <div className="col">
            {source === 'notes' && (
              <div className="field">
                <span className="field-label">Deck</span>
                <DeckPicker mode="single" value={deckId} onChange={setDeckId} create />
              </div>
            )}
            <NotesDrafts deckId={deckId} onSaved={session.reload} />
          </div>
        </Panel>
      </div>
      {!ended && source === 'write' && (
        <Panel>
            <form
              ref={formRef}
              className="col"
              onSubmit={(e) => {
                e.preventDefault()
                // Held while an image is being added, so the card can't be saved without it.
                if (canSubmit && !submit.busy && !images.busy) submit.run()
              }}
            >
              <div className="field">
                <span className="field-label">Deck</span>
                <DeckPicker mode="single" value={deckId} onChange={setDeckId} create />
                {decks?.length === 0 && <span className="small muted">Type a name in the deck box to create your first deck.</span>}
              </div>
              <div>
                <Segmented name="card-mode" label="Card type" value={mode} options={CARD_MODES} disabled={generating} onChange={switchMode} />
              </div>
              <label>
                Question
                <textarea ref={qRef} value={question} disabled={generating} onChange={(e) => editQuestion(e.target.value)} onKeyDown={onQuestionKey} {...images.bind('question')} placeholder="Ask one thing, in words that make sense weeks from now." />
              </label>
              {mode === 'free' ? (
                <label>
                  Answer (the authority for marking)
                  <textarea ref={aRef} value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={onAnswerKey} {...images.bind('answer')} placeholder="Write the complete answer you expect, in 2–4 points." />
                </label>
              ) : (
                <McqOptionsEditor
                  ref={optionsRef}
                  question={question}
                  draft={mcq}
                  onChange={setMcq}
                  valid={canSubmit}
                  onSubmit={() => formRef.current?.requestSubmit()}
                  onBusyChange={setGenerating}
                  onFixQuestion={(context, opener) => {
                    chatOpener.current = opener
                    pane({ type: 'open', rework: context })
                  }}
                  fixing={reworking}
                  onCloseFix={() => pane({ type: 'close' })}
                />
              )}
              <ImageTools images={images} />
              <div className="write-sticky">
                <div className="field write-tags">
                  <label>
                    Tags
                    <input
                      type="text"
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      onKeyDown={onTagsKey}
                      placeholder="Space-separated, e.g. bio ch-4 · kept for the next cards"
                      autoComplete="off"
                      spellCheck={false}
                      aria-invalid={tagIssue ? true : undefined}
                      aria-describedby={tagIssue ? 'write-tags-error' : undefined}
                    />
                  </label>
                  {tagIssue && (
                    <span id="write-tags-error" className="small write-tags-error" role="alert">
                      {tagIssue}
                    </span>
                  )}
                </div>
                {/* Options kept for the next cards, beside Tags. Multiple-choice cards never generate checks, so self-marking is free text only. */}
                {mode === 'free' && (
                  <div className="row write-sticky-options">
                    <StickyOption label="Mark these myself" checked={selfMark} onChange={setSelfMark} />
                    <StickyOption label="Also make 2 reworded questions" checked={variants} onChange={setVariants} description={VARIANTS_COST_NOTE} />
                  </div>
                )}
              </div>
              <ErrorNotice error={submit.error} />
              <div className="row">
                <button
                  className="btn primary"
                  type="submit"
                  disabled={submit.busy || !canSubmit}
                  aria-disabled={images.busy || undefined}
                  aria-describedby={[hints.length ? 'write-submit-hint' : '', mode === 'free' && !selfMark ? 'write-submit-cost' : ''].filter(Boolean).join(' ') || undefined}
                >
                  Submit and write the next<Kbd>↵</Kbd>
                </button>
                {cards.length > 0 && (
                  <button className="btn" type="button" onClick={() => setEnded(true)}>
                    End session<Kbd>Esc</Kbd>
                  </button>
                )}
                {/* What Submit still waits for, then what it does: one line each. */}
                <span className="write-submit-notes">
                  <McqHint id="write-submit-hint" errors={hints} />
                  {mode === 'mcq' ? (
                    !hints.length && <span className="muted small">Multiple-choice cards need no generated checks.</span>
                  ) : selfMark ? (
                    <span className="muted small">You mark these cards yourself; no checks are generated.</span>
                  ) : (
                    <ModelCallNote id="write-submit-cost">{SUBMIT_COST_NOTE}</ModelCallNote>
                  )}
                </span>
                {/* Always rendered, so the live region exists before its text changes; the keyed child is new per save. */}
                <span className="small write-saved" role="status">
                  {saved.text && <span key={saved.n}>{saved.text}</span>}
                </span>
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
        const list = cards.filter(g.has)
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
      {reworking && (
        <aside className="repair-pane">
          <QuestionReworkChat
            context={rework}
            onAccept={(q) => {
              setQuestion(q)
              pane({ type: 'accept' })
              qRef.current?.focus()
            }}
            onClose={() => pane({ type: 'close' })}
            opener={chatOpener.current}
          />
        </aside>
      )}
    </div>
  )
}
