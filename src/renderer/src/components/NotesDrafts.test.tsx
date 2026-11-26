import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NOTES_MAX_CHARS } from '@shared/notes'
import type { NoteDraft, NotesGenerated } from '@shared/types'
import { ipcError, stubApi, type ApiStubs } from '../testing/api'
import { NotesDrafts } from './NotesDrafts'

const freeDraft = (n: number): NoteDraft => ({ kind: 'free', question: `Q${n}?`, answer: `A${n}` })
const mcqDraft: NoteDraft = { kind: 'mcq', question: 'Largest planet?', answer: 'Jupiter', wrong: ['Mars', 'Venus'] }
const result = (drafts: NoteDraft[], capped = false): NotesGenerated => ({ drafts, capped })

const mount = (stubs: ApiStubs, deckId: string | null = 'd1') => {
  const api = stubApi({ 'cards:create': () => ({}), 'cards:createMcq': () => ({}), ...stubs })
  const onSaved = vi.fn()
  render(
    <StrictMode>
      <NotesDrafts deckId={deckId} onSaved={onSaved} />
    </StrictMode>
  )
  return { api, onSaved, user: userEvent.setup() }
}

const paste = async (user: ReturnType<typeof userEvent.setup>, text = 'Jupiter is the largest planet.') => {
  await user.click(screen.getByLabelText('Notes'))
  await user.paste(text)
}

