import { mcqUnclearMessage, MCQ_UNCLEAR_CODE } from '@shared/mcq'
import type { AppConfig, Card, Deck, QuestionReworkTurn } from '@shared/types'
import { ipcError } from './api'

/** A top-level, active deck for screens that load the deck list. */
export const deck = (over: Partial<Deck> = {}): Deck => ({
  id: 'deck-1',
  name: 'History',
  created_at: '2026-01-01T00:00:00.000Z',
  parent_id: null,
  state: 'active',
  effective_state: 'active',
  new_per_day: null,
  reviews_per_day: null,
  desired_retention: null,
  exam_date: null,
  ...over
})

/** A ready multiple-choice card in `deck()`, its correct option first. */
export const mcqCard = (over: Partial<Card> = {}): Card => ({
  id: 'card-1',
  deck_id: 'deck-1',
  question: 'When did it end?',
  answer: '1945',
  status: 'ready',
  status_reason: null,
  manual_marking: false,
  active_check_set_id: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  kind: 'mcq',
  mcq: { options: ['1945', '1918'], correct: 0 },
  fixing: null,
  fixing_since: null,
  suspended: null,
  buried_until: null,
  lapses: 0,
  tags: [],
  use_variants: true,
  variant_error: null,
  ...over
})

/** The generator's unclear-question decline for `mcq:generateOptions`, as the main process sends it. */
export const unclearDecline = (reason = 'It is not clear which war the question means') => ipcError(mcqUnclearMessage(reason), MCQ_UNCLEAR_CODE)

/** A first question rework turn: the assistant's opening message, offering one rewording. */
export const reworkTurn = (newQuestion = 'When did the Second World War end?'): QuestionReworkTurn => ({
  transcript: [{ role: 'assistant', content: 'Which war do you mean?' }],
  options: [{ label: 'Name the war', explanation: 'Says which war is meant.', action: 'rewrite_question', new_question: newQuestion }]
})

/** A finished setup with Jev as the marker and one shared generator agent. */
export const appConfig = (over: Partial<AppConfig> = {}): AppConfig => {
  const agent = { provider: 'openai_compat' as const, baseUrl: 'https://api.openai.com/v1', model: 'gpt-test' }
  return {
    marker: { kind: 'jev', jevModel: 'jev-1.14.0', layaUrl: 'http://localhost:8000', layaModel: 'english' },
    agents: { generator: agent, appeal: agent },
    shareAgentConfig: true,
    generationConcurrency: 2,
    mcqDefaultOptions: 4,
    setupComplete: true,
    limits: { newPerDay: 30, reviewsPerDay: 300 },
    ...over
  }
}
