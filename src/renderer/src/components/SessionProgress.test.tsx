import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { progressText, SessionProgress } from './SessionProgress'

const fill = (bar: HTMLElement) => (bar.querySelector('.session-progress-fill') as HTMLElement).style.width

describe('progressText', () => {
  it('counts unfinished cards as left, including the current one until it is finished', () => {
    expect(progressText(3, 2, 12)).toBe('Card 3 of 12 · 10 left')
    expect(progressText(3, 3, 12)).toBe('Card 3 of 12 · 9 left')
    expect(progressText(1, 0, 12)).toBe('Card 1 of 12 · 12 left')
    expect(progressText(12, 11, 12)).toBe('Card 12 of 12 · 1 left')
    expect(progressText(12, 12, 12)).toBe('Card 12 of 12 · 0 left')
    expect(progressText(1, 1, 1)).toBe('Card 1 of 1 · 0 left')
  })
})

describe('SessionProgress', () => {
  it('fills by cards finished and exposes progressbar values matching the popup', () => {
    render(<SessionProgress done={2} current={3} total={12} />)
    const bar = screen.getByRole('progressbar')
    expect(fill(bar)).toBe(`${(2 / 12) * 100}%`)
    expect(bar.getAttribute('aria-valuemin')).toBe('0')
    expect(bar.getAttribute('aria-valuemax')).toBe('12')
    expect(bar.getAttribute('aria-valuenow')).toBe('2')
    expect(bar.getAttribute('aria-valuetext')).toBe('Card 3 of 12 · 10 left')
  })

  it('is empty on the first card and full once the last is done', () => {
    const { rerender } = render(<SessionProgress done={0} current={1} total={12} />)
    expect(fill(screen.getByRole('progressbar'))).toBe('0%')
    rerender(<SessionProgress done={12} current={12} total={12} />)
    expect(fill(screen.getByRole('progressbar'))).toBe('100%')
  })

  it('shows the popup on hover and hides it on leave', async () => {
    const user = userEvent.setup()
    render(<SessionProgress done={2} current={3} total={12} />)
    const bar = screen.getByRole('progressbar')
    expect(screen.queryByRole('tooltip')).toBeNull()
    await user.hover(bar)
    const tip = screen.getByRole('tooltip')
    expect(tip.textContent).toBe('Card 3 of 12 · 10 left')
    expect(bar.getAttribute('aria-describedby')).toBe(tip.id)
    await user.unhover(bar)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('hides the popup on Escape while hovered', async () => {
    const user = userEvent.setup()
    render(<SessionProgress done={2} current={3} total={12} />)
    await user.hover(screen.getByRole('progressbar'))
    expect(screen.getByRole('tooltip')).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('hides the popup on Escape while focused', async () => {
    const user = userEvent.setup()
    render(<SessionProgress done={2} current={3} total={12} />)
    await user.tab()
    expect(screen.getByRole('tooltip')).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('progressbar'))
  })

  it('shows the popup on keyboard focus and hides it on blur', async () => {
    const user = userEvent.setup()
    render(
      <>
        <SessionProgress done={2} current={3} total={12} />
        <button>after</button>
      </>
    )
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('progressbar'))
    expect(screen.getByRole('tooltip').textContent).toBe('Card 3 of 12 · 10 left')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'after' }))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})
