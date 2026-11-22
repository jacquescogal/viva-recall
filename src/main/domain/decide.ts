import type { CheckSet } from '@shared/checkSet'
import type { Band, Decision, Thresholds } from '@shared/types'

export function band(p: number, t: Thresholds): Band {
  if (p >= t.yes) return 'yes'
  if (p <= t.no) return 'no'
  return 'unsure'
}

/** Every check id the marker must answer for this check set, including standard checks. */
export function requiredCheckIds(cs: CheckSet): string[] {
  return [
    'is_attempt',
    'talks_to_marker',
    ...cs.key_points.map((c) => c.id),
    ...cs.misconceptions.map((c) => c.id),
    ...cs.off_target.map((c) => c.id)
  ]
}

export class MissingProbabilityError extends Error {
  constructor(id: string) {
    super(`marker returned no probability for check "${id}"`)
  }
}

/** Above this many unsure checks, don't enumerate resolutions; the answer is simply unsure. */
const MAX_UNSURE_TO_RESOLVE = 8

/**
 * Pure verdict logic (answer-marking spec):
 * 1 talks_to_marker not no → unsure (always; a possible instruction to the marker is never resolved)
 * 2 is_attempt no → wrong
 * 3 misconception yes → wrong
 * 4 rule met → correct
 * 5 some key point passed → wrong/incomplete
 * 6 off-target yes → wrong/off_target
 * 7 otherwise → wrong/none
 *
 * Unsure checks: the verdict is worked out with every unsure check resolved both ways. If all
 * resolutions give the same verdict, that verdict stands (being unsure could not change it);
 * otherwise the verdict is unsure. Example: an off-target answer with is_attempt unsure is wrong
 * either way. For the reason shown, unsure checks resolve to their nearer side, except
 * is_attempt, which resolves to yes so feedback comes from the content checks.
 */
export function decide(cs: CheckSet, probs: Record<string, number>, t: Thresholds): Decision {
  const bands: Record<string, Band> = {}
  for (const id of requiredCheckIds(cs)) {
    const p = probs[id]
    if (typeof p !== 'number' || Number.isNaN(p)) throw new MissingProbabilityError(id)
    bands[id] = band(p, t)
  }

  if (bands.talks_to_marker !== 'no') {
    return { bands, missing: [], verdict: 'unsure', subtype: 'marker_instruction', reason: 'may contain instructions to the marker' }
  }

  const unsureIds = Object.keys(bands).filter((id) => id !== 'talks_to_marker' && bands[id] === 'unsure')
  const unsure = (reason: string): Decision => ({ bands, missing: [], verdict: 'unsure', subtype: 'unsure_checks', reason })
  if (unsureIds.length > MAX_UNSURE_TO_RESOLVE) return unsure(`marker unsure on ${unsureIds.join(', ')}`)

  const verdicts = new Set<string>()
  for (let mask = 0; mask < 1 << unsureIds.length; mask++) {
    const resolved = { ...bands }
    unsureIds.forEach((id, i) => (resolved[id] = mask & (1 << i) ? 'yes' : 'no'))
    verdicts.add(core(cs, resolved).verdict)
    if (verdicts.size > 1) {
      // Name only the unsure checks whose answer matters.
      const deciding = unsureIds.filter((id) => {
        const asYes = core(cs, { ...nearest(bands, probs, unsureIds), [id]: 'yes' }).verdict
        const asNo = core(cs, { ...nearest(bands, probs, unsureIds), [id]: 'no' }).verdict
        return asYes !== asNo
      })
      return unsure(`marker unsure on ${(deciding.length ? deciding : unsureIds).join(', ')}`)
    }
  }
  return { ...core(cs, nearest(bands, probs, unsureIds)), bands }
}

/** Unsure checks resolved to their nearer side; is_attempt resolves to yes. */
function nearest(bands: Record<string, Band>, probs: Record<string, number>, unsureIds: string[]): Record<string, Band> {
  const out = { ...bands }
  for (const id of unsureIds) out[id] = id === 'is_attempt' || probs[id] >= 0.5 ? 'yes' : 'no'
  return out
}

/** Steps 2–7 on fully resolved (yes/no) bands. */
function core(cs: CheckSet, bands: Record<string, Band>): Decision {
  const base = { bands, missing: [] as string[][] }
  if (bands.is_attempt === 'no') {
    return { ...base, verdict: 'wrong', subtype: 'no_attempt', reason: 'no real attempt' }
  }
  for (const mc of cs.misconceptions) {
    if (bands[mc.id] === 'yes') {
      return { ...base, verdict: 'wrong', subtype: 'misconception', reason: mc.why_wrong }
    }
  }
  const kpById = new Map(cs.key_points.map((k) => [k.id, k]))
  const groupPassed = cs.rule.groups.map((g) => g.any_of.some((id) => bands[id] === 'yes'))
  const passedCount = groupPassed.filter(Boolean).length
  const needed = cs.rule.min_groups ?? cs.rule.groups.length
  if (passedCount >= needed) {
    return { ...base, verdict: 'correct', subtype: null, reason: '' }
  }
  if (cs.key_points.some((k) => bands[k.id] === 'yes')) {
    const missing = cs.rule.groups
      .filter((_, i) => !groupPassed[i])
      .map((g) => g.any_of.map((id) => kpById.get(id)?.instructions ?? id))
    return { bands, missing, verdict: 'wrong', subtype: 'incomplete', reason: 'missing part of the answer' }
  }
  if (cs.off_target.some((c) => bands[c.id] === 'yes')) {
    return { ...base, verdict: 'wrong', subtype: 'off_target', reason: 'answers a different question' }
  }
  return { ...base, verdict: 'wrong', subtype: 'none', reason: 'none of the key points' }
}