describe('NotesDrafts', () => {
  it('Free text: Generate shows drafts for review and saves nothing', async () => {
    const { api, user } = mount({ 'notes:generateCards': () => result([freeDraft(1), freeDraft(2)]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('2 drafts')).toBeTruthy()
    expect((screen.getByLabelText('Draft 1 question') as HTMLTextAreaElement).value).toBe('Q1?')
    expect((screen.getByLabelText('Draft 2 answer') as HTMLTextAreaElement).value).toBe('A2')
    expect(api.callsTo('notes:generateCards')).toEqual([[{ notes: 'Jupiter is the largest planet.', kind: 'free' }]])
    expect(api.callsTo('cards:create')).toEqual([])
    expect(api.callsTo('cards:createMcq')).toEqual([])
  })

  it('sends the chosen type, and shows multiple-choice drafts with their options', async () => {
    const { api, user } = mount({ 'notes:generateCards': () => result([freeDraft(1), mcqDraft]) })
    await paste(user)
    await user.click(screen.getByRole('radio', { name: 'Mix' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect((await screen.findByLabelText('Draft 2 answer') as HTMLInputElement).value).toBe('Jupiter')
    expect((screen.getByLabelText('Draft 2 wrong option 1') as HTMLInputElement).value).toBe('Mars')
    expect((screen.getByLabelText('Draft 2 wrong option 2') as HTMLInputElement).value).toBe('Venus')
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.querySelector('span')?.textContent)).toEqual(['Free text', 'Multiple choice'])
    expect(api.callsTo('notes:generateCards')[0][0].kind).toBe('mix')
  })

  it('keeps an edited free-text draft through cards:create', async () => {
    const { api, onSaved, user } = mount({ 'notes:generateCards': () => result([freeDraft(1), freeDraft(2)]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const answer = await screen.findByLabelText('Draft 1 answer')
    await user.clear(answer)
    await user.type(answer, 'Edited answer')
    await user.click(screen.getByRole('button', { name: 'Keep draft 1' }))
    expect(await screen.findByText('1 draft')).toBeTruthy()
    expect(api.callsTo('cards:create')).toEqual([['d1', 'Q1?', 'Edited answer']])
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect((screen.getByLabelText('Draft 1 question') as HTMLTextAreaElement).value).toBe('Q2?')
  })

  it('keeps an edited multiple-choice draft through cards:createMcq with the answer correct', async () => {
    const { api, user } = mount({ 'notes:generateCards': () => result([mcqDraft]) })
    await paste(user)
    await user.click(screen.getByRole('radio', { name: 'Multiple choice' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const wrong = await screen.findByLabelText('Draft 1 wrong option 2')
    await user.clear(wrong)
    await user.type(wrong, 'Saturn')
    await user.click(screen.getByRole('button', { name: 'Keep draft 1' }))
    await screen.findByRole('button', { name: 'Generate' })
    expect(api.callsTo('cards:createMcq')).toEqual([
      [
        'd1',
        'Largest planet?',
        [
          { text: 'Jupiter', correct: true },
          { text: 'Mars', correct: false },
          { text: 'Saturn', correct: false }
        ]
      ]
    ])
    expect(screen.queryByText('1 draft')).toBeNull()
  })

  it('blocks keeping an invalid draft and says why', async () => {
    const { api, user } = mount({ 'notes:generateCards': () => result([mcqDraft, freeDraft(2)]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const wrong = await screen.findByLabelText('Draft 1 wrong option 1')
    await user.clear(wrong)
    await user.type(wrong, 'jupiter')
    expect((screen.getByRole('button', { name: 'Keep draft 1' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('“jupiter” is listed more than once')).toBeTruthy()
    await user.clear(screen.getByLabelText('Draft 2 answer'))
    expect(screen.getByText('Write an answer')).toBeTruthy()

    // Keep all saves only valid drafts; both stay here.
    await user.click(screen.getByRole('button', { name: 'Keep all' }))
    expect(screen.getByText('2 drafts')).toBeTruthy()
    expect(api.callsTo('cards:create')).toEqual([])
    expect(api.callsTo('cards:createMcq')).toEqual([])
  })

  it('Keep all saves every draft', async () => {
    const { api, onSaved, user } = mount({ 'notes:generateCards': () => result([freeDraft(1), mcqDraft]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Keep all' }))
    expect(screen.queryByRole('list', { name: 'Drafts' })).toBeNull()
    expect(api.callsTo('cards:create')).toEqual([['d1', 'Q1?', 'A1']])
    expect(api.callsTo('cards:createMcq')).toHaveLength(1)
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('Discard and Discard all save nothing', async () => {
    const { api, onSaved, user } = mount({ 'notes:generateCards': () => result([freeDraft(1), freeDraft(2), freeDraft(3)]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Discard draft 2' }))
    expect(screen.getByText('2 drafts')).toBeTruthy()
    expect((screen.getByLabelText('Draft 2 question') as HTMLTextAreaElement).value).toBe('Q3?')
    await user.click(screen.getByRole('button', { name: 'Discard all' }))
    expect(screen.queryByRole('list', { name: 'Drafts' })).toBeNull()
    expect(api.callsTo('cards:create')).toEqual([])
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('shows a readable error with Retry, and Retry sends the same request', async () => {
    let n = 0
    const { api, user } = mount({
      'notes:generateCards': () => (n++ === 0 ? ipcError('Couldn’t make draft cards (the generator’s reply was invalid twice): x') : result([freeDraft(1)]))
    })
    await paste(user)
    await user.click(screen.getByRole('radio', { name: 'Mix' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('Couldn’t make draft cards (the generator’s reply was invalid twice): x')).toBeTruthy()
    expect(screen.queryByRole('list', { name: 'Drafts' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('1 draft')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    const calls = api.callsTo('notes:generateCards')
    expect(calls).toHaveLength(2)
    expect(calls[1]).toEqual(calls[0])
  })

  it('shows progress while generating, and Cancel ignores the reply', async () => {
    let resolve!: (r: NotesGenerated) => void
    const { user } = mount({ 'notes:generateCards': () => new Promise<NotesGenerated>((r) => (resolve = r)) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect((screen.getByRole('button', { name: 'Generating…' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByLabelText('Notes') as HTMLTextAreaElement).disabled).toBe(true)
    expect((screen.getByRole('radio', { name: 'Mix' }) as HTMLInputElement).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByRole('button', { name: 'Generate' })).toBeTruthy()
    resolve(result([freeDraft(1)]))
    await new Promise((r) => setTimeout(r, 0))
    expect(screen.queryByRole('list', { name: 'Drafts' })).toBeNull()
  })

  it('says when drafts were capped', async () => {
    const { user } = mount({ 'notes:generateCards': () => result([freeDraft(1)], true) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(await screen.findByText('Showing the first 20 drafts.')).toBeTruthy()
  })

  it('disables Generate for blank or too-long notes', async () => {
    const { api, user } = mount({ 'notes:generateCards': () => result([freeDraft(1)]) })
    expect((screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement).disabled).toBe(true)
    await paste(user, 'x'.repeat(NOTES_MAX_CHARS + 1))
    expect((screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Notes can be at most 20,000 characters (these are 20,001)')).toBeTruthy()
    expect(api.callsTo('notes:generateCards')).toEqual([])
  })

  it('needs a deck to keep, and says so once rather than on each draft', async () => {
    const { user } = mount({ 'notes:generateCards': () => result([freeDraft(1), { ...freeDraft(2), answer: '' }]) }, null)
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect((await screen.findByRole('button', { name: 'Keep draft 1' }) as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByRole('button', { name: 'Keep all' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getAllByText('Choose a deck')).toHaveLength(1)
    for (const li of screen.getAllByRole('listitem')) expect(li.textContent).not.toContain('Choose a deck')
    // Draft-specific reasons still show on their draft.
    expect(screen.getAllByRole('listitem')[1].textContent).toContain('Write an answer')
  })

  it('Undo after Discard all restores the drafts with their edits', async () => {
    const { api, user } = mount({ 'notes:generateCards': () => result([freeDraft(1), mcqDraft]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const answer = await screen.findByLabelText('Draft 1 answer')
    await user.clear(answer)
    await user.type(answer, 'Edited')
    const wrong = screen.getByLabelText('Draft 2 wrong option 1')
    await user.clear(wrong)
    await user.type(wrong, 'Saturn')

    await user.click(screen.getByRole('button', { name: 'Discard all' }))
    expect(screen.queryByRole('list', { name: 'Drafts' })).toBeNull()
    expect(screen.getByText('Discarded 2')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))

    expect(screen.getByText('2 drafts')).toBeTruthy()
    expect((screen.getByLabelText('Draft 1 answer') as HTMLTextAreaElement).value).toBe('Edited')
    expect((screen.getByLabelText('Draft 2 wrong option 1') as HTMLInputElement).value).toBe('Saturn')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(api.callsTo('cards:create')).toEqual([])
    expect(api.callsTo('cards:createMcq')).toEqual([])
  })

  it('Undo goes away on the next action', async () => {
    const { user } = mount({ 'notes:generateCards': () => result([freeDraft(1)]) })
    await paste(user)
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Discard all' }))
    await user.type(screen.getByLabelText('Notes'), ' more')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Discard all' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(await screen.findByText('1 draft')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Discard all' }))
    await user.click(screen.getByRole('radio', { name: 'Mix' }))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})
