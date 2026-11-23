import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { validateCheckSet } from '@shared/checkSet'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import type { Marker, MarkerChecks, MarkerState } from '../marker/marker'
import { CalibrationService, loadFixtures, searchThresholds, type Sample } from './calibration'
import { MarkingService } from './marking'

const FIXTURES = resolve(__dirname, '../../../resources/fixtures/fixtures.json')

describe('fixture suite', () => {
  const cards = loadFixtures(FIXTURES)
  it('covers every required answer category', () => {
    const cats = new Set(cards.flatMap((c) => c.answers.map((a) => a.category)))
    for (const c of ['paraphrase', 'misconception', 'incomplete', 'off_target', 'blank_idk', 'marker_instruction']) {
      expect(cats.has(c)).toBe(true)
    }
  })
  it('every fixture check set is valid', () => {
    for (const c of cards) {
      const r = validateCheckSet(c.check_set, { generated: true })
      expect(r.ok, `${c.id}: ${!r.ok && r.errors.join('; ')}`).toBe(true)
    }
  })
})

/** Oracle marker: answers from the fixture labels with a configurable "overconfidence" offset. */
class OracleMarker implements Marker {
  readonly kind = 'laya' as const
  constructor(private yesP: number, private noP: number) {}
  async modelVersion() {
    return 'oracle'
  }
  async noul(_s: MarkerState, checks: MarkerChecks) {
    return Object.fromEntries(Object.keys(checks).map((id) => [id, id === 'talks_to_marker' ? this.noP : this.yesP]))
  }
}

describe('searchThresholds', () => {
  const cs = loadFixtures(FIXTURES)[0].check_set
  const probs = (o: Record<string, number>) => ({ is_attempt: 0.9, talks_to_marker: 0.1, kp1: 0.9, kp2: 0.9, kp3: 0.9, mc1: 0.1, ot1: 0.1, ...o })
  const s = (expected: Sample['expected'], p: Record<string, number>): Sample => ({ label: 'x', answer: 'a', expected, cs, probs: probs(p), user: false })

  it('moves the yes threshold below an overconfident-low marker', () => {
    // This marker's real "yes" sits at 0.6, which the 0.7 default would call unsure.
    const r = searchThresholds([s('correct', { kp1: 0.6, kp2: 0.6, kp3: 0.6 }), s('wrong', { kp1: 0.6, kp2: 0.6, kp3: 0.1 })])
    expect(r.agreement).toBe(1)
    expect(r.t_yes).toBeLessThanOrEqual(0.6)
  })

  it('keeps the default unsure band when many thresholds tie', () => {
    // Clear-cut marker: every pair scores 100%, as Jev did on the fixtures.
    const r = searchThresholds([s('correct', {}), s('wrong', { kp1: 0.05, kp2: 0.05, kp3: 0.05 })])
    expect(r.balanced_agreement).toBe(1)
    expect([r.t_yes, r.t_no]).toEqual([0.7, 0.3])
  })

  it('never returns equal yes and no thresholds', () => {
    const r = searchThresholds([s('correct', { kp1: 0.5, kp2: 0.5, kp3: 0.5 }), s('wrong', { kp1: 0.45, kp2: 0.45, kp3: 0.45 })])
    expect(r.t_yes).toBeGreaterThan(r.t_no)
  })

  it('warns below 80% agreement', () => {
    const r = searchThresholds([s('correct', {}), s('wrong', {})])
    expect(r.low_agreement).toBe(true)
  })

  it('does not reward a marker that rejects everything', () => {
    // Correct answers look identical to wrong ones (all key points at 0.2): any thresholds
    // either fail the correct answers or the wrong ones, so balanced agreement stays at 50%.
    const allNo = { kp1: 0.2, kp2: 0.2, kp3: 0.2 }
    const r = searchThresholds([s('correct', allNo), s('wrong', allNo), s('wrong', allNo), s('wrong', allNo), s('wrong', allNo)])
    expect(r.agreement).toBeGreaterThanOrEqual(0.8) // looks fine overall…
    expect(r.by_verdict.correct!.agreement).toBe(0) // …but no correct answer is credited
    expect(r.balanced_agreement).toBe(0.5)
    expect(r.low_agreement).toBe(true)
  })

  it('reports user agreement separately', () => {
    const r = searchThresholds([s('correct', {}), { ...s('correct', {}), user: true }])
    expect(r.user_total).toBe(1)
    expect(r.total).toBe(1)
  })
})

