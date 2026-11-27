import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { stubApi } from '../testing/api'
import type { Deck } from '@shared/types'
import { deck } from '../testing/fixtures'
import { DeckHeader, type DeckForm } from './DeckPane'

const DECKS = [deck({ id: 'bio', name: 'Biology' }), deck({ id: 'cells', name: 'Cells', parent_id: 'bio' }), deck({ id: 'chem', name: 'Chemistry' })]
const LIMITS = { newPerDay: 30, reviewsPerDay: 300 }
const STATS = { bio: { cards: 5, due: 0 }, cells: { cards: 2, due: 0 }, chem: { cards: 1, due: 0 } }

const mount = () => {
  stubApi({ 'decks:list': () => DECKS, 'decks:stats': () => STATS })
  render(
    <DeckHeader
      deckId="bio"
      decks={DECKS}
      stats={STATS}
      defaultLimits={LIMITS}
      form="delete"
      setForm={vi.fn()}
      onCreated={vi.fn()}
      onMoved={vi.fn()}
      onDeleted={vi.fn()}
      onNavigate={vi.fn()}
    />
  )
}

const radio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement

describe('DeckHeader delete dialog', () => {
  it('offers the choices as one stacked radio group with their full wording, Move first and selected', () => {
    mount()
    const group = screen.getByRole('radiogroup', { name: 'Delete choice' })
    expect(group.classList.contains('stacked')).toBe(true)
    const move = radio(/^Move the cards to another deck, then delete the deck and move its subdecks up a level/)
    const del = radio(/^Delete the deck, all its subdecks and their cards, including their marks, appeals and review history$/)
    expect(move.checked).toBe(true)
    expect(move.name).toBe(del.name)
    expect(move.name).not.toBe('')
    expect(screen.getByText('Move the cards to')).toBeTruthy()
  })

  it('moves the choice with an arrow key and shows the deck picker only while Move is selected', async () => {
    const user = userEvent.setup()
    mount()
    await user.click(radio(/^Move the cards/))
    await user.keyboard('{ArrowDown}')
    expect(radio(/^Delete the deck/).checked).toBe(true)
    expect(screen.queryByText('Move the cards to')).toBeNull()
    expect(screen.getByLabelText('Type “Biology” to confirm')).toBeTruthy()

    await user.click(radio(/^Move the cards/))
    expect(screen.getByText('Move the cards to')).toBeTruthy()
    expect(screen.queryByLabelText('Type “Biology” to confirm')).toBeNull()
  })
})

/** A DeckHeader whose form, current deck and decks behave as the Library keeps them. */
function Host({ start, initial, stats }: { start: string | null; initial: Deck[]; stats: Record<string, { cards: number; due: number }> }) {
  const [decks, setDecks] = useState(initial)
  const [deckId, setDeckId] = useState(start)
  const [form, setForm] = useState<DeckForm | null>(null)
  return (
    <>
      <DeckHeader
        deckId={deckId}
        decks={decks}
        stats={stats}
        defaultLimits={LIMITS}
        form={form}
        setForm={setForm}
        onCreated={(d) => {
          setDecks((ds) => [...ds, d])
          setForm(null)
          setDeckId(d.id)
        }}
        onMoved={() => setForm(null)}
        onDeleted={() => {
          setForm(null)
          setDeckId(null)
        }}
        onNavigate={(id) => {
          setForm(null)
          setDeckId(id)
        }}
      />
      <button>After the header</button>
    </>
  )
}

