import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Card } from '@shared/types'
import { stubApi } from '../testing/api'
import { deck, mcqCard, reworkTurn, unclearDecline } from '../testing/fixtures'
import { CardDetail } from './CardDetail'

const reworkHeading = () => screen.queryByRole('heading', { name: 'Fix with assistant' })

describe('CardDetail question rework pane', () => {
  it('closes when the question is edited', async () => {
    const api = stubApi({
      'cards:get': () => mcqCard(),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'mcq:generateOptions': () => unclearDecline(),
      'repair:reworkQuestion': () => reworkTurn()
    })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )

    // Leave a row empty so Generate is offered, then let it decline the question as unclear.
    await user.click(await screen.findByRole('button', { name: 'Add option' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Fix with assistant' }))
    expect(await screen.findByText('Which war do you mean?')).toBeTruthy()
    expect(reworkHeading()).toBeTruthy()
    expect(api.callsTo('repair:reworkQuestion')[0]?.[0]).toMatchObject({ question: 'When did it end?', reason: 'It is not clear which war the question means' })

    await user.type(screen.getByLabelText('Question'), ' (the war)')
    expect(reworkHeading()).toBeNull()
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('When did it end? (the war)')
  })
})

describe('CardDetail while a fix is processed', () => {
  const mountCard = (over: Partial<Card>) => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null, status: 'needs_attention', status_reason: 'Hard to mark', ...over }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )
  }

  it('shows "Fixing…" and no needs-attention notice', async () => {
    mountCard({ fixing: 'fixing', fixing_since: '2026-01-01T00:00:00.000Z' })
    expect(await screen.findByText('Fixing…')).toBeTruthy()
    expect(screen.queryByText('needs attention')).toBeNull()
    expect(screen.queryByText(/Hard to mark/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
  })

  it('shows "Regenerating…" for a regenerate fix', async () => {
    mountCard({ status: 'generating', status_reason: null, fixing: 'regenerating', fixing_since: '2026-01-01T00:00:00.000Z' })
    expect(await screen.findByText('Regenerating…')).toBeTruthy()
  })

  it('offers the fix again once the card needs attention', async () => {
    mountCard({ status_reason: "Fix didn't finish" })
    expect(await screen.findByRole('button', { name: 'Fix with assistant' })).toBeTruthy()
    expect(screen.getByText('needs attention')).toBeTruthy()
    expect(screen.getByText(/Fix didn't finish/)).toBeTruthy()
  })
})
