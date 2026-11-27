import { StrictMode } from 'react'
import { render, screen, within } from '@testing-library/react'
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
    el.getAttribute('aria-label') ?? (el instanceof HTMLInputElement && el.type === 'radio' ? el.value : (el.textContent ?? '').trim())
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
      'Submit and write the next↵'
    ])
  })
})
