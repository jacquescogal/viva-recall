import { StrictMode } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ipcError, stubApi } from '../testing/api'
import type { Card } from '@shared/types'
import { deck, mcqCard, reworkTurn, unclearDecline } from '../testing/fixtures'
import { settle } from '../testing/settle'
import { AuthorScreen, SELF_MARKED_SAVED, SUBMIT_COST_NOTE } from './Author'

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

  it('Free text: shows what Submit waits for and the model-call note, and Shift+Enter still adds a new line', async () => {
    const api = mount()
    const user = userEvent.setup()
    const submit = () => screen.getByRole('button', { name: /Submit and write the next/ })
    expect(screen.getByText(SUBMIT_COST_NOTE)).toBeTruthy()
    await screen.findByText('Write a question · Write the answer')
    expect(submit().getAttribute('aria-describedby')).toBe(`write-submit-hint ${screen.getByText(SUBMIT_COST_NOTE).id}`)
    expect(screen.queryByText(/keep writing|Shift\+/)).toBeNull()

    const question = screen.getByLabelText('Question') as HTMLTextAreaElement
    await user.type(question, 'Line one{Shift>}{Enter}{/Shift}line two')
    expect(question.value).toBe('Line one\nline two')
    expect(document.activeElement).toBe(question)
    expect(api.callsTo('cards:create')).toEqual([])
    expect(screen.getByText('Write the answer')).toBeTruthy()
    await user.type(screen.getByLabelText(/^Answer/), 'An answer')
    // Ready to submit: the hint goes, the cost note stays.
    expect(screen.queryByText('Write the answer')).toBeNull()
    expect(submit().getAttribute('aria-describedby')).toBe(screen.getByText(SUBMIT_COST_NOTE).id)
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

    // While the chat is open the button reads Close assistant, and closes it.
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(focused().closest('.repair-pane')).toBeTruthy())
    const close = screen.getByRole('button', { name: 'Close assistant' })
    expect(close.getAttribute('aria-expanded')).toBe('true')
    await user.click(close)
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
      screen.getByRole('button', { name: 'Insert image…' }),
      screen.getByRole('button', { name: 'Preview' }),
      screen.getByLabelText('Tags'),
      screen.getByRole('checkbox', { name: 'Mark these myself' }),
      screen.getByRole('checkbox', { name: 'Also make 2 reworded questions' }),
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

describe('AuthorScreen card types and tags', () => {
  const focused = () => document.activeElement as HTMLElement
  const mount = (cards: Card[] = []) => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => cards,
      'cards:create': () => ({}),
      'cards:createMcq': () => ({})
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const tags = () => screen.getByLabelText('Tags') as HTMLInputElement
  const submitButton = () => screen.getByRole('button', { name: /Submit and write the next/ }) as HTMLButtonElement
  const writeFree = async (user: ReturnType<typeof userEvent.setup>, q: string, a: string) => {
    await user.type(screen.getByLabelText('Question'), q)
    await user.keyboard('{Enter}')
    await user.keyboard(a)
    await user.keyboard('{Enter}')
  }

  it('the card type bar offers Free text and Multiple choice only, and no reverse checkbox', async () => {
    const { user } = mount()
    const group = screen.getByRole('radiogroup', { name: 'Card type' })
    expect(within(group).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['free', 'mcq'])
    expect(screen.queryByRole('radio', { name: 'Cloze' })).toBeNull()
    // Arrow keys through the bar never reach a cloze type.
    const free = screen.getByRole('radio', { name: 'Free text' })
    free.focus()
    const seen = new Set<string>()
    for (let k = 0; k < 4; k++) {
      await user.keyboard('{ArrowRight}')
      seen.add(focused().getAttribute('value') ?? '')
    }
    expect([...seen].sort()).toEqual(['free', 'mcq'])
    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect(screen.queryByRole('checkbox', { name: /reverse/i })).toBeNull()
    expect(screen.queryByLabelText('Passage')).toBeNull()
  })

  it('each free-text Submit makes one standalone card', async () => {
    const { api, user } = mount()
    await writeFree(user, 'Capital of France?', 'Paris')
    await writeFree(user, 'Capital of Spain?', 'Madrid')
    await vi.waitFor(() =>
      expect(api.callsTo('cards:create')).toEqual([
        ['deck-1', 'Capital of France?', 'Paris', []],
        ['deck-1', 'Capital of Spain?', 'Madrid', []]
      ])
    )
  })

  it('Tags "bio ch-4" go on three cards in a row and stay in the field', async () => {
    const { api, user } = mount()
    await user.type(tags(), 'bio ch-4')
    await writeFree(user, 'Q1?', 'A1')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(1))
    await writeFree(user, 'Q2?', 'A2')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(2))
    await writeFree(user, 'Q3?', 'A3')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(3))
    const tagsSent = api.callsTo('cards:create').map((c) => c[3])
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
})

