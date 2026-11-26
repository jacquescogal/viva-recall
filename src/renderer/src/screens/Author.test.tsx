import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import { deck, reworkTurn, unclearDecline } from '../testing/fixtures'
import { settle } from '../testing/settle'
import { AuthorScreen } from './Author'

const reworkHeading = () => screen.queryByRole('heading', { name: 'Fix with assistant' })

describe('AuthorScreen question rework pane', () => {
  it('closes on switching to Free text and stays closed, with no new chat turn, on switching back', async () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'mcq:generateOptions': () => unclearDecline(),
      'repair:reworkQuestion': () => reworkTurn()
    })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={4} />
      </StrictMode>
    )

    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.type(screen.getByLabelText('Question'), 'When did it end?')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Fix with assistant' }))
    expect(await screen.findByText('Which war do you mean?')).toBeTruthy()
    expect(reworkHeading()).toBeTruthy()
    const turns = api.callsTo('repair:reworkQuestion').length

    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect(reworkHeading()).toBeNull()

    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    expect(reworkHeading()).toBeNull()
    // Give a stray chat mount a chance to request a turn before checking none was made.
    await settle()
    expect(api.callsTo('repair:reworkQuestion')).toHaveLength(turns)
  })
})