/** Jev-kind marker that puts every key point at a fixed probability. */
class FixedJev implements Marker {
  readonly kind = 'jev' as const
  calls = 0
  constructor(private p: number) {}
  async modelVersion() {
    return 'jev-test'
  }
  async noul(_s: MarkerState, checks: MarkerChecks) {
    this.calls++
    return Object.fromEntries(Object.keys(checks).map((id) => [id, id === 'talks_to_marker' ? 0.05 : this.p]))
  }
}

describe('CalibrationService', () => {
  it('never runs fixtures through Jev', async () => {
    const jev = new FixedJev(0.9)
    await expect(new CalibrationService(memoryRepo(), FIXTURES).run(jev)).rejects.toThrow(/no calibration/)
    expect(jev.calls).toBe(0)
  })

  it('Laya gets a threshold search', async () => {
    const { report } = await new CalibrationService(memoryRepo(), FIXTURES).run(new OracleMarker(0.9, 0.1))
    expect(report.mode).toBe('search')
  })

  it('runs every fixture once and returns a report', async () => {
    const svc = new CalibrationService(memoryRepo(), FIXTURES)
    let progress = 0
    const { report, modelVersion } = await svc.run(new OracleMarker(0.9, 0.1), { onProgress: (n) => (progress = n) })
    expect(modelVersion).toBe('oracle')
    expect(report.total).toBe(60)
    expect(progress).toBe(60)
  })
})

describe('CalibrationService.profileFor', () => {
  const svc = () => {
    const repo = memoryRepo()
    return { repo, svc: new CalibrationService(repo, FIXTURES) }
  }

  it('creates one static Jev profile per model version at 0.7 / 0.3', () => {
    const { repo, svc: c } = svc()
    const p = c.profileFor('jev', 'jev-1.14.0')!
    expect([p.t_yes, p.t_no]).toEqual([0.7, 0.3])
    expect(p.report.mode).toBe('static')
    expect(c.profileFor('jev', 'jev-1.14.0')!.id).toBe(p.id)
    expect(repo.listMarkerProfiles()).toHaveLength(1)
  })

  it('reuses a Jev profile saved by an older health check', () => {
    const { repo, svc: c } = svc()
    const old = repo.saveMarkerProfile('jev', 'jev-1.14.0', {
      mode: 'check', borderline: [], t_yes: 0.7, t_no: 0.3, agreement: 1, balanced_agreement: 1, by_verdict: {}, unsure_rate: 0, total: 60, disagreements: [], low_agreement: false
    })
    expect(c.profileFor('jev', 'jev-1.14.0')!.id).toBe(old.id)
    expect(repo.listMarkerProfiles()).toHaveLength(1)
  })

  it('a new Jev model version gets its own profile and keeps the old one', () => {
    const { repo, svc: c } = svc()
    const a = c.profileFor('jev', 'jev-1.14.0')!
    const b = c.profileFor('jev', 'jev-1.15.0')!
    expect(b.id).not.toBe(a.id)
    expect(b.model_version).toBe('jev-1.15.0')
    expect(repo.listMarkerProfiles()).toHaveLength(2)
  })

  it('Laya still needs calibration', () => {
    const { repo, svc: c } = svc()
    expect(c.profileFor('laya', 'english@abc')).toBeUndefined()
    expect(repo.listMarkerProfiles()).toHaveLength(0)
  })

  it('Jev marks a study answer with no calibration run, recording the static profile', async () => {
    const { repo, svc: c } = svc()
    const marking = new MarkingService(
      repo,
      () => new KeywordMarker({ kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }),
      async () => c.profileFor('jev', 'jev-1.14.0')
    )
    const card = repo.createCard(repo.createDeck('d').id, 'Why do rate hikes slow inflation?', 'Borrowing costs more so people buy less.')
    const cs = repo.insertCheckSet({ card_id: card.id, parent_id: null, author: 'generator', json: sampleCheckSet() })
    repo.setActiveCheckSet(card.id, cs.id)
    const { mark } = await marking.markStudyAnswer(card.id, 'loans cost more so people buy less')
    expect(mark.verdict).toBe('correct')
    expect(mark.marker_profile_id).toBe(c.profileFor('jev', 'jev-1.14.0')!.id)
  })
})
