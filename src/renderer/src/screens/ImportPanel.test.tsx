import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { ImportOptions, ImportPlan } from '@shared/types'
import { stubApi } from '../testing/api'
import { ImportPanel } from './ImportPanel'

const FILE = 'Deck,Question,Answer,Tags,Notes\nBio,What is ATP?,Energy currency,bio ch-4,see chapter 4\n'

/** The plan main would build for FILE; only the tags column follows the mapping, which is all these tests read. */
function planFor(opts: ImportOptions): ImportPlan {
  const tagsCol = opts.mapping ? (opts.mapping.tags ?? null) : 3
  const tags = tagsCol === 3 ? ['bio', 'ch-4'] : tagsCol === 4 ? ['4', 'chapter', 'see'] : []
  return {
    columns: ['Deck', 'Question', 'Answer', 'Tags', 'Notes'].map((name, index) => ({ index, name, example: '', metadata: false })),
    mapping: { question: 1, answer: 2, deck: 0, ...(tagsCol === null ? {} : { tags: tagsCol }) },
    hasHeader: true,
    anki: false,
    toImport: 1,
    skipped: { invalid: 0, duplicate: 0 },
    clozeNotes: 0,
    clozeCards: 0,
    invalidLines: [],
    newDecks: ['Bio'],
    mediaRemoved: 0,
    shortAnswers: 0,
    sample: [{ line: 2, question: 'What is ATP?', answer: 'Energy currency', deckName: 'Bio', tags }],
    needsFallback: false,
    tags: { distinct: tags.length, dropped: 0 }
  }
}

async function openWithFile(preview: (opts: ImportOptions) => ImportPlan = planFor, waitFor: RegExp = /2 tags/) {
  const api = stubApi({ 'cards:importPreview': (_text, opts) => preview(opts), 'decks:list': () => [], 'decks:stats': () => ({}) })
  const user = userEvent.setup()
  render(<ImportPanel cardsVersion={0} onClose={() => {}} onImported={() => {}} />)
  // jsdom's File has no text(); the panel reads the file with it.
  const file = Object.assign(new File([FILE], 'tags.csv', { type: 'text/csv' }), { text: async () => FILE })
  await user.upload(screen.getByLabelText('File to import'), file)
  await screen.findByText(waitFor)
  return { api, user }
}

/** Every element Tab reaches, from the file field until it leaves the panel or wraps. */
async function tabOrder(user: ReturnType<typeof userEvent.setup>): Promise<Element[]> {
  screen.getByLabelText('File to import').focus()
  const seen: Element[] = [document.activeElement!]
  for (let i = 0; i < 30; i++) {
    await user.tab()
    const el = document.activeElement!
    if (el === document.body || seen.includes(el)) break
    seen.push(el)
  }
  return seen
}

describe('ImportPanel tags column', () => {
  it('guesses the tags column, counts the tags and shows them in the sample', async () => {
    await openWithFile()
    expect((screen.getByLabelText('Tags') as HTMLSelectElement).value).toBe('3')
    expect(screen.getByText(/2 tags/).textContent).toBe('2 tags to import')
    expect(screen.getByRole('columnheader', { name: 'Tags' })).toBeTruthy()
    expect(screen.getByRole('cell', { name: 'bio ch-4' })).toBeTruthy()
  })

  it('is reached with Tab after Options and changed from the keyboard, re-previewing with the Tab order unchanged', async () => {
    const { api, user } = await openWithFile()
    const before = await tabOrder(user)
    const tagsAt = before.indexOf(screen.getByLabelText('Tags'))
    expect(tagsAt).toBeGreaterThan(0)
    expect(before[tagsAt - 1]).toBe(screen.getByLabelText('Options'))

    screen.getByLabelText('File to import').focus()
    while (document.activeElement !== screen.getByLabelText('Tags')) await user.tab()
    // A focused native select changes with the arrow keys and reports a change event; jsdom does not
    // implement that keyboard behaviour, so the change event is fired on the focused select directly.
    fireEvent.change(document.activeElement!, { target: { value: '4' } })
    await waitFor(() => expect(screen.getByText(/3 tags/).textContent).toBe('3 tags to import'))
    expect(api.callsTo('cards:importPreview').at(-1)?.[1].mapping?.tags).toBe(4)
    expect(document.activeElement).toBe(screen.getByLabelText('Tags'))
    expect(await tabOrder(user)).toEqual(before)

    fireEvent.change(screen.getByLabelText('Tags'), { target: { value: '' } })
    await waitFor(() => expect(screen.queryByText(/tags? to import/)).toBeNull())
    expect(api.callsTo('cards:importPreview').at(-1)?.[1].mapping?.tags).toBeNull()
    expect(screen.queryByRole('columnheader', { name: 'Tags' })).toBeNull()
  })
})

describe('ImportPanel cloze rows', () => {
  /** FILE's card plus two cloze notes making three cards; short answers exclude the cloze cards. */
  const clozePlan = (opts: ImportOptions): ImportPlan => {
    const base = planFor(opts)
    return {
      ...base,
      toImport: 4,
      clozeNotes: 2,
      clozeCards: 3,
      sample: [
        ...base.sample,
        { line: 3, question: 'The {{c1::nucleus}} holds {{c2::DNA}}', answer: 'See chapter 2', deckName: 'Bio', tags: ['bio'], clozeCards: 2 }
      ]
    }
  }

  it('counts the cloze notes and their cards apart from the other cards, and marks cloze rows in the sample', async () => {
    await openWithFile(clozePlan, /cloze notes/)
    expect(screen.getByText(/cloze notes making/).closest('p')!.textContent).toBe('1 card and 2 cloze notes making 3 cards to import')
    expect(screen.queryByText(/Skipped/)).toBeNull()
    const cell = screen.getByText('Cloze note, 2 cards').closest('td')!
    expect(cell.textContent).toBe('Cloze note, 2 cards\nSee chapter 2')
  })

  it('shows only the cloze part when every row is a cloze note', async () => {
    await openWithFile((opts) => ({ ...clozePlan(opts), toImport: 3 }), /cloze notes/)
    expect(screen.getByText(/cloze notes making/).closest('p')!.textContent).toBe('2 cloze notes making 3 cards to import')
  })
})
