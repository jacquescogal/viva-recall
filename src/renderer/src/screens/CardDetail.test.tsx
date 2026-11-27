import { StrictMode } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { AppealRow, Card } from '@shared/types'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { deck, mcqCard, reworkTurn, unclearDecline } from '../testing/fixtures'
import { CardDetail } from './CardDetail'

const reworkHeading = () => screen.queryByRole('heading', { name: 'Fix with assistant' })

describe('CardDetail question rework pane', () => {
  it('closes when the question is edited', async () => {
    const api = stubApi({
      'cards:get': () => mcqCard(),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'mcq:generateOptions': () => unclearDecline(),
      'repair:reworkQuestion': () => reworkTurn()
    })
    const user = userEvent.setup()
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )

    // Leave a row empty so Generate is offered, then let it decline the question as unclear.
    await user.click(await screen.findByRole('button', { name: 'Add option' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Fix with assistant' }))
    expect(await screen.findByText('Which war do you mean?')).toBeTruthy()
    expect(reworkHeading()).toBeTruthy()
    expect(api.callsTo('repair:reworkQuestion')[0]?.[0]).toMatchObject({ question: 'When did it end?', reason: 'It is not clear which war the question means' })

    await user.type(screen.getByLabelText('Question'), ' (the war)')
    expect(reworkHeading()).toBeNull()
    expect((screen.getByLabelText('Question') as HTMLTextAreaElement).value).toBe('When did it end? (the war)')
  })
})

describe('CardDetail while a fix is processed', () => {
  const mountCard = (over: Partial<Card>) => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null, status: 'needs_attention', status_reason: 'Hard to mark', ...over }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )
  }

  it('shows "Fixing…" and no needs-attention notice', async () => {
    mountCard({ fixing: 'fixing', fixing_since: '2026-01-01T00:00:00.000Z' })
    expect(await screen.findByText('Fixing…')).toBeTruthy()
    expect(screen.queryByText('needs attention')).toBeNull()
    expect(screen.queryByText(/Hard to mark/)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
  })

  it('shows "Regenerating…" for a regenerate fix', async () => {
    mountCard({ status: 'generating', status_reason: null, fixing: 'regenerating', fixing_since: '2026-01-01T00:00:00.000Z' })
    expect(await screen.findByText('Regenerating…')).toBeTruthy()
  })

  it('offers the fix again once the card needs attention', async () => {
    mountCard({ status_reason: "Fix didn't finish" })
    expect(await screen.findByRole('button', { name: 'Fix with assistant' })).toBeTruthy()
    expect(screen.getByText('needs attention')).toBeTruthy()
    expect(screen.getByText(/Fix didn't finish/)).toBeTruthy()
  })
})

describe('CardDetail appeals tab', () => {
  const appeal = (over: Partial<AppealRow>): AppealRow => ({
    id: 'a',
    mark_id: null,
    exam_id: null,
    exam_position: null,
    transcript: [],
    proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'x' },
    fix_type: 'learner_wrong',
    final_verdict: 'wrong',
    old_check_set_id: 'cs',
    new_check_set_id: null,
    created_at: '2026-11-26T10:00:00.000Z',
    closed_at: '2026-11-26T10:05:00.000Z',
    ...over
  })

  it('labels each appeal by where the disputed answer was given', async () => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [
        appeal({ id: 'study', mark_id: 'm', proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'From study' } }),
        appeal({ id: 'exam', exam_id: 'e', exam_position: 0, proposal: { fix_type: 'learner_wrong', final_verdict: 'wrong', explanation: 'From an exam' } })
      ]
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="appeals" />)
    expect(await screen.findByRole('columnheader', { name: 'Source' })).toBeTruthy()
    const row = (text: string) => screen.getByText(text).closest('tr')!
    expect(await screen.findByText('From study')).toBeTruthy()
    expect(within(row('From study')).getByText('Study')).toBeTruthy()
    expect(within(row('From an exam')).getByText('Exam')).toBeTruthy()
  })
})

