import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatusBadge, VerdictBadge } from './ui'

const text = (el: React.ReactElement) => render(el).container.textContent

describe('StatusBadge', () => {
  it('shows nothing for a ready card, and only a small "Self-marked" badge for a ready self-marked one', () => {
    expect(text(<StatusBadge status="ready" />)).toBe('')
    const { container } = render(<StatusBadge status="ready" manual />)
    expect(container.textContent).toBe('Self-marked')
    expect(container.querySelector('.badge.self-marked')).toBeTruthy()
  })

  it('names the states that need a look in sentence case', () => {
    expect(text(<StatusBadge status="queued" />)).toBe('Queued')
    expect(text(<StatusBadge status="generating" />)).toBe('Generating…')
    expect(text(<StatusBadge status="needs_attention" />)).toBe('!Needs attention')
    expect(text(<StatusBadge status="failed" />)).toBe('Failed')
    expect(text(<StatusBadge status="ready" fixing="regenerating" />)).toBe('Regenerating…')
  })
})

describe('VerdictBadge', () => {
  it('is sentence case', () => {
    expect(text(<VerdictBadge verdict="correct" />)).toBe('Correct')
    expect(text(<VerdictBadge verdict="unsure" />)).toBe('Unsure')
  })
})
