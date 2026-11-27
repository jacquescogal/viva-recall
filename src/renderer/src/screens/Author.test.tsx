import { StrictMode } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import type { Card } from '@shared/types'
import { deck, mcqCard, reworkTurn, unclearDecline } from '../testing/fixtures'
import { settle } from '../testing/settle'
import { AuthorScreen } from './Author'

const reworkHeading = () => screen.queryByRole('heading', { name: 'Fix with assistant' })

describe('AuthorScreen question rework pane', () => {
  it('closes on switching to Free text and stays closed, with no new chat turn, on switching back', async () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'mcq:generateOptions': () => unclearDecline(),
      'repair:reworkQuestion': () => reworkTurn()
    })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={4} />
      </StrictMode>
    )

    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.type(screen.getByLabelText('Question'), 'When did it end?')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Fix with assistant' }))
    expect(await screen.findByText('Which war do you mean?')).toBeTruthy()
    expect(reworkHeading()).toBeTruthy()
    const turns = api.callsTo('repair:reworkQuestion').length

    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect(reworkHeading()).toBeNull()

    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    expect(reworkHeading()).toBeNull()
    // Give a stray chat mount a chance to request a turn before checking none was made.
    await settle()
    expect(api.callsTo('repair:reworkQuestion')).toHaveLength(turns)
  })
})

describe('AuthorScreen hints', () => {
  const mount = () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => undefined,
      'cards:createMcq': () => undefined
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    return api
  }

  it('Free text: shows only the background-generation hint, and Shift+Enter still adds a new line', async () => {
    const api = mount()
    const user = userEvent.setup()
    expect(screen.getByText('Checks are generated in the background.')).toBeTruthy()
    expect(screen.queryByText(/keep writing|Shift\+/)).toBeNull()

    const question = screen.getByLabelText('Question') as HTMLTextAreaElement
    await user.type(question, 'Line one{Shift>}{Enter}{/Shift}line two')
    expect(question.value).toBe('Line one\nline two')
    expect(document.activeElement).toBe(question)
    expect(api.callsTo('cards:create')).toEqual([])
  })

  it('Multiple choice: shows only the no-checks hint, and Enter in an empty option still submits', async () => {
    const api = mount()
    const user = userEvent.setup()
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.type(screen.getByLabelText('Question'), 'When did it end?')
    await user.type(screen.getByLabelText('Answer'), '1945')
    await user.type(screen.getByLabelText('Wrong option 1'), '1918')
    expect(await screen.findByText('Multiple-choice cards need no generated checks.')).toBeTruthy()
    expect(screen.queryByText(/empty option submits/)).toBeNull()

    await user.click(screen.getByLabelText('Wrong option 2'))
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:createMcq')).toHaveLength(1))
    expect(api.callsTo('cards:createMcq')[0].slice(0, 2)).toEqual(['deck-1', 'When did it end?'])
  })
})

describe('AuthorScreen From notes', () => {
  it('drafts cards from notes into the chosen deck, keeping unsaved drafts across switching to Write', async () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => ({}),
      'notes:generateCards': () => ({ drafts: [{ kind: 'free', question: 'Q1?', answer: 'A1' }, { kind: 'free', question: 'Q2?', answer: 'A2' }], capped: false })
    })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )

    await user.click(screen.getByRole('radio', { name: 'From notes' }))
    expect(screen.queryByLabelText('Question')).toBeNull()
    await user.click(screen.getByLabelText('Notes'))
    await user.paste('Some notes')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('2 drafts')).toBeTruthy()

    await user.click(screen.getByRole('radio', { name: 'Write' }))
    expect(screen.getByLabelText('Question')).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: 'From notes' }))
    expect(screen.getByText('2 drafts')).toBeTruthy()

    const since = api.callsTo('cards:since').length
    await user.click(screen.getByRole('button', { name: 'Keep draft 1' }))
    expect(await screen.findByText('1 draft')).toBeTruthy()
    expect(api.callsTo('cards:create')).toEqual([[deck().id, 'Q1?', 'A1']])
    expect(api.callsTo('cards:since').length).toBeGreaterThan(since)
  })
})