const keyboardMount = (start: string | null, decks: Deck[] = DECKS, stats: Record<string, { cards: number; due: number }> = STATS) => {
  const api = stubApi({
    'decks:list': () => decks,
    'decks:stats': () => stats,
    'decks:rename': () => undefined,
    'decks:setLimits': (id) => decks.find((d) => d.id === id),
    'decks:setRetention': (id) => decks.find((d) => d.id === id),
    // As the main process resolves it: the nearest ancestor override, else the global 90%.
    'decks:inheritedRetention': (id) => {
      for (let d = decks.find((x) => x.id === id); d?.parent_id; ) {
        d = decks.find((x) => x.id === d!.parent_id)
        if (d?.desired_retention != null) return { value: d.desired_retention, from: d.id }
      }
      return { value: 0.9, from: null }
    },
    'decks:create': (name, parent) => deck({ id: 'new', name, parent_id: parent ?? null }),
    // Reviews a day = the retention in percent, so the line shows which retentions were asked for.
    'study:workload': (_ids, rs) => ({ reviewCards: 3, newPerDay: 0, points: rs.map((r) => ({ retention: r, reviewsPerDay: r * 100 })) })
  })
  render(<Host start={start} initial={decks} stats={stats} />)
  return { api, user: userEvent.setup() }
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const focused = () => document.activeElement

describe('DeckHeader forms from the keyboard', () => {
  it('Rename with Enter puts focus in the name field; Esc closes it with focus back on Rename', async () => {
    const { user } = keyboardMount('chem')
    button('Rename').focus()
    await user.keyboard('{Enter}')
    const field = await screen.findByRole('textbox', { name: 'New name for Chemistry' })
    await waitFor(() => expect(focused()).toBe(field))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'New name for Chemistry' })).toBeNull()
    expect(focused()).toBe(button('Rename'))
  })

  it('Saving a rename also gives focus back to Rename', async () => {
    const { api, user } = keyboardMount('chem')
    button('Rename').focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(focused()).toBe(screen.getByRole('textbox', { name: 'New name for Chemistry' })))
    await user.keyboard('{Control>}a{/Control}Chem{Enter}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'New name for Chemistry' })).toBeNull())
    expect(api.callsTo('decks:rename')).toEqual([['chem', 'Chem']])
    expect(focused()).toBe(button('Rename'))
  })

  it('New subdeck and Move to… take focus into their form and Esc returns it to their button', async () => {
    const { user } = keyboardMount('chem')
    button('New subdeck').focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(focused()).toBe(screen.getByRole('textbox', { name: 'New subdeck name in Chemistry' })))
    await user.keyboard('{Escape}')
    expect(focused()).toBe(button('New subdeck'))

    button('Move to…').focus()
    await user.keyboard('{Enter}')
    // The deck picker is the move form's first control.
    await waitFor(() => expect(focused()?.classList.contains('picker-button')).toBe(true))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Move' })).toBeNull()
    expect(focused()).toBe(button('Move to…'))
  })

  it('the Delete confirmation: Tab reaches Cancel and Delete, and Esc cancels with focus back on Delete', async () => {
    const empty = deck({ id: 'empty', name: 'Empty' })
    const { user } = keyboardMount('empty', [...DECKS, empty], { ...STATS, empty: { cards: 0, due: 0 } })
    button('Delete').focus()
    await user.keyboard('{Enter}')
    await screen.findByText('Delete the empty deck “Empty”?')
    await waitFor(() => expect(focused()!.textContent).toBe('Cancel'))
    await user.tab()
    expect(focused()!.textContent).toBe('Delete')
    expect(focused()!.closest('.confirm')).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByText('Delete the empty deck “Empty”?')).toBeNull()
    expect(focused()).toBe(button('Delete'))
  })

  it('Esc returns focus to Delete even when the confirmation opens on its type-to-confirm field', async () => {
    // Cards of its own and nowhere to move them: only "delete the cards" is offered, with the typed name.
    const only = [deck({ id: 'solo', name: 'Solo' })]
    const { user } = keyboardMount('solo', only, { solo: { cards: 3, due: 0 } })
    button('Delete').focus()
    await user.keyboard('{Enter}')
    await screen.findByLabelText('Type “Solo” to confirm')
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Type “Solo” to confirm')).toBeNull()
    expect(focused()).toBe(button('Delete'))
  })

  it('Esc on Delete closes a confirmation that opened on its type-to-confirm field, focus staying on Delete', async () => {
    const only = [deck({ id: 'solo', name: 'Solo' })]
    const { user } = keyboardMount('solo', only, { solo: { cards: 3, due: 0 } })
    button('Delete').focus()
    await user.keyboard('{Enter}')
    await screen.findByLabelText('Type “Solo” to confirm')
    await waitFor(() => expect(focused()!.closest('.confirm')).toBeTruthy())
    button('Delete').focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByLabelText('Type “Solo” to confirm')).toBeNull()
    expect(focused()).toBe(button('Delete'))
  })

  it('creating a deck from New deck leaves focus on the new deck\'s heading', async () => {
    const { user } = keyboardMount(null)
    button('New deck').focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(focused()).toBe(screen.getByRole('textbox', { name: 'New deck name' })))
    await user.keyboard('Physics{Enter}')
    await waitFor(() => expect(focused()).toBe(screen.getByRole('heading', { level: 1 })))
    expect(focused()!.textContent).toBe('Physics')
  })

  it('a breadcrumb link is reachable with Tab and opens its deck, focus then on the heading', async () => {
    const { user } = keyboardMount('cells')
    await user.tab()
    expect(focused()).toBe(button('Biology'))
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Biology'))
    expect(focused()).toBe(screen.getByRole('heading', { level: 1 }))
  })
})

