import { describe, expect, it } from 'vitest'
import { GAP_NEXT_KEYS, helpGroups, MOD, SHORTCUTS, shortcutKeys } from './shortcuts'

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
    expect(groups.map((g) => g.where)).toEqual(['Everywhere', 'Library', 'Card page', 'Write cards', 'Study', 'Exam', 'Dispute a mark', 'Settings'])
    expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(SHORTCUTS.length)
  })

  it('writes the platform modifier', () => {
    expect(shortcutKeys(`${MOD}+↵`, true)).toBe('⌘+↵')
    expect(shortcutKeys(`${MOD}+↵`, false)).toBe('Ctrl+↵')
    const dispute = helpGroups([], false).find((g) => g.where === 'Dispute a mark')!
    expect(dispute.items.map((i) => i.keys)).toEqual(['Ctrl+↵', 'Esc'])
  })

  it('lists the study undo key', () => {
    const study = (mac: boolean) => helpGroups([], mac).find((g) => g.where === 'Study')!
    expect(study(false).items).toContainEqual({ keys: 'Ctrl+Z', label: expect.stringMatching(/^Undo the last rating/) })
    expect(study(true).items.map((i) => i.keys)).toContain('⌘+Z')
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
    // Groups come only from shortcuts, so a screen whose block is empty gets none.
    expect(helpGroups([], false).slice(1).every((g) => g.items.length > 0)).toBe(true)
  })

  it('lists the Settings bar keys', () => {
    const settings = helpGroups([], false).find((g) => g.where === 'Settings')!
    expect(settings.items).toEqual([{ keys: '← → ↑ ↓', label: 'Theme or marker bar: choose an option' }])
  })
})

describe('Write cards cloze keys', () => {
  const write = (mac: boolean) => helpGroups([], mac).find((g) => g.where === 'Write cards')!.items
  it('lists the gap keys with the platform modifier, and the Passage, Extra and Tags Enter keys', () => {
    expect(write(false)).toContainEqual({ keys: 'Ctrl+Shift+C', label: expect.stringMatching(/next gap/) })
    expect(write(false)).toContainEqual({ keys: 'Ctrl+Alt+Shift+C', label: expect.stringMatching(/highest gap number/) })
    expect(write(true).map((i) => i.keys)).toEqual(expect.arrayContaining(['⌘+Shift+C', '⌘+Alt+Shift+C']))
    expect(write(false).map((i) => i.label)).toEqual(expect.arrayContaining([expect.stringMatching(/^Cloze: Passage goes to Extra/), 'Tags: submit the card']))
  })
})

describe('Card page cloze keys', () => {
  const page = (mac: boolean) => helpGroups([], mac).find((g) => g.where === 'Card page')!.items
  it('lists the gap keys as Write cards writes them, and the Passage and Extra Enter keys', () => {
    expect(page(false)).toContainEqual({ keys: 'Ctrl+Shift+C', label: expect.stringMatching(/Cloze card.*next gap/) })
    expect(page(false)).toContainEqual({ keys: 'Ctrl+Alt+Shift+C', label: expect.stringMatching(/Cloze card.*highest gap number/) })
    expect(page(true).map((i) => i.keys)).toEqual(expect.arrayContaining(['⌘+Shift+C', '⌘+Alt+Shift+C']))
    expect(page(false).map((i) => i.label)).toEqual(expect.arrayContaining([expect.stringMatching(/Passage goes to Extra · Extra saves/)]))
    expect(shortcutKeys(GAP_NEXT_KEYS, true)).toBe('⌘+Shift+C')
  })
})

describe('Image paste key', () => {
  it('is listed under Write cards and Card page with the platform modifier', () => {
    for (const where of ['Write cards', 'Card page']) {
      const items = (mac: boolean) => helpGroups([], mac).find((g) => g.where === where)!.items
      expect(items(false)).toContainEqual({ keys: 'Ctrl+V', label: expect.stringMatching(/paste an image at the caret/) })
      expect(items(true)).toContainEqual({ keys: '⌘+V', label: expect.stringMatching(/paste an image at the caret/) })
    }
  })
})
