import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CHAT_TRANSCRIPT_MAX } from '@shared/ipc'
import type { ChatMessage, QuestionReworkContext } from '@shared/types'
import { REWORK_TOO_LONG } from '../reworkPane'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { QuestionReworkChat } from './Repair'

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