describe('DeckHeader Study options', () => {
  const radio = (name: string | RegExp, group: string) =>
    within(screen.getByRole('radiogroup', { name: group })).getByRole('radio', { name }) as HTMLInputElement

  it('opens with focus on the first limit choice; saving a custom 10 new cards sends it with no review override', async () => {
    const { api, user } = keyboardMount('chem')
    button('Study options').focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(focused()).toBe(radio('Use default (30)', 'New cards per day')))
    expect(radio('Use default (300)', 'Reviews per day').checked).toBe(true)
    expect(screen.getByText(/Studying a subdeck on its own uses only the subdeck's limits, not its parent's\./)).toBeTruthy()
    await user.keyboard('{ArrowRight}')
    const field = screen.getByRole('spinbutton', { name: 'Custom new cards per day' }) as HTMLInputElement
    expect(field.value).toBe('30')
    await user.clear(field)
    await user.type(field, '10{Enter}')
    await waitFor(() => expect(screen.queryByRole('form', { name: /Study options/ })).toBeNull())
    expect(api.callsTo('decks:setLimits')).toEqual([['chem', { newPerDay: 10, reviewsPerDay: null }]])
    expect(api.callsTo('decks:setRetention')).toEqual([['chem', null]])
    expect(focused()).toBe(button('Study options'))
  })

  it("starts from the deck's own limits, and Use default sends null", async () => {
    const own = deck({ id: 'own', name: 'Own', new_per_day: 10, reviews_per_day: 50 })
    const { api, user } = keyboardMount('own', [...DECKS, own], { ...STATS, own: { cards: 1, due: 0 } })
    expect(screen.getByText('Limits: 10 new (custom) · 50 reviews (custom)')).toBeTruthy()
    button('Study options').focus()
    await user.keyboard('{Enter}')
    // Focus moves to the chosen option (Custom), not the group's first radio.
    await waitFor(() => expect(focused()).toBe(radio('Custom', 'New cards per day')))
    expect((screen.getByRole('spinbutton', { name: 'Custom new cards per day' }) as HTMLInputElement).value).toBe('10')
    expect((screen.getByRole('spinbutton', { name: 'Custom reviews per day' }) as HTMLInputElement).value).toBe('50')
    await user.click(radio('Use default (30)', 'New cards per day'))
    expect(screen.queryByRole('spinbutton', { name: 'Custom new cards per day' })).toBeNull()
    await user.click(button('Save'))
    await waitFor(() => expect(api.callsTo('decks:setLimits')).toEqual([['own', { newPerDay: null, reviewsPerDay: 50 }]]))
  })

  it('refuses a custom value outside 0–9999', async () => {
    const { api, user } = keyboardMount('chem')
    await user.click(button('Study options'))
    await user.click(radio('Custom', 'Reviews per day'))
    const field = screen.getByRole('spinbutton', { name: 'Custom reviews per day' })
    await user.clear(field)
    await user.type(field, '10000')
    expect(screen.getByText('Enter a whole number from 0 to 9999.')).toBeTruthy()
    expect((button('Save') as HTMLButtonElement).disabled).toBe(true)
    await user.type(field, '{Enter}')
    expect(api.callsTo('decks:setLimits')).toEqual([])
  })

  it('Esc closes it without saving, focus back on Study options', async () => {
    const { api, user } = keyboardMount('chem')
    button('Study options').focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(focused()).toBe(radio('Use default (30)', 'New cards per day')))
    await user.keyboard('{ArrowRight}{Escape}')
    expect(screen.queryByRole('radiogroup', { name: 'New cards per day' })).toBeNull()
    expect(focused()).toBe(button('Study options'))
    expect(api.callsTo('decks:setLimits')).toEqual([])
  })

  it('saves a custom desired retention of 80% as 0.8, starting Custom from the inherited value', async () => {
    const { api, user } = keyboardMount('chem')
    await user.click(button('Study options'))
    const group = await screen.findByRole('radiogroup', { name: 'Desired retention' })
    expect(radio('Use default (90%)', 'Desired retention').checked).toBe(true)
    expect(within(group.closest('.deck-option') as HTMLElement).getByText(/apply from each card's next review/)).toBeTruthy()
    await user.click(radio('Custom', 'Desired retention'))
    const field = screen.getByRole('spinbutton', { name: 'Custom desired retention' }) as HTMLInputElement
    expect(field.value).toBe('90')
    await user.clear(field)
    await user.type(field, '80')
    await user.click(button('Save'))
    await waitFor(() => expect(api.callsTo('decks:setRetention')).toEqual([['chem', 0.8]]))
  })

  it("starts from the deck's own retention, and Use default sends null", async () => {
    const own = deck({ id: 'own', name: 'Own', desired_retention: 0.85 })
    const { api, user } = keyboardMount('own', [...DECKS, own], { ...STATS, own: { cards: 1, due: 0 } })
    await user.click(button('Study options'))
    await screen.findByRole('radiogroup', { name: 'Desired retention' })
    expect(radio('Custom', 'Desired retention').checked).toBe(true)
    expect((screen.getByRole('spinbutton', { name: 'Custom desired retention' }) as HTMLInputElement).value).toBe('85')
    await user.click(radio('Use default (90%)', 'Desired retention'))
    await user.click(button('Save'))
    await waitFor(() => expect(api.callsTo('decks:setRetention')).toEqual([['own', null]]))
  })

  it("names the ancestor a subdeck inherits its retention from", async () => {
    const decks = [deck({ id: 'bio', name: 'Biology', desired_retention: 0.8 }), deck({ id: 'cells', name: 'Cells', parent_id: 'bio' }), DECKS[2]]
    const { api, user } = keyboardMount('cells', decks)
    await user.click(button('Study options'))
    await screen.findByRole('radiogroup', { name: 'Desired retention' })
    expect(radio('Inherit from “Biology” (80%)', 'Desired retention').checked).toBe(true)
    expect(api.callsTo('decks:inheritedRetention')).toEqual([['cells']])
  })

  it("shows the deck's rough workload estimate under Desired retention, as the row's description", async () => {
    const { api, user } = keyboardMount('chem')
    await user.click(button('Study options'))
    const group = await screen.findByRole('radiogroup', { name: 'Desired retention' })
    const line = await screen.findByText('About 90 reviews/day at 90% · 85 at 85% · 95 at 95% (rough estimate)')
    expect(group.closest('.deck-option')!.contains(line)).toBe(true)
    expect(group.getAttribute('aria-describedby')).toBe(line.id)
    expect(api.callsTo('study:workload').at(-1)).toEqual([['chem'], [0.9, 0.85, 0.95]])
    // At the retention Save would set: a valid custom value, else the inherited one.
    await user.click(radio('Custom', 'Desired retention'))
    const field = screen.getByRole('spinbutton', { name: 'Custom desired retention' })
    expect(field.getAttribute('aria-describedby')).toBe(line.id)
    await user.clear(field)
    await user.type(field, '75')
    expect(await screen.findByText('About 75 reviews/day at 75% · 70 at 70% · 80 at 80% (rough estimate)')).toBe(line)
    await user.clear(field)
    expect(field.getAttribute('aria-describedby')!.split(' ')).toContain(line.id)
    expect(await screen.findByText('About 90 reviews/day at 90% · 85 at 85% · 95 at 95% (rough estimate)')).toBe(line)
  })

  it('refuses a custom retention outside 70–97', async () => {
    const { api, user } = keyboardMount('chem')
    await user.click(button('Study options'))
    await screen.findByRole('radiogroup', { name: 'Desired retention' })
    await user.click(radio('Custom', 'Desired retention'))
    const field = screen.getByRole('spinbutton', { name: 'Custom desired retention' })
    for (const bad of ['98', '69', '']) {
      await user.clear(field)
      if (bad) await user.type(field, bad)
      expect(screen.getByText('Enter a whole number from 70 to 97.')).toBeTruthy()
      expect(field.getAttribute('aria-invalid')).toBe('true')
      expect((button('Save') as HTMLButtonElement).disabled).toBe(true)
    }
    await user.type(field, '{Enter}')
    expect(api.callsTo('decks:setRetention')).toEqual([])
    expect(api.callsTo('decks:setLimits')).toEqual([])
  })

  it('shows no limits line for a deck without overrides', () => {
    keyboardMount('chem')
    expect(screen.queryByText(/^Limits:/)).toBeNull()
  })
})
