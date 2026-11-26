import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { itemLabel, QuestionNavigator, type NavigatorItem } from './QuestionNavigator'
import { SessionProgress } from './SessionProgress'

const items: NavigatorItem[] = [
  { position: 0, question: 'What does the mitochondrion make, and why does the cell need so much of it every second?', answered: true, flagged: false },
  { position: 1, question: 'Q2?', answered: false, flagged: true },
  { position: 2, question: 'Q3?', answered: false, flagged: false }
]

describe('itemLabel', () => {
  it('names the number, a snippet and the marks', () => {
    expect(itemLabel(items[0])).toBe('1. What does the mitochondrion make, and why does the cell nee… — answered')
    expect(itemLabel(items[1])).toBe('2. Q2? — unanswered, flagged')
  })
})

describe('QuestionNavigator', () => {
  it('sits in the progress tracker in place of its text', () => {
    render(
      <SessionProgress done={1} current={2} total={3}>
        <QuestionNavigator items={items} current={1} onJump={() => undefined} />
      </SessionProgress>
    )
    const button = screen.getByRole('button', { name: 'Question 2 of 3' })
    expect(button.classList.contains('session-progress-text')).toBe(true)
    expect(button.getAttribute('aria-haspopup')).toBe('listbox')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(document.querySelectorAll('.session-progress-text')).toHaveLength(1)
  })

  it('opens with ↓ at the current question, jumps with Enter, and Tab closes it', async () => {
    const user = userEvent.setup()
    const onJump = vi.fn()
    render(<QuestionNavigator items={items} current={1} onJump={onJump} />)
    await user.tab()
    await user.keyboard('{ArrowDown}')
    const list = screen.getByRole('listbox', { name: 'Questions' })
    expect(screen.getByRole('button', { name: 'Question 2 of 3' }).getAttribute('aria-expanded')).toBe('true')
    expect(list.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1].id)
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(onJump).toHaveBeenCalledWith(2)
    expect(screen.queryByRole('listbox')).toBeNull()
    await user.click(screen.getByRole('button'))
    await user.tab()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(onJump).toHaveBeenCalledTimes(1)
  })
})
