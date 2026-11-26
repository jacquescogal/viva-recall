import { StrictMode, useState } from 'react'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CardSearchHit, CardSearchResults, Deck } from '@shared/types'
import type { Route } from '../App'
import { stubApi } from '../testing/api'
import { deck } from '../testing/fixtures'
import { settle } from '../testing/settle'
import { EMPTY_FILTERS, LibraryScreen, type LibraryFilters } from './Library'

const science = deck({ id: 'sci', name: 'Science' })
const bio = deck({ id: 'bio', name: 'Biology', parent_id: 'sci' })
const chem = deck({ id: 'chem', name: 'Chemistry' })
const decks: Deck[] = [science, bio, chem]

const hit = (over: Partial<CardSearchHit>): CardSearchHit => ({
  id: 'c1',
  deck_id: 'bio',
  kind: 'free',
  question: 'Q',
  answer: 'A',
  in_question: true,
  in_answer: false,
  option: null,
  ...over
})

function setup(search: (q: string, opts?: { includeArchived?: boolean }) => CardSearchResults | Promise<CardSearchResults>) {
  const api = stubApi({
    'cards:list': () => [],
    'decks:list': () => decks,
    'decks:stats': () => ({}),
    'cards:search': search
  })
  const nav = vi.fn<(r: Route) => void>()
  const state: { filters: LibraryFilters; expanded: string[]; bumpCards: () => void } = { filters: EMPTY_FILTERS, expanded: [], bumpCards: () => {} }
  function Host() {
    const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
    const [expanded, setExpanded] = useState<string[]>([])
    const [cardsVersion, setCardsVersion] = useState(0)
    state.filters = filters
    state.expanded = expanded
    state.bumpCards = () => setCardsVersion((v) => v + 1)
    return <LibraryScreen nav={nav} cardsVersion={cardsVersion} filters={filters} setFilters={setFilters} expanded={expanded} setExpanded={setExpanded} />
  }
  render(
    <StrictMode>
      <Host />
    </StrictMode>
  )
  return { api, nav, state, user: userEvent.setup() }
}

/** Waits for the deck panel to list the decks. */
const loaded = () => within(screen.getByRole('navigation', { name: 'Decks' })).findByRole('button', { name: 'Science' })

