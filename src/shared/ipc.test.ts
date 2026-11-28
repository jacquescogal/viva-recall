import { describe, expect, it } from 'vitest'
import { CHANNELS, CHAT_TRANSCRIPT_MAX, chatHasRoom } from './ipc'

describe('import and export channel validation', () => {
  it('rejects import text over 5 MB', () => {
    expect(CHANNELS['cards:importPreview'].safeParse(['x'.repeat(5 * 1024 * 1024 + 1), {}]).success).toBe(false)
    expect(CHANNELS['cards:importPreview'].safeParse(['q,a\n', {}]).success).toBe(true)
  })

  it('checks the mapping, mode and id list', () => {
    const ok = ['q,a', { mapping: { question: 0, answer: 1, deck: null }, hasHeader: true, fallbackDeckId: 'd1' }, 'manual']
    expect(CHANNELS['cards:import'].safeParse(ok).success).toBe(true)
    const withOptions = CHANNELS['cards:import'].safeParse(['q,a', { mapping: { question: 0, answer: 1, deck: null, options: 2 } }, 'manual'])
    expect(withOptions.success && withOptions.data[1].mapping?.options).toBe(2)
    expect(CHANNELS['cards:import'].safeParse(['q,a', { mapping: { question: -1, answer: 1, deck: null } }, 'manual']).success).toBe(false)
    expect(CHANNELS['cards:import'].safeParse(['q,a', {}, 'later']).success).toBe(false)
    expect(CHANNELS['cards:export'].safeParse([Array(50_001).fill('id')]).success).toBe(false)
  })
})

describe('deck hierarchy channel validation', () => {
  it('create takes a parent id or null/undefined, and move a parent id or null', () => {
    expect(CHANNELS['decks:create'].safeParse(['Planets', undefined]).success).toBe(true)
    expect(CHANNELS['decks:create'].safeParse(['Planets', 'p1']).success).toBe(true)
    expect(CHANNELS['decks:create'].safeParse(['Planets', null]).success).toBe(true)
    expect(CHANNELS['decks:create'].safeParse(['Planets', '']).success).toBe(false)
    expect(CHANNELS['decks:move'].safeParse(['d1', 'p1']).success).toBe(true)
    expect(CHANNELS['decks:move'].safeParse(['d1', null]).success).toBe(true)
    expect(CHANNELS['decks:move'].safeParse(['d1']).success).toBe(false)
    expect(CHANNELS['decks:delete'].safeParse(['d1', { mode: 'move', to: 'd2' }]).success).toBe(true)
    expect(CHANNELS['decks:delete'].safeParse(['d1', { mode: 'move' }]).success).toBe(true)
    expect(CHANNELS['decks:delete'].safeParse(['d1', { mode: 'move', to: '' }]).success).toBe(false)
  })
})

describe('move and duplicate card channel validation', () => {
  it('move takes a non-empty id list and a deck id; duplicate takes a card id and a deck id', () => {
    expect(CHANNELS['cards:move'].safeParse([['c1', 'c2'], 'd1']).success).toBe(true)
    expect(CHANNELS['cards:move'].safeParse([[], 'd1']).success).toBe(false)
    expect(CHANNELS['cards:move'].safeParse([['c1'], '']).success).toBe(false)
    expect(CHANNELS['cards:duplicate'].safeParse(['c1', 'd1']).success).toBe(true)
    expect(CHANNELS['cards:duplicate'].safeParse(['c1']).success).toBe(false)
  })
})

describe('multiple-choice channel validation', () => {
  it('passes option lists through for the service to check, but rejects malformed ones', () => {
    const one = [{ text: 'Mars', correct: true }]
    expect(CHANNELS['cards:createMcq'].safeParse(['d1', 'q', one]).success).toBe(true)
    expect(CHANNELS['cards:editMcq'].safeParse(['c1', 'q', one]).success).toBe(true)
    expect(CHANNELS['cards:createMcq'].safeParse(['d1', 'q', [{ text: 'Mars' }]]).success).toBe(false)
    expect(CHANNELS['cards:createMcq'].safeParse(['d1', 'q', ['Mars']]).success).toBe(false)
  })
})

