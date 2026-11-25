import { describe, expect, it } from 'vitest'
import type { Card } from '@shared/types'
import { APPEAL_SYSTEM_BASE } from './appeal'
import { MCQ_OPTIONS_PROMPT_VERSION, MCQ_OPTIONS_SYSTEM, mcqOptionsRepairMessage, mcqOptionsUserMessage } from './mcqOptions'
import { repairContext } from './repair'

// The chats render only inline emphasis, so both agents are told to write plain prose.
describe('agent formatting instructions', () => {
  it('appeal agent: plain sentences, bold only for quotes', () => {
    expect(APPEAL_SYSTEM_BASE).toContain('Write plain sentences: no headings, lists or tables.')
    expect(APPEAL_SYSTEM_BASE).toContain("Use **bold** only to quote the answer key or the learner's answer.")
  })

  it('repair assistant: plain sentences, bold only for quotes and check names', () => {
    const card = { question: 'Q?', answer: 'A.', status: 'needs_attention', status_reason: null } as unknown as Card
    const prompt = repairContext({ card, checkSet: undefined, ownBank: [] })
    expect(prompt).toContain('Plain sentences: no headings or tables.')
    expect(prompt).toContain("Use **bold** only to quote the card's text or name a check.")
  })
})

describe('multiple-choice option prompt', () => {
  it('has a version and describes the answer, wrong options and decline formats', () => {
    expect(MCQ_OPTIONS_PROMPT_VERSION).toMatch(/^mcq-\d{4}-\d{2}-\d{2}\.\d+$/)
    expect(MCQ_OPTIONS_SYSTEM).toContain('{ "answer": "...", "wrong": ["...", "..."] }')
    expect(MCQ_OPTIONS_SYSTEM).toContain('{ "unclear": "..." }')
  })

  it('asks for the answer only when the user gave none', () => {
    const withAnswer = mcqOptionsUserMessage({ question: 'Which planet is largest?', answer: 'Jupiter', wrong: ['Mars'], wrongCount: 2 })
    expect(withAnswer).toContain('<correct_answer>\nJupiter\n</correct_answer>')
    expect(withAnswer).toContain('<existing_wrong_options>\n- Mars\n</existing_wrong_options>')
    expect(withAnswer).toContain('Write 2 new wrong options.')
    const questionOnly = mcqOptionsUserMessage({ question: 'Which planet is largest?', answer: null, wrong: [], wrongCount: 1 })
    expect(questionOnly).not.toContain('<correct_answer>')
    expect(questionOnly).not.toContain('<existing_wrong_options>')
    expect(questionOnly).toContain('Write the correct answer and 1 new wrong option.')
  })

  it('repair message lists the errors', () => {
    expect(mcqOptionsRepairMessage(['a', 'b'])).toContain('- a\n- b')
  })
})
