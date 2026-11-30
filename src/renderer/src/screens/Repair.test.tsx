import { StrictMode, useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CHAT_TRANSCRIPT_MAX } from '@shared/ipc'
import type { ChatMessage, QuestionReworkContext, RepairSession } from '@shared/types'
import { REWORK_TOO_LONG } from '../reworkPane'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { reworkTurn } from '../testing/fixtures'
import { QuestionReworkChat, RepairChat } from './Repair'

const context: QuestionReworkContext = { question: 'When did it end?', answer: '1945', wrong: ['1918'], reason: 'It is not clear which war the question means' }

/** A conversation already at the cap: alternating turns, ending with the assistant's reply. */
const fullTranscript: ChatMessage[] = Array.from({ length: CHAT_TRANSCRIPT_MAX }, (_, i) => ({
  role: i % 2 ? 'assistant' : 'user',
  content: i % 2 ? `Reply ${i}` : `Message ${i}`
}))

describe('QuestionReworkChat', () => {
  it('shows the too-long notice, keeps the typed text and sends nothing when the transcript is full', async () => {
    const api = stubApi({ 'repair:reworkQuestion': () => ({ transcript: fullTranscript, options: null }) })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <QuestionReworkChat context={context} onAccept={vi.fn()} onClose={vi.fn()} />
      </StrictMode>
    )
    const box = await screen.findByPlaceholderText('Say what the question should ask…')
    // Let StrictMode's opening turns finish before counting them.
    await settle()
    const opened = api.callsTo('repair:reworkQuestion').length
    expect(opened).toBeGreaterThan(0)
    expect(screen.queryByText(REWORK_TOO_LONG)).toBeNull()

    await user.type(box, 'It is about the Cold War')
    await user.click(screen.getByRole('button', { name: 'Send' }))

    expect(screen.getByText(REWORK_TOO_LONG)).toBeTruthy()
    expect((box as HTMLInputElement).value).toBe('It is about the Cold War')
    await settle()
    expect(api.callsTo('repair:reworkQuestion')).toHaveLength(opened)
  })
})

/** A button that opens (and, when open, holds) a chat, as a screen would. */
function Host({ chat }: { chat: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button onClick={() => setOpen(true)}>Open chat</button>
      <button>Elsewhere</button>
      {open && chat(() => setOpen(false))}
    </div>
  )
}

const session = (over: Partial<RepairSession> = {}): RepairSession => ({
  id: 's',
  card_id: 'card-1',
  check_set_id: null,
  transcript: [{ role: 'assistant', content: 'The answer is vague.' }],
  options: [{ label: 'Retest', explanation: 'Try again.', action: 'regenerate' }],
  applied_action: null,
  created_at: '',
  closed_at: null,
  ...over
})