describe('multiple-choice option generation channel validation', () => {
  it('takes one request with a question, optional answer, wrong options and 1 to 4 slots', () => {
    const ch = CHANNELS['mcq:generateOptions']
    expect(ch.safeParse([{ question: 'Which planet is largest?', answer: 'Jupiter', wrong: ['Mars'], slots: 2 }]).success).toBe(true)
    expect(ch.safeParse([{ question: 'Which planet is largest?', wrong: [], slots: 2 }]).success).toBe(true)
    expect(ch.safeParse([{ question: 'Q', answer: null, wrong: [], slots: 1 }]).success).toBe(true)
    expect(ch.safeParse([{ question: 'Q', wrong: [], slots: 0 }]).success).toBe(false)
    expect(ch.safeParse([{ question: 'Q', wrong: [], slots: 5 }]).success).toBe(false)
    expect(ch.safeParse([{ question: 'Q', wrong: [], slots: 1.5 }]).success).toBe(false)
    expect(ch.safeParse([{ question: 'Q', wrong: ['a', 'b', 'c', 'd', 'e'], slots: 1 }]).success).toBe(false)
    expect(ch.safeParse([{ question: 'Q', wrong: [1], slots: 1 }]).success).toBe(false)
    expect(ch.safeParse([{ question: 'Q', slots: 1 }]).success).toBe(false)
    expect(ch.safeParse([]).success).toBe(false)
  })
})

describe('deck state channel validation', () => {
  it('list takes no arguments or an includeArchived option; setState takes a deck id and a known state', () => {
    expect(CHANNELS['decks:list'].safeParse([]).success).toBe(true)
    expect(CHANNELS['decks:list'].safeParse([{ includeArchived: true }]).success).toBe(true)
    expect(CHANNELS['decks:list'].safeParse([{ includeArchived: 'yes' }]).success).toBe(false)
    for (const state of ['active', 'inactive', 'archived']) expect(CHANNELS['decks:setState'].safeParse(['d1', state]).success).toBe(true)
    expect(CHANNELS['decks:setState'].safeParse(['d1', 'paused']).success).toBe(false)
    expect(CHANNELS['decks:setState'].safeParse(['', 'active']).success).toBe(false)
  })

  it('package import cancel takes an optional commit cancel token, and commit may bring one', () => {
    expect(CHANNELS['packageImport:cancel'].safeParse([]).success).toBe(true)
    expect(CHANNELS['packageImport:cancel'].safeParse([undefined]).success).toBe(true)
    expect(CHANNELS['packageImport:cancel'].safeParse(['a-token']).success).toBe(true)
    expect(CHANNELS['packageImport:cancel'].safeParse(['']).success).toBe(false)
    expect(CHANNELS['packageImport:commit'].safeParse([{}, { history: true, mode: 'manual', cancelToken: 'a-token' }]).success).toBe(true)
    expect(CHANNELS['packageImport:commit'].safeParse([{}, { history: true, mode: 'manual', cancelToken: 'x'.repeat(101) }]).success).toBe(false)
  })

  it('cards:list takes an optional deck id and an optional includeArchived option', () => {
    expect(CHANNELS['cards:list'].safeParse([]).success).toBe(true)
    expect(CHANNELS['cards:list'].safeParse([undefined]).success).toBe(true)
    expect(CHANNELS['cards:list'].safeParse(['d1']).success).toBe(true)
    expect(CHANNELS['cards:list'].safeParse([undefined, { includeArchived: true }]).success).toBe(true)
    expect(CHANNELS['cards:list'].safeParse([undefined, { includeArchived: 1 }]).success).toBe(false)
  })
})

