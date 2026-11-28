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
    skipped: { invalid: 0, duplicate: 0, cloze: 0 },
    skippedCards: { reverse: 0 },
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

describe('ImportPanel cloze rows and reverse cards main skips', () => {
  const skippedPlan = (opts: ImportOptions): ImportPlan => ({
    ...planFor(opts),
    skipped: { invalid: 1, duplicate: 2, cloze: 3 },
    skippedCards: { reverse: 1 },
    invalidLines: [9]
  })

  it('lists the skipped cloze rows and reverse cards as not supported, naming no other app', async () => {
    await openWithFile(skippedPlan, /1 card/)
    const summary = screen.getByText('1 card').closest('p')!.textContent
    expect(summary).toBe(
      '1 card to import · Skipped: 2 duplicates · 1 invalid · 3 cloze rows: cloze cards aren’t supported · 1 reverse card skipped: reverse cards aren’t supported'
    )
    expect(document.body.textContent).not.toMatch(/anki/i)
  })

  it('lists no cloze or reverse skips when there are none', async () => {
    await openWithFile()
    expect(screen.queryByText(/cloze|reverse/i)).toBeNull()
  })
})