describe('Library panel card search', () => {
  it('lists card matches grouped under their decks with the match highlighted, and the answer match noted', async () => {
    const { api, user } = setup(() => ({
      hits: [
        hit({ id: 'c2', deck_id: 'chem', question: 'Is a cell wall organic?' }),
        hit({ id: 'c1', deck_id: 'bio', question: 'Powerhouse of the cell?', answer: 'Cell mitochondria', in_answer: true }),
        hit({ id: 'c3', deck_id: 'bio', kind: 'mcq', question: 'Which organelle?', answer: 'Nucleus', in_question: false, option: 'Cell membrane' })
      ],
      more: 0
    }))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'cell')

    const results = await screen.findByRole('region', { name: 'Matching cards' })
    const groups = within(results).getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Chemistry', 'Science / Biology'])

    const [first, second] = within(groups[1]).getAllByRole('button')
    expect(first.textContent).toBe('Powerhouse of the cell?Answer: Cell mitochondria')
    expect([...first.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['cell', 'Cell'])
    expect(second.textContent).toBe('Which organelle?Option: Cell membrane')
    expect([...second.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['Cell'])
    expect(within(groups[0]).getByRole('button').querySelector('mark')!.textContent).toBe('cell')

    // Typing pauses before main is asked, so only the settled query is sent; Show archived is off.
    expect(api.callsTo('cards:search')).toEqual([['cell', { includeArchived: false }]])
    expect(screen.queryByText(/more card/)).toBeNull()
  })

  it('keeps deck-name matches instant, beside card matches', async () => {
    const { user } = setup(() => ({ hits: [hit({ question: 'Biology basics' })], more: 0 }))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'bio')
    // The deck match is listed before the card search can have answered.
    const nav = screen.getByRole('navigation', { name: 'Decks' })
    expect(within(nav).getByText('Bio', { selector: 'mark' }).closest('button')!.textContent).toBe('Biology')
    expect(screen.queryByRole('region', { name: 'Matching cards' })).toBeNull()
    expect(await screen.findByRole('region', { name: 'Matching cards' })).toBeTruthy()
  })

  it('shows only the card matches when no deck name matches, with no no-match line', async () => {
    const question = 'In the cell, which molecule carries amino acids from the cytoplasm to the ribosome?'
    const { user } = setup(() => ({ hits: [hit({ question })], more: 0 }))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'ribosome')
    const results = await screen.findByRole('region', { name: 'Matching cards' })
    const result = within(results).getByRole('button')
    expect(result.textContent).toBe('…amino acids from the cytoplasm to the ribosome?')
    expect(result.querySelector('mark')!.textContent).toBe('ribosome')
    expect(screen.queryByText(/No matches|No decks match/)).toBeNull()
  })

  it('says "No matches" once neither decks nor cards match', async () => {
    let answer: (r: CardSearchResults) => void = () => {}
    const { api, user } = setup(() => new Promise<CardSearchResults>((r) => (answer = r)))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'zzz')
    // Not while the card search is still on its way.
    await vi.waitFor(() => expect(api.callsTo('cards:search')).toHaveLength(1))
    await settle()
    expect(screen.queryByText('No matches')).toBeNull()
    await act(async () => answer({ hits: [], more: 0 }))
    expect((await screen.findByText('No matches')).getAttribute('role')).toBe('status')
    expect(screen.queryByRole('region', { name: 'Matching cards' })).toBeNull()
  })

  it('says "Search failed" when the card search fails and no deck matches', async () => {
    const { api, user } = setup(() => {
      throw new Error('IPC down')
    })
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'zzz')
    const line = await screen.findByText('Search failed')
    expect(line.getAttribute('role')).toBe('status')
    expect(line.textContent).toBe('Search failed')
    expect(api.callsTo('cards:search')).toHaveLength(1)
    expect(screen.queryByText('No matches')).toBeNull()
    expect(screen.queryByRole('region', { name: 'Matching cards' })).toBeNull()
  })

  it('still lists matching decks when the card search fails', async () => {
    const { user } = setup(() => {
      throw new Error('IPC down')
    })
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'bio')
    expect(await screen.findByText('Search failed')).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: 'Decks' })
    expect(within(nav).getByText('Bio', { selector: 'mark' }).closest('button')!.textContent).toBe('Biology')
  })

  it('replaces "Search failed" with the answer of a later search that succeeds', async () => {
    let fail = true
    const { state, user } = setup((q) => {
      if (fail) throw new Error('IPC down')
      return q === 'atom' ? { hits: [hit({ question: 'Atom' })], more: 0 } : { hits: [], more: 0 }
    })
    await loaded()
    const box = screen.getByRole('searchbox', { name: 'Search decks and cards' })
    await user.type(box, 'zzz')
    await screen.findByText('Search failed')

    // A new query that matches nothing.
    fail = false
    await user.type(box, 'z')
    expect(await screen.findByText('No matches')).toBeTruthy()
    expect(screen.queryByText('Search failed')).toBeNull()

    // A failed query, then the same query refetched after cards change.
    fail = true
    await user.clear(box)
    await user.type(box, 'atom')
    await screen.findByText('Search failed')
    fail = false
    act(() => state.bumpCards())
    const results = await screen.findByRole('region', { name: 'Matching cards' })
    expect(within(results).getByRole('button').textContent).toBe('Atom')
    expect(screen.queryByText('Search failed')).toBeNull()
  })

  it('asks for archived cards only while Show archived is on', async () => {
    const { api, user } = setup(() => ({ hits: [], more: 0 }))
    await loaded()
    await user.click(screen.getByRole('checkbox', { name: 'Show archived' }))
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'comet')
    await vi.waitFor(() => expect(api.callsTo('cards:search')).toEqual([['comet', { includeArchived: true }]]))
    await settle()
    expect(screen.queryByRole('region', { name: 'Matching cards' })).toBeNull()
  })

  it('says how many more cards match beyond the cap', async () => {
    const { user } = setup(() => ({ hits: [hit({ question: 'Atom' })], more: 10 }))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'atom')
    expect((await screen.findByText('10 more cards match')).getAttribute('role')).toBe('status')
  })

  it('opens a selected card and makes its deck current', async () => {
    const { nav, state, user } = setup(() => ({ hits: [hit({ id: 'card-9', deck_id: 'bio', question: 'Powerhouse of the cell?' })], more: 0 }))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'powerhouse')
    await user.click(await screen.findByRole('button', { name: /Powerhouse of the cell/ }))
    expect(nav).toHaveBeenCalledWith({ name: 'card', id: 'card-9' })
    expect(state.filters.deckId).toBe('bio')
    expect(state.expanded).toEqual(['sci'])
  })

  it('keeps the shown results while changed cards are refetched, then replaces them', async () => {
    const pending: ((r: CardSearchResults) => void)[] = []
    const { api, state, user } = setup(() => new Promise<CardSearchResults>((resolve) => pending.push(resolve)))
    await loaded()
    const results = () => screen.queryByRole('region', { name: 'Matching cards' })
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'atom')
    await vi.waitFor(() => expect(pending).toHaveLength(1))
    await act(async () => pending[0]({ hits: [hit({ question: 'Atom v1' })], more: 0 }))
    expect(within(results()!).getByRole('button').textContent).toBe('Atom v1')

    // Background generation sends several changes in a row: one refetch, and the old results stay meanwhile.
    act(() => {
      state.bumpCards()
      state.bumpCards()
      state.bumpCards()
    })
    expect(within(results()!).getByRole('button').textContent).toBe('Atom v1')
    await vi.waitFor(() => expect(pending).toHaveLength(2))
    await settle()
    expect(api.callsTo('cards:search')).toHaveLength(2)
    expect(within(results()!).getByRole('button').textContent).toBe('Atom v1')
    await act(async () => pending[1]({ hits: [hit({ question: 'Atom v2' })], more: 0 }))
    expect(within(results()!).getByRole('button').textContent).toBe('Atom v2')
  })

  describe('with fake timers', () => {
    // shouldAdvanceTime keeps Testing Library's own zero-delay waits (which vitest's fake timers would freeze) moving;
    // the debounce is still driven with advanceTimersByTimeAsync and every reply is released by hand.
    const fakeTimers = () => vi.useFakeTimers({ shouldAdvanceTime: true })
    afterEach(() => {
      vi.useRealTimers()
    })

    it('shows only the current query’s results when replies arrive out of order', async () => {
      const pending = new Map<string, (r: CardSearchResults) => void>()
      setup((q) => new Promise<CardSearchResults>((resolve) => pending.set(q, resolve)))
      await loaded()
      fakeTimers()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      const box = screen.getByRole('searchbox', { name: 'Search decks and cards' })
      const results = () => screen.queryByRole('region', { name: 'Matching cards' })

      await user.type(box, 'at')
      await act(() => vi.advanceTimersByTimeAsync(200))
      await user.type(box, 'om')
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect([...pending.keys()]).toEqual(['at', 'atom'])

      // The newer query answers first, then the older one.
      await act(async () => pending.get('atom')!(({ hits: [hit({ id: 'new', question: 'Atom' })], more: 0 })))
      expect(within(results()!).getByRole('button').textContent).toBe('Atom')
      await act(async () => pending.get('at')!(({ hits: [hit({ id: 'old', question: 'Cat' })], more: 0 })))
      expect(within(results()!).getByRole('button').textContent).toBe('Atom')
    })

    it('hides results for the old Show archived setting until the new ones arrive', async () => {
      const pending: { opts?: { includeArchived?: boolean }; resolve: (r: CardSearchResults) => void }[] = []
      setup((_q, opts) => new Promise<CardSearchResults>((resolve) => pending.push({ opts, resolve })))
      await loaded()
      fakeTimers()
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      const results = () => screen.queryByRole('region', { name: 'Matching cards' })

      await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'comet')
      await act(() => vi.advanceTimersByTimeAsync(200))
      await act(async () => pending[0].resolve({ hits: [hit({ question: 'Comet' })], more: 0 }))
      expect(results()).not.toBeNull()

      await user.click(screen.getByRole('checkbox', { name: 'Show archived' }))
      expect(results()).toBeNull()
      await act(() => vi.advanceTimersByTimeAsync(200))
      expect(pending.map((p) => p.opts)).toEqual([{ includeArchived: false }, { includeArchived: true }])
      await act(async () => pending[1].resolve({ hits: [hit({ question: 'Comet archived' })], more: 0 }))
      expect(within(results()!).getByRole('button').textContent).toBe('Comet archived')
    })
  })
})
