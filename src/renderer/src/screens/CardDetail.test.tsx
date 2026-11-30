import { StrictMode, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { IMAGE_ANSWER_REASON, type AppealRow, type Card, type ReviewLogRow } from '@shared/types'
import type { Route } from '../App'
import { stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { deck, mcqCard, reworkTurn, unclearDecline } from '../testing/fixtures'
import { CardDetail, REGENERATE_COST_NOTE, SELF_MARKED_NO_CHECKS } from './CardDetail'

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
    expect(screen.getByText('Needs attention')).toBeTruthy()
    expect(screen.getByText(/Fix didn't finish/)).toBeTruthy()
  })

  it('shows why a ready card is self-marked, with no fix offered', async () => {
    mountCard({ status: 'ready', manual_marking: true, status_reason: 'This answer is an image, so you mark it yourself' })
    expect(await screen.findByText('This answer is an image, so you mark it yourself')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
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

describe('CardDetail review log', () => {
  const entry = (over: Partial<ReviewLogRow>): ReviewLogRow => ({
    id: 'l',
    card_id: 'card-1',
    mark_id: null,
    rating: 3,
    source: 'manual',
    state_before: { due: '2026-11-26T10:00:00.000Z' },
    state_after: { due: '2026-11-29T10:00:00.000Z' },
    reviewed_at: '2026-11-26T10:00:00.000Z',
    superseded_by: null,
    answer_ms: null,
    undone_at: null,
    ...over
  })

  it('labels undone entries Undone', async () => {
    stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:marks': () => [],
      'history:log': () => [
        entry({ id: 'kept', rating: 1 }),
        entry({ id: 'undone', rating: 4, reviewed_at: '2026-11-27T10:00:00.000Z', undone_at: '2026-11-27T10:01:00.000Z' })
      ]
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="history" />)
    const undone = (await screen.findByText('Easy')).closest('tr')!
    expect(within(undone).getByText('Undone')).toBeTruthy()
    expect(within(screen.getByText('Again').closest('tr')!).queryByText('Undone')).toBeNull()
    // Set apart from the rating, and no due date for an undone entry.
    expect((within(undone).getByText('Undone') as HTMLElement).style.marginLeft).toBe('6px')
    expect(undone.querySelectorAll('td')[3].textContent).toBe('—')
    expect(screen.getByText('Again').closest('tr')!.querySelectorAll('td')[3].textContent).not.toBe('—')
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

  it('opens the repair assistant with focus in its reply box; Close assistant or Esc closes it and focus returns', async () => {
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
    expect(fix.textContent).toBe('Close assistant')
    expect(fix.getAttribute('aria-expanded')).toBe('true')

    // Pressing the opener again closes the chat, with focus staying on it.
    fix.focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByPlaceholderText('Ask a question or describe what you want…')).toBeNull()
    expect(document.activeElement).toBe(fix)
    expect(fix.textContent).toBe('Fix with assistant')

    await user.keyboard('{Enter}')
    const again = await screen.findByPlaceholderText('Ask a question or describe what you want…')
    await waitFor(() => expect(document.activeElement).toBe(again))
    await user.keyboard('{Escape}')
    expect(reworkHeading()).toBeNull()
    expect(document.activeElement).toBe(fix)
  })

  const appealRow = (id: string, closed: boolean) => ({
    id,
    mark_id: `mark-${id}`,
    exam_id: null,
    exam_position: null,
    transcript: [],
    proposal: null,
    fix_type: null,
    final_verdict: null,
    old_check_set_id: 'cs',
    new_check_set_id: null,
    created_at: '2026-11-26T10:00:00.000Z',
    closed_at: closed ? '2026-11-26T11:05:00.000Z' : null
  })
  /**
   * The app's routing in small, starting on `start`: card routes show the card page, an appeal route a Close button
   * that goes to its back route (as the appeal screen does), and any other route its JSON.
   */
  const routed = (start: Route, over: Parameters<typeof stubApi>[0] = {}) => {
    stubApi({
      'cards:get': () => freeCard(),
      'checks:versions': () => [{ id: 'cs', version: 1 }],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [appealRow('a1', false), appealRow('a2', true)],
      'history:marks': () => [],
      'history:log': () => [],
      'checks:bank': () => [],
      ...over
    })
    function Routed() {
      const [route, setRoute] = useState<Route>(start)
      if (route.name === 'card') {
        return <CardDetail id={route.id} initialTab={route.tab} back={route.back} focusRow={route.focusRow} nav={setRoute} cardsVersion={0} />
      }
      if (route.name === 'appeal') return <button onClick={() => setRoute(route.back)}>Close appeal</button>
      return <output>{JSON.stringify(route)}</output>
    }
    render(
      <StrictMode>
        <Routed />
      </StrictMode>
    )
    return userEvent.setup()
  }

  it('returns from an appeal to the Appeals tab with focus on its button, then ← Library goes back to the row', async () => {
    const user = routed({ name: 'card', id: 'card-1', back: { name: 'library', focusCard: 'card-1' } })
    await user.click(await screen.findByRole('tab', { name: 'Appeals' }))
    ;(await screen.findByRole('button', { name: 'Transcript' })).focus()
    await user.keyboard('{Enter}')
    screen.getByRole('button', { name: 'Close appeal' }).focus()
    await user.keyboard('{Enter}')

    const transcript = await screen.findByRole('button', { name: 'Transcript' })
    await waitFor(() => expect(document.activeElement).toBe(transcript))
    expect(screen.getByRole('tab', { name: 'Appeals' }).getAttribute('aria-selected')).toBe('true')
    // The card page's own Back survived the appeal.
    await user.click(screen.getByRole('button', { name: '← Library' }))
    expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({ name: 'library', focusCard: 'card-1' })
  })

  it('returns from a Dispute to Mark history with focus on that mark, and still offers Session summary', async () => {
    const marks = () => [
      { id: 'm1', created_at: '2026-11-26T10:00:00.000Z', learner_answer: 'A', verdict: 'wrong', subtype: null, results: {}, check_set_id: 'cs' },
      { id: 'm2', created_at: '2026-11-26T11:00:00.000Z', learner_answer: 'B', verdict: 'wrong', subtype: null, results: {}, check_set_id: 'cs' }
    ]
    const user = routed({ name: 'card', id: 'card-1', back: { name: 'study', focusMissed: 0 } }, { 'history:marks': marks, 'appeals:open': () => ({ id: 'a9' }) })
    await user.click(await screen.findByRole('tab', { name: 'Mark history' }))
    const disputes = await screen.findAllByRole('button', { name: 'Dispute' })
    disputes[1].focus()
    await user.keyboard('{Enter}')
    ;(await screen.findByRole('button', { name: 'Close appeal' })).focus()
    await user.keyboard('{Enter}')

    await screen.findAllByRole('button', { name: 'Dispute' })
    await waitFor(() => expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Dispute' })[1]))
    await user.click(screen.getByRole('button', { name: '← Session summary' }))
    expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({ name: 'study', focusMissed: 0 })
  })

  it('focuses an appeal row only once, and only on the tab the route named', async () => {
    const user = routed({ name: 'card', id: 'card-1', tab: 'history', focusRow: 'a1' })
    await screen.findByRole('tab', { name: 'Mark history' })
    await settle()
    // The row is not on Mark history: nothing is focused there, and opening Appeals later doesn't jump to it.
    expect(document.activeElement).toBe(document.body)
    await user.click(screen.getByRole('tab', { name: 'Appeals' }))
    await screen.findByRole('button', { name: 'Continue' })
    await settle()
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Appeals' }))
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

  it('holds Save and regenerate (aria-disabled, focus kept) while an image is being added to Edit card', async () => {
    let release: (v: string) => void = () => {}
    const HASH = 'ab'.repeat(32)
    const { api, user } = mount({ 'cards:editText': () => undefined, 'media:add': () => new Promise<string>((r) => (release = r)) }, { initialTab: 'edit' })
    const a = (await screen.findByLabelText('Answer')) as HTMLTextAreaElement
    a.focus()
    a.setSelectionRange(a.value.length, a.value.length)
    fireEvent.paste(a, { clipboardData: { files: [new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'i.png', { type: 'image/png' })], types: ['Files'] } })
    await settle()
    await user.keyboard(' x{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toHaveLength(0)
    const save = screen.getByRole('button', { name: 'Save and regenerate' })
    expect(save.getAttribute('aria-disabled')).toBe('true')
    save.focus()
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toHaveLength(0)
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(a.value).toBe(`1945 x![](media:${HASH})`))
    expect(document.activeElement).toBe(save)
    expect(save.getAttribute('aria-disabled')).toBeNull()
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editText')).toEqual([['card-1', 'When did it end?', `1945 x![](media:${HASH})`, true]])
  })

  it('holds the multiple-choice Save (aria-disabled, focus kept) while an image is being added, then saves', async () => {
    let release: (v: string) => void = () => {}
    const HASH = 'ab'.repeat(32)
    const { api, user } = mount(
      { 'cards:get': () => mcqCard(), 'cards:editMcq': () => undefined, 'media:add': () => new Promise<string>((r) => (release = r)) },
      { initialTab: 'edit' }
    )
    const q = (await screen.findByLabelText('Question')) as HTMLTextAreaElement
    q.focus()
    q.setSelectionRange(q.value.length, q.value.length)
    await user.keyboard(' x ')
    fireEvent.paste(q, { clipboardData: { files: [new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'i.png', { type: 'image/png' })], types: ['Files'] } })
    await settle()
    // Enter on the last option row with a valid, changed draft would save: held.
    const last = screen.getByDisplayValue('1918') as HTMLInputElement
    last.focus()
    await user.clear(last)
    await user.type(last, '1918{Enter}')
    await settle()
    // Enter on the filled last row added a row; Enter on that empty row submits a valid draft: held.
    expect((document.activeElement as HTMLInputElement).value).toBe('')
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editMcq')).toHaveLength(0)
    const save = screen.getByRole('button', { name: 'Save' })
    expect(save.getAttribute('aria-disabled')).toBe('true')
    save.focus()
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editMcq')).toHaveLength(0)
    expect(document.activeElement).toBe(save)
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(`When did it end? x ![](media:${HASH})`))
    expect(document.activeElement).toBe(save)
    expect(save.getAttribute('aria-disabled')).toBeNull()
    await user.keyboard('{Enter}')
    await settle()
    expect(api.callsTo('cards:editMcq')).toHaveLength(1)
    expect(api.callsTo('cards:editMcq')[0][1]).toBe(`When did it end? x ![](media:${HASH})`)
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

describe('CardDetail suspend and bury', () => {
  /** A ready card whose state follows the suspend and bury calls, like the main process. */
  function mountCard(over: Partial<Card> = {}) {
    let current = mcqCard(over)
    const api = stubApi({
      'cards:get': () => current,
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:suspend': (_ids, on) => void (current = { ...current, suspended: on ? 'user' : null }),
      'cards:bury': () => void (current = { ...current, buried_until: new Date(Date.now() + 3_600_000).toISOString() }),
      'cards:unbury': () => void (current = { ...current, buried_until: null })
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }

  it('Suspend suspends the card, shows the badge and reads Unsuspend with focus kept on it', async () => {
    const { api, user } = mountCard()
    const button = await screen.findByRole('button', { name: 'Suspend' })
    expect(screen.queryByText('Suspended')).toBeNull()
    button.focus()
    await user.keyboard('{Enter}')
    expect(api.callsTo('cards:suspend')).toEqual([[['card-1'], true]])
    await waitFor(() => expect(button.textContent).toBe('Unsuspend'))
    expect(document.activeElement).toBe(button)
    expect(screen.getByText('Suspended', { selector: '.badge' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Card suspended')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(button.textContent).toBe('Suspend'))
    expect(api.callsTo('cards:suspend')[1]).toEqual([['card-1'], false])
    expect(document.activeElement).toBe(button)
    expect(screen.queryByText('Suspended', { selector: '.badge' })).toBeNull()
  })

  it('Bury buries the card in the local time zone; Unbury ends it, focus kept', async () => {
    const { api, user } = mountCard()
    const button = await screen.findByRole('button', { name: 'Bury' })
    button.focus()
    await user.keyboard('{Enter}')
    expect(api.callsTo('cards:bury')).toEqual([[['card-1'], new Date().getTimezoneOffset()]])
    await waitFor(() => expect(button.textContent).toBe('Unbury'))
    expect(document.activeElement).toBe(button)
    expect(screen.getByText(/^Buried until /)).toBeTruthy()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(button.textContent).toBe('Bury'))
    expect(api.callsTo('cards:unbury')).toEqual([[['card-1']]])
    expect(screen.queryByText(/^Buried until /)).toBeNull()
  })

  it('shows "Suspended (leech)" for a leech and no badge for an ended burial', async () => {
    mountCard({ suspended: 'leech', buried_until: new Date(Date.now() - 86_400_000).toISOString() })
    expect(await screen.findByText('Suspended (leech)')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Unsuspend' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bury' })).toBeTruthy()
    expect(screen.queryByText(/^Buried until /)).toBeNull()
  })
})

describe('CardDetail leech notice', () => {
  const freeCard = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, ...over })
  const session = { id: 's', card_id: 'card-1', check_set_id: null, transcript: [{ role: 'assistant', content: 'The wording is vague.' }], options: null, applied_action: null, created_at: '', closed_at: null }
  const mount = (card: Card, props: { openRepair?: boolean; leechThreshold?: number } = {}) => {
    const api = stubApi({
      'cards:get': () => card,
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [],
      'history:marks': () => [],
      'history:log': () => [],
      'checks:bank': () => [],
      'repair:open': () => session
    })
    render(
      <StrictMode>
        <CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} {...props} />
      </StrictMode>
    )
    return { api, user: userEvent.setup() }
  }
  const box = () => screen.findByPlaceholderText('Ask a question or describe what you want…')

  it('lays out a free-text card: chips on one row, actions on the next, marking controls under the answer', async () => {
    mount(freeCard({ lapses: 0, status_reason: null }))
    const regenerate = await screen.findByRole('button', { name: 'Regenerate checks' })
    const chips = document.querySelector('.card-chips') as HTMLElement
    const actions = document.querySelector('.card-actions') as HTMLElement
    expect(chips.querySelector('button')).toBeNull()
    expect(within(chips).getByText('History')).toBeTruthy()
    expect(within(actions).getAllByRole('button').map((b) => b.textContent)).toEqual(['Suspend', 'Bury', 'Move to…', 'Duplicate', 'Delete'])
    const marking = regenerate.closest('.card-marking') as HTMLElement
    expect(within(marking).getByRole('checkbox', { name: 'Self-marked' })).toBeTruthy()
    expect(document.querySelector('.card-answer')!.compareDocumentPosition(marking) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Regenerate checks says what it costs, read with the button.
    expect(screen.getByRole('button', { name: 'Regenerate checks', description: REGENERATE_COST_NOTE })).toBe(regenerate)
  })

  it('a self-marked card shows no check controls, one line saying why, and keeps its reworded questions', async () => {
    mount(freeCard({ manual_marking: true, lapses: 0 }))
    expect(await screen.findByText(SELF_MARKED_NO_CHECKS)).toBeTruthy()
    expect(within(document.querySelector('.card-chips') as HTMLElement).getByText('Self-marked', { selector: '.badge' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Regenerate checks' })).toBeNull()
    expect(screen.queryByText(REGENERATE_COST_NOTE)).toBeNull()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Edit card', 'Mark history', 'Appeals'])
    expect(screen.getByRole('tab', { name: 'Edit card' }).getAttribute('aria-selected')).toBe('true')
    // Reworded questions are asked of self-marked cards too, so their section stays.
    expect(screen.getByRole('heading', { name: 'Reworded questions' })).toBeTruthy()
  })

  it('a leech says how many times it lapsed; Fix with assistant opens the repair pane like the flagged-card button', async () => {
    const { api, user } = mount(freeCard({ lapses: 9 }), { leechThreshold: 8 })
    expect(await screen.findByText(/This card has lapsed 9 times — it may be badly worded\./)).toBeTruthy()
    expect(screen.queryByText(/Suspended as a leech/)).toBeNull()
    const fix = screen.getByRole('button', { name: 'Fix with assistant' })
    fix.focus()
    await user.keyboard('{Enter}')
    await waitFor(async () => expect(document.activeElement).toBe(await box()))
    expect(api.callsTo('repair:open')[0]).toEqual(['card-1'])
    expect(screen.getByRole('heading', { name: 'Fix with assistant' })).toBeTruthy()
    expect(fix.getAttribute('aria-expanded')).toBe('true')
    // It reads Close assistant now, and pressing it closes the chat with focus kept on it; Esc does the same.
    expect(fix.textContent).toBe('Close assistant')
    fix.focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('heading', { name: 'Fix with assistant' })).toBeNull()
    expect(document.activeElement).toBe(fix)
    await user.keyboard('{Enter}')
    await waitFor(async () => expect(document.activeElement).toBe(await box()))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: 'Fix with assistant' })).toBeNull()
    expect(document.activeElement).toBe(fix)
  })

  it('says when the card is suspended as a leech', async () => {
    mount(freeCard({ lapses: 8, suspended: 'leech' }), { leechThreshold: 8 })
    expect(await screen.findByText(/Suspended as a leech/)).toBeTruthy()
  })

  it('shows no notice below the threshold', async () => {
    mount(freeCard({ lapses: 7 }), { leechThreshold: 8 })
    await screen.findByRole('button', { name: 'Suspend' })
    expect(screen.queryByText(/This card has lapsed/)).toBeNull()
  })

  it('shows no notice while a fix is processed', async () => {
    mount(freeCard({ lapses: 9, fixing: 'fixing' }), { leechThreshold: 8 })
    await screen.findByRole('button', { name: 'Suspend' })
    expect(screen.queryByText(/This card has lapsed/)).toBeNull()
  })

  it('a multiple-choice leech offers Edit card, which selects the Edit card tab', async () => {
    const { user } = mount(mcqCard({ lapses: 9 }), { leechThreshold: 8 })
    await user.click(await screen.findByRole('button', { name: 'Edit card' }))
    expect(screen.getByRole('tab', { name: 'Edit card' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Fix with assistant' })).toBeNull()
  })

  it('opened from Study (openRepair): the repair pane is open with focus in its reply box; Esc goes to the notice button', async () => {
    const { user } = mount(freeCard({ lapses: 9 }), { leechThreshold: 8, openRepair: true })
    const reply = await box()
    await waitFor(() => expect(document.activeElement).toBe(reply))
    await user.keyboard('{Escape}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Fix with assistant' }))
  })

  describe('another card opened on the same screen brings its own openRepair', () => {
    // Card A loads only when `loadA` is called; card B loads at once. Both are free-text leeches.
    const twoCards = () => {
      let loadA = () => {}
      const a = new Promise<void>((resolve) => (loadA = resolve))
      const api = stubApi({
        'cards:get': async (id: unknown) => {
          if (id === 'card-a') await a
          return freeCard({ id: id as string, lapses: 9 })
        },
        'checks:versions': () => [],
        'decks:list': () => [deck()],
        'decks:stats': () => ({}),
        'history:appeals': () => [],
        'history:marks': () => [],
        'history:log': () => [],
        'checks:bank': () => [],
        'repair:open': () => session
      })
      const view = (id: string, openRepair?: boolean) => (
        <StrictMode>
          <CardDetail id={id} nav={vi.fn()} cardsVersion={0} leechThreshold={8} openRepair={openRepair} />
        </StrictMode>
      )
      return { api, loadA: () => loadA(), view }
    }

    it('A opened with openRepair, left before it loaded for B without: B does not open repair', async () => {
      const { api, loadA, view } = twoCards()
      const { rerender } = render(view('card-a', true))
      rerender(view('card-b'))
      await screen.findByRole('button', { name: 'Fix with assistant' })
      loadA()
      await settle()
      expect(reworkHeading()).toBeNull()
      expect(api.callsTo('repair:open')).toEqual([])
    })

    it('A opened with openRepair (consumed), then B opened with openRepair: B opens repair', async () => {
      const { api, loadA, view } = twoCards()
      loadA()
      const { rerender } = render(view('card-a', true))
      await box()
      await waitFor(() => expect(api.callsTo('repair:open').at(-1)).toEqual(['card-a']))
      rerender(view('card-b', true))
      await waitFor(() => expect(api.callsTo('repair:open').at(-1)).toEqual(['card-b']))
      expect(await box()).toBeTruthy()
    })
  })
})

describe('CardDetail tags and plain cards', () => {
  const free = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, question: 'Mitochondria', answer: 'Powerhouse of the cell', ...over })

  /** A fake main process for card-1 (and an untouched card-2). */
  function fakeMain(opts: { kind?: 'mcq' } = {}) {
    const tags = new Map<string, string[]>([
      ['card-1', []],
      ['card-2', []]
    ])
    const card = (id: string): Card => (opts.kind === 'mcq' ? mcqCard() : free({ id, tags: tags.get(id) ?? [] }))
    const api = stubApi({
      'cards:get': (id) => card(id),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:setTags': (ids, list) => ids.forEach((id) => tags.set(id, [...list].sort()))
    })
    return { api, tags }
  }

  /** Renders the card page inside a tiny router, so Back really navigates. */
  function Router({ initial }: { initial: Route }) {
    const [route, setRoute] = useState<Route>(initial)
    if (route.name !== 'card') return <p>At {route.name}</p>
    return <CardDetail id={route.id} back={route.back} nav={setRoute} cardsVersion={0} initialTab={route.tab} />
  }

  /** No related-cards line, passage or reverse-card action. */
  const expectPlain = () => {
    expect(screen.queryByText('Related cards')).toBeNull()
    expect(document.querySelector('[data-related-card], .related-cards, .cloze-text, .card-cloze')).toBeNull()
    expect(screen.queryByRole('button', { name: /reverse/i })).toBeNull()
    expect(screen.queryByText(/reverse card/i)).toBeNull()
  }

  it('saves typed tags on Enter on this card only and shows them', async () => {
    const { api, tags } = fakeMain()
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const field = (await screen.findByLabelText('Tags')) as HTMLInputElement
    expect(screen.getByText('Separate tags with spaces; Enter saves them.')).toBeTruthy()
    await user.click(field)
    await user.keyboard('bio ch-4{Enter}')
    await waitFor(() => expect(api.callsTo('cards:setTags')).toEqual([[['card-1'], ['bio', 'ch-4']]]))
    expect(tags.get('card-1')).toEqual(['bio', 'ch-4'])
    expect(tags.get('card-2')).toEqual([])
    await waitFor(() => expect(screen.getByRole('status', { name: '' }).textContent).toContain('Tags saved'))
    expect(field.value).toBe('bio ch-4')
    expect(document.activeElement).toBe(field)
    // Leaving the field afterwards saves nothing more.
    await user.tab()
    expect(api.callsTo('cards:setTags')).toHaveLength(1)
  })

  it('saves on leaving the field, and shows a broken rule without saving', async () => {
    const { api } = fakeMain()
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const field = await screen.findByLabelText('Tags')
    await user.click(field)
    await user.keyboard('formula')
    await user.tab()
    await waitFor(() => expect(api.callsTo('cards:setTags')).toEqual([[['card-1'], ['formula']]]))
    await user.click(field)
    await user.keyboard(` ${'x'.repeat(41)}{Enter}`)
    expect(await screen.findByText(/at most 40 characters/)).toBeTruthy()
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(api.callsTo('cards:setTags')).toHaveLength(1)
  })

  it('saves tags typed while a save is in flight once it finishes, keeping them in the field', async () => {
    const { tags } = fakeMain()
    let release: () => void = () => {}
    const first = new Promise<void>((r) => (release = r))
    let n = 0
    const setTags: unknown[] = []
    stubApi({
      'cards:get': (id) => mcqCard({ kind: 'free', mcq: null, id, question: 'Mitochondria', tags: tags.get(id) ?? [] }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:setTags': async (ids, list) => {
        setTags.push([ids, list])
        if (n++ === 0) await first
        ids.forEach((id) => tags.set(id, [...list]))
      }
    })
    const user = userEvent.setup()
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    const field = (await screen.findByLabelText('Tags')) as HTMLInputElement
    await user.click(field)
    await user.keyboard('bio{Enter}')
    await waitFor(() => expect(setTags).toHaveLength(1))
    await user.keyboard(' ch-4{Enter}')
    expect(field.value).toBe('bio ch-4')
    release()
    await waitFor(() => expect(setTags).toEqual([[['card-1'], ['bio']], [['card-1'], ['bio', 'ch-4']]]))
    await waitFor(() => expect(tags.get('card-1')).toEqual(['bio', 'ch-4']))
    await settle()
    expect(field.value).toBe('bio ch-4')
  })

  it('offers no Add reverse card for a standalone free-text or a multiple-choice card', async () => {
    fakeMain()
    const { unmount } = render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    await screen.findByRole('heading', { name: 'Mitochondria' })
    await settle()
    expectPlain()
    unmount()
    fakeMain({ kind: 'mcq' })
    render(<Router initial={{ name: 'card', id: 'card-1' }} />)
    await screen.findByText('Multiple choice')
    expect(screen.queryByRole('button', { name: 'Add reverse card' })).toBeNull()
  })

  it('shows no reverse-card copy on a flagged card', async () => {
    stubApi({
      'cards:get': () => free({ status: 'needs_attention', status_reason: 'Hard to mark' }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />)
    expect(await screen.findByText('Hard to mark')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Fix with assistant' })).toBeTruthy()
    expectPlain()
  })
})

describe('CardDetail free-text edit with an image', () => {
  it('an image inserted into the Answer from the keyboard is saved with the card', async () => {
    const hash = 'ab'.repeat(32)
    const ref = `![](media:${hash})`
    const api = stubApi({
      'cards:get': () => mcqCard({ kind: 'free', mcq: null, question: 'Which shape?', answer: 'The circle.' }),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:editText': () => undefined,
      'media:pickImage': () => hash
    })
    const user = userEvent.setup()
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="edit" />)
    const answer = (await screen.findByLabelText('Answer')) as HTMLTextAreaElement
    await user.click(answer)
    await user.keyboard('{End} ')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Insert image…' }))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(answer.value).toBe(`The circle. ${ref}`))
    expect(document.activeElement).toBe(answer)
    await user.keyboard('{Enter}')
    await waitFor(() => expect(api.callsTo('cards:editText')).toEqual([['card-1', 'Which shape?', `The circle. ${ref}`, true]]))
  })
})

describe('CardDetail formatted text', () => {
  const mount = (over: Partial<Card>) => {
    stubApi({
      'cards:get': () => mcqCard(over),
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({})
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />)
  }

  it('draws the heading and the answer formatted', async () => {
    mount({ kind: 'free', mcq: null, question: 'What is $\\frac{a}{b}$ for **a** = 6?', answer: 'Steps:\n- mix\n- bake' })
    const h1 = await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(h1.querySelector('.katex .mfrac')).toBeTruthy())
    expect(h1.querySelector('strong')?.textContent).toBe('a')
    expect(h1.querySelectorAll('p, div, ul')).toHaveLength(0)
    const answer = document.querySelector('.card-answer')!
    expect(answer.querySelector('.rt-p')?.textContent).toBe('Steps:')
    expect([...answer.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(['mix', 'bake'])
  })

  it('shows HTML in card text literally', async () => {
    mount({ kind: 'free', mcq: null, question: '<img src=x onerror=alert(1)>', answer: '<b>bold</b>' })
    const h1 = await screen.findByRole('heading', { level: 1 })
    await waitFor(() => expect(h1.textContent).toBe('<img src=x onerror=alert(1)>'))
    expect(document.querySelectorAll('h1 img, .card-answer b')).toHaveLength(0)
    expect(document.querySelector('.card-answer .answer-text')?.textContent).toBe('<b>bold</b>')
  })

  it('shows no answer line for a multiple-choice card', async () => {
    mount({})
    await screen.findByRole('heading', { level: 1 })
    expect(document.querySelector('.card-answer')).toBeNull()
  })
})

describe('CardDetail announcements and self-marked edits', () => {
  const free = (over: Partial<Card> = {}) => mcqCard({ kind: 'free', mcq: null, question: 'Mitochondria', answer: 'Powerhouse of the cell', ...over })
  const mount = (card: Card) => {
    const api = stubApi({
      'cards:get': () => card,
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'cards:setTags': () => undefined,
      'cards:editText': () => undefined,
      'variants:list': () => [],
      'variants:inProgress': () => false
    })
    return api
  }

  it('the same announcement twice in a row is a new node in the status line, so it is read again', async () => {
    mount(free())
    const user = userEvent.setup()
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />)
    const field = (await screen.findByLabelText('Tags')) as HTMLInputElement
    const status = screen.getByRole('status', { name: '' })
    await user.click(field)
    await user.keyboard('bio{Enter}')
    await waitFor(() => expect(status.textContent).toBe('Tags saved'))
    const first = status.firstChild
    await user.keyboard(' ch-4{Enter}')
    await waitFor(() => expect(status.firstChild).not.toBe(first))
    expect(status.textContent).toBe('Tags saved')
  })

  it('a self-marked card saves its edit with Save and says no model call is made', async () => {
    mount(free({ manual_marking: true }))
    const user = userEvent.setup()
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="edit" />)
    expect(await screen.findByText(/saving makes no model call/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Save and regenerate' })).toBeNull()
    await user.type(screen.getByLabelText(/^Answer/), '!')
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy()
  })

  it('a failed self-marked card keeps Save and regenerate', async () => {
    mount(free({ manual_marking: true, status: 'failed', status_reason: 'generator down' }))
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="edit" />)
    expect(await screen.findByRole('button', { name: 'Save and regenerate' })).toBeTruthy()
    expect(screen.queryByText(/saving makes no model call/)).toBeNull()
  })

  it('a card self-marked because its answer is an image keeps Save and regenerate', async () => {
    mount(free({ manual_marking: true, status_reason: IMAGE_ANSWER_REASON }))
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} initialTab="edit" />)
    expect(await screen.findByRole('button', { name: 'Save and regenerate' })).toBeTruthy()
  })
})

describe('CardDetail self-marking toggle', () => {
  it('turning self-marking off swaps in the check controls with focus kept on the box, and generates nothing', async () => {
    let current: Card = mcqCard({ kind: 'free', mcq: null, manual_marking: true })
    const api = stubApi({
      'cards:get': () => current,
      'checks:versions': () => [],
      'decks:list': () => [deck()],
      'decks:stats': () => ({}),
      'history:appeals': () => [],
      'history:marks': () => [],
      'history:log': () => [],
      'variants:list': () => [],
      'variants:inProgress': () => false,
      'cards:setManual': (_id, on) => void (current = { ...current, manual_marking: on as boolean, status: 'needs_attention', status_reason: 'No checks yet.' })
    })
    render(<CardDetail id="card-1" nav={vi.fn()} cardsVersion={0} />)
    const user = userEvent.setup()
    const box = await screen.findByRole('checkbox', { name: 'Self-marked' })
    box.focus()
    await user.keyboard(' ')
    expect(await screen.findByRole('button', { name: 'Regenerate checks' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Self-marked' }))
    expect(screen.queryByText(SELF_MARKED_NO_CHECKS)).toBeNull()
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toContain('Checks')
    expect(api.callsTo('cards:setManual')).toEqual([['card-1', false]])
    expect(api.callsTo('cards:regenerate')).toEqual([])
  })
})