describe('repair chats from the keyboard', () => {
  it('QuestionReworkChat: focus goes to the reply box on open and after a reply; Esc closes it back to the opener', async () => {
    const api = stubApi({ 'repair:reworkQuestion': () => reworkTurn() })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <Host chat={(close) => <QuestionReworkChat context={context} onAccept={vi.fn()} onClose={close} />} />
      </StrictMode>
    )
    const opener = screen.getByRole('button', { name: 'Open chat' })
    opener.focus()
    await user.keyboard('{Enter}')
    const box = await screen.findByPlaceholderText('Say what the question should ask…')
    await waitFor(() => expect(document.activeElement).toBe(box))
    expect(screen.getByRole('button', { name: 'Use this question' })).toBeTruthy()

    await user.type(box, 'The Second World War')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    await settle()
    expect(api.callsTo('repair:reworkQuestion').at(-1)?.[1]).toHaveLength(2)
    expect(document.activeElement).toBe(box)

    await user.keyboard('{Escape}')
    expect(screen.queryByPlaceholderText('Say what the question should ask…')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })

  it('leaves focus alone when the user moved on before the reply box appeared', async () => {
    let answer: (t: unknown) => void = () => undefined
    stubApi({ 'repair:reworkQuestion': () => new Promise((r) => (answer = r)) })
    const user = userEvent.setup()
    render(<Host chat={(close) => <QuestionReworkChat context={context} onAccept={vi.fn()} onClose={close} />} />)
    screen.getByRole('button', { name: 'Open chat' }).focus()
    await user.keyboard('{Enter}')
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere' })
    elsewhere.focus()
    answer(reworkTurn())
    await screen.findByPlaceholderText('Say what the question should ask…')
    await settle()
    expect(document.activeElement).toBe(elsewhere)
  })

  it('RepairChat: Esc closes from the reply box, Ctrl+Enter applies nothing, and a blocked Apply keeps focus on Apply', async () => {
    const api = stubApi({
      'repair:open': () => session(),
      'repair:apply': () => ({ status: 'blocked', regression: { entries: [] } })
    })
    const user = userEvent.setup()
    const onApplied = vi.fn()
    render(
      <StrictMode>
        <Host chat={(close) => <RepairChat cardId="card-1" onApplied={onApplied} onClose={close} />} />
      </StrictMode>
    )
    const opener = screen.getByRole('button', { name: 'Open chat' })
    opener.focus()
    await user.keyboard('{Enter}')
    const box = await screen.findByPlaceholderText('Ask a question or describe what you want…')
    await waitFor(() => expect(document.activeElement).toBe(box))

    await user.keyboard('{Control>}{Enter}{/Control}{Meta>}{Enter}{/Meta}')
    await settle()
    expect(api.callsTo('repair:apply')).toHaveLength(0)

    // The option's Apply is an ordinary enabled button in the chat; Enter on it applies.
    const apply = screen.getByRole('button', { name: 'Apply' })
    apply.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('button', { name: 'Apply anyway' })
    await settle()
    expect(api.callsTo('repair:apply')).toEqual([['s', 0, false]])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Apply' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Apply anyway' }))

    box.focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByPlaceholderText('Ask a question or describe what you want…')).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(onApplied).not.toHaveBeenCalled()
  })

  it("takes Esc before the screen's own Esc handler", async () => {
    stubApi({ 'repair:reworkQuestion': () => reworkTurn() })
    const screenEsc = vi.fn()
    const onKey = (e: KeyboardEvent) => !e.defaultPrevented && e.key === 'Escape' && screenEsc()
    window.addEventListener('keydown', onKey)
    try {
      const user = userEvent.setup()
      const onClose = vi.fn()
      render(<QuestionReworkChat context={context} onAccept={vi.fn()} onClose={onClose} />)
      const box = await screen.findByPlaceholderText('Say what the question should ask…')
      box.focus()
      await user.keyboard('{Escape}')
      expect(onClose).toHaveBeenCalledTimes(1)
      expect(screenEsc).not.toHaveBeenCalled()
    } finally {
      window.removeEventListener('keydown', onKey)
    }
  })
})

describe('RepairChat opening', () => {
  it('shows a centred loading line, then a failure at the top whose Try again re-opens only when pressed', async () => {
    let fail = true
    let release = () => {}
    const api = stubApi({
      'repair:open': async () => {
        await new Promise<void>((r) => (release = r))
        if (fail) throw new Error('The assistant could not be reached')
        return session()
      }
    })
    const user = userEvent.setup()
    render(<RepairChat cardId="card-1" onApplied={vi.fn()} onClose={vi.fn()} />)
    const loading = await screen.findByText('Looking at this card…')
    expect(loading.classList.contains('repair-loading')).toBe(true)
    release()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/The assistant could not be reached/)
    // Nothing tries again by itself: every try is a model call.
    await settle()
    expect(api.callsTo('repair:open')).toHaveLength(1)
    fail = false
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(api.callsTo('repair:open')).toHaveLength(2)
    release()
    expect(await screen.findByPlaceholderText('Ask a question or describe what you want…')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