describe('AuthorScreen Mark these myself', () => {
  const focused = () => document.activeElement as HTMLElement
  const mount = () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => ({}),
      'cards:createMcq': () => ({})
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const box = () => screen.queryByRole('checkbox', { name: 'Mark these myself' }) as HTMLInputElement | null
  const writeFree = async (user: ReturnType<typeof userEvent.setup>, q: string, a: string) => {
    await user.type(screen.getByLabelText('Question'), q)
    await user.keyboard('{Enter}')
    await user.keyboard(a)
    await user.keyboard('{Enter}')
  }

  it('starts unchecked with the model-call note; checked, it changes the hint', async () => {
    const { user } = mount()
    expect(box()!.checked).toBe(false)
    expect(screen.getByText(SUBMIT_COST_NOTE)).toBeTruthy()
    await user.click(box()!)
    expect(screen.getByText('You mark these cards yourself; no checks are generated.')).toBeTruthy()
    expect(screen.queryByText(SUBMIT_COST_NOTE)).toBeNull()
  })

  it('checked: three cards in a row are sent self-marked with their tags, and the box stays checked across a type switch', async () => {
    const { api, user } = mount()
    await user.type(screen.getByLabelText('Tags'), 'bio')
    await user.click(box()!)
    for (const n of [1, 2, 3]) {
      await writeFree(user, `Q${n}?`, `A${n}`)
      await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(n))
    }
    expect(api.callsTo('cards:create')).toEqual([1, 2, 3].map((n) => ['deck-1', `Q${n}?`, `A${n}`, ['bio'], { manual: true }]))
    expect(box()!.checked).toBe(true)
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect(box()!.checked).toBe(true)
  })

  it('after a self-marked save the status line says so and focus is back in the empty Question', async () => {
    const { user } = mount()
    await user.click(box()!)
    await writeFree(user, 'Q?', 'A.')
    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved as self-marked: no checks will be generated.'))
    expect(focused()).toBe(screen.getByLabelText('Question'))
    expect((focused() as HTMLTextAreaElement).value).toBe('')
    // A save that is not self-marked clears it.
    await user.click(box()!)
    await writeFree(user, 'Q2?', 'A2')
    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe(''))
  })

  it('each self-marked save in a row is announced again: the live region gets a new text node', async () => {
    const { api, user } = mount()
    await user.click(box()!)
    const status = screen.getByRole('status')
    const added: string[] = []
    const observer = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) added.push(n.textContent ?? '')
    })
    observer.observe(status, { childList: true, subtree: true, characterData: true })
    await writeFree(user, 'Q1?', 'A1')
    await vi.waitFor(() => expect(status.textContent).toBe(SELF_MARKED_SAVED))
    const first = status.firstChild
    await writeFree(user, 'Q2?', 'A2')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(2))
    await vi.waitFor(() => expect(status.firstChild).not.toBe(first))
    observer.disconnect()
    // The same live region, the same text, but added twice (once per save).
    expect(screen.getByRole('status')).toBe(status)
    expect(status.textContent).toBe(SELF_MARKED_SAVED)
    expect(added.filter((t) => t === SELF_MARKED_SAVED)).toHaveLength(2)
  })

  it('the status line is cleared as a save starts, so a failed save shows only its error', async () => {
    let fail = false
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => (fail ? ipcError('Disk full') : {})
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    const user = userEvent.setup()
    await user.click(box()!)
    await writeFree(user, 'Q1?', 'A1')
    await vi.waitFor(() => expect(screen.getByRole('status').textContent).toBe(SELF_MARKED_SAVED))
    fail = true
    await writeFree(user, 'Q2?', 'A2')
    expect(await screen.findByText(/Disk full/)).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('Enter on the focused checkbox submits a valid card and is blocked by the form guard for an invalid one', async () => {
    const { api, user } = mount()
    // Invalid: no answer yet. Enter on the box saves nothing and leaves it unchanged.
    await user.type(screen.getByLabelText('Question'), 'Q?')
    box()!.focus()
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:create')).toEqual([])
    expect(box()!.checked).toBe(false)
    // Valid: Enter on the (checked) box submits it self-marked.
    await user.type(screen.getByLabelText(/^Answer/), 'A.')
    box()!.focus()
    await user.keyboard(' ')
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Q?', 'A.', [], { manual: true }]]))
  })

  it('unchecked: the card is sent as before, with no options', async () => {
    const { api, user } = mount()
    await writeFree(user, 'Q?', 'A.')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Q?', 'A.', []]]))
    expect(screen.getByRole('status').textContent).toBe('')
  })

  it('is hidden for multiple choice, which saves as usual, and is back (still checked) for free text', async () => {
    const { api, user } = mount()
    await user.click(box()!)
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    expect(box()).toBeNull()
    await user.type(screen.getByLabelText('Question'), 'When did it end?')
    await user.type(screen.getByLabelText('Answer'), '1945')
    await user.type(screen.getByLabelText('Wrong option 1'), '1918')
    await user.click(screen.getByRole('button', { name: /Submit and write the next/ }))
    await vi.waitFor(() => expect(api.callsTo('cards:createMcq')).toHaveLength(1))
    expect(api.callsTo('cards:createMcq')[0]).toHaveLength(4)
    expect(api.callsTo('cards:create')).toEqual([])
    expect(screen.getByRole('status').textContent).toBe('')
    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect(box()!.checked).toBe(true)
  })

  it('is reached by Tab from Tags and toggled with Space', async () => {
    const { user } = mount()
    screen.getByLabelText('Tags').focus()
    await user.tab()
    expect(focused()).toBe(box())
    await user.keyboard(' ')
    expect(box()!.checked).toBe(true)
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
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Insert image…' }))
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(answer.value).toBe(`Like this:${REF}`))
    expect(document.activeElement).toBe(answer)
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('')
  })

  it('Submit is held (aria-disabled, still focused) while an image is being added, then saves the card with it', async () => {
    let release: (v: string) => void = () => {}
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => ({}),
      'media:add': () => new Promise<string>((r) => (release = r))
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    const user = userEvent.setup()
    const answer = screen.getByLabelText(/^Answer/) as HTMLTextAreaElement
    await user.type(screen.getByLabelText('Question'), 'Which shape?')
    await user.type(answer, 'This: ')
    fireEvent.paste(answer, { clipboardData: { files: [png()], types: ['Files'] } })
    await settle()
    // Enter in the Answer would submit: held.
    await user.keyboard('{Enter}')
    const submitButton = screen.getByRole('button', { name: /Submit and write the next/ }) as HTMLButtonElement
    expect(submitButton.getAttribute('aria-disabled')).toBe('true')
    expect(submitButton.disabled).toBe(false)
    submitButton.focus()
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:create')).toEqual([])
    expect(document.activeElement).toBe(submitButton)
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(answer.value).toBe(`This: ${REF}`))
    // Focus stayed where the user put it.
    expect(document.activeElement).toBe(submitButton)
    expect(submitButton.getAttribute('aria-disabled')).toBeNull()
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Which shape?', `This: ${REF}`, []]]))
  })

  it('an image meant for the Answer is dropped, with "Adding image…" cleared, when the card type changes first', async () => {
    let release: (v: string) => void = () => {}
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'media:add': () => new Promise<string>((r) => (release = r))
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    const user = userEvent.setup()
    fireEvent.paste(screen.getByLabelText(/^Answer/), { clipboardData: { files: [png()], types: ['Files'] } })
    expect(await screen.findByText('Adding image…')).toBeTruthy()
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await act(async () => release(HASH))
    await settle()
    expect(screen.queryByText('Adding image…')).toBeNull()
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('')
  })

  it('Shift+Tab out of the Question during an add: focus stays on the card type bar when the add finishes', async () => {
    let release: (v: string) => void = () => {}
    stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'media:add': () => new Promise<string>((r) => (release = r))
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    const user = userEvent.setup()
    const question = screen.getByLabelText('Question') as HTMLTextAreaElement
    await vi.waitFor(() => expect(document.activeElement).toBe(question))
    fireEvent.paste(question, { clipboardData: { files: [png()], types: ['Files'] } })
    await settle()
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    const typeBar = screen.getByRole('radio', { name: 'Free text' })
    expect(document.activeElement).toBe(typeBar)
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(question.value).toBe(REF))
    await settle()
    expect(document.activeElement).toBe(typeBar)
  })

  it('the Submit hold is released after a failed add and after a cancelled Insert image…', async () => {
    let settleAdd: (v: unknown) => void = () => {}
    let settlePick: (v: unknown) => void = () => {}
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => ({}),
      'media:add': () => new Promise((r) => (settleAdd = r)),
      'media:pickImage': () => new Promise((r) => (settlePick = r))
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    const user = userEvent.setup()
    const answer = screen.getByLabelText(/^Answer/) as HTMLTextAreaElement
    await user.type(screen.getByLabelText('Question'), 'Q?')
    await user.type(answer, 'A.')
    const submitButton = screen.getByRole('button', { name: /Submit and write the next/ })
    // A failed add.
    fireEvent.paste(answer, { clipboardData: { files: [png()], types: ['Files'] } })
    await settle()
    expect(submitButton.getAttribute('aria-disabled')).toBe('true')
    await act(async () => settleAdd(ipcError('Disk full')))
    expect((await screen.findByRole('alert')).textContent).toContain('Disk full')
    expect(submitButton.getAttribute('aria-disabled')).toBeNull()
    // A cancelled pick.
    const insert = screen.getByRole('button', { name: 'Insert image…' })
    insert.focus()
    await user.keyboard('{Enter}')
    await settle()
    expect(submitButton.getAttribute('aria-disabled')).toBe('true')
    await act(async () => settlePick(null))
    await settle()
    expect(submitButton.getAttribute('aria-disabled')).toBeNull()
    expect(document.activeElement).toBe(insert)
    submitButton.focus()
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Q?', 'A.', []]]))
  })
})

