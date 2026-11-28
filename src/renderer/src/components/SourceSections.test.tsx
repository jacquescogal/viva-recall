import { StrictMode } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PickedSource } from '@shared/sources'
import { ipcError, stubApi, type ApiStubs } from '../testing/api'
import { NotesDrafts } from './NotesDrafts'
import { SourceSections } from './SourceSections'

const MB = 1024 * 1024
const FORMATS = { extensions: ['.txt', '.md', '.docx', '.pptx'], maxBytes: 20 * MB, maxCharacters: 20_000 }

const NOTES_MD: PickedSource = {
  name: 'notes.md',
  kind: 'md',
  sections: [
    { label: 'Cells', text: '# Cells\nCells are the unit of life.' },
    { label: 'Energy', text: '# Energy\nMitochondria make ATP.' },
    { label: 'Genes', text: '# Genes\nDNA carries genes.' }
  ],
  characters: 87
}

const big = (n: number, label: string) => ({ label, text: 'x'.repeat(n) })

describe('SourceSections', () => {
  it('starts with nothing ticked and Use selected disabled; Select all ticks and clears every section', async () => {
    const onUse = vi.fn()
    render(<SourceSections source={NOTES_MD} limit={20_000} onUse={onUse} />)
    const user = userEvent.setup()
    expect(screen.getByRole('group', { name: 'Sections of notes.md' })).toBeTruthy()
    const boxes = () => screen.getAllByRole('checkbox').slice(1) as HTMLInputElement[]
    expect(boxes().map((b) => b.checked)).toEqual([false, false, false])
    expect((screen.getByRole('button', { name: 'Use selected' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Selected: 0 of 20,000 characters')).toBeTruthy()

    const all = screen.getByRole('checkbox', { name: 'Select all' }) as HTMLInputElement
    await user.click(boxes()[1])
    expect(all.indeterminate).toBe(true)
    expect(all.checked).toBe(false)
    await user.click(all)
    expect(boxes().map((b) => b.checked)).toEqual([true, true, true])
    expect(all.indeterminate).toBe(false)
    await user.click(all)
    expect(boxes().map((b) => b.checked)).toEqual([false, false, false])
  })

  it('hands the ticked sections’ text, in file order with a blank line between, to Use selected', async () => {
    const onUse = vi.fn()
    render(<SourceSections source={NOTES_MD} limit={20_000} onUse={onUse} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('checkbox', { name: /^Genes/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Cells/ }))
    const text = '# Cells\nCells are the unit of life.\n\n# Genes\nDNA carries genes.'
    expect(screen.getByText(`Selected: ${text.length} of 20,000 characters`)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Use selected' }))
    expect(onUse).toHaveBeenCalledWith(text, 2, expect.anything())
  })

  it('disables Use selected over the limit, with the limit message', async () => {
    const source: PickedSource = { name: 'long.md', kind: 'md', sections: [big(12_000, 'One'), big(9_000, 'Two')], characters: 21_000 }
    render(<SourceSections source={source} limit={20_000} onUse={vi.fn()} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('checkbox', { name: /^One/ }))
    expect((screen.getByRole('button', { name: 'Use selected' }) as HTMLButtonElement).disabled).toBe(false)
    await user.click(screen.getByRole('checkbox', { name: /^Two/ }))
    expect((screen.getByRole('button', { name: 'Use selected' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Too much for one run: 21,002 of 20,000 characters. Untick some sections.')).toBeTruthy()
  })
})

/** NotesDrafts as Write cards' From notes shows it, with From file… served by `stubs`. */
const mount = (stubs: ApiStubs) => {
  const api = stubApi({ 'sources:formats': () => FORMATS, 'sources:cancel': () => undefined, ...stubs })
  render(
    <StrictMode>
      <NotesDrafts deckId="d1" onSaved={() => undefined} />
    </StrictMode>
  )
  return { api, user: userEvent.setup() }
}
const notesBox = () => screen.getByLabelText('Notes') as HTMLTextAreaElement
const fromFile = () => screen.getByRole('button', { name: /^(From file…|Reading…)$/ })
const status = () => screen.getByRole('status')

describe('NotesDrafts From file…', () => {
  it('states the accepted types and limits next to From file…, from what main can read', async () => {
    mount({})
    expect(await screen.findByText('Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text.')).toBeTruthy()
    expect(fromFile().getAttribute('aria-describedby')).toBe('from-file-limits')
  })

  it('names PDF once main reads it', async () => {
    mount({ 'sources:formats': () => ({ ...FORMATS, extensions: [...FORMATS.extensions, '.pdf'] }) })
    expect(await screen.findByText('PDF, Word, slides, text or Markdown, up to 20 MB and 20,000 characters of text.')).toBeTruthy()
  })

  it('picks a three-section file, uses two sections and enables Generate, by keyboard', async () => {
    const { api, user } = mount({ 'sources:open': () => NOTES_MD })
    await user.click(notesBox())
    await user.paste('Typed notes')
    await user.tab()
    expect(document.activeElement).toBe(fromFile())
    await user.keyboard('{Enter}')
    const first = await screen.findByRole('checkbox', { name: /^Cells/ })
    expect(document.activeElement).toBe(first)
    expect(status().textContent).toBe('notes.md: 3 sections, 87 characters. Tick the sections to use.')
    // Picking alone leaves the notes as they were.
    expect(notesBox().value).toBe('Typed notes')
    expect(api.callsTo('sources:open')).toEqual([[]])

    await user.keyboard(' ')
    await user.tab()
    await user.keyboard(' ')
    await user.tab()
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Use selected' }))
    await user.keyboard('{Enter}')
    expect(notesBox().value).toBe('# Cells\nCells are the unit of life.\n\n# Energy\nMitochondria make ATP.')
    expect(document.activeElement).toBe(notesBox())
    expect(screen.queryByRole('group', { name: 'Sections of notes.md' })).toBeNull()
    expect(status().textContent).toBe('Notes replaced by 2 sections. Undo restores what you typed.')
    expect(status().textContent).not.toContain('notes.md')
    expect((screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('Tab reaches Select all, each section and Use selected, then the draft type bar', async () => {
    const { user } = mount({ 'sources:open': () => NOTES_MD })
    await user.click(fromFile())
    await user.click(await screen.findByRole('checkbox', { name: /^Genes/ }))
    fromFile().focus()
    const order: string[] = []
    for (let i = 0; i < 6; i++) {
      await user.tab()
      const el = document.activeElement as HTMLElement
      order.push(el.closest('label')?.textContent?.trim().split(' (')[0] ?? el.textContent?.trim() ?? '')
    }
    expect(order).toEqual(['Select all', 'Cells', 'Energy', 'Genes', 'Use selected', 'Free text'])
  })

  it('shows a refusal inline, leaves the notes unchanged and returns focus to From file…', async () => {
    const { user } = mount({
      'sources:open': () => ipcError('This file is too large to read: it is 21 MB and the limit is 20 MB per file.', 'too_large')
    })
    await user.click(notesBox())
    await user.paste('Typed notes')
    await user.click(fromFile())
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('This file is too large to read: it is 21 MB and the limit is 20 MB per file.')
    expect(notesBox().value).toBe('Typed notes')
    expect(document.activeElement).toBe(fromFile())
    expect(screen.queryByRole('group')).toBeNull()
  })

  it('names the character limit for a file with too much text', async () => {
    const { user } = mount({
      'sources:open': () => ipcError('This file has too much text: the limit is 20,000 characters per file. Split it into smaller files.', 'too_long')
    })
    await user.click(fromFile())
    expect((await screen.findByRole('alert')).textContent).toMatch(/20,000 characters/)
    expect(notesBox().value).toBe('')
  })

  it('a cancelled dialog changes nothing and keeps focus on From file…', async () => {
    const { user } = mount({ 'sources:open': () => null })
    await user.click(fromFile())
    await vi.waitFor(() => expect(status().textContent).toBe('No file chosen.'))
    expect(document.activeElement).toBe(fromFile())
    expect(screen.queryByRole('group')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('Cancel stops the read, ignores its late answer and puts focus on From file…', async () => {
    let answer: (s: PickedSource) => void = () => undefined
    const { api, user } = mount({ 'sources:open': () => new Promise<PickedSource>((r) => (answer = r)) })
    await user.click(fromFile())
    expect(fromFile().textContent).toBe('Reading…')
    expect(fromFile().getAttribute('aria-busy')).toBe('true')
    // From file… does nothing while a read runs.
    await user.click(fromFile())
    expect(api.callsTo('sources:open')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.callsTo('sources:cancel')).toEqual([[]])
    expect(document.activeElement).toBe(fromFile())
    expect(fromFile().textContent).toBe('From file…')
    expect(status().textContent).toBe('Reading cancelled.')
    await act(async () => answer(NOTES_MD))
    expect(screen.queryByRole('group')).toBeNull()
    expect(notesBox().value).toBe('')
  })

  it('leaves focus alone when the user has moved on before the read finishes', async () => {
    let answer: (s: PickedSource) => void = () => undefined
    const { user } = mount({ 'sources:open': () => new Promise<PickedSource>((r) => (answer = r)) })
    await user.click(fromFile())
    await user.click(notesBox())
    await act(async () => answer(NOTES_MD))
    expect(screen.getByRole('group', { name: 'Sections of notes.md' })).toBeTruthy()
    expect(document.activeElement).toBe(notesBox())
  })

  it('keeps drafts made from a file with nothing naming the file', async () => {
    const { api, user } = mount({
      'sources:open': () => NOTES_MD,
      'notes:generateCards': () => ({ drafts: [{ kind: 'free', question: 'What makes ATP?', answer: 'Mitochondria' }], capped: false }),
      'cards:create': () => ({})
    })
    await user.click(fromFile())
    await user.click(await screen.findByRole('checkbox', { name: 'Select all' }))
    await user.click(screen.getByRole('button', { name: 'Use selected' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    expect(api.callsTo('notes:generateCards')).toEqual([[{ notes: NOTES_MD.sections.map((x) => x.text).join('\n\n'), kind: 'free' }]])
    await user.click(await screen.findByRole('button', { name: 'Keep draft 1' }))
    expect(api.callsTo('cards:create')).toEqual([['d1', 'What makes ATP?', 'Mitochondria']])
  })

  /** Picks NOTES_MD and uses its first two sections. */
  const takeTwo = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(fromFile())
    await user.click(await screen.findByRole('checkbox', { name: /^Cells/ }))
    await user.click(screen.getByRole('checkbox', { name: /^Energy/ }))
    await user.click(screen.getByRole('button', { name: 'Use selected' }))
  }
  const undoReplace = () => screen.queryByRole('button', { name: 'Undo replacing notes' })
  const TWO = '# Cells\nCells are the unit of life.\n\n# Energy\nMitochondria make ATP.'

  it('Undo after Use selected restores the typed notes exactly, by keyboard, with focus back in Notes', async () => {
    const { user } = mount({ 'sources:open': () => NOTES_MD })
    await user.click(notesBox())
    await user.paste('My own notes\n  with spacing  ')
    await takeTwo(user)
    expect(notesBox().value).toBe(TWO)
    expect(document.activeElement).toBe(notesBox())
    // Undo is the next Tab stop after Notes.
    await user.tab()
    expect(document.activeElement).toBe(undoReplace())
    await user.keyboard('{Enter}')
    expect(notesBox().value).toBe('My own notes\n  with spacing  ')
    expect(document.activeElement).toBe(notesBox())
    expect(undoReplace()).toBeNull()
    expect(status().textContent).toBe('Your notes are back.')
  })

  it('offers no Undo when Notes was empty', async () => {
    const { user } = mount({ 'sources:open': () => NOTES_MD })
    await takeTwo(user)
    expect(notesBox().value).toBe(TWO)
    expect(undoReplace()).toBeNull()
    expect(status().textContent).toBe('Notes filled from 2 sections.')
  })

  it('Undo goes once Notes is edited, Generate runs or another file is picked', async () => {
    const { user } = mount({ 'sources:open': () => NOTES_MD, 'notes:generateCards': () => ({ drafts: [{ kind: 'free', question: 'Q?', answer: 'A' }], capped: false }) })
    const typed = async () => {
      await user.clear(notesBox())
      await user.type(notesBox(), 'Typed')
      await takeTwo(user)
      expect(undoReplace()).toBeTruthy()
    }
    await typed()
    await user.type(notesBox(), '!')
    expect(undoReplace()).toBeNull()
    await typed()
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await screen.findByText('1 draft')
    expect(undoReplace()).toBeNull()
    await typed()
    await user.click(fromFile())
    await screen.findByRole('checkbox', { name: /^Cells/ })
    expect(undoReplace()).toBeNull()
  })

  it('Use selected keeps the drafts’ own Undo after Discard all', async () => {
    const { user } = mount({ 'sources:open': () => NOTES_MD, 'notes:generateCards': () => ({ drafts: [{ kind: 'free', question: 'Q?', answer: 'A' }], capped: false }) })
    await user.click(notesBox())
    await user.paste('Typed')
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    await user.click(await screen.findByRole('button', { name: 'Discard all' }))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy()
    await takeTwo(user)
    expect(undoReplace()).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(screen.getByText('1 draft')).toBeTruthy()
  })

  it('drops the earlier file’s sections when a new pick starts, after a cancelled dialog and after Cancel', async () => {
    let answer: (s: PickedSource | null) => void = () => undefined
    let next: 'file' | 'none' | 'hold' = 'file'
    const { user } = mount({
      'sources:open': () => (next === 'file' ? NOTES_MD : next === 'none' ? null : new Promise<PickedSource | null>((r) => (answer = r)))
    })
    await user.click(fromFile())
    await screen.findByRole('group', { name: 'Sections of notes.md' })
    next = 'none'
    await user.click(fromFile())
    await vi.waitFor(() => expect(status().textContent).toBe('No file chosen.'))
    expect(screen.queryByRole('group')).toBeNull()
    next = 'file'
    await user.click(fromFile())
    await screen.findByRole('group', { name: 'Sections of notes.md' })
    next = 'hold'
    await user.click(fromFile())
    expect(screen.queryByRole('group')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await act(async () => answer(NOTES_MD))
    expect(screen.queryByRole('group')).toBeNull()
  })
})
