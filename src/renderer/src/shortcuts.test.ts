import { describe, expect, it } from 'vitest'
import { helpGroups, MOD, SHORTCUTS, shortcutKeys } from './shortcuts'

describe('shortcut registry', () => {
  it('lists Everywhere first, numbering the given sidebar sections in order', () => {
    const groups = helpGroups(['Library', 'Write cards', 'Study', 'Exam', 'Settings'], false)
    expect(groups[0].where).toBe('Everywhere')
    expect(groups[0].items.slice(0, 5)).toEqual([
      { keys: 'Ctrl+1', label: 'Go to Library' },
      { keys: 'Ctrl+2', label: 'Go to Write cards' },
      { keys: 'Ctrl+3', label: 'Go to Study' },
      { keys: 'Ctrl+4', label: 'Go to Exam' },
      { keys: 'Ctrl+5', label: 'Go to Settings' }
    ])
    expect(groups[0].items.map((i) => i.keys)).toContain('?')
  })

  it('numbers Calibration when the sidebar shows it, and writes ⌘ on macOS', () => {
    const groups = helpGroups(['Library', 'Write cards', 'Study', 'Exam', 'Calibration', 'Settings'], true)
    expect(groups[0].items[4]).toEqual({ keys: '⌘5', label: 'Go to Calibration' })
    expect(groups[0].items[5]).toEqual({ keys: '⌘6', label: 'Go to Settings' })
  })

  it('groups every screen once, in registry order', () => {
    const groups = helpGroups([], false)
    expect(groups.map((g) => g.where)).toEqual(['Everywhere', 'Library', 'Card page', 'Write cards', 'Study', 'Exam', 'Dispute a mark'])
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(SHORTCUTS.length)
  })

  it('writes the platform modifier', () => {
    expect(shortcutKeys(`${MOD}+↵`, true)).toBe('⌘+↵')
    expect(shortcutKeys(`${MOD}+↵`, false)).toBe('Ctrl+↵')
    const dispute = helpGroups([], false).find((g) => g.where === 'Dispute a mark')!
    expect(dispute.items.map((i) => i.keys)).toEqual(['Ctrl+↵', 'Esc'])
  })

  it('orders screens by first appearance and leaves out screens with no shortcuts', () => {
    const groups = helpGroups([], false, [
      { keys: 'a', label: 'A', where: 'Exam' },
      { keys: 'b', label: 'B', where: 'Library' },
      { keys: 'c', label: 'C', where: 'Exam' }
    ])
    expect(groups.map((g) => [g.where, g.items.map((i) => i.keys).join('')])).toEqual([
      ['Everywhere', ''],
      ['Exam', 'ac'],
      ['Library', 'b']
    ])
    // The Card page and Settings blocks are still empty, so the help doesn't list them yet.
    expect(helpGroups([], false).map((g) => g.where)).not.toContain('Settings')
  })
})
