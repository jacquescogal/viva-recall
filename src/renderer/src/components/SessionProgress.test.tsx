import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { progressText, SessionProgress } from './SessionProgress'

const fill = (bar: HTMLElement) => (bar.querySelector('.session-progress-fill') as HTMLElement).style.width

describe('progressText', () => {
  it('reads "Question i of n"', () => {
    expect(progressText(3, 12)).toBe('Question 3 of 12')
    expect(progressText(1, 1)).toBe('Question 1 of 1')
  })
})

describe('SessionProgress', () => {
  it('fills by done and shows "Question i of n" to the right of the bar', () => {
    render(<SessionProgress done={2} current={3} total={12} />)
    const bar = screen.getByRole('progressbar', { name: 'Session progress' })
    expect(fill(bar)).toBe(`${(2 / 12) * 100}%`)
    const text = screen.getByText('Question 3 of 12')
    // The text is the bar's next sibling, outside the progressbar.
    expect(bar.contains(text)).toBe(false)
    expect(bar.nextElementSibling).toBe(text)
  })

  it('exposes progressbar values with value text matching the visible text', () => {
    render(<SessionProgress done={2} current={3} total={12} label="Exam progress" />)
    const bar = screen.getByRole('progressbar', { name: 'Exam progress' })
    expect(bar.getAttribute('aria-valuemin')).toBe('0')
    expect(bar.getAttribute('aria-valuemax')).toBe('12')
    expect(bar.getAttribute('aria-valuenow')).toBe('2')
    expect(bar.getAttribute('aria-valuetext')).toBe('Question 3 of 12')
  })

  it('is empty with nothing done and full once all are done', () => {
    const { rerender } = render(<SessionProgress done={0} current={1} total={12} />)
    expect(fill(screen.getByRole('progressbar'))).toBe('0%')
    rerender(<SessionProgress done={12} current={12} total={12} />)
    expect(fill(screen.getByRole('progressbar'))).toBe('100%')
  })

  it('shows no popup on hover and is not a tab stop', async () => {
    const user = userEvent.setup()
    render(
      <>
        <SessionProgress done={2} current={3} total={12} />
        <button>after</button>
      </>
    )
    const bar = screen.getByRole('progressbar')
    await user.hover(bar)
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(bar.hasAttribute('tabindex')).toBe(false)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'after' }))
  })

  it('can show its own text, as the visible and the value text', () => {
    render(<SessionProgress done={1} current={1} total={4} label="Marking progress" text="1 of 4 marked" />)
    const bar = screen.getByRole('progressbar', { name: 'Marking progress' })
    expect(bar.getAttribute('aria-valuetext')).toBe('1 of 4 marked')
    expect(bar.nextElementSibling!.textContent).toBe('1 of 4 marked')
  })
})