describe('AuthorScreen card groups', () => {
  it('lists a card being fixed with the in-progress cards, tagged Fixing…, not as needing attention', async () => {
    const free = (over: Partial<Card>): Card => mcqCard({ kind: 'free', mcq: null, status: 'needs_attention', status_reason: 'Hard to mark', ...over })
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [
        free({ id: 'a', question: 'Still flagged?' }),
        free({ id: 'b', question: 'Being fixed?', fixing: 'fixing', fixing_since: '2026-01-01T00:00:00.000Z' }),
        free({ id: 'c', question: 'Being regenerated?', status: 'queued', status_reason: null, fixing: 'regenerating', fixing_since: '2026-01-01T00:00:00.000Z' })
      ]
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    const attention = (await screen.findByText('Needs attention (1)')).closest('.panel')! as HTMLElement
    expect(within(attention).getByText('Still flagged?')).toBeTruthy()
    expect(within(attention).queryByText('Being fixed?')).toBeNull()
    const generating = screen.getByText('Still generating (2)').closest('.panel')! as HTMLElement
    expect(within(within(generating).getByText('Being fixed?').closest('tr')!).getByText('Fixing…')).toBeTruthy()
    expect(within(within(generating).getByText('Being regenerated?').closest('tr')!).getByText('Regenerating…')).toBeTruthy()
  })
})

