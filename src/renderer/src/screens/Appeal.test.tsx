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

const mount = (card: Partial<Card>) => {
  stubApi({
    'appeals:get': () => appeal,
    'appeals:context': () => ({
      mark: { source: 'study', learner_answer: 'Energy', verdict: 'wrong', subtype: null, reason: 'x', results: {} },
      card: mcqCard({ kind: 'free', mcq: null, question: 'ATP?', answer: 'Energy currency', ...card }),
      old: null
    })
  })
  render(<AppealScreen appealId="a" onClose={vi.fn()} />)
}

const LINE = /its answer becomes the new question too/

describe('AppealScreen ambiguous-question proposal', () => {
  it('says nothing about a reverse card, even for a card still in a reverse note', async () => {
    mount({ note: { id: 'n', kind: 'reverse', ord: 0 } })
    await screen.findByText('Energy currency')
    expect(screen.getByText('What is ATP?')).toBeTruthy()
    expect(screen.queryByText(LINE)).toBeNull()
    expect(screen.queryByText(/reverse card/i)).toBeNull()
  })

  it('says nothing more for a standalone card', async () => {
    mount({})
    // The card (from the appeal's context) is shown, so the line would be too.
    await screen.findByText('Energy currency')
    expect(screen.getByText('What is ATP?')).toBeTruthy()
    expect(screen.queryByText(LINE)).toBeNull()
  })
})
