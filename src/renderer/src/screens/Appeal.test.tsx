import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AppealRow, Card } from '@shared/types'
import { stubApi } from '../testing/api'
import { mcqCard } from '../testing/fixtures'
import { AppealScreen } from './Appeal'

const appeal: AppealRow = {
  id: 'a',
  mark_id: 'm',
  exam_id: null,
  exam_position: null,
  transcript: [],
  proposal: { fix_type: 'ambiguous_question', final_verdict: 'wrong', explanation: 'The question was unclear.', new_question: 'What is ATP?' },
  fix_type: null,
  final_verdict: null,
  old_check_set_id: null,
  new_check_set_id: null,
  created_at: '2026-11-26T10:00:00.000Z',
  closed_at: null
}

const mount = (card: Partial<Card>, shown: { text: string; kind: 'reworded' | 'unknown' } | null = null) => {
  stubApi({
    'appeals:get': () => appeal,
    'appeals:context': () => ({
      mark: { source: 'study', learner_answer: 'Energy', verdict: 'wrong', subtype: null, reason: 'x', results: {} },
      card: mcqCard({ kind: 'free', mcq: null, question: 'ATP?', answer: 'Energy currency', ...card }),
      old: null,
      shown
    })
  })
  render(<AppealScreen appealId="a" onClose={vi.fn()} />)
}

const LINE = /its answer becomes the new question too/

describe('AppealScreen ambiguous-question proposal', () => {
  it('says nothing about a reverse card', async () => {
    mount({})
    // The card (from the appeal's context) is shown, so the line would be too.
    await screen.findByText('Energy currency')
    expect(screen.getByText('What is ATP?')).toBeTruthy()
    expect(screen.queryByText(LINE)).toBeNull()
    expect(screen.queryByText(/reverse card/i)).toBeNull()
  })
})

describe('AppealScreen question shown', () => {
  it('shows only the card question when the answer was given to it', async () => {
    mount({})
    await screen.findByText('Energy currency')
    expect(screen.getByText('ATP?')).toBeTruthy()
    expect(screen.queryByText(/Question you were shown/)).toBeNull()
  })

  it('shows a reworded question as shown, labelled, then the card question', async () => {
    mount({}, { text: 'What does the cell spend for energy?', kind: 'reworded' })
    expect(await screen.findByText('Question you were shown (a reworded question)')).toBeTruthy()
    expect(screen.getByText('What does the cell spend for energy?')).toBeTruthy()
    expect(screen.getByText("Your card's question")).toBeTruthy()
    expect(screen.getByText('ATP?')).toBeTruthy()
  })

  it('labels a question matching no reworded question neutrally', async () => {
    mount({}, { text: 'What is ATP for?', kind: 'unknown' })
    expect(await screen.findByText("Question you were shown (a rewording or an earlier wording of your card's question)")).toBeTruthy()
  })
})
