import { useEffect, useRef, useState } from 'react'
import type { Card, QuestionReworkContext } from '@shared/types'
import { readTagText } from '@shared/tags'
import { call } from '../api'
import type { Nav } from '../App'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { ClozePreview, ImageTools, useImageInsert, type ImageField } from '../components/ImageInsert'
import { isHeldEnter, Kbd, keyAction, MAC, nothingFocused, useKey } from '../components/keyboard'
import { McqHint, McqOptionsEditor, type McqOptionsEditorHandle } from '../components/McqOptionsEditor'
import { NotesDrafts } from '../components/NotesDrafts'
import { Segmented } from '../components/Segmented'
import { ErrorNotice, Panel, useAction, useAsync } from '../components/ui'
import { draftErrors, newDraft, toInputs } from '../mcqDraft'
import { clozeSummary } from '../clozeDraft'
import { GAP_NEXT_KEYS, shortcutKeys } from '../shortcuts'
import { useGapShortcut } from '../useGapShortcut'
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
  { value: 'mcq', label: 'Multiple choice' },
  { value: 'cloze', label: 'Cloze' }
] as const
type CardMode = (typeof CARD_MODES)[number]['value']
/** The gap shortcut, as the Passage placeholder writes it (the same form as the shortcuts help). */
const GAP_KEY = shortcutKeys(GAP_NEXT_KEYS, MAC)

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
  // Cloze mode's fields.
  const [passage, setPassage] = useState('')
  const [extra, setExtra] = useState('')
  // Kept across cards and card types until the user changes them.
  const [reverse, setReverse] = useState(false)
  const [tagsText, setTagsText] = useState('')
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
  const pRef = useRef<HTMLTextAreaElement>(null)
  const xRef = useRef<HTMLTextAreaElement>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const optionsRef = useRef<McqOptionsEditorHandle>(null)
  // "Fix with assistant" disables itself while the chat is open, so the chat can't find it as the focused element:
  // the editor hands it over when pressed, and the chat returns focus to it on close.
  const chatOpener = useRef<HTMLElement | null>(null)
  const session = useAsync(() => call('cards:since', since), [cardsVersion])

  useEffect(() => {
    if (!deckId && decks?.length) setDeckId(decks[0].id)
  }, [decks, deckId])

  const mcqErrors = mode === 'mcq' ? draftErrors(question, mcq) : []
  const cloze = mode === 'cloze' ? clozeSummary(passage) : null
  // One read of the Tags text gives both the inline problem and the tags Submit saves.
  const tagRead = readTagText(tagsText)
  const tagIssue = tagRead.problem
  const cardReady = mode === 'mcq' ? mcqErrors.length === 0 : mode === 'cloze' ? !!cloze?.ok : !!question.trim() && !!answer.trim()
  const canSubmit = !generating && !!deckId && !tagIssue && cardReady
  /** The card's first field: where writing starts and where focus returns after Submit. */
  const firstField = () => (mode === 'cloze' ? pRef.current : qRef.current)

  const submit = useAction(async () => {
    const tags = tagRead.tags ?? []
    if (mode === 'cloze') {
      await call('cards:createCloze', deckId!, passage, extra, tags)
      setPassage('')
      setExtra('')
      pRef.current?.focus()
      session.reload()
      return
    }
    if (mode === 'mcq') {
      await call('cards:createMcq', deckId!, question, toInputs(mcq), tags)
      setMcq(newDraft(mcqRows))
      pane({ type: 'submit' })
    } else {
      if (reverse) await call('cards:createReverse', deckId!, question, answer, tags)
      else await call('cards:create', deckId!, question, answer, tags)
      setAnswer('')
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
    if (!ended) firstField()?.focus()
    // Only on returning to the form: switching card type leaves focus on the card type bar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended])

  const gapKey = useGapShortcut(pRef, passage, setPassage)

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

  const onPassageKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (gapKey(e)) return
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (passage.trim()) xRef.current?.focus()
  }
  // Extra is optional: Enter in it submits a valid passage, even with Extra empty.
  const onExtraKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    e.preventDefault()
    if (!cloze?.ok) pRef.current?.focus()
    else formRef.current?.requestSubmit()
  }
  const onTagsKey = (e: React.KeyboardEvent) => {
    if (isHeldEnter(e)) return e.preventDefault()
    if (keyAction(e) !== 'enter') return
    // Always handled here, so the form's own Enter submission can't bypass these rules.
    e.preventDefault()
    if (canSubmit) formRef.current?.requestSubmit()
    else if (!tagIssue) firstField()?.focus()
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
  const imageFields: ImageField[] =
    mode === 'cloze'
      ? [
          { key: 'passage', label: 'Passage', ref: pRef, value: passage, set: setPassage },
          { key: 'extra', label: 'Extra', ref: xRef, value: extra, set: setExtra }
        ]
      : [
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
                if (canSubmit && !submit.busy) submit.run()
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
              {mode === 'cloze' ? (
                <>
                  <label>
                    Passage
                    <textarea
                      ref={pRef}
                      className="cloze-passage"
                      value={passage}
                      onChange={(e) => setPassage(e.target.value)}
                      onKeyDown={onPassageKey}
                      {...images.bind('passage')}
                      aria-describedby="write-cloze-hint"
                      placeholder={`Write a passage, select the words to hide and press ${GAP_KEY}: they become a gap like {{c1::text}}. Each gap number makes one card.`}
                    />
                  </label>
                  <label>
                    Extra (optional)
                    <textarea ref={xRef} className="cloze-extra" value={extra} onChange={(e) => setExtra(e.target.value)} onKeyDown={onExtraKey} {...images.bind('extra')} placeholder="Background or a source, kept with the passage." />
                  </label>
                </>
              ) : (
                <label>
                  Question
                  <textarea ref={qRef} value={question} disabled={generating} onChange={(e) => editQuestion(e.target.value)} onKeyDown={onQuestionKey} {...images.bind('question')} placeholder="Ask one thing, in words that make sense weeks from now." />
                </label>
              )}
              {mode === 'cloze' ? null : mode === 'free' ? (
                <>
                  <label>
                    Answer (the authority for marking)
                    <textarea ref={aRef} value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={onAnswerKey} {...images.bind('answer')} placeholder="Write the complete answer you expect, in 2–4 points." />
                  </label>
                  <label className="inline write-reverse">
                    <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} />
                    Also make the reverse card
                  </label>
                </>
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
                />
              )}
              <ImageTools images={images} preview={mode === 'cloze' ? <ClozePreview passage={passage} extra={extra} /> : undefined} />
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
              <ErrorNotice error={submit.error} />
              <div className="row">
                <button className="btn primary" type="submit" disabled={submit.busy || !canSubmit}>
                  Submit and write the next<Kbd>↵</Kbd>
                </button>
                {cards.length > 0 && (
                  <button className="btn" type="button" onClick={() => setEnded(true)}>
                    End session<Kbd>Esc</Kbd>
                  </button>
                )}
                {cloze ? (
                  <span id="write-cloze-hint" aria-live="polite">
                    {!deckId || !cloze.ok ? (
                      <McqHint errors={[...(deckId ? [] : ['Choose a deck']), ...(cloze.ok ? [] : cloze.errors)]} />
                    ) : (
                      <span className="muted small">{cloze.message}</span>
                    )}
                  </span>
                ) : mode === 'mcq' ? (
                  !deckId || mcqErrors.length ? (
                    <McqHint errors={[...(deckId ? [] : ['Choose a deck']), ...mcqErrors]} />
                  ) : (
                    <span className="muted small">Multiple-choice cards need no generated checks.</span>
                  )
                ) : (
                  <span className="muted small">Checks are generated in the background.</span>
                )}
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
