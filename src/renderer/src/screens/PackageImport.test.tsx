import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PackageImportOptions, PackageImportPlan, PackageImportResult } from '@shared/types'
import { ipcError, stubApi, type ApiStubs } from '../testing/api'
import { ImportPanel } from './ImportPanel'
import { packageSummary, remap } from './PackageImport'

const HASH = 'ab'.repeat(32)
const NOTE_TYPE = 1700000000001

/** The plan main would give for the e2e-like package; a swapped mapping swaps the samples' fields. */
function planFor(opts: PackageImportOptions = {}): PackageImportPlan {
  const swapped = opts.mappings?.[String(NOTE_TYPE)]?.question === 1
  const atp = {
    q: 'Which molecule stores energy?',
    a: `ATP: $\\Delta G = -30.5$ kJ/mol ![](media:${HASH})`
  }
  const dna = { q: 'What carries genes?', a: 'DNA' }
  const sample = [atp, dna].map((s, i) => ({
    noteTypeName: 'Basic',
    question: swapped ? s.a : s.q,
    answer: swapped ? s.q : s.a,
    deckName: 'Bio::Cells',
    tags: i === 0 ? ['ch4'] : [],
    suspended: false
  }))
  const reverse = {
    reason: 'reverse' as const,
    count: 1,
    unit: 'cards' as const,
    message: 'Reverse cards aren’t supported: only each note’s front-to-back card is imported.'
  }
  const cloze = {
    reason: 'cloze' as const,
    count: 1,
    unit: 'notes' as const,
    message: 'Cloze notes aren’t supported, so they aren’t imported.'
  }
  return {
    noteTypes: [
      {
        id: NOTE_TYPE,
        name: 'Basic',
        cloze: false,
        fieldNames: ['Front', 'Back'],
        mapping: swapped ? { question: 1, answer: 0 } : { question: 0, answer: 1 },
        notes: 2,
        plannedNotes: 2,
        skipped: [reverse],
        sample: sample[0]
      },
      {
        id: 5,
        name: 'Cloze',
        cloze: true,
        fieldNames: ['Text', 'Extra'],
        mapping: { question: 0, answer: 1 },
        notes: 1,
        plannedNotes: 0,
        skipped: [cloze],
        sample: null
      }
    ],
    toImport: 2,
    suspended: 0,
    history: { cards: 1, reviews: 3 },
    skipped: {
      cloze: 1,
      reverseOnly: 0,
      invalid: 0,
      duplicate: 0,
      missingNoteType: 0,
      noCards: 0
    },
    skippedCards: { reverse: 1, extraTemplates: 0 },
    skipReasons: [cloze, reverse],
    newDecks: ['Bio', 'Bio::Cells'],
    needsFallback: false,
    tags: { distinct: 1, dropped: 0 },
    media: {
      images: 1,
      tooLarge: 0,
      unsupported: 0,
      damaged: 0,
      missing: 0,
      sounds: 0,
      formattingDropped: 0
    },
    sample
  }
}

const RESULT: PackageImportResult = {
  imported: 2,
  deckIds: ['d1'],
  duplicates: 0,
  suspended: 0,
  reviews: 3,
  reviewsDropped: 0,
  images: 1
}

function setup(stubs: ApiStubs = {}) {
  const api = stubApi({
    'packageImport:open': () => ({
      fileName: 'e2e-deck.apkg',
      plan: planFor()
    }),
    'packageImport:preview': (opts) => planFor(opts),
    'packageImport:commit': () => RESULT,
    'packageImport:cancel': () => undefined,
    'packageImport:image': () => 'data:image/png;base64,AAAA',
    'decks:list': () => [],
    'decks:stats': () => ({}),
    ...stubs
  })
  const user = userEvent.setup()
  const onImported = vi.fn()
  const onClose = vi.fn()
  const view = render(<ImportPanel cardsVersion={0} onClose={onClose} onImported={onImported} />)
  return { api, user, onImported, onClose, view }
}

const chooser = () => screen.getByRole('button', { name: 'Choose deck package…' })

async function openPackage(stubs: ApiStubs = {}) {
  const s = setup(stubs)
  chooser().focus()
  await s.user.keyboard('{Enter}')
  await screen.findByRole('heading', {
    name: 'Deck package: e2e-deck.apkg'
  })
  return s
}

