import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import { deck } from '../testing/fixtures'
import { DeckHeader } from './DeckPane'

const DECKS = [deck({ id: 'bio', name: 'Biology' }), deck({ id: 'cells', name: 'Cells', parent_id: 'bio' }), deck({ id: 'chem', name: 'Chemistry' })]
const STATS = { bio: { cards: 5, due: 0 }, cells: { cards: 2, due: 0 }, chem: { cards: 1, due: 0 } }

const mount = () => {
  stubApi({ 'decks:list': () => DECKS, 'decks:stats': () => STATS })
  render(
    <DeckHeader
      deckId="bio"
      decks={DECKS}
      stats={STATS}
      form="delete"
      setForm={vi.fn()}
      onCreated={vi.fn()}
      onMoved={vi.fn()}
      onDeleted={vi.fn()}
      onNavigate={vi.fn()}
    />
  )
}

const radio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement

describe('DeckHeader delete dialog', () => {
  it('offers the choices as one stacked radio group with their full wording, Move first and selected', () => {
    mount()
    const group = screen.getByRole('radiogroup', { name: 'Delete choice' })
    expect(group.classList.contains('stacked')).toBe(true)
    const move = radio(/^Move the cards to another deck, then delete the deck and move its subdecks up a level/)
    const del = radio(/^Delete the deck, all its subdecks and their cards, including their marks, appeals and review history$/)
    expect(move.checked).toBe(true)
    expect(move.name).toBe(del.name)
    expect(move.name).not.toBe('')
    expect(screen.getByText('Move the cards to')).toBeTruthy()
  })

  it('moves the choice with an arrow key and shows the deck picker only while Move is selected', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(radio(/^Move the cards/))
    await user.keyboard('{ArrowDown}')
    expect(radio(/^Delete the deck/).checked).toBe(true)
    expect(screen.queryByText('Move the cards to')).toBeNull()
    expect(screen.getByLabelText('Type “Biology” to confirm')).toBeTruthy()

    await user.click(radio(/^Move the cards/))
    expect(screen.getByText('Move the cards to')).toBeTruthy()
    expect(screen.queryByLabelText('Type “Biology” to confirm')).toBeNull()
  })
})