describe('CardDetail from the keyboard', () => {
  const freeCard = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, ...over })
  const mount = (over: Parameters<typeof stubApi>[0] = {}, props: { initialTab?: string; nav?: ReturnType<typeof vi.fn> } = {}) => {
    const api = stubApi({
      'cards:get': () => freeCard(),
      'checks:versions': () => [],
      'decks:list': () => [deck(), deck({ id: 'deck-2', name: 'Maths' })],
      'decks:stats': () => ({}),
      'history:appeals': () => [],
      'history:marks': () => [],
      'history:log': () => [],
      'checks:bank': () => [],
      ...over
    })
    const nav = props.nav ?? vi.fn()
    const view = render(
      <StrictMode>
        <CardDetail id="card-1" nav={nav} cardsVersion={0} initialTab={props.initialTab} />
      </StrictMode>
    )
    return { api, nav, view, user: userEvent.setup() }
  }

  it('is an ARIA tab list: ← / → and Home / End select and focus, one Tab stop', async () => {
    const { user } = mount()
    const checks = await screen.findByRole('tab', { name: 'Checks' })
    expect(screen.getByRole('tablist')).toBeTruthy()
    expect(checks.getAttribute('aria-selected')).toBe('true')
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0)).toEqual([checks])
    checks.focus()

    await user.keyboard('{ArrowRight}')
    const run = screen.getByRole('tab', { name: 'Run checks' })
    expect(document.activeElement).toBe(run)
    expect(run.getAttribute('aria-selected')).toBe('true')
    expect(run.tabIndex).toBe(0)
    expect(checks.tabIndex).toBe(-1)
    expect(screen.getByRole('tabpanel', { name: 'Run checks' })).toBeTruthy()
    expect(screen.getByPlaceholderText('Type a sample answer…')).toBeTruthy()

    await user.keyboard('{End}')
    const appeals = screen.getByRole('tab', { name: 'Appeals' })
    expect(document.activeElement).toBe(appeals)
    expect(appeals.getAttribute('aria-selected')).toBe('true')
    expect(await screen.findByText('No appeals.')).toBeTruthy()

    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(checks)
    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(appeals)
    await user.keyboard('{Home}')
    expect(document.activeElement).toBe(checks)
    expect(screen.getByText('No checks yet.')).toBeTruthy()
  })

  it('moves focus into the move panel and back to Move on Esc', async () => {
    const { user } = mount()
    const move = await screen.findByRole('button', { name: 'Move to…' })
    move.focus()
    await user.keyboard('{Enter}')
    const search = await screen.findByPlaceholderText('Search decks…')
    expect(document.activeElement).toBe(search)
    expect((move as HTMLButtonElement).disabled).toBe(false)
    expect(move.getAttribute('aria-expanded')).toBe('true')

    await user.keyboard('{Escape}')
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(document.activeElement).toBe(move)

    // Esc on the panel's deck button (list closed) closes it too; so does Cancel, and a second press of Move.
    await user.keyboard('{Enter}')
    await screen.findByPlaceholderText('Search decks…')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(document.activeElement).toBe(move)
    await user.click(move)
    expect(screen.getByText('Move this card to')).toBeTruthy()
    await user.click(move)
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(move.getAttribute('aria-expanded')).toBe('false')
  })

  it('returns focus to Move after moving the card', async () => {
    const { api, user } = mount({ 'cards:move': () => undefined })
    const move = await screen.findByRole('button', { name: 'Move to…' })
    move.focus()
    await user.keyboard('{Enter}')
    await screen.findByPlaceholderText('Search decks…')
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:move')).toEqual([[['card-1'], 'deck-2']])
    expect(screen.queryByText('Move this card to')).toBeNull()
    expect(document.activeElement).toBe(move)
  })

  it('puts the delete confirmation in order: Cancel, then Delete card; Esc goes back to Delete', async () => {
    const { user } = mount()
    const del = await screen.findByRole('button', { name: 'Delete' })
    del.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Delete card' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Delete card' })).toBeNull()
    expect(document.activeElement).toBe(del)
  })

  it('keeps focus on the duplicate deck button after choosing a deck, with Duplicate next', async () => {
    const { user } = mount()
    const dup = await screen.findByRole('button', { name: 'Duplicate' })
    dup.focus()
    await user.keyboard('{Enter}')
    const pick = screen.getByRole('button', { name: /History/ })
    expect(document.activeElement).toBe(pick)
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByPlaceholderText('Search decks…'))
    await user.keyboard('{ArrowDown}{Enter}')
    await waitFor(() => expect(document.activeElement?.classList.contains('picker-button')).toBe(true))
    expect(document.activeElement?.textContent).toMatch(/Maths/)
    await user.tab()
    expect(document.activeElement?.textContent).toBe('Duplicate')
    expect((document.activeElement as HTMLButtonElement).type).toBe('submit')
    // Esc in the list also leaves focus on the deck button; Esc there closes the panel, back on Duplicate.
    await user.keyboard('{Shift>}{Tab}{/Shift}{Enter}')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(document.activeElement?.classList.contains('picker-button')).toBe(true))
    await user.keyboard('{Escape}')
    expect(screen.queryByText('Duplicate into')).toBeNull()
    expect(document.activeElement).toBe(dup)
  })

  it('opens the repair assistant with focus in its reply box; Esc closes it and focus returns', async () => {
    const { user } = mount({
      'cards:get': () => freeCard({ status: 'needs_attention', status_reason: 'Hard to mark' }),
      'repair:open': () => ({ id: 's', card_id: 'card-1', check_set_id: null, transcript: [{ role: 'assistant', content: 'The answer is vague.' }], options: null, applied_action: null, created_at: '', closed_at: null })
    })
    const fix = await screen.findByRole('button', { name: 'Fix with assistant' })
    fix.focus()
    await user.keyboard('{Enter}')
    const box = await screen.findByPlaceholderText('Ask a question or describe what you want…')
    await waitFor(() => expect(document.activeElement).toBe(box))
    expect((fix as HTMLButtonElement).disabled).toBe(false)

    // Pressing the opener again goes back into the chat.
    fix.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(box)

    await user.keyboard('{Escape}')
    expect(reworkHeading()).toBeNull()
    expect(document.activeElement).toBe(fix)
  })

  it('returns from an appeal to the Appeals tab with focus on its button', async () => {
    const appeals = () => [
      { id: 'a1', mark_id: 'm', exam_id: null, exam_position: null, transcript: [], proposal: null, fix_type: null, final_verdict: null, old_check_set_id: 'cs', new_check_set_id: null, created_at: '2026-11-26T10:00:00.000Z', closed_at: null },
      { id: 'a2', mark_id: 'm2', exam_id: null, exam_position: null, transcript: [], proposal: null, fix_type: null, final_verdict: null, old_check_set_id: 'cs', new_check_set_id: null, created_at: '2026-11-26T11:00:00.000Z', closed_at: '2026-11-26T11:05:00.000Z' }
    ]
    const { nav, view, user } = mount({ 'history:appeals': appeals }, { initialTab: 'appeals' })
    const open = await screen.findByRole('button', { name: 'Transcript' })
    open.focus()
    await user.keyboard('{Enter}')
    expect(nav).toHaveBeenCalledWith({ name: 'appeal', appealId: 'a2', back: { name: 'card', id: 'card-1', tab: 'appeals' } })

    // The appeal screen replaces the card page, then closes back to it.
    view.unmount()
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="appeals" />)
    const back = await screen.findByRole('button', { name: 'Transcript' })
    await waitFor(() => expect(document.activeElement).toBe(back))
    expect(screen.getByRole('tab', { name: 'Appeals' }).getAttribute('aria-selected')).toBe('true')
  })

  it('does not restore appeal focus on another card or tab', async () => {
    const appeals = () => [
      { id: 'a1', mark_id: 'm', exam_id: null, exam_position: null, transcript: [], proposal: null, fix_type: null, final_verdict: null, old_check_set_id: 'cs', new_check_set_id: null, created_at: '2026-11-26T10:00:00.000Z', closed_at: null }
    ]
    const { view, user } = mount({ 'history:appeals': appeals }, { initialTab: 'appeals' })
    const open = await screen.findByRole('button', { name: 'Continue' })
    open.focus()
    await user.keyboard('{Enter}')
    view.unmount()
    // Back on the same card without the tab (e.g. from the Library): the memo is dropped.
    const again = render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />)
    await screen.findByRole('tab', { name: 'Checks' })
    again.unmount()
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="appeals" />)
    await screen.findByRole('button', { name: 'Continue' })
    await settle()
    expect(document.activeElement).toBe(document.body)
  })

  it('uses the Write cards Enter keys on Edit card', async () => {
    const { api, user } = mount({ 'cards:editText': () => undefined }, { initialTab: 'edit' })
    const q = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
    const a = screen.getByLabelText('Answer') as HTMLTextAreaElement
    // Unchanged: Enter in Answer saves nothing.
    a.focus()
    a.setSelectionRange(a.value.length, a.value.length)
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toHaveLength(0)
    await user.keyboard('{Shift>}{Enter}{/Shift}more')
    expect(a.value).toBe('1945\nmore')
    expect(api.callsTo('cards:editText')).toHaveLength(0)
    q.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(a)
    expect(q.value).toBe('When did it end?')
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toEqual([['card-1', 'When did it end?', '1945\nmore', true]])
    // Esc does nothing here: the form and its text stay.
    await user.keyboard('{Escape}')
    expect(screen.getByLabelText('Answer')).toBeTruthy()
  })

  it('moves from the multiple-choice question to the first option on Enter', async () => {
    const { user } = mount({ 'cards:get': () => mcqCard() })
    const q = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
    q.focus()
    await user.keyboard('{Enter}')
    expect(q.value).toBe('When did it end?')
    expect((document.activeElement as HTMLInputElement).value).toBe('1945')
  })
})
