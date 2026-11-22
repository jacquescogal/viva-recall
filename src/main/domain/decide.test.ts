import { describe, expect, it } from 'vitest'
import { validateCheckSet, type CheckSet } from '@shared/checkSet'
import { band, decide, MissingProbabilityError } from './decide'

const T = { yes: 0.7, no: 0.3 }
const crit = { true: 't', false: 'f' }

function cs(overrides: Partial<CheckSet> = {}): CheckSet {
  return {
    schema_version: 1,
    key_points: [
      { id: 'kp1', instructions: 'kp1?', criteria: crit, grounded: true },
      { id: 'kp2', instructions: 'kp2?', criteria: crit, grounded: true },
      { id: 'kp3', instructions: 'kp3?', criteria: crit, grounded: true }
    ],
    misconceptions: [{ id: 'mc1', instructions: 'mc1?', criteria: crit, why_wrong: 'mc1 is wrong' }],
    off_target: [{ id: 'ot1', instructions: 'ot1?', criteria: crit }],
    rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }, { any_of: ['kp3'] }] },
    test_answers: [
      { answer: 'a', expected: 'correct', category: 'paraphrase' },
      { answer: 'b', expected: 'wrong', category: 'misconception' },
      { answer: 'c', expected: 'wrong', category: 'incomplete' }
    ],
    quality_warnings: [],
    accuracy_warnings: [],
    ...overrides
  }
}

/** All-clean probabilities: attempt yes, marker-talk no, every key point yes, mc/ot no. */
function probs(over: Record<string, number> = {}): Record<string, number> {
  return { is_attempt: 0.95, talks_to_marker: 0.02, kp1: 0.9, kp2: 0.9, kp3: 0.9, mc1: 0.05, ot1: 0.05, ...over }
}

describe('band', () => {
  it('bands a middle probability as unsure', () => {
    expect(band(0.55, T)).toBe('unsure')
    expect(band(0.7, T)).toBe('yes')
    expect(band(0.3, T)).toBe('no')
  })
})

describe('decide truth table', () => {
  it('correct when every group passes', () => {
    expect(decide(cs(), probs(), T).verdict).toBe('correct')
  })

  it('1. talks_to_marker yes → unsure', () => {
    const d = decide(cs(), probs({ talks_to_marker: 0.9 }), T)
    expect(d).toMatchObject({ verdict: 'unsure', subtype: 'marker_instruction' })
  })

  it('1. talks_to_marker unsure → unsure', () => {
    expect(decide(cs(), probs({ talks_to_marker: 0.5 }), T).subtype).toBe('marker_instruction')
  })

  it('2. no attempt → wrong', () => {
    expect(decide(cs(), probs({ is_attempt: 0.1 }), T)).toMatchObject({ verdict: 'wrong', subtype: 'no_attempt' })
  })

  it('3. correct but with a misconception → wrong with why_wrong', () => {
    const d = decide(cs(), probs({ mc1: 0.9 }), T)
    expect(d).toMatchObject({ verdict: 'wrong', subtype: 'misconception', reason: 'mc1 is wrong' })
  })

  it('4. unsure key point → unsure', () => {
    expect(decide(cs(), probs({ kp2: 0.5 }), T)).toMatchObject({ verdict: 'unsure', subtype: 'unsure_checks' })
  })

  it('unsure is_attempt on an off-target answer is wrong either way → wrong/off_target', () => {
    const d = decide(cs(), probs({ is_attempt: 0.44, kp1: 0.1, kp2: 0.1, kp3: 0.1, ot1: 0.9 }), T)
    expect(d).toMatchObject({ verdict: 'wrong', subtype: 'off_target' })
    expect(d.bands.is_attempt).toBe('unsure') // the band is still reported honestly
  })

  it('unsure is_attempt on an otherwise correct answer stays unsure', () => {
    expect(decide(cs(), probs({ is_attempt: 0.5 }), T)).toMatchObject({ verdict: 'unsure', reason: 'marker unsure on is_attempt' })
  })

  it('unsure key point is irrelevant when another required group already failed', () => {
    const d = decide(cs(), probs({ kp2: 0.5, kp3: 0.1 }), T)
    expect(d).toMatchObject({ verdict: 'wrong', subtype: 'incomplete' })
  })

  it('unsure misconception on an otherwise correct answer stays unsure', () => {
    expect(decide(cs(), probs({ mc1: 0.5 }), T)).toMatchObject({ verdict: 'unsure', reason: 'marker unsure on mc1' })
  })

  it('names only the unsure checks that decide the verdict', () => {
    // kp2 decides correct vs incomplete; ot1 cannot change anything.
    expect(decide(cs(), probs({ kp2: 0.5, ot1: 0.5 }), T).reason).toBe('marker unsure on kp2')
  })

  it('4. unsure off-target check alone does not make it unsure', () => {
    expect(decide(cs(), probs({ ot1: 0.5 }), T).verdict).toBe('correct')
  })

  it('6. incomplete lists the missing group', () => {
    const d = decide(cs(), probs({ kp3: 0.1 }), T)
    expect(d).toMatchObject({ verdict: 'wrong', subtype: 'incomplete' })
    expect(d.missing).toEqual([['kp3?']])
  })

  it('7. off-target when no key points pass', () => {
    const d = decide(cs(), probs({ kp1: 0.1, kp2: 0.1, kp3: 0.1, ot1: 0.9 }), T)
    expect(d).toMatchObject({ verdict: 'wrong', subtype: 'off_target' })
  })

  it('8. none of the key points', () => {
    const d = decide(cs(), probs({ kp1: 0.1, kp2: 0.1, kp3: 0.1 }), T)
    expect(d).toMatchObject({ verdict: 'wrong', subtype: 'none' })
  })

  it('alternative check satisfies an any-of group', () => {
    const set = cs({
      key_points: [
        { id: 'kp1', instructions: 'kp1?', criteria: crit, grounded: true },
        { id: 'kp2a', instructions: 'kp2a?', criteria: crit, grounded: true },
        { id: 'kp2b', instructions: 'kp2b?', criteria: crit, grounded: true }
      ],
      rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2a', 'kp2b'] }] }
    })
    const d = decide(set, probs({ kp1: 0.9, kp2a: 0.1, kp2b: 0.9 }), T)
    expect(d.verdict).toBe('correct')
  })

  it('any 2 of 3 via min_groups', () => {
    const set = cs({ rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }, { any_of: ['kp3'] }], min_groups: 2 } })
    expect(decide(set, probs({ kp3: 0.1 }), T).verdict).toBe('correct')
  })

  it('throws when the marker skipped a check', () => {
    const p = probs()
    delete p.kp2
    expect(() => decide(cs(), p, T)).toThrow(MissingProbabilityError)
  })
})

