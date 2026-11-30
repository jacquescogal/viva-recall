import { StrictMode, useState } from 'react'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CardVariant } from '@shared/types'
import { ipcError, stubApi, type ApiStubs } from '../testing/api'
import { settle } from '../testing/settle'
import { VARIANT_STALE_LABEL, VARIANTS_BUSY_MESSAGE, VARIANTS_COST_NOTE, VARIANTS_LIMIT_MESSAGE, VariantsList } from './VariantsList'

const variant = (id: string, over: Partial<CardVariant> = {}): CardVariant => ({
  id,
  card_id: 'card-1',
  text: `Reworded ${id}?`,
  prompt_version: 'variants-test',
  source_question: 'Why?',
  source_answer: 'Because.',
  stale: false,
  stale_reason: null,
  created_at: `2026-01-01T00:00:0${id.slice(-1)}.000Z`,
  ...over
})
const edited = { stale: true, stale_reason: 'The question or answer was edited after this was written' }

type MountState = { variants: CardVariant[]; busy: boolean; next: number }

/**
 * Mounts the section over a mutable list of variants; `busy` is what variants:inProgress says. `stubs` replace the
 * default ones, and can be made from the mutable state.
 */
function mount(
  start: CardVariant[],
  opts: { busy?: boolean; stubs?: ApiStubs | ((state: MountState) => ApiStubs); card?: { use_variants?: boolean; variant_error?: string | null } } = {}
) {
  const state: MountState = { variants: [...start], busy: !!opts.busy, next: 9 }
  const api = stubApi({
    'variants:list': () => state.variants,
    'variants:inProgress': () => state.busy,
    'variants:generate': () => {
      state.variants.push(variant(`v${state.next++}`))
      return state.variants
    },
    'variants:delete': (id) => {
      state.variants = state.variants.filter((v) => v.id !== id)
    },
    'variants:recheck': (id) => {
      const v = state.variants.find((x) => x.id === id)!
      v.stale = false
      v.stale_reason = null
      return { status: 'fresh', variant: v }
    },
    'variants:setUse': () => ({}),
    ...(typeof opts.stubs === 'function' ? opts.stubs(state) : opts.stubs)
  })
  const onChanged = vi.fn()
  const announced: string[] = []
  let bump = () => {}
  function Host() {
    const [version, setVersion] = useState(0)
    const [said, setSaid] = useState('')
    bump = () => setVersion((x) => x + 1)
    return (
      <>
        <VariantsList
          card={{ id: 'card-1', use_variants: opts.card?.use_variants ?? true, variant_error: opts.card?.variant_error ?? null }}
          cardsVersion={version}
          onChanged={onChanged}
          announce={(text) => {
            announced.push(text)
            setSaid(text)
          }}
        />
        <span role="status">{said}</span>
        <button type="button">Outside</button>
      </>
    )
  }
  render(
    <StrictMode>
      <Host />
    </StrictMode>
  )
  /** A card change event from main (the app bumps cardsVersion). */
  const changed = () => act(() => bump())
  return { api, state, onChanged, changed, announced, user: userEvent.setup() }
}

const generateButton = () => screen.getByRole('button', { name: /^Generate one more|^Generating/ })
const status = () => screen.getByRole('status')