describe('AuthorScreen keyboard', () => {
  const focused = () => document.activeElement as HTMLElement
  const name = (el: HTMLElement) =>
    el.getAttribute('aria-label') ??
    (el instanceof HTMLInputElement && el.type === 'text' ? (el.labels?.[0]?.textContent ?? '').trim() : null) ?? (el instanceof HTMLInputElement && el.type === 'radio' ? el.value : (el.textContent ?? '').trim())
  const mount = (cards: Card[] = [], stubs: Parameters<typeof stubApi>[0] = {}) => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => cards,
      'cards:create': () => undefined,
      'cards:createMcq': () => undefined,
      'mcq:generateOptions': () => ({ answer: '1945', wrong: ['1918', '1939', '1950'] }),
      'repair:reworkQuestion': () => reworkTurn(),
      ...stubs
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={4} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const fillRows = async (user: ReturnType<typeof userEvent.setup>, texts: string[]) => {
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.type(screen.getByLabelText('Question'), 'When did it end?')
    const labels = ['Answer', 'Wrong option 1', 'Wrong option 2', 'Wrong option 3']
    for (const [i, t] of texts.entries()) await user.type(screen.getByLabelText(labels[i]), t)
  }
  const rows = () => screen.getAllByRole('textbox').filter((el) => el.closest('.mcq-option')).map((el) => (el as HTMLInputElement).value)

  it('removing row 2 of 4 with Enter moves focus to the new row 2 and changes nothing else', async () => {
    const { api, user } = mount()
    await fillRows(user, ['1945', '1918', '1939', '1950'])
    screen.getByRole('button', { name: 'Remove wrong option 1' }).focus()
    await user.keyboard('{Enter}')
    expect(rows()).toEqual(['1945', '1939', '1950'])
    expect(focused()).toBe(screen.getByLabelText('Wrong option 1'))
    expect((focused() as HTMLInputElement).value).toBe('1939')
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('When did it end?')
    expect(api.callsTo('cards:createMcq')).toEqual([])
  })

  it('removing the last row moves focus to the row before it', async () => {
    const { user } = mount()
    await fillRows(user, ['1945', '1918', '1939', '1950'])
    screen.getByRole('button', { name: 'Remove wrong option 3' }).focus()
    await user.keyboard('{Enter}')
    expect(rows()).toEqual(['1945', '1918', '1939'])
    expect(focused()).toBe(screen.getByLabelText('Wrong option 2'))
  })

  it('Generate from the keyboard puts focus in the first row it filled', async () => {
    const { user } = mount()
    await fillRows(user, ['1945', '1918'])
    screen.getByRole('button', { name: 'Generate' }).focus()
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(rows()).toEqual(['1945', '1918', '1918', '1939']))
    expect(focused()).toBe(screen.getByLabelText('Wrong option 2'))
  })

  it('Esc closes the rework chat only, with focus back on Fix with assistant; Close does the same', async () => {
    const { user } = mount([mcqCard({ id: 'written', question: 'Written earlier?' })], { 'mcq:generateOptions': () => unclearDecline() })
    await fillRows(user, [])
    screen.getByRole('button', { name: 'Generate' }).focus()
    await user.keyboard('{Enter}')
    const fix = await screen.findByRole('button', { name: 'Fix with assistant' })
    // A failed Generate puts focus on the way forward.
    expect(focused()).toBe(fix)
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Which war do you mean?')).toBeTruthy()
    await vi.waitFor(() => expect(focused().closest('.repair-pane')).toBeTruthy())

    await user.keyboard('{Escape}')
    expect(reworkHeading()).toBeNull()
    expect(screen.queryByText(/Session review/)).toBeNull()
    expect(screen.getByLabelText('Question')).toBeTruthy()
    expect(focused()).toBe(screen.getByRole('button', { name: 'Fix with assistant' }))

    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(focused().closest('.repair-pane')).toBeTruthy())
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(reworkHeading()).toBeNull()
    expect(focused()).toBe(screen.getByRole('button', { name: 'Fix with assistant' }))

    // With the chat closed, Esc ends the session as before.
    await user.keyboard('{Escape}')
    expect(await screen.findByText(/Session review/)).toBeTruthy()
  })

  // Tabs from `from` until `until` (at most 30 stops) and returns the elements focused on the way.
  const tabOrder = async (user: ReturnType<typeof userEvent.setup>, from: HTMLElement, until: HTMLElement) => {
    from.focus()
    const order = [from]
    for (let k = 0; k < 30 && order[order.length - 1] !== until; k++) {
      await user.tab()
      order.push(focused())
    }
    return order
  }

  it('Tab reaches every Write control once, in visual order (free text)', async () => {
    const { user } = mount([mcqCard({ id: 'written', question: 'Written earlier?' })])
    const end = await screen.findByRole('button', { name: /End session/ })
    await user.type(screen.getByLabelText('Question'), 'Why?')
    await user.type(screen.getByLabelText(/^Answer/), 'Because.')
    const write = screen.getByRole('radio', { name: 'Write' })
    expect(await tabOrder(user, write, end)).toEqual([
      write,
      screen.getByRole('button', { name: /History/ }),
      screen.getByRole('radio', { name: 'Free text' }),
      screen.getByLabelText('Question'),
      screen.getByLabelText(/^Answer/),
      screen.getByRole('checkbox', { name: 'Also make the reverse card' }),
      screen.getByRole('button', { name: 'Insert image…' }),
      screen.getByRole('button', { name: 'Preview' }),
      screen.getByLabelText('Tags'),
      screen.getByRole('button', { name: /Submit and write the next/ }),
      end
    ])
  })

  it('Tab reaches every Write control once, in visual order (multiple choice)', async () => {
    const { user } = mount()
    await fillRows(user, ['1945', '1918', '1939'])
    const submit = screen.getByRole('button', { name: /Submit and write the next/ })
    expect((screen.getByRole('button', { name: 'Add option' }) as HTMLButtonElement).disabled).toBe(true)
    const order = await tabOrder(user, screen.getByLabelText('Question'), submit)
    expect(order.map(name)).toEqual([
      'When did it end?',
      'Answer',
      'Wrong option 1',
      'Remove wrong option 1',
      'Wrong option 2',
      'Remove wrong option 2',
      'Wrong option 3',
      'Remove wrong option 3',
      // Add option is disabled at four rows, the most a card can have; Generate fills the empty fourth row.
      'Generate',
      'Insert image…',
      'Preview',
      'Tags',
      'Submit and write the next↵'
    ])
  })
})

