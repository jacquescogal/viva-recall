/**
 * Opt-in live alignment run of the bundled Solar System template against Jev at 0.7 / 0.3.
 * Marks every card's own answer (expected correct) and every seeded test answer (expected its
 * verdict), then reports each mismatch with the checks that misfired. Uses a little TypeSafe credit:
 *   TYPESAFE_API_KEY=... npm test -- solarSystem.live
 * Optional: JEV_MODEL (default jev-1.14.0).
 */
import { describe, expect, it } from 'vitest'
import type { CheckSet } from '@shared/checkSet'
import type { Band, Decision } from '@shared/types'
import { decide, requiredCheckIds } from '../domain/decide'
import { DEFAULT_THRESHOLDS, STANDARD_CHECKS } from '../domain/wording'
import { flattenCards, loadTemplate, solarSystemTemplatePath, type FlatTemplateCard } from '../templates/template'
import { JevMarker } from './jev'
import type { MarkerChecks } from './marker'

const key = process.env.TYPESAFE_API_KEY
const CONCURRENCY = 6

type Job = { card: FlatTemplateCard; answer: string; expected: 'correct' | 'wrong'; label: string }
type Outcome = Job & { decision?: Decision; probs?: Record<string, number>; error?: string }

function markerChecks(cs: CheckSet): MarkerChecks {
  const out: MarkerChecks = { ...STANDARD_CHECKS }
  for (const c of [...cs.key_points, ...cs.misconceptions, ...cs.off_target]) {
    out[c.id] = { instructions: c.instructions, criteria: c.criteria }
  }
  return out
}

/** The band each check "should" have had for the expected verdict, where that is well defined. */
function wantedBand(cs: CheckSet, id: string, expected: 'correct' | 'wrong'): Band | null {
  if (id === 'talks_to_marker') return 'no'
  if (id === 'is_attempt') return 'yes'
  if (expected === 'correct') return cs.key_points.some((k) => k.id === id) ? 'yes' : 'no'
  return null
}

/** Checks whose band disagrees with the expected verdict (for wrong answers: any check that pushed it to correct/unsure). */
function misfired(o: Outcome): string[] {
  const cs = o.card.check_set
  const d = o.decision!
  return requiredCheckIds(cs)
    .filter((id) => {
      const want = wantedBand(cs, id, o.expected)
      if (want) return d.bands[id] !== want
      // Expected wrong: blame passed key points (they made it correct) and every unsure check.
      return d.bands[id] === 'unsure' || (d.verdict === 'correct' && d.bands[id] === 'yes')
    })
    .map((id) => `${id}=${o.probs![id].toFixed(2)} (${d.bands[id]})`)
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i])
      }
    })
  )
  return out
}

describe.skipIf(!key)('Solar System template live run (Jev)', () => {
  it('marks every card answer correct and every seeded test answer as expected at 0.7 / 0.3', async () => {
    const marker = new JevMarker(key!, process.env.JEV_MODEL ?? 'jev-1.14.0')
    const cards = flattenCards(loadTemplate(solarSystemTemplatePath()))
    const jobs: Job[] = cards.flatMap((card) => [
      { card, answer: card.answer, expected: 'correct' as const, label: 'card answer' },
      ...card.check_set.test_answers.map((t) => ({ card, answer: t.answer, expected: t.expected, label: t.category }))
    ])

    const outcomes = await pool(jobs, CONCURRENCY, async (job): Promise<Outcome> => {
      try {
        const probs = await marker.noul({ question: job.card.question, learner_answer: job.answer }, markerChecks(job.card.check_set))
        return { ...job, probs, decision: decide(job.card.check_set, probs, DEFAULT_THRESHOLDS) }
      } catch (e) {
        return { ...job, error: (e as Error).message }
      }
    })

    const failures = outcomes.filter((o) => o.error || o.decision!.verdict !== o.expected)
    const report = failures.map((o) =>
      o.error
        ? `[${o.card.id}] ${o.label}: "${o.answer}" -> error: ${o.error}`
        : `[${o.card.id}] ${o.label}: "${o.answer}"\n    expected ${o.expected}, got ${o.decision!.verdict}` +
          `${o.decision!.subtype ? `/${o.decision!.subtype}` : ''} (${o.decision!.reason || 'rule met'})\n    misfired: ${misfired(o).join(', ') || '(none identified)'}`
    )
    const cardAnswers = outcomes.filter((o) => o.label === 'card answer')
    console.log(
      `Solar System live run (${await marker.modelVersion()}): ` +
        `${outcomes.length - failures.length}/${outcomes.length} agree; ` +
        `card answers ${cardAnswers.filter((o) => !failures.includes(o)).length}/${cardAnswers.length} correct` +
        (report.length ? `\nMismatches:\n${report.join('\n')}` : '')
    )
    expect(report, report.join('\n')).toEqual([])
  }, 900_000)
})
