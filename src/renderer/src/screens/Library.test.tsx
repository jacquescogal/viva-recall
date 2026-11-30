import { StrictMode, useState } from 'react'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { readTagText } from '@shared/tags'
import type { CardSearchHit, CardSearchResults, Deck } from '@shared/types'
import type { Route } from '../App'
import { stubApi } from '../testing/api'
import { deck, mcqCard } from '../testing/fixtures'
import { settle } from '../testing/settle'
import { EMPTY_FILTERS, LibraryScreen, type LibraryFilters } from './Library'

const science = deck({ id: 'sci', name: 'Science' })
const bio = deck({ id: 'bio', name: 'Biology', parent_id: 'sci' })
const chem = deck({ id: 'chem', name: 'Chemistry' })
const decks: Deck[] = [science, bio, chem]
const LIMITS = { newPerDay: 30, reviewsPerDay: 300 }

const hit = (over: Partial<CardSearchHit>): CardSearchHit => ({
  id: 'c1',
  deck_id: 'bio',
  kind: 'free',
  question: 'Q',
  answer: 'A',
  in_question: true,
  in_answer: false,
  option: null,
  lapses: 0,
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
    return <LibraryScreen nav={nav} cardsVersion={cardsVersion} filters={filters} setFilters={setFilters} expanded={expanded} setExpanded={setExpanded} defaultLimits={LIMITS} />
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
    expect(nav).toHaveBeenCalledWith({ name: 'card', id: 'card-9', back: { name: 'library', focusCard: 'card-9' } })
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

describe('Library from the keyboard', () => {
  const cards = [
    mcqCard({ id: 'c1', deck_id: 'chem', question: 'What is an ion?' }),
    mcqCard({ id: 'c2', deck_id: 'bio', question: 'What is an allele?' })
  ]
  function keyboardSetup(props: { focusCard?: string; flash?: string } = {}, deckList: Deck[] = decks) {
    stubApi({
      'cards:list': () => cards,
      'decks:list': () => deckList,
      'decks:stats': () => ({}),
      'cards:search': () => ({ hits: [], more: 0 }),
      'cards:move': () => undefined
    })
    const nav = vi.fn<(r: Route) => void>()
    const state: { filters: LibraryFilters; expanded: string[] } = { filters: EMPTY_FILTERS, expanded: [] }
    function Host() {
      const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
      const [expanded, setExpanded] = useState<string[]>([])
      state.filters = filters
      state.expanded = expanded
      return (
        <main>
          <LibraryScreen nav={nav} cardsVersion={0} filters={filters} setFilters={setFilters} expanded={expanded} setExpanded={setExpanded} defaultLimits={LIMITS} {...props} />
        </main>
      )
    }
    render(
      <StrictMode>
        <Host />
      </StrictMode>
    )
    return { nav, state, user: userEvent.setup() }
  }
  const question = (q: string) => screen.findByRole('button', { name: q })
  const item = (name: string) => screen.getByRole('treeitem', { name })

  it('Tab reaches a row checkbox, then its question; Enter opens the card with Back set to return to the row', async () => {
    const { nav, user } = keyboardSetup()
    const allele = await question('What is an allele?')
    const box = screen.getByRole('checkbox', { name: 'Select “What is an allele?”' })
    box.focus()
    await user.keyboard(' ')
    expect((box as HTMLInputElement).checked).toBe(true)
    expect(nav).not.toHaveBeenCalled()
    await user.tab()
    expect(document.activeElement).toBe(allele)
    await user.keyboard('{Enter}')
    expect(nav).toHaveBeenCalledTimes(1)
    expect(nav).toHaveBeenCalledWith({ name: 'card', id: 'c2', back: { name: 'library', focusCard: 'c2' } })
  })

  it('a click on the row still opens the card once', async () => {
    const { nav, user } = keyboardSetup()
    await question('What is an ion?')
    await user.click(screen.getByText('What is an ion?'))
    await user.click(screen.getByText('What is an ion?').closest('tr')!.querySelector('td:last-child')!)
    expect(nav.mock.calls).toEqual([[{ name: 'card', id: 'c1', back: { name: 'library', focusCard: 'c1' } }], [{ name: 'card', id: 'c1', back: { name: 'library', focusCard: 'c1' } }]])
  })

  it('coming Back from a card focuses its question once the rows are listed', async () => {
    keyboardSetup({ focusCard: 'c2' })
    const allele = await question('What is an allele?')
    await waitFor(() => expect(document.activeElement).toBe(allele))
  })

  it('the deck tree is one Tab stop: ↓ → Enter move to, expand and open a deck, focus staying on it', async () => {
    const { state, user } = keyboardSetup()
    await loaded()
    const tree = screen.getByRole('tree')
    expect(within(tree).getAllByRole('treeitem').filter((el) => el.tabIndex === 0)).toEqual([item('All decks')])
    screen.getByRole('searchbox', { name: 'Search decks and cards' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(item('All decks'))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(item('Chemistry'))
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(item('Science'))
    await user.keyboard('{ArrowRight}')
    expect(item('Science').getAttribute('aria-expanded')).toBe('true')
    expect(item('Science / Biology').getAttribute('aria-level')).toBe('2')
    await user.keyboard('{Enter}')
    expect(state.filters.deckId).toBe('sci')
    expect(item('Science').getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(item('Science'))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Science')

    // ↓ to Biology, ← back to its parent, ← again collapses it.
    await user.keyboard('{ArrowDown}')
    expect(document.activeElement).toBe(item('Science / Biology'))
    await user.keyboard('{ArrowLeft}')
    expect(document.activeElement).toBe(item('Science'))
    await user.keyboard('{ArrowLeft}')
    expect(item('Science').getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('treeitem', { name: 'Science / Biology' })).toBeNull()

    // Tab leaves the tree rather than visiting another entry.
    await user.tab()
    expect(document.activeElement?.getAttribute('role')).not.toBe('treeitem')
    expect(tree.contains(document.activeElement)).toBe(false)
  })

  it('describes each tree entry by its card count and state, keeping the path as its name', async () => {
    const inactive = deck({ id: 'chem', name: 'Chemistry', state: 'inactive', effective_state: 'inactive' })
    keyboardSetup({}, [science, bio, inactive])
    await loaded()
    const described = (el: HTMLElement) =>
      el
        .getAttribute('aria-describedby')!
        .split(' ')
        .map((id) => document.getElementById(id)!.textContent)
        .join(' ')
    await waitFor(() => expect(described(item('All decks'))).toBe('2 cards'))
    expect(described(item('Science'))).toBe('1 card')
    expect(described(item('Chemistry'))).toBe('1 card Inactive')
  })

  it('a click on an entry\'s name selects it and makes it the tree\'s Tab stop', async () => {
    const { state, user } = keyboardSetup()
    await loaded()
    await user.click(within(screen.getByRole('tree')).getByRole('button', { name: 'Chemistry' }))
    expect(state.filters.deckId).toBe('chem')
    expect(document.activeElement).toBe(item('Chemistry'))
    expect(item('Chemistry').tabIndex).toBe(0)
    expect(item('All decks').tabIndex).toBe(-1)
  })

  it('Import with Enter puts focus on the file button; Esc closes it with focus back on Import', async () => {
    const { user } = keyboardSetup()
    await loaded()
    screen.getByRole('button', { name: 'Import' }).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose CSV or text file…' })))
    // One Close, in the panel: the header's Import keeps its name and says the panel is open.
    expect(screen.getAllByRole('button', { name: /Close/ }).map((b) => b.textContent)).toEqual(['Close'])
    expect(screen.getByRole('button', { name: 'Import' }).getAttribute('aria-expanded')).toBe('true')
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('File to import')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Import' }))
  })

  it('the bulk Move to… picker takes focus; Esc closes its list, then the picker, focus back on Move to…', async () => {
    const { user } = keyboardSetup()
    await question('What is an ion?')
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is an ion?”' }))
    const move = screen.getByRole('button', { name: 'Move to…' })
    move.focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(document.activeElement?.closest('.picker-pop')).toBeTruthy())
    await user.keyboard('{Escape}')
    expect(document.querySelector('.picker-pop')).toBeNull()
    // The list closed onto the picker's own deck button, not the page.
    expect(document.activeElement?.classList.contains('picker-button')).toBe(true)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move to…' }))
  })

  it('announces the flash as a status with a Dismiss button', async () => {
    const { nav, user } = keyboardSetup({ flash: 'Moved 1 card' })
    const status = await screen.findByRole('status')
    expect(status.textContent).toContain('Moved 1 card')
    within(status).getByRole('button', { name: 'Dismiss' }).focus()
    await user.keyboard('{Enter}')
    expect(nav).toHaveBeenCalledWith({ name: 'library' })
  })

  it('clears the flash when another deck is chosen, not before', async () => {
    const { nav, user } = keyboardSetup({ flash: 'Imported 2 cards' })
    await screen.findByRole('status')
    await settle()
    expect(nav).not.toHaveBeenCalled()
    await user.click(within(item('Chemistry')).getAllByRole('button').at(-1)!)
    await waitFor(() => expect(nav).toHaveBeenCalledWith({ name: 'library' }))
  })
})

describe('Library suspend and bury', () => {
  const future = new Date(Date.now() + 3_600_000).toISOString()
  const past = new Date(Date.now() - 86_400_000).toISOString()
  const cards = [
    mcqCard({ id: 'c1', deck_id: 'chem', question: 'What is an ion?', suspended: 'user' }),
    mcqCard({ id: 'c2', deck_id: 'chem', question: 'What is a mole?', buried_until: future }),
    mcqCard({ id: 'c3', deck_id: 'chem', question: 'What is a bond?', buried_until: past })
  ]
  function bulkSetup(stubs: { fail?: boolean } = {}) {
    const fail = () => {
      if (stubs.fail) throw new Error('disk full')
    }
    const api = stubApi({
      'cards:list': () => cards,
      'decks:list': () => decks,
      'decks:stats': () => ({}),
      'cards:search': () => ({ hits: [], more: 0 }),
      'cards:suspend': () => fail(),
      'cards:bury': () => fail()
    })
    const state: { filters: LibraryFilters; open: (r: Route) => void } = { filters: EMPTY_FILTERS, open: () => {} }
    const nav = vi.fn<(r: Route) => void>()
    function Host() {
      const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
      const [route, setRoute] = useState<Route>({ name: 'library' })
      state.filters = filters
      state.open = setRoute
      const go = (r: Route) => {
        nav(r)
        setRoute(r)
      }
      return (
        <main>
          {route.name === 'library' ? (
            <LibraryScreen nav={go} cardsVersion={0} filters={filters} setFilters={setFilters} expanded={[]} setExpanded={() => {}} defaultLimits={LIMITS} flash={route.flash} />
          ) : (
            <p>card page</p>
          )}
        </main>
      )
    }
    render(
      <StrictMode>
        <Host />
      </StrictMode>
    )
    return { api, nav, state, user: userEvent.setup() }
  }
  const row = (q: string) => screen.getByRole('button', { name: q }).closest('tr')!
  const tick = (user: ReturnType<typeof userEvent.setup>, q: string) => user.click(screen.getByRole('checkbox', { name: `Select “${q}”` }))

  it('rows show suspended and current burial badges, none for an ended burial', async () => {
    bulkSetup()
    await screen.findByRole('button', { name: 'What is an ion?' })
    expect(within(row('What is an ion?')).getByText('Suspended')).toBeTruthy()
    expect(within(row('What is a mole?')).getByText('Buried')).toBeTruthy()
    expect(within(row('What is a bond?')).queryByText(/buried|suspended/i)).toBeNull()
  })

  it('the bulk buttons show only with a selection, keeping focus on the ticked checkbox', async () => {
    const { user } = bulkSetup()
    await screen.findByRole('button', { name: 'What is an ion?' })
    for (const name of ['Suspend', 'Unsuspend', 'Bury']) expect(screen.queryByRole('button', { name })).toBeNull()
    const box = screen.getByRole('checkbox', { name: 'Select “What is an ion?”' })
    await user.click(box)
    expect(screen.getByText('1 selected')).toBeTruthy()
    for (const name of ['Suspend', 'Unsuspend', 'Bury']) expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(false)
    expect(document.activeElement).toBe(box)
    await user.click(box)
    for (const name of ['Suspend', 'Unsuspend', 'Bury']) expect(screen.queryByRole('button', { name })).toBeNull()
    expect(document.activeElement).toBe(box)
  })

  it('Bury buries the 3 selected cards in the local time zone, clears the selection and focuses the flash', async () => {
    const { api, user } = bulkSetup()
    await screen.findByRole('button', { name: 'What is an ion?' })
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown cards' }))
    expect(screen.getByText('3 selected')).toBeTruthy()
    screen.getByRole('button', { name: 'Bury' }).focus()
    await user.keyboard('{Enter}')
    expect(api.callsTo('cards:bury')).toEqual([[['c1', 'c2', 'c3'], new Date().getTimezoneOffset()]])
    const flash = await screen.findByText('Buried 3 cards until tomorrow')
    await waitFor(() => expect(document.activeElement).toBe(flash.closest('[role="status"]')))
    expect(screen.queryByText('3 selected')).toBeNull()
  })

  it('Suspend and Unsuspend act on the selected cards with a flash', async () => {
    const { api, user } = bulkSetup()
    await screen.findByRole('button', { name: 'What is an ion?' })
    await tick(user, 'What is a mole?')
    await user.click(screen.getByRole('button', { name: 'Suspend' }))
    expect(await screen.findByText('Suspended 1 card')).toBeTruthy()
    await tick(user, 'What is an ion?')
    await tick(user, 'What is a mole?')
    await user.click(screen.getByRole('button', { name: 'Unsuspend' }))
    expect(await screen.findByText('Unsuspended 2 cards')).toBeTruthy()
    expect(api.callsTo('cards:suspend')).toEqual([
      [['c2'], true],
      [['c1', 'c2'], false]
    ])
  })

  it('a failed request shows the error and keeps the selection', async () => {
    const { user } = bulkSetup({ fail: true })
    await screen.findByRole('button', { name: 'What is an ion?' })
    await tick(user, 'What is an ion?')
    await tick(user, 'What is a mole?')
    await user.click(screen.getByRole('button', { name: 'Suspend' }))
    expect(await screen.findByText(/disk full/)).toBeTruthy()
    expect(screen.getByText('2 selected')).toBeTruthy()
  })

  it('"Suspended only" lists only suspended cards and survives opening a card and going back', async () => {
    const { state, user } = bulkSetup()
    await screen.findByRole('button', { name: 'What is an ion?' })
    await user.click(screen.getByRole('checkbox', { name: 'Suspended only' }))
    expect(state.filters.suspendedOnly).toBe(true)
    expect(screen.getByRole('heading', { name: 'Cards · 1 of 3' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'What is a mole?' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'What is an ion?' }))
    expect(await screen.findByText('card page')).toBeTruthy()
    act(() => state.open({ name: 'library', focusCard: 'c1' }))
    await screen.findByRole('button', { name: 'What is an ion?' })
    expect((screen.getByRole('checkbox', { name: 'Suspended only' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.queryByRole('button', { name: 'What is a mole?' })).toBeNull()
  })

  it('Clear search also turns "Suspended only" off', async () => {
    const { state, user } = bulkSetup()
    await screen.findByRole('button', { name: 'What is an ion?' })
    await user.click(screen.getByRole('checkbox', { name: 'Suspended only' }))
    await user.type(screen.getByPlaceholderText('Filter this list…'), 'zzz')
    await user.click(await screen.findByRole('button', { name: 'Clear search' }))
    expect(state.filters).toMatchObject({ q: '', suspendedOnly: false })
    expect(await screen.findByRole('button', { name: 'What is a mole?' })).toBeTruthy()
  })
})

describe('LibraryScreen leeches', () => {
  const cards = [
    mcqCard({ id: 'l1', deck_id: 'chem', question: 'What is an ion?', lapses: 6 }),
    mcqCard({ id: 'l2', deck_id: 'chem', question: 'What is a mole?', lapses: 4 }),
    mcqCard({ id: 'l3', deck_id: 'chem', question: 'What is a bond?', lapses: 9, status: 'queued' })
  ]
  function leechSetup(threshold: number) {
    stubApi({ 'cards:list': () => cards, 'decks:list': () => decks, 'decks:stats': () => ({}), 'cards:search': () => ({ hits: [], more: 0 }) })
    const state: { filters: LibraryFilters } = { filters: EMPTY_FILTERS }
    function Host() {
      const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
      state.filters = filters
      return (
        <LibraryScreen
          nav={() => {}}
          cardsVersion={0}
          filters={filters}
          setFilters={setFilters}
          expanded={[]}
          setExpanded={() => {}}
          defaultLimits={LIMITS}
          leechThreshold={threshold}
        />
      )
    }
    render(<Host />)
    return { state, user: userEvent.setup() }
  }
  const row = (q: string) => screen.getByRole('button', { name: q }).closest('tr')!

  it('a ready card at or past the saved threshold shows the Leech badge; one below it or not ready does not', async () => {
    leechSetup(5)
    await screen.findByRole('button', { name: 'What is an ion?' })
    expect(within(row('What is an ion?')).getByText('Leech')).toBeTruthy()
    expect(within(row('What is a mole?')).queryByText('Leech')).toBeNull()
    expect(within(row('What is a bond?')).queryByText('Leech')).toBeNull()
  })

  it('follows the threshold: with 4, the card with 4 lapses is a leech too', async () => {
    leechSetup(4)
    await screen.findByRole('button', { name: 'What is an ion?' })
    expect(within(row('What is a mole?')).getByText('Leech')).toBeTruthy()
  })

  it('"Leeches only" lists only leech cards, counted like a search, and Clear search turns it off', async () => {
    const { state, user } = leechSetup(5)
    await screen.findByRole('button', { name: 'What is an ion?' })
    await user.click(screen.getByRole('checkbox', { name: 'Leeches only' }))
    expect(state.filters.leechOnly).toBe(true)
    expect(screen.getByRole('heading', { name: 'Cards · 1 of 3' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'What is a mole?' })).toBeNull()
    await user.type(screen.getByPlaceholderText('Filter this list…'), 'zzz')
    await user.click(await screen.findByRole('button', { name: 'Clear search' }))
    expect(state.filters).toMatchObject({ q: '', leechOnly: false })
    expect(await screen.findByRole('button', { name: 'What is a mole?' })).toBeTruthy()
  })
})

describe('Library tags', () => {
  const physics = deck({ id: 'phy', name: 'Physics' })
  const mech = deck({ id: 'mech', name: 'Mechanics', parent_id: 'phy' })
  const tagDecks: Deck[] = [physics, mech, chem]
  function tagsSetup(stubs: { failAdd?: string } = {}) {
    let cards = [
      mcqCard({ id: 't1', deck_id: 'phy', question: 'What is force?', tags: ['formula', 'old'] }),
      mcqCard({ id: 't2', deck_id: 'mech', question: 'What is torque?', tags: ['Formula'] }),
      mcqCard({ id: 't3', deck_id: 'chem', question: 'What is a mole?', tags: ['formula', 'old'] }),
      mcqCard({ id: 't4', deck_id: 'chem', question: 'What is a bond?' })
    ]
    const counts = () => {
      const by = new Map<string, { tag: string; count: number }>()
      for (const c of cards) for (const t of c.tags) by.set(t.toLowerCase(), { tag: by.get(t.toLowerCase())?.tag ?? t, count: (by.get(t.toLowerCase())?.count ?? 0) + 1 })
      return [...by.values()].sort((a, b) => a.tag.toLowerCase().localeCompare(b.tag.toLowerCase()))
    }
    const state: { filters: LibraryFilters; open: (r: Route) => void; bump: () => void } = { filters: EMPTY_FILTERS, open: () => {}, bump: () => {} }
    const api = stubApi({
      'cards:list': () => cards,
      'decks:list': () => tagDecks,
      'decks:stats': () => ({}),
      'cards:search': () => ({ hits: [], more: 0 }),
      'tags:list': () => counts(),
      'cards:move': (ids, deckId) => {
        cards = cards.map((c) => (ids.includes(c.id) ? { ...c, deck_id: deckId } : c))
        setTimeout(() => act(() => state.bump()))
      },
      'cards:addTags': (ids, tags) => {
        if (stubs.failAdd) throw new Error(stubs.failAdd)
        const gains = (c: (typeof cards)[number]) => tags.filter((t) => !c.tags.some((x) => x.toLowerCase() === t.toLowerCase()))
        const changed = cards.filter((c) => ids.includes(c.id) && gains(c).length).length
        cards = cards.map((c) => (ids.includes(c.id) ? { ...c, tags: [...c.tags, ...gains(c)] } : c))
        if (changed) setTimeout(() => act(() => state.bump()))
        return changed
      },
      'cards:removeTags': (ids, tags) => {
        const loses = (c: (typeof cards)[number]) => c.tags.some((x) => tags.some((t) => t.toLowerCase() === x.toLowerCase()))
        const changed = cards.filter((c) => ids.includes(c.id) && loses(c)).length
        cards = cards.map((c) => (ids.includes(c.id) ? { ...c, tags: c.tags.filter((x) => !tags.some((t) => t.toLowerCase() === x.toLowerCase())) } : c))
        if (changed) setTimeout(() => act(() => state.bump()))
        return changed
      }
    })
    function Host() {
      const [filters, setFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
      const [route, setRoute] = useState<Route>({ name: 'library' })
      const [version, setVersion] = useState(0)
      state.filters = filters
      state.open = setRoute
      state.bump = () => setVersion((v) => v + 1)
      return (
        <main>
          {route.name === 'library' ? (
            <LibraryScreen nav={setRoute} cardsVersion={version} filters={filters} setFilters={setFilters} expanded={[]} setExpanded={() => {}} defaultLimits={LIMITS} flash={route.flash} />
          ) : (
            <p>card page</p>
          )}
        </main>
      )
    }
    render(
      <StrictMode>
        <Host />
      </StrictMode>
    )
    return { api, state, user: userEvent.setup() }
  }
  const row = (q: string) => screen.getByRole('button', { name: q }).closest('tr')!
  const listed = () => screen.queryAllByRole('button').filter((b) => b.hasAttribute('data-card-link')).map((b) => b.textContent)
  const tagSelect = () => screen.getByRole('combobox', { name: 'Tag' }) as HTMLSelectElement
  const optionTexts = () => [...tagSelect().options].map((o) => o.textContent)

  it('rows show their tags as text chips that are not Tab stops', async () => {
    const { user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    const chips = [...row('What is force?').querySelectorAll('.tag-chip')].map((c) => c.textContent)
    expect(chips).toEqual(['formula', 'old'])
    expect(row('What is a bond?').querySelector('.tag-chips')).toBeNull()
    screen.getByRole('checkbox', { name: 'Select “What is force?”' }).focus()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'What is force?' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('checkbox', { name: 'Select “What is torque?”' }))
  })

  it('the Tag filter lists tags with counts and shows exactly the tagged cards across decks, narrowed by the deck', async () => {
    const { state, user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await waitFor(() => expect(optionTexts()).toEqual(['Any tag', 'formula (3)', 'old (2)']))
    await user.selectOptions(tagSelect(), 'formula')
    expect(state.filters.tag).toBe('formula')
    expect(screen.getByRole('heading', { name: 'Cards · 3 of 4' })).toBeTruthy()
    expect(listed()).toEqual(['What is force?', 'What is torque?', 'What is a mole?'])
    await user.click(within(screen.getByRole('navigation', { name: 'Decks' })).getByRole('button', { name: 'Physics' }))
    await screen.findByRole('heading', { name: /^In this deck/ })
    expect(listed()).toEqual(['What is force?', 'What is torque?'])
  })

  it('the Tag filter survives opening a card and going back, and Clear search turns it off', async () => {
    const { state, user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await waitFor(() => expect(optionTexts()).toContain('old (2)'))
    await user.selectOptions(tagSelect(), 'old')
    await user.click(screen.getByRole('button', { name: 'What is force?' }))
    expect(await screen.findByText('card page')).toBeTruthy()
    act(() => state.open({ name: 'library', focusCard: 't1' }))
    await screen.findByRole('button', { name: 'What is force?' })
    await waitFor(() => expect(tagSelect().value).toBe('old'))
    expect(listed()).toEqual(['What is force?', 'What is a mole?'])
    await user.type(screen.getByPlaceholderText('Filter this list…'), 'zzz')
    await user.click(await screen.findByRole('button', { name: 'Clear search' }))
    expect(state.filters.tag).toBeNull()
    expect(tagSelect().value).toBe('')
    expect(listed()).toHaveLength(4)
  })

  it('Add tag from the keyboard tags the three selected cards, flashes and returns focus to Add tag', async () => {
    const { api, user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    for (const q of ['What is force?', 'What is torque?', 'What is a bond?']) await user.click(screen.getByRole('checkbox', { name: `Select “${q}”` }))
    const add = screen.getByRole('button', { name: 'Add tag' })
    add.focus()
    await user.keyboard('{Enter}')
    const field = await screen.findByRole('combobox', { name: 'Tag to add to 3 cards' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    await user.keyboard('exam-2{Enter}')
    expect(api.callsTo('cards:addTags')).toEqual([[['t1', 't2', 't4'], ['exam-2']]])
    expect((await screen.findByRole('status')).textContent).toContain('Added “exam-2” to 3 cards')
    expect(screen.queryByRole('combobox', { name: /^Tag to add/ })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add tag' }))
    // The rows and the Tag filter's counts reload once main reports the change.
    await waitFor(() => expect(optionTexts()).toContain('exam-2 (3)'))
    expect([...row('What is a bond?').querySelectorAll('.tag-chip')].map((c) => c.textContent)).toEqual(['exam-2'])
    expect(screen.getByText('3 selected')).toBeTruthy()
  })

  it('Remove tag removes it from the selected cards and the Tag filter counts follow', async () => {
    const { api, user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await waitFor(() => expect(optionTexts()).toContain('old (2)'))
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is force?”' }))
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is a mole?”' }))
    await user.click(screen.getByRole('button', { name: 'Remove tag' }))
    const field = await screen.findByRole('combobox', { name: 'Tag to remove from 2 cards' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    // The selected cards' tags are offered.
    expect([...document.querySelectorAll('datalist option')].map((o) => o.getAttribute('value'))).toEqual(['formula', 'old'])
    await user.keyboard('OLD{Enter}')
    expect(api.callsTo('cards:removeTags')).toEqual([[['t1', 't3'], ['OLD']]])
    expect((await screen.findByRole('status')).textContent).toContain('Removed “OLD” from 2 cards')
    await waitFor(() => expect(optionTexts()).toEqual(['Any tag', 'formula (3)']))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove tag' }))
  })

  it('removing the filtered tag empties the view: focus moves to the flash', async () => {
    const { user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await waitFor(() => expect(optionTexts()).toContain('old (2)'))
    await user.selectOptions(tagSelect(), 'old')
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown cards' }))
    await user.click(screen.getByRole('button', { name: 'Remove tag' }))
    await screen.findByRole('combobox', { name: 'Tag to remove from 2 cards' })
    await user.keyboard('old{Enter}')
    const flash = await screen.findByText('Removed “old” from 2 cards')
    await waitFor(() => expect(document.activeElement).toBe(flash.closest('[role="status"]')))
    // The filtered tag stays chosen, now counting no card.
    expect(tagSelect().value).toBe('old')
    expect(optionTexts()).toContain('old (0)')
  })

  it('Esc closes the panel with focus back on its trigger; bad tag text and request errors show in the panel', async () => {
    const { api, user } = tagsSetup({ failAdd: 'A card can have at most 20 tags (this would give it 21)' })
    await screen.findByRole('button', { name: 'What is force?' })
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is force?”' }))
    screen.getByRole('button', { name: 'Add tag' }).focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('combobox', { name: 'Tag to add to 1 card' })
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('combobox', { name: /^Tag to add/ })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add tag' }))

    await user.keyboard('{Enter}')
    const field = await screen.findByRole('combobox', { name: 'Tag to add to 1 card' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    await user.keyboard(`${'x'.repeat(41)}{Enter}`)
    expect(screen.getByRole('alert').textContent).toContain('Tags can be at most 40 characters')
    expect(field.getAttribute('aria-invalid')).toBe('true')
    expect(api.callsTo('cards:addTags')).toEqual([])
    await user.clear(field)
    await user.keyboard('fine{Enter}')
    expect(await screen.findByText(/at most 20 tags/)).toBeTruthy()
    expect(screen.getByRole('combobox', { name: 'Tag to add to 1 card' })).toBeTruthy()
  })

  it('the bulk panels read tag text as Write cards does: same message, Remove takes any number, empty asks for a tag', async () => {
    const { api, user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is force?”' }))
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    const add = await screen.findByRole('combobox', { name: 'Tag to add to 1 card' })
    await waitFor(() => expect(document.activeElement).toBe(add))
    await user.keyboard('{Enter}')
    expect(screen.getByRole('alert').textContent).toBe('Type a tag')
    const bad = `ok ${'x'.repeat(41)}`
    await user.keyboard(`${bad}{Enter}`)
    expect(screen.getByRole('alert').textContent).toBe(readTagText(bad).problem)
    const many = Array.from({ length: 21 }, (_, i) => `t${i + 1}`)
    await user.clear(add)
    await user.keyboard(`${many.join(' ')}{Enter}`)
    expect(screen.getByRole('alert').textContent).toBe(readTagText(many.join(' ')).problem)
    expect(api.callsTo('cards:addTags')).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: 'Remove tag' }))
    const remove = await screen.findByRole('combobox', { name: 'Tag to remove from 1 card' })
    await waitFor(() => expect(document.activeElement).toBe(remove))
    await user.keyboard(`${many.join(' ')}{Enter}`)
    expect(api.callsTo('cards:removeTags')).toEqual([[['t1'], many]])
  })

  /** Moves the selected cards to Chemistry from the keyboard, starting on Move to…; resolves once the flash shows. */
  async function moveByKeyboard(user: ReturnType<typeof userEvent.setup>) {
    screen.getByRole('button', { name: 'Move to…' }).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(document.activeElement?.closest('.picker-pop')).toBeTruthy())
    await user.keyboard('Chemistry')
    await waitFor(() => expect(document.querySelector('.picker-pop .picker-row.hi')?.textContent ?? '').toContain('Chemistry'))
    await user.keyboard('{Enter}')
    await screen.findByText(/^Moved 1 card to/)
  }

  it('after an Add tag that keeps the selection, Move to… from the keyboard puts focus on its own flash, as Move always does', async () => {
    const { user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is force?”' }))
    screen.getByRole('button', { name: 'Add tag' }).focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('combobox', { name: 'Tag to add to 1 card' })
    await user.keyboard('exam-2{Enter}')
    await screen.findByText('Added “exam-2” to 1 card')
    // The reload arrives with the card still listed and selected.
    await waitFor(() => expect(optionTexts()).toContain('exam-2 (1)'))
    expect(screen.getByText('1 selected')).toBeTruthy()
    await moveByKeyboard(user)
    await waitFor(() => expect(optionTexts()).toContain('exam-2 (1)'))
    await new Promise((r) => setTimeout(r, 50))
    // Move clears the selection, and the bulk actions go with it: focus lands on Move's flash, as without the tag edit.
    expect(document.activeElement).toBe(screen.getByRole('status'))
    expect(document.activeElement?.textContent).toMatch(/^Moved 1 card to/)
  })

  it('the flash counts the cards that changed, and says so when none did', async () => {
    const { user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await user.click(screen.getByRole('checkbox', { name: 'Select all shown cards' }))
    await user.click(screen.getByRole('button', { name: 'Remove tag' }))
    await screen.findByRole('combobox', { name: 'Tag to remove from 4 cards' })
    await user.keyboard('old{Enter}')
    expect((await screen.findByRole('status')).textContent).toContain('Removed “old” from 2 cards')
    await waitFor(() => expect(optionTexts()).toEqual(['Any tag', 'formula (3)']))
    await user.click(screen.getByRole('button', { name: 'Remove tag' }))
    await screen.findByRole('combobox', { name: 'Tag to remove from 4 cards' })
    await user.keyboard('old{Enter}')
    expect((await screen.findByRole('status')).textContent).toContain('None of the 4 cards had “old”')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Remove tag' }))
  })

  it('opening Move to… closes an open tag panel, and opening a tag panel closes the Move picker', async () => {
    const { user } = tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    await user.click(screen.getByRole('checkbox', { name: 'Select “What is force?”' }))
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    await screen.findByRole('combobox', { name: 'Tag to add to 1 card' })
    screen.getByRole('button', { name: 'Move to…' }).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(document.activeElement?.closest('.picker-pop')).toBeTruthy())
    expect(screen.queryByRole('combobox', { name: /^Tag to add/ })).toBeNull()
    // Esc closes the list, then the picker, with focus back on Move to… (not on Add tag).
    await user.keyboard('{Escape}{Escape}')
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Move to…' }))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(document.activeElement?.closest('.picker-pop')).toBeTruthy())
    await user.click(screen.getByRole('button', { name: 'Remove tag' }))
    const field = await screen.findByRole('combobox', { name: 'Tag to remove from 1 card' })
    await waitFor(() => expect(document.activeElement).toBe(field))
    expect(document.querySelector('.picker-pop')).toBeNull()
    expect(screen.getByRole('button', { name: 'Move to…' })).toBeTruthy()
  })

  it('Add tag and Remove tag are not shown with nothing selected', async () => {
    tagsSetup()
    await screen.findByRole('button', { name: 'What is force?' })
    for (const name of ['Add tag', 'Remove tag']) expect(screen.queryByRole('button', { name })).toBeNull()
  })
})

describe('Library plain-text card text', () => {
  const formatted = 'Solve **for** $x^2 = 4$'

  it('lists a formatted card as its plain text, with no markers and no drawn maths', async () => {
    stubApi({
      'cards:list': () => [mcqCard({ id: 'c1', deck_id: 'bio', question: formatted })],
      'decks:list': () => decks,
      'decks:stats': () => ({}),
      'cards:search': () => ({ hits: [], more: 0 })
    })
    render(<LibraryScreen nav={vi.fn()} cardsVersion={0} filters={EMPTY_FILTERS} setFilters={vi.fn()} expanded={[]} setExpanded={vi.fn()} defaultLimits={LIMITS} />)
    const row = await screen.findByRole('button', { name: 'Solve for x^2 = 4' })
    expect(row.textContent).toBe('Solve for x^2 = 4')
    expect(screen.getByRole('checkbox', { name: 'Select “Solve for x^2 = 4”' })).toBeTruthy()
    expect(document.querySelector('.katex')).toBeNull()
  })

  it('shows deck search matches as plain text', async () => {
    const { user } = setup(() => ({ hits: [hit({ question: formatted, answer: '**Two** roots', in_answer: true })], more: 0 }))
    await loaded()
    await user.type(screen.getByRole('searchbox', { name: 'Search decks and cards' }), 'for')
    const results = await screen.findByRole('region', { name: 'Matching cards' })
    const button = within(results).getByRole('button')
    expect(button.textContent).toBe('Solve for x^2 = 4Answer: Two roots')
    expect(button.getAttribute('title')).toBe('Solve for x^2 = 4')
    expect(results.querySelector('.katex')).toBeNull()
  })
})
