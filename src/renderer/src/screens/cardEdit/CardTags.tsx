import { useEffect, useRef, useState } from 'react'
import { readTagText } from '@shared/tags'
import { call } from '../../api'
import { isHeldEnter, keyAction } from '../../components/keyboard'
import { ErrorNotice, useAction } from '../../components/ui'

/**
 * The card's tags as space-separated text. Enter, or leaving the field after a change, saves them (tag rules in
 * src/shared/tags.ts) on the card; a broken rule is shown by the field and saves nothing.
 */
export function CardTags({ cardId, tags, onSaved }: { cardId: string; tags: string[]; onSaved: () => void }) {
  const saved = tags.join(' ')
  const [text, setText] = useState(saved)
  const [problem, setProblem] = useState<string | null>(null)
  // The field's text, for the reset effect; the tags last saved (or being or about to be saved), so Enter followed by
  // leaving the field saves once; and a save in flight with the latest list typed meanwhile, saved after it.
  const textNow = useRef(saved)
  textNow.current = text
  const savedNow = useRef(saved)
  savedNow.current = saved
  const last = useRef(saved)
  const shownFor = useRef(cardId)
  const saving = useRef(false)
  const queued = useRef<string[] | null>(null)
  // Another card, or tags changed elsewhere: show them. Not while saving (a reload between saves would undo what
  // was typed meanwhile) or over text typed since the last save.
  useEffect(() => {
    const otherCard = shownFor.current !== cardId
    shownFor.current = cardId
    if (!otherCard && (saving.current || textNow.current !== last.current)) return
    if (otherCard) queued.current = null
    setText(saved)
    setProblem(null)
    last.current = saved
  }, [cardId, saved])
  const save = useAction(async (list: string[]) => {
    await call('cards:setTags', [cardId], list)
    onSaved()
    return true
  })
  /** Saves the queued lists one after another; on a failure `last` goes back to the saved tags, so Enter retries. */
  const drain = async () => {
    saving.current = true
    try {
      for (let list = queued.current; list; list = queued.current) {
        queued.current = null
        if (!(await save.run(list))) {
          last.current = savedNow.current
          queued.current = null
        }
      }
    } finally {
      saving.current = false
    }
  }
  const commit = () => {
    const read = readTagText(text)
    setProblem(read.problem)
    if (!read.tags) return
    const list = read.tags
    const next = list.join(' ')
    setText(next)
    textNow.current = next
    if (next === last.current) return
    last.current = next
    queued.current = list
    if (!saving.current) void drain()
  }
  const hint = 'Separate tags with spaces; Enter saves them.'
  return (
    <div className="card-tags">
      <label htmlFor="card-tags-input">Tags</label>
      <input
        id="card-tags-input"
        className="grow"
        value={text}
        spellCheck={false}
        aria-invalid={!!problem}
        aria-describedby="card-tags-hint"
        onChange={(e) => {
          setText(e.target.value)
          setProblem(null)
        }}
        onKeyDown={(e) => {
          if (keyAction(e) !== 'enter') return
          e.preventDefault()
          if (!isHeldEnter(e)) commit()
        }}
        onBlur={() => commit()}
      />
      <span id="card-tags-hint" className={problem ? 'small bad-text' : 'small muted'}>
        {problem ?? hint}
      </span>
      <ErrorNotice error={save.error} />
    </div>
  )
}