describe('exam channel validation', () => {
  it('start takes deck ids, a positive size and a time limit in ms or null', () => {
    expect(CHANNELS['exam:start'].safeParse([[], 10, null]).success).toBe(true)
    expect(CHANNELS['exam:start'].safeParse([['d1'], 10, 5 * 60_000]).success).toBe(true)
    expect(CHANNELS['exam:start'].safeParse([['d1'], 0, null]).success).toBe(false)
    expect(CHANNELS['exam:start'].safeParse([['d1'], 2.5, null]).success).toBe(false)
    expect(CHANNELS['exam:start'].safeParse([['d1'], 10, 0]).success).toBe(false)
    expect(CHANNELS['exam:start'].safeParse([['d1'], 10]).success).toBe(false)
  })

  it('answer takes an exam id, a position, the answer and the thinking time', () => {
    expect(CHANNELS['exam:answer'].safeParse(['e1', 0, 'Jupiter', 1200]).success).toBe(true)
    expect(CHANNELS['exam:answer'].safeParse(['e1', -1, 'Jupiter', 1200]).success).toBe(false)
    expect(CHANNELS['exam:answer'].safeParse(['e1', 0, 'Jupiter']).success).toBe(false)
    expect(CHANNELS['exam:submit'].safeParse(['e1']).success).toBe(true)
    expect(CHANNELS['exam:retryMark'].safeParse(['e1', 2]).success).toBe(true)
    expect(CHANNELS['exam:retryMark'].safeParse(['e1', -1]).success).toBe(false)
    expect(CHANNELS['exam:get'].safeParse(['']).success).toBe(false)
    expect(CHANNELS['exam:list'].safeParse([]).success).toBe(true)
    expect(CHANNELS['appeals:openExam'].safeParse(['e1', 0]).success).toBe(true)
    expect(CHANNELS['appeals:openExam'].safeParse(['e1', -1]).success).toBe(false)
    expect(CHANNELS['appeals:openExam'].safeParse(['e1']).success).toBe(false)
  })
})

describe('rework chat transcript cap', () => {
  const msgs = (n: number) => Array.from({ length: n }, () => ({ role: 'user' as const, content: 'x' }))

  it('has room until one more message would pass the cap', () => {
    expect(chatHasRoom(msgs(CHAT_TRANSCRIPT_MAX - 1))).toBe(true)
    expect(chatHasRoom(msgs(CHAT_TRANSCRIPT_MAX))).toBe(false)
  })

  it('matches the limit the channel enforces', () => {
    const draft = { question: 'Q?', answer: null, wrong: [], reason: 'unclear' }
    const ch = CHANNELS['repair:reworkQuestion']
    expect(ch.safeParse([draft, msgs(CHAT_TRANSCRIPT_MAX)]).success).toBe(true)
    expect(ch.safeParse([draft, msgs(CHAT_TRANSCRIPT_MAX + 1)]).success).toBe(false)
  })
})

describe('appearance channel validation', () => {
  it('setTheme takes light, dark or system only', () => {
    for (const t of ['light', 'dark', 'system']) expect(CHANNELS['appearance:setTheme'].safeParse([t]).success).toBe(true)
    expect(CHANNELS['appearance:setTheme'].safeParse(['sepia']).success).toBe(false)
    expect(CHANNELS['appearance:setTheme'].safeParse([]).success).toBe(false)
  })
})

describe('rating channels take no tz', () => {
  it('submit takes the shown reworded question id, and ratings refuse a trailing tz', () => {
    expect(CHANNELS['study:submit'].safeParse(['c1', 'answer', 1000]).success).toBe(true)
    expect(CHANNELS['study:submit'].safeParse(['c1', 'answer', 1000, null]).success).toBe(true)
    expect(CHANNELS['study:submit'].safeParse(['c1', 'answer', 1000, 'v1']).success).toBe(true)
    expect(CHANNELS['study:submit'].safeParse(['c1', 'answer', 1000, -480]).success).toBe(false)
    expect(CHANNELS['study:submit'].safeParse(['c1', 'answer', 1000, 'v1', 'v2']).success).toBe(false)
    expect(CHANNELS['study:manualRate'].safeParse(['c1', 3, 1000]).success).toBe(true)
    expect(CHANNELS['study:manualRate'].safeParse(['c1', 3, 1000, 60]).success).toBe(false)
    expect(CHANNELS['study:selfRate'].safeParse(['c1', null, 3, 1000]).success).toBe(true)
    expect(CHANNELS['study:selfRate'].safeParse(['c1', 'm1', 3, 1000, -60]).success).toBe(false)
    expect(CHANNELS['study:selfRate'].safeParse(['c1', 'm1', 3]).success).toBe(false)
  })
})