describe('AuthorScreen cloze, reverse card and tags', () => {
  const focused = () => document.activeElement as HTMLElement
  const mount = (cards: Card[] = []) => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => cards,
      'cards:create': () => ({}),
      'cards:createReverse': () => [{}, {}],
      'cards:createMcq': () => ({}),
      'cards:createCloze': () => [{}]
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const passage = () => screen.getByLabelText('Passage') as HTMLTextAreaElement
  const tags = () => screen.getByLabelText('Tags') as HTMLInputElement
  const submitButton = () => screen.getByRole('button', { name: /Submit and write the next/ }) as HTMLButtonElement
  const SENTENCE = 'The powerhouse of the cell is the mitochondria'
  const select = (el: HTMLTextAreaElement, word: string) => {
    el.focus()
    el.setSelectionRange(el.value.indexOf(word), el.value.indexOf(word) + word.length)
  }
  const writeFree = async (user: ReturnType<typeof userEvent.setup>, q: string, a: string) => {
    await user.type(screen.getByLabelText('Question'), q)
    await user.keyboard('{Enter}')
    await user.keyboard(a)
    await user.keyboard('{Enter}')
  }

  it('the Passage placeholder writes the gap key as the shortcuts help does', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    expect(passage().placeholder).toContain('press Ctrl+Shift+C:')
  })

  it('Ctrl+Shift+C makes the selection gap c1, the hint says Makes 1 card, and Enter, Enter saves it with focus back in Passage', async () => {
    const { api, user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.type(passage(), SENTENCE)
    select(passage(), 'mitochondria')
    await user.keyboard('{Control>}{Shift>}[KeyC]{/Shift}{/Control}')
    expect(passage().value).toBe('The powerhouse of the cell is the {{c1::mitochondria}}')
    expect(focused()).toBe(passage())
    expect(passage().selectionStart).toBe(passage().value.length)
    expect(screen.getByText('Makes 1 card')).toBeTruthy()
    expect(submitButton().disabled).toBe(false)

    await user.keyboard('{Enter}')
    expect(focused()).toBe(screen.getByLabelText('Extra (optional)'))
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:createCloze')).toEqual([['deck-1', 'The powerhouse of the cell is the {{c1::mitochondria}}', '', []]]))
    await vi.waitFor(() => expect(passage().value).toBe(''))
    expect(focused()).toBe(passage())
  })

  it('Ctrl+Alt+Shift+C reuses the highest gap number, and Ctrl+Shift+C with nothing selected inserts an empty gap', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.type(passage(), 'Na and K cross')
    select(passage(), 'Na')
    await user.keyboard('{Control>}{Shift>}[KeyC]{/Shift}{/Control}')
    select(passage(), 'K')
    await user.keyboard('{Control>}{Alt>}{Shift>}[KeyC]{/Shift}{/Alt}{/Control}')
    expect(passage().value).toBe('{{c1::Na}} and {{c1::K}} cross')
    expect(screen.getByText('Makes 1 card')).toBeTruthy()

    passage().setSelectionRange(passage().value.length, passage().value.length)
    await user.keyboard(' at ')
    await user.keyboard('{Control>}{Shift>}[KeyC]{/Shift}{/Control}')
    expect(passage().value).toBe('{{c1::Na}} and {{c1::K}} cross at {{c2::}}')
    // The caret is inside the empty gap, so typing fills it.
    await user.keyboard('rest')
    expect(passage().value).toBe('{{c1::Na}} and {{c1::K}} cross at {{c2::rest}}')
    expect(screen.getByText('Makes 2 cards')).toBeTruthy()
  })

  it('a passage with no gaps saves nothing and the hint names the problem', async () => {
    const { api, user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.type(passage(), 'No gaps here')
    expect(screen.getByText('The passage has no gaps: mark one as {{c1::text}}')).toBeTruthy()
    expect(submitButton().disabled).toBe(true)
    await user.keyboard('{Enter}')
    expect(focused()).toBe(screen.getByLabelText('Extra (optional)'))
    await user.keyboard('{Enter}')
    expect(focused()).toBe(passage())
    await user.click(submitButton())
    await settle()
    expect(api.callsTo('cards:createCloze')).toEqual([])
    expect(passage().value).toBe('No gaps here')
  })

  it('Shift+Enter adds a new line in Passage and Extra', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.type(passage(), 'One{Shift>}{Enter}{/Shift}two')
    expect(passage().value).toBe('One\ntwo')
    const extra = screen.getByLabelText('Extra (optional)') as HTMLTextAreaElement
    await user.type(extra, 'A{Shift>}{Enter}{/Shift}B')
    expect(extra.value).toBe('A\nB')
  })

  it('with the reverse card checked, Submit makes both cards and the checkbox stays checked for the next card', async () => {
    const { api, user } = mount()
    const box = screen.getByRole('checkbox', { name: 'Also make the reverse card' }) as HTMLInputElement
    expect(box.checked).toBe(false)
    await writeFree(user, 'Capital of France?', 'Paris')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Capital of France?', 'Paris', []]]))

    await user.click(box)
    await writeFree(user, 'Capital of Spain?', 'Madrid')
    await vi.waitFor(() => expect(api.callsTo('cards:createReverse')).toEqual([['deck-1', 'Capital of Spain?', 'Madrid', []]]))
    await vi.waitFor(() => expect(focused()).toBe(screen.getByLabelText('Question')))
    expect(box.checked).toBe(true)
    await writeFree(user, 'Capital of Italy?', 'Rome')
    await vi.waitFor(() => expect(api.callsTo('cards:createReverse')).toHaveLength(2))
    expect(box.checked).toBe(true)
    // It survives switching card type.
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    expect(screen.queryByRole('checkbox', { name: 'Also make the reverse card' })).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect((screen.getByRole('checkbox', { name: 'Also make the reverse card' }) as HTMLInputElement).checked).toBe(true)
  })

  it('Tags "bio ch-4" go on three cards in a row and stay in the field', async () => {
    const { api, user } = mount()
    await user.type(tags(), 'bio ch-4')
    await writeFree(user, 'Q1?', 'A1')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(1))
    await user.click(screen.getByRole('checkbox', { name: 'Also make the reverse card' }))
    await writeFree(user, 'Q2?', 'A2')
    await vi.waitFor(() => expect(api.callsTo('cards:createReverse')).toHaveLength(1))
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.click(passage())
    await user.paste('The {{c1::cell}}')
    await user.keyboard('{Enter}{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:createCloze')).toHaveLength(1))
    const tagsSent = [api.callsTo('cards:create')[0][3], api.callsTo('cards:createReverse')[0][3], api.callsTo('cards:createCloze')[0][3]]
    expect(tagsSent).toEqual([
      ['bio', 'ch-4'],
      ['bio', 'ch-4'],
      ['bio', 'ch-4']
    ])
    expect(tags().value).toBe('bio ch-4')
  })

  it('a multiple-choice card gets the tags too', async () => {
    const { api, user } = mount()
    await user.type(tags(), 'history')
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.type(screen.getByLabelText('Question'), 'When did it end?')
    await user.type(screen.getByLabelText('Answer'), '1945')
    await user.type(screen.getByLabelText('Wrong option 1'), '1918')
    await user.click(submitButton())
    await vi.waitFor(() => expect(api.callsTo('cards:createMcq')).toHaveLength(1))
    expect(api.callsTo('cards:createMcq')[0][3]).toEqual(['history'])
  })

  it('an invalid tag shows its problem, disables Submit and Enter in Tags saves nothing', async () => {
    const { api, user } = mount()
    await user.type(screen.getByLabelText('Question'), 'Q?')
    await user.type(screen.getByLabelText(/^Answer/), 'A.')
    await user.type(tags(), `bio ${'x'.repeat(41)}`)
    expect(screen.getByRole('alert').textContent).toMatch(/Tags can be at most 40 characters/)
    expect(tags().getAttribute('aria-invalid')).toBe('true')
    expect(submitButton().disabled).toBe(true)
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:create')).toEqual([])
    expect(focused()).toBe(tags())
  })

  it('Enter in Tags submits a complete card; with an incomplete card it goes to the first field', async () => {
    const { api, user } = mount()
    await user.type(tags(), 'bio{Enter}')
    expect(focused()).toBe(screen.getByLabelText('Question'))
    expect(api.callsTo('cards:create')).toEqual([])
    await user.type(screen.getByLabelText('Question'), 'Q?')
    await user.type(screen.getByLabelText(/^Answer/), 'A.')
    await user.type(tags(), '{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Q?', 'A.', ['bio']]]))
    await vi.waitFor(() => expect(focused()).toBe(screen.getByLabelText('Question')))
  })

  it('Tab through a cloze card: card type bar, Passage, Extra, Insert image…, Preview, Tags, Submit', async () => {
    const { user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.click(passage())
    await user.paste('The {{c1::cell}}')
    const cloze = screen.getByRole('radio', { name: 'Cloze' })
    cloze.focus()
    const order: HTMLElement[] = [cloze]
    for (let k = 0; k < 6; k++) {
      await user.tab()
      order.push(focused())
    }
    expect(order).toEqual([
      cloze,
      passage(),
      screen.getByLabelText('Extra (optional)'),
      screen.getByRole('button', { name: 'Insert image…' }),
      screen.getByRole('button', { name: 'Preview' }),
      tags(),
      submitButton()
    ])
  })

  it('Esc in Passage ends the session once a card exists', async () => {
    const { user } = mount([mcqCard({ id: 'written', question: 'Written earlier?' })])
    await screen.findByRole('button', { name: /End session/ })
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.type(passage(), 'Draft')
    await user.keyboard('{Escape}')
    expect(await screen.findByText(/Session review/)).toBeTruthy()
  })
})

