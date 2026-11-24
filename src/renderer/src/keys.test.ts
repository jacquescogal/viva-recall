import { describe, expect, it } from 'vitest'
import { choiceKey, classifyKey, moveIndex, RESULT_GUARD_MS } from './keys'

const mac = { mac: true }
const pc = { mac: false }

describe('classifyKey', () => {
  it('Enter and Shift+Enter', () => {
    expect(classifyKey({ key: 'Enter' }, pc)).toBe('enter')
    expect(classifyKey({ key: 'Enter', shiftKey: true }, pc)).toBe('newline')
  })

  it('ignores IME composition', () => {
    expect(classifyKey({ key: 'Enter', isComposing: true }, pc)).toBeNull()
    expect(classifyKey({ key: 'Enter', keyCode: 229 }, pc)).toBeNull()
    expect(classifyKey({ key: 'Escape', isComposing: true }, pc)).toBeNull()
  })

  it('ignores held (auto-repeated) keys', () => {
    expect(classifyKey({ key: 'Enter', repeat: true }, pc)).toBeNull()
    expect(classifyKey({ key: '3', repeat: true }, pc)).toBeNull()
    expect(classifyKey({ key: 'ArrowRight', repeat: true }, pc)).toBeNull()
  })

  it('guards Enter and rating keys until the window ends, but not arrows or Esc', () => {
    const at = 1000
    const opts = (now: number) => ({ mac: false, guardUntil: at + RESULT_GUARD_MS, now })
    expect(classifyKey({ key: 'Enter' }, opts(at + 10))).toBeNull()
    expect(classifyKey({ key: '1' }, opts(at + 10))).toBeNull()
    expect(classifyKey({ key: 'ArrowLeft' }, opts(at + 10))).toBe('left')
    expect(classifyKey({ key: 'Escape' }, opts(at + 10))).toBe('escape')
    expect(classifyKey({ key: 'Enter' }, opts(at + RESULT_GUARD_MS - 1))).toBeNull()
    expect(classifyKey({ key: 'Enter' }, opts(at + RESULT_GUARD_MS))).toBe('enter')
    expect(classifyKey({ key: '1' }, opts(at + RESULT_GUARD_MS))).toEqual({ rate: 1 })
  })

  it('maps 1–4 to ratings and ignores other digits', () => {
    expect(classifyKey({ key: '1' }, pc)).toEqual({ rate: 1 })
    expect(classifyKey({ key: '4' }, pc)).toEqual({ rate: 4 })
    expect(classifyKey({ key: '5' }, pc)).toBeNull()
    expect(classifyKey({ key: '0' }, pc)).toBeNull()
    expect(classifyKey({ key: '2', ctrlKey: true }, pc)).toBeNull()
  })

  it('arrows and Escape', () => {
    expect(classifyKey({ key: 'ArrowLeft' }, pc)).toBe('left')
    expect(classifyKey({ key: 'ArrowRight' }, pc)).toBe('right')
    expect(classifyKey({ key: 'ArrowRight', shiftKey: true }, pc)).toBeNull()
    expect(classifyKey({ key: 'Escape' }, pc)).toBe('escape')
  })

  it('confirm is ⌘+Enter on macOS and Ctrl+Enter elsewhere', () => {
    expect(classifyKey({ key: 'Enter', metaKey: true }, mac)).toBe('confirm')
    expect(classifyKey({ key: 'Enter', ctrlKey: true }, mac)).toBeNull()
    expect(classifyKey({ key: 'Enter', ctrlKey: true }, pc)).toBe('confirm')
    expect(classifyKey({ key: 'Enter', metaKey: true }, pc)).toBeNull()
    expect(classifyKey({ key: 'Enter', altKey: true }, pc)).toBeNull()
  })

  it('confirm is not blocked by the result guard', () => {
    expect(classifyKey({ key: 'Enter', ctrlKey: true }, { mac: false, guardUntil: 500, now: 0 })).toBe('confirm')
  })
})

describe('moveIndex', () => {
  it('enters the row from the ends when nothing is focused', () => {
    expect(moveIndex(3, -1, 'right')).toBe(0)
    expect(moveIndex(3, -1, 'left')).toBe(2)
  })
  it('moves and stops at the ends', () => {
    expect(moveIndex(3, 1, 'right')).toBe(2)
    expect(moveIndex(3, 2, 'right')).toBe(2)
    expect(moveIndex(3, 1, 'left')).toBe(0)
    expect(moveIndex(3, 0, 'left')).toBe(0)
  })
  it('handles an empty row', () => {
    expect(moveIndex(0, -1, 'right')).toBe(-1)
  })
})

describe('choiceKey', () => {
  it('digits 1..count pick the option at that displayed position', () => {
    expect(choiceKey({ key: '1' }, 4)).toBe(0)
    expect(choiceKey({ key: '2' }, 4)).toBe(1)
    expect(choiceKey({ key: '8' }, 8)).toBe(7)
  })

  it('numbers beyond the option count, and other keys, choose nothing', () => {
    expect(choiceKey({ key: '5' }, 3)).toBeNull()
    expect(choiceKey({ key: '9' }, 8)).toBeNull()
    expect(choiceKey({ key: '0' }, 8)).toBeNull()
    expect(choiceKey({ key: 'a' }, 8)).toBeNull()
    expect(choiceKey({ key: 'Enter' }, 8)).toBeNull()
  })

  it('ignores modified, held and composing presses', () => {
    expect(choiceKey({ key: '1', ctrlKey: true }, 4)).toBeNull()
    expect(choiceKey({ key: '1', metaKey: true }, 4)).toBeNull()
    expect(choiceKey({ key: '1', altKey: true }, 4)).toBeNull()
    expect(choiceKey({ key: '1', shiftKey: true }, 4)).toBeNull()
    expect(choiceKey({ key: '1', repeat: true }, 4)).toBeNull()
    expect(choiceKey({ key: '1', isComposing: true }, 4)).toBeNull()
    expect(choiceKey({ key: '1', keyCode: 229 }, 4)).toBeNull()
  })
})