describe('PackageImport', () => {
  it('keeps the delimited file field first, with the package choice after it', () => {
    setup()
    const file = screen.getByRole('button', { name: 'Choose CSV or text file…' })
    expect(document.activeElement).toBe(file)
    expect(file.compareDocumentPosition(chooser()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('opens a package from the keyboard and shows counts, mappings, skips and samples with maths and images', async () => {
    const { api } = await openPackage()
    expect(api.callsTo('packageImport:open')).toEqual([[]])
    const heading = screen.getByRole('heading', {
      name: 'Deck package: e2e-deck.apkg'
    })
    expect(document.activeElement).toBe(heading)
    expect(screen.getByRole('status').textContent).toBe('Preview ready: 2 cards to import from e2e-deck.apkg.')
    expect(document.querySelector('.package-counts')!.textContent).toBe('2 cards to import · 2 new decks · 1 tag · 1 image · 3 history entries on 1 card')
    expect((screen.getByLabelText('Question') as HTMLSelectElement).value).toBe('0')
    expect((screen.getByLabelText('Answer') as HTMLSelectElement).value).toBe('1')
    expect(screen.getByText(/Reverse cards aren’t supported/)).toBeTruthy()
    expect(screen.getAllByText(/Cloze notes aren’t supported/).length).toBeGreaterThan(0)
    expect((screen.getByLabelText('Bring review history') as HTMLInputElement).checked).toBe(true)
    expect(document.querySelector('.package-samples .katex')).toBeTruthy()
    await waitFor(() => expect(document.querySelector('.package-samples img.media-image')?.getAttribute('src')).toBe('data:image/png;base64,AAAA'))
    expect(api.callsTo('packageImport:image')).toEqual([[HASH]])
    expect(document.body.textContent).not.toMatch(/anki/i)
  })

  it('draws a placeholder for a sample image the package cannot give back', async () => {
    await openPackage({ 'packageImport:image': () => null })
    expect(
      await screen.findByRole('img', {
        name: 'Image not shown in the preview'
      })
    ).toBeTruthy()
  })

  it('re-plans when a question field changes, keeping focus there and updating the samples', async () => {
    const { api } = await openPackage()
    const question = screen.getByLabelText('Question')
    question.focus()
    fireEvent.change(question, { target: { value: '1' } })
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Preview updated: 2 cards to import.'))
    expect(api.callsTo('packageImport:preview').at(-1)).toEqual([{ mappings: { [NOTE_TYPE]: { question: 1, answer: 0 } } }])
    expect(document.activeElement).toBe(question)
    // Choosing the answer's field for the question swaps the two.
    expect((screen.getByLabelText('Answer') as HTMLSelectElement).value).toBe('0')
    // The first sample now asks the Back field and answers with the Front field.
    expect(document.querySelector('.package-samples tbody tr td:nth-child(2)')!.textContent).toBe('Which molecule stores energy?')
  })

  it('plans only the latest of quick field changes', async () => {
    const { api } = await openPackage()
    const question = screen.getByLabelText('Question')
    fireEvent.change(question, { target: { value: '1' } })
    fireEvent.change(question, { target: { value: '0' } })
    fireEvent.change(question, { target: { value: '1' } })
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Preview updated: 2 cards to import.'))
    expect(api.callsTo('packageImport:preview')).toEqual([[{ mappings: { [NOTE_TYPE]: { question: 1, answer: 0 } } }]])
  })

  it('shows the package closed as soon as a sample image read closes it (a time limit)', async () => {
    const { user } = setup({ 'packageImport:image': () => ipcError('This deck package (.apkg) takes too long to prepare for import.', 'cancelled') })
    chooser().focus()
    await user.keyboard('{Enter}')
    expect((await screen.findByRole('alert')).textContent).toMatch(/takes too long/)
    await waitFor(() => expect(document.activeElement).toBe(chooser()))
    expect(screen.queryByRole('button', { name: 'Import as self-marked' })).toBeNull()
  })

  it('shows the package closed when a sample image read closes it during a re-plan, ignoring the re-plan', async () => {
    let failImage: () => void = () => undefined
    let answerPreview: () => void = () => undefined
    const { api } = await openPackage({
      'packageImport:image': () => new Promise((r) => (failImage = () => r(ipcError('This deck package (.apkg) takes too long to prepare for import.', 'cancelled')))),
      'packageImport:preview': (opts) => new Promise((r) => (answerPreview = () => r(planFor(opts))))
    })
    fireEvent.change(screen.getByLabelText('Question'), { target: { value: '1' } })
    await waitFor(() => expect(api.callsTo('packageImport:preview')).toHaveLength(1))
    await act(async () => failImage())
    expect((await screen.findByRole('alert')).textContent).toMatch(/takes too long/)
    await waitFor(() => expect(document.activeElement).toBe(chooser()))
    await act(async () => answerPreview())
    expect(screen.getByRole('alert').textContent).toMatch(/takes too long/)
    expect(screen.queryByRole('button', { name: 'Import as self-marked' })).toBeNull()
  })

  it('shows the package closed when an image read closed it while the file dialog showed and the dialog is cancelled', async () => {
    let failImage: () => void = () => undefined
    let dialog: (v: unknown) => void = () => undefined
    let opens = 0
    const { user } = await openPackage({
      'packageImport:image': () => new Promise((r) => (failImage = () => r(ipcError('This deck package (.apkg) takes too long to prepare for import.', 'cancelled')))),
      'packageImport:open': () => (++opens === 1 ? { fileName: 'e2e-deck.apkg', plan: planFor() } : new Promise((r) => (dialog = r)))
    })
    chooser().focus()
    await user.keyboard('{Enter}')
    await act(async () => failImage())
    await act(async () => dialog(null))
    expect((await screen.findByRole('alert')).textContent).toMatch(/takes too long/)
    await waitFor(() => expect(document.activeElement).toBe(chooser()))
  })

  it('says so when an open is refused because an import is still being committed', async () => {
    const { user } = setup({
      'packageImport:open': () => ipcError('A deck package (.apkg) import is still being committed. Wait for it to finish, then choose a package again.', 'busy')
    })
    chooser().focus()
    await user.keyboard('{Enter}')
    expect((await screen.findByRole('alert')).textContent).toMatch(/still being committed/)
    await waitFor(() => expect(document.activeElement).toBe(chooser()))
  })

  it('imports without history when unchecked and with it when checked, reporting both counts', async () => {
    const off = await openPackage({
      'packageImport:commit': () => ({ ...RESULT, reviews: 0 })
    })
    await off.user.click(screen.getByLabelText('Bring review history'))
    await off.user.click(screen.getByRole('button', { name: 'Import as self-marked' }))
    await waitFor(() => expect(off.onImported).toHaveBeenCalled())
    expect(off.api.callsTo('packageImport:commit')).toEqual([[{}, { history: false, mode: 'manual', cancelToken: expect.any(String) }]])
    expect(off.onImported.mock.calls[0][2]).toEqual(['started new, without review history', '1 image'])
    off.view.unmount()

    const on = await openPackage()
    await on.user.click(screen.getByRole('button', { name: 'Import & generate checks' }))
    await waitFor(() => expect(on.onImported).toHaveBeenCalled())
    expect(on.api.callsTo('packageImport:commit')).toEqual([[{}, { history: true, mode: 'generate', cancelToken: expect.any(String) }]])
    expect(on.onImported.mock.calls[0][0]).toMatchObject({
      imported: 2,
      reviews: 3
    })
    expect(on.onImported.mock.calls[0][2]).toEqual(['3 review history entries kept', '1 image'])
  })

  it('ignores Close, Esc and file picks while an import commits, then reports its summary', async () => {
    let finish: (v: unknown) => void = () => undefined
    const { api, user, onClose, onImported } = await openPackage({ 'packageImport:commit': () => new Promise((r) => (finish = r)) })
    const importButton = screen.getByRole('button', { name: 'Import as self-marked' })
    importButton.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status').textContent).toBe('Importing…')
    // The pressed button stays focused (reported disabled, not disabled).
    expect(document.activeElement).toBe(importButton)
    expect(importButton.getAttribute('aria-disabled')).toBe('true')
    await user.keyboard('{Enter}')
    expect(api.callsTo('packageImport:commit')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await user.keyboard('{Escape}')
    expect(onClose).not.toHaveBeenCalled()
    const file = Object.assign(new File(['a,b'], 'x.csv', { type: 'text/csv' }), { text: async () => 'a,b' })
    await user.upload(screen.getByLabelText('File to import'), file)
    expect(api.callsTo('cards:importPreview')).toEqual([])
    expect(api.callsTo('packageImport:cancel')).toEqual([])
    await act(async () => finish(RESULT))
    expect(onImported).toHaveBeenCalledWith(RESULT, 'manual', ['3 review history entries kept', '1 image'])
  })

  it('reports a commit that finishes after the panel unmounted, without cancelling it', async () => {
    let finish: (v: unknown) => void = () => undefined
    const { api, user, onImported, view } = await openPackage({ 'packageImport:commit': () => new Promise((r) => (finish = r)) })
    await user.click(screen.getByRole('button', { name: 'Import as self-marked' }))
    view.unmount()
    expect(api.callsTo('packageImport:cancel')).toEqual([])
    await act(async () => finish(RESULT))
    expect(onImported).toHaveBeenCalledWith(RESULT, 'manual', ['3 review history entries kept', '1 image'])
  })

  it('keeps focus on the Import button after a failed commit, with the error shown', async () => {
    const { user } = await openPackage({ 'packageImport:commit': () => ipcError('This deck or a scheduling setting changed. Try again.') })
    const importButton = screen.getByRole('button', { name: 'Import as self-marked' })
    importButton.focus()
    await user.keyboard('{Enter}')
    expect((await screen.findByRole('alert')).textContent).toMatch(/Try again/)
    expect(document.activeElement).toBe(importButton)
    expect(importButton.getAttribute('aria-disabled')).toBeNull()
    expect(screen.getByRole('status').textContent).toMatch(/^Import failed/)
  })

  it('swaps the fields when a role is given the field the other one uses', () => {
    expect(remap({ question: 0, answer: 1 }, 'question', 1)).toEqual({
      question: 1,
      answer: 0
    })
    expect(remap({ question: 0, answer: 1 }, 'answer', 2)).toEqual({
      question: 0,
      answer: 2
    })
    expect(remap({ question: 2, answer: 1 }, 'answer', 2)).toEqual({
      question: 1,
      answer: 2
    })
  })

  it('says how many history entries the cap left out', () => {
    expect(
      packageSummary(
        {
          ...RESULT,
          reviews: 250_000,
          reviewsDropped: 1200,
          duplicates: 1,
          suspended: 2
        },
        true
      )
    ).toEqual([
      '250,000 review history entries kept',
      '1,200 oldest history entries left out: at most 250,000 are kept per import',
      '1 image',
      '1 duplicate skipped',
      '2 suspended'
    ])
  })

  it('shows a package over a limit inline, with focus back on the choice and nothing imported', async () => {
    const { api, user } = setup({
      'packageImport:open': () => ipcError('This deck package (.apkg) is too large to import: it is over 500 MB.', 'too_large')
    })
    chooser().focus()
    await user.keyboard('{Enter}')
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/too large to import/)
    expect(document.activeElement).toBe(chooser())
    expect(api.callsTo('packageImport:commit')).toEqual([])
    expect(screen.queryByRole('button', { name: 'Import as self-marked' })).toBeNull()
  })

  it('leaves the panel as it was when the dialog is cancelled', async () => {
    const { user } = setup({ 'packageImport:open': () => null })
    chooser().focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(''))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(document.activeElement).toBe(chooser())
  })

  it('cancels while opening: closes the package, says so, ignores the late reply and focuses the choice', async () => {
    let finish: (v: unknown) => void = () => undefined
    const { api, user } = setup({
      'packageImport:open': () => new Promise((r) => (finish = r))
    })
    chooser().focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('status').textContent).toBe('Opening the deck package…')
    expect(chooser().getAttribute('aria-disabled')).toBe('true')
    // A second activation while opening is ignored.
    await user.keyboard('{Enter}')
    expect(api.callsTo('packageImport:open')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(api.callsTo('packageImport:cancel')).toHaveLength(1)
    expect(screen.getByRole('alert').textContent).toMatch(/Import cancelled: the deck package was closed/)
    await waitFor(() => expect(document.activeElement).toBe(chooser()))
    await act(async () => finish({ fileName: 'late.apkg', plan: planFor() }))
    expect(screen.queryByRole('heading', { name: /late\.apkg/ })).toBeNull()
    expect(chooser().getAttribute('aria-disabled')).toBeNull()
  })

  it('closes the package when a re-plan fails (a time limit), offering to choose again', async () => {
    await openPackage({
      'packageImport:preview': () => ipcError('This deck package (.apkg) takes too long to prepare for import.', 'unsupported')
    })
    fireEvent.change(screen.getByLabelText('Question'), {
      target: { value: '1' }
    })
    expect((await screen.findByRole('alert')).textContent).toMatch(/takes too long.*choose another deck package/)
    await waitFor(() => expect(document.activeElement).toBe(chooser()))
  })

  it('closes the package when the panel closes', async () => {
    const { api, view } = await openPackage()
    view.unmount()
    expect(api.callsTo('packageImport:cancel')).toHaveLength(1)
  })

  it('reaches every control with Tab', async () => {
    const { user } = await openPackage()
    const seen: Element[] = []
    for (let i = 0; i < 20; i++) {
      await user.tab()
      if (seen.includes(document.activeElement!)) break
      seen.push(document.activeElement!)
    }
    for (const el of [
      screen.getByLabelText('Question'),
      screen.getByLabelText('Answer'),
      screen.getByLabelText('Bring review history'),
      screen.getByRole('button', { name: 'Import as self-marked' }),
      screen.getByRole('button', { name: 'Import & generate checks' })
    ])
      expect(seen).toContain(el)
  })
})