describe('AuthorScreen images', () => {
  const HASH = 'ab'.repeat(32)
  const REF = `![](media:${HASH})`
  const mount = () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => ({}),
      'cards:createCloze': () => [{}],
      'media:add': () => HASH,
      'media:pickImage': () => HASH
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const png = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], 'image.png', { type: 'image/png' })

  it('a PNG pasted into the Question goes in at the caret, shows in the Preview and is saved with the card', async () => {
    const { api, user } = mount()
    const question = screen.getByLabelText('Question') as HTMLTextAreaElement
    await user.type(question, 'Which shape? ')
    fireEvent.paste(question, { clipboardData: { files: [png()], types: ['Files'] } })
    await vi.waitFor(() => expect(question.value).toBe(`Which shape? ${REF}`))
    expect(document.activeElement).toBe(question)
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    const preview = screen.getByRole('region', { name: 'Preview' })
    expect(preview.querySelector('img')?.getAttribute('src')).toBe(`vr-media://m/${HASH}`)
    await user.type(screen.getByLabelText(/^Answer/), 'An oval.{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', `Which shape? ${REF}`, 'An oval.', []]]))
  })

  it('Insert image… puts the image in the field that last had focus (the Answer) and returns focus there', async () => {
    const { user } = mount()
    const answer = screen.getByLabelText(/^Answer/) as HTMLTextAreaElement
    await user.type(answer, 'Like this:')
    await user.tab()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Insert image…' }))
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(answer.value).toBe(`Like this:${REF}`))
    expect(document.activeElement).toBe(answer)
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('')
  })

  it('cloze: an image in Extra is saved with the passage; the preview fills the gaps in', async () => {
    const { api, user } = mount()
    await user.click(screen.getByRole('radio', { name: 'Cloze' }))
    await user.click(screen.getByLabelText('Passage'))
    await user.paste('The {{c1::cell}} is small')
    const extra = screen.getByLabelText('Extra (optional)') as HTMLTextAreaElement
    fireEvent.drop(extra, { dataTransfer: { files: [png()], types: ['Files'] } })
    await vi.waitFor(() => expect(extra.value).toBe(REF))
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    const preview = screen.getByRole('region', { name: 'Preview' })
    expect(preview.textContent).toContain('The cell is small')
    expect(preview.querySelector('img')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Submit and write the next/ }))
    await vi.waitFor(() => expect(api.callsTo('cards:createCloze')).toEqual([['deck-1', 'The {{c1::cell}} is small', REF, []]]))
  })
})