describe('VariantsList', () => {
  it('lists two variants, says what costs a call, and Generate is unavailable at two with the limit message', async () => {
    const { api, user } = mount([variant('v1'), variant('v2')])
    expect(await screen.findByText('Reworded v1?')).toBeTruthy()
    expect(screen.getByText('Reworded v2?')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Reworded questions' })).toBeTruthy()
    expect(screen.getByText(VARIANTS_COST_NOTE)).toBeTruthy()
    expect((screen.getByRole('checkbox', { name: 'Use reworded questions' }) as HTMLInputElement).checked).toBe(true)
    const gen = generateButton()
    expect(gen.getAttribute('aria-disabled')).toBe('true')
    const limit = screen.getByText(VARIANTS_LIMIT_MESSAGE)
    expect(gen.getAttribute('aria-describedby')).toContain(limit.id)
    await user.click(gen)
    await settle()
    expect(api.callsTo('variants:generate')).toEqual([])
  })

  it('Generate one more asks for one, lists it, announces it and keeps focus on Generate', async () => {
    const { api, user } = mount([variant('v1')])
    await screen.findByText('Reworded v1?')
    await user.click(generateButton())
    await screen.findByText('Reworded v9?')
    expect(api.callsTo('variants:generate')).toEqual([['card-1', 1]])
    await waitFor(() => expect(status().textContent).toBe('Reworded question made'))
    expect(document.activeElement).toBe(generateButton())
    expect(generateButton().getAttribute('aria-disabled')).toBe('true')
  })

  it('Delete removes one with no model call, focus goes to Generate, which becomes available', async () => {
    const { api, user } = mount([variant('v1'), variant('v2')])
    await screen.findByText('Reworded v1?')
    await user.click(screen.getByRole('button', { name: 'Delete reworded question 1' }))
    await waitFor(() => expect(screen.queryByText('Reworded v1?')).toBeNull())
    expect(api.callsTo('variants:generate')).toEqual([])
    await waitFor(() => expect(document.activeElement).toBe(generateButton()))
    expect(generateButton().getAttribute('aria-disabled')).toBeNull()
    expect(status().textContent).toBe('Reworded question deleted')
  })

  it('stale ones are labelled with Recheck and Regenerate; the edit reason is not repeated, another reason is shown', async () => {
    mount([variant('v1', edited), variant('v2', { stale: true, stale_reason: 'It asks about the cause now.' })])
    await screen.findByText('Reworded v1?')
    expect(screen.getAllByText(VARIANT_STALE_LABEL)).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Recheck reworded question/ })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /^Regenerate reworded question/ })).toHaveLength(2)
    expect(screen.queryByText(/edited after this was written/)).toBeNull()
    expect(screen.getByText(/It asks about the cause now\./)).toBeTruthy()
    // Two stale ones leave both slots free: Generate is available.
    expect(generateButton().getAttribute('aria-disabled')).toBeNull()
  })

  it('Regenerate deletes that one, asks for one new one, and focuses the new one’s Delete; the other stays stale', async () => {
    const { api, user } = mount([variant('v1', edited), variant('v2', edited)])
    await screen.findByText('Reworded v2?')
    await user.click(screen.getByRole('button', { name: 'Regenerate reworded question 2' }))
    await screen.findByText('Reworded v9?')
    expect(api.callsTo('variants:delete')).toEqual([['v2']])
    expect(api.callsTo('variants:generate')).toEqual([['card-1', 1]])
    expect(screen.getAllByText(VARIANT_STALE_LABEL)).toHaveLength(1)
    await waitFor(() => expect(document.activeElement?.getAttribute('data-variant-delete')).toBe('v9'))
    expect(status().textContent).toBe('Reworded question regenerated')
  })

  it('focuses the new one’s Delete even when a reload started during Regenerate lands with the action’s end', async () => {
    // A change event mid-action (main announces the delete) starts a reload whose list is read before the new one
    // exists. Here its answer arrives with the generate's, so both land in one render as the action ends: the focus
    // must wait for the reload that follows the action, not take the older list's word that there is no new one.
    let answerGenerate = () => {}
    let answerReload = () => {}
    let holdList = false
    const m = mount([variant('v1', edited), variant('v2', edited)], {
      stubs: (state) => ({
        'variants:list': () => {
          if (!holdList) return state.variants
          holdList = false
          const read = [...state.variants]
          return new Promise<CardVariant[]>((resolve) => (answerReload = () => resolve(read)))
        },
        'variants:generate': () =>
          new Promise<CardVariant[]>((resolve) => {
            answerGenerate = () => {
              state.variants.push(variant(`v${state.next++}`))
              resolve(state.variants)
            }
          })
      })
    })
    await screen.findByText('Reworded v2?')
    await m.user.click(screen.getByRole('button', { name: 'Regenerate reworded question 2' }))
    await waitFor(() => expect(m.api.callsTo('variants:generate')).toHaveLength(1))
    holdList = true
    await m.changed()
    await waitFor(() => expect(holdList).toBe(false))
    await act(async () => {
      answerReload()
      answerGenerate()
    })
    await screen.findByText('Reworded v9?')
    await waitFor(() => expect(document.activeElement?.getAttribute('data-variant-delete')).toBe('v9'))
  })

  it('a Recheck that makes it fresh announces it and moves focus to its Delete', async () => {
    const { user } = mount([variant('v1', edited)])
    await screen.findByText('Reworded v1?')
    await user.click(screen.getByRole('button', { name: 'Recheck reworded question 1' }))
    await waitFor(() => expect(screen.queryByText(VARIANT_STALE_LABEL)).toBeNull())
    await waitFor(() => expect(document.activeElement?.getAttribute('data-variant-delete')).toBe('v1'))
    expect(status().textContent).toBe('Reworded question is up to date again')
  })

  it('while a call is in progress the model buttons are unavailable with the reason, and come back on the change event', async () => {
    const { api, state, changed, user } = mount([variant('v1', edited)], { busy: true })
    await screen.findByText('Reworded v1?')
    const reason = screen.getByText(VARIANTS_BUSY_MESSAGE)
    for (const b of [generateButton(), screen.getByRole('button', { name: 'Recheck reworded question 1' }), screen.getByRole('button', { name: 'Regenerate reworded question 1' })]) {
      expect(b.getAttribute('aria-disabled')).toBe('true')
      expect(b.getAttribute('aria-describedby')).toContain(reason.id)
      await user.click(b)
    }
    await settle()
    expect(api.callsTo('variants:generate')).toEqual([])
    expect(api.callsTo('variants:recheck')).toEqual([])
    expect(api.callsTo('variants:delete')).toEqual([])
    state.busy = false
    await changed()
    await waitFor(() => expect(screen.queryByText(VARIANTS_BUSY_MESSAGE)).toBeNull())
    expect(generateButton().getAttribute('aria-disabled')).toBeNull()
  })

  it('a refused request shows its error in the section', async () => {
    const { user } = mount([], { stubs: { 'variants:generate': () => ipcError('Already making reworded questions for this card.') } })
    await screen.findByText('No reworded questions yet.')
    await user.click(generateButton())
    expect((await screen.findByRole('alert')).textContent).toBe('Already making reworded questions for this card.')
  })

  it('shows a failed writing-time generation', async () => {
    mount([], { card: { variant_error: "Reworded questions weren't made: the generator timed out" } })
    expect(await screen.findByText("Reworded questions weren't made: the generator timed out")).toBeTruthy()
  })

  it('the toggle saves the setting with no model call and announces it; with no fresh one it says it has no effect yet', async () => {
    const { api, onChanged, user } = mount([variant('v1', edited)])
    await screen.findByText('Reworded v1?')
    expect(screen.getByText(/has no effect until this card has an up-to-date reworded question/)).toBeTruthy()
    await user.click(screen.getByRole('checkbox', { name: 'Use reworded questions' }))
    await waitFor(() => expect(status().textContent).toBe('Reworded questions off for this card'))
    expect(api.callsTo('variants:setUse')).toEqual([['card-1', false]])
    expect(api.callsTo('variants:generate')).toEqual([])
    expect(onChanged).toHaveBeenCalled()
  })

  it('does not take focus back when the user moved out of the section before the call finished', async () => {
    let finish = () => {}
    const { user } = mount([variant('v1', edited)], {
      stubs: {
        'variants:recheck': () =>
          new Promise((resolve) => {
            finish = () => resolve({ status: 'fresh', variant: variant('v1') })
          })
      }
    })
    await screen.findByText('Reworded v1?')
    await user.click(screen.getByRole('button', { name: 'Recheck reworded question 1' }))
    const outside = screen.getByRole('button', { name: 'Outside' })
    outside.focus()
    await act(async () => finish())
    await waitFor(() => expect(status().textContent).toBe('Reworded question is up to date again'))
    await settle()
    expect(document.activeElement).toBe(outside)
  })

  it('when Regenerate deletes the stale one but making a new one fails, it says the stale one was deleted and focuses Generate', async () => {
    const { api, user } = mount([variant('v1', edited), variant('v2', edited)], {
      stubs: { 'variants:generate': () => ipcError('The generator timed out.') }
    })
    await screen.findByText('Reworded v2?')
    await user.click(screen.getByRole('button', { name: 'Regenerate reworded question 2' }))
    expect((await screen.findByRole('alert')).textContent).toBe(
      'The stale reworded question was deleted, and making a new one failed: The generator timed out. Press Generate one more to try again.'
    )
    await waitFor(() => expect(screen.queryByText('Reworded v2?')).toBeNull())
    expect(screen.getByText('Reworded v1?')).toBeTruthy()
    expect(api.callsTo('variants:delete')).toEqual([['v2']])
    await waitFor(() => expect(document.activeElement).toBe(generateButton()))
  })

  it('two presses before a re-render make one generate call', async () => {
    const { api } = mount([variant('v1')])
    await screen.findByText('Reworded v1?')
    const gen = generateButton()
    act(() => {
      gen.click()
      gen.click()
    })
    await screen.findByText('Reworded v9?')
    await settle()
    expect(api.callsTo('variants:generate')).toHaveLength(1)
  })

  it('the same outcome twice is announced twice', async () => {
    const { announced, user } = mount([variant('v1'), variant('v2'), variant('v3')])
    await screen.findByText('Reworded v1?')
    await user.click(screen.getByRole('button', { name: 'Delete reworded question 1' }))
    await waitFor(() => expect(screen.queryByText('Reworded v1?')).toBeNull())
    await user.click(screen.getByRole('button', { name: 'Delete reworded question 1' }))
    await waitFor(() => expect(screen.queryByText('Reworded v2?')).toBeNull())
    expect(announced).toEqual(['Reworded question deleted', 'Reworded question deleted'])
  })
})