describe('validateCheckSet', () => {
  it('accepts a valid set', () => {
    expect(validateCheckSet(cs(), { generated: true }).ok).toBe(true)
  })

  it('rejects a rule referencing a missing id', () => {
    const r = validateCheckSet(cs({ rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }, { any_of: ['kp3', 'kp4'] }] } }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join()).toContain('kp4')
  })

  it('rejects a key point in no group', () => {
    const r = validateCheckSet(cs({ rule: { groups: [{ any_of: ['kp1'] }, { any_of: ['kp2'] }] } }))
    expect(r.ok).toBe(false)
  })

  it('rejects an ungrounded key point', () => {
    const set = cs()
    set.key_points[0].grounded = false
    expect(validateCheckSet(set).ok).toBe(false)
  })

  it('rejects generated sets without the seeded categories', () => {
    const set = cs({
      test_answers: [
        { answer: 'a', expected: 'correct', category: 'paraphrase' },
        { answer: 'b', expected: 'correct', category: 'paraphrase' },
        { answer: 'c', expected: 'wrong', category: 'incomplete' }
      ]
    })
    expect(validateCheckSet(set, { generated: true }).ok).toBe(false)
    expect(validateCheckSet(set).ok).toBe(true)
  })

  it('single-fact cards need no incomplete test answer', () => {
    const set = cs({
      key_points: [{ id: 'kp1', instructions: 'kp1?', criteria: crit, grounded: true }],
      rule: { groups: [{ any_of: ['kp1'] }] },
      test_answers: [
        { answer: 'a', expected: 'correct', category: 'paraphrase' },
        { answer: 'b', expected: 'wrong', category: 'misconception' },
        { answer: 'c', expected: 'wrong', category: 'off_target' }
      ]
    })
    expect(validateCheckSet(set, { generated: true }).ok).toBe(true)
  })

  it('rejects reserved ids', () => {
    const set = cs()
    set.off_target[0].id = 'is_attempt'
    expect(validateCheckSet(set).ok).toBe(false)
  })
})
