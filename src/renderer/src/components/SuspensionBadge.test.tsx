import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { buriedUntilLabel, SuspensionBadge, suspendedLabel } from './SuspensionBadge'

describe('SuspensionBadge', () => {
  const now = new Date(2026, 10, 27, 15, 0).getTime()
  it('says "tomorrow" for a burial ending at the next local midnight, else the date', () => {
    expect(buriedUntilLabel(new Date(2026, 10, 28, 0, 0).toISOString(), now)).toBe('tomorrow')
    expect(buriedUntilLabel(new Date(2026, 10, 30, 0, 0).toISOString(), now)).toBe(new Date(2026, 10, 30).toLocaleDateString())
  })
  it('labels the suspension reason', () => {
    expect(suspendedLabel({ suspended: 'user' }, 'page')).toBe('Suspended')
    expect(suspendedLabel({ suspended: 'leech' }, 'page')).toBe('Suspended (leech)')
    expect(suspendedLabel({ suspended: 'leech' }, 'row')).toBe('suspended (leech)')
    expect(suspendedLabel({ suspended: null }, 'row')).toBeNull()
  })
  it('shows a current burial and hides an ended one', () => {
    const { rerender } = render(<SuspensionBadge card={{ suspended: null, buried_until: new Date(2026, 10, 28).toISOString() }} variant="page" now={now} />)
    expect(screen.getByText('Buried until tomorrow')).toBeTruthy()
    rerender(<SuspensionBadge card={{ suspended: null, buried_until: new Date(2026, 10, 27).toISOString() }} variant="page" now={now} />)
    expect(screen.queryByText(/Buried/)).toBeNull()
  })
})