describe('AuthorScreen Also make 2 reworded questions', () => {
  const mount = () => {
    const api = stubApi({
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:since': () => [],
      'cards:create': () => ({}),
      'cards:createMcq': () => ({})
    })
    render(
      <StrictMode>
        <AuthorScreen nav={vi.fn()} cardsVersion={0} mcqRows={3} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const box = () => screen.queryByRole('checkbox', { name: 'Also make 2 reworded questions' }) as HTMLInputElement | null
  const writeFree = async (user: ReturnType<typeof userEvent.setup>, q: string, a: string) => {
    await user.type(screen.getByLabelText('Question'), q)
    await user.keyboard('{Enter}')
    await user.keyboard(a)
    await user.keyboard('{Enter}')
  }

  it('starts unchecked beside Mark these myself, with the cost note', async () => {
    mount()
    expect(box()!.checked).toBe(false)
    expect(box()!.closest('.write-sticky-options')).toBeTruthy()
    const note = screen.getByText('one more model call per card')
    expect(box()!.getAttribute('aria-describedby')).toBe(note.id)
    expect(screen.getByRole('checkbox', { name: 'Also make 2 reworded questions', description: 'one more model call per card' })).toBe(box())
  })

  it('checked: cards are sent with { variants: true }, the box stays checked and is hidden for multiple choice', async () => {
    const { api, user } = mount()
    await user.click(box()!)
    await writeFree(user, 'Q1?', 'A1')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(1))
    await writeFree(user, 'Q2?', 'A2')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toHaveLength(2))
    expect(api.callsTo('cards:create')).toEqual([
      ['deck-1', 'Q1?', 'A1', [], { variants: true }],
      ['deck-1', 'Q2?', 'A2', [], { variants: true }]
    ])
    expect(box()!.checked).toBe(true)
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    expect(box()).toBeNull()
    await user.click(screen.getByRole('radio', { name: 'Free text' }))
    expect(box()!.checked).toBe(true)
  })

  it('with Mark these myself too, both flags are sent', async () => {
    const { api, user } = mount()
    await user.click(box()!)
    await user.click(screen.getByRole('checkbox', { name: 'Mark these myself' }))
    await writeFree(user, 'Q?', 'A.')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Q?', 'A.', [], { manual: true, variants: true }]]))
  })

  it('unchecked, the plain 4-argument call is made', async () => {
    const { api, user } = mount()
    await writeFree(user, 'Q?', 'A.')
    await vi.waitFor(() => expect(api.callsTo('cards:create')).toEqual([['deck-1', 'Q?', 'A.', []]]))
  })
})
