import { readFileSync } from 'node:fs'
import { CheckSetSchema, type CheckSet } from '@shared/checkSet'
import type { CalibrationReport, MarkerProfile, Verdict } from '@shared/types'
import type { Repo } from '../db/repo'
import { decide } from '../domain/decide'
import { DEFAULT_THRESHOLDS } from '../domain/wording'
import type { Marker } from '../marker/marker'
import { modelText } from '../prompts/modelText'
import { checksFor } from './marking'

export interface FixtureCard {
  id: string
  subject: string
  question: string
  answer: string
  check_set: CheckSet
  answers: { category: string; answer: string; expected: Verdict }[]
}

export function loadFixtures(file: string): FixtureCard[] {
  const raw = JSON.parse(readFileSync(file, 'utf8'))
  return raw.cards.map((c: any) => ({ ...c, check_set: CheckSetSchema.parse(c.check_set) }))
}

export const MIN_AGREEMENT = 0.8

/** One labelled case with its cached raw probabilities. */
export interface Sample {
  label: string
  answer: string
  expected: Verdict
  cs: CheckSet
  probs: Record<string, number> | null // null = blank answer, always wrong
  user: boolean
}

const round = (x: number) => Math.round(x * 100) / 100

type Expected = Verdict

function scoreAt(samples: Sample[], t: { yes: number; no: number }) {
  const per: Partial<Record<Expected, { ok: number; n: number }>> = {}
  let ok = 0
  let unsure = 0
  for (const s of samples) {
    const v = s.probs ? decide(s.cs, s.probs, t).verdict : 'wrong'
    const b = (per[s.expected] ??= { ok: 0, n: 0 })
    b.n++
    if (v === s.expected) {
      b.ok++
      ok++
    }
    if (v === 'unsure') unsure++
  }
  const classes = Object.values(per)
  const balanced = classes.reduce((a, c) => a + c!.ok / c!.n, 0) / Math.max(1, classes.length)
  return { per, agreement: ok / Math.max(1, samples.length), balanced, unsure: unsure / Math.max(1, samples.length) }
}

/**
 * Grid search over (t_no, t_yes). Picks max *balanced* agreement (mean of per-verdict
 * agreement) so a marker that answers "no" to everything cannot score well just because most
 * fixtures expect "wrong".
 *
 * Ties go to the pair closest to the 0.7/0.3 defaults, then the narrower band. Fixtures are
 * clear-cut, so many pairs often tie; preferring the narrowest band there would collapse the
 * unsure band to nothing (e.g. 0.5/0.5) and give borderline real answers confident verdicts.
 */
export function searchThresholds(samples: Sample[]): CalibrationReport {
  const fixtures = samples.filter((s) => !s.user)
  type Best = { t: { yes: number; no: number }; balanced: number }
  let best: Best | null = null
  const dist = (t: Best['t']) => round(Math.abs(t.yes - 0.7) + Math.abs(t.no - 0.3))
  const width = (t: Best['t']) => round(t.yes - t.no)
  for (let i = 1; i <= 10; i++) {
    for (let j = 10; j <= 19; j++) {
      const t = { yes: round(j * 0.05), no: round(i * 0.05) } // no ∈ [0.05, 0.5], yes ∈ [0.5, 0.95]
      if (t.yes <= t.no) continue
      const { balanced } = scoreAt(fixtures, t)
      const better =
        !best ||
        balanced > best.balanced + 1e-9 ||
        (Math.abs(balanced - best.balanced) < 1e-9 &&
          (dist(t) < dist(best.t) || (dist(t) === dist(best.t) && width(t) < width(best.t))))
      if (better) best = { t, balanced }
    }
  }
  return reportAt(samples, best!.t)
}

/** The probability window that counts as borderline in reports: the TypeSafe default band. */
const BORDER = DEFAULT_THRESHOLDS

/**
 * Report at fixed thresholds. Also lists borderline fixtures: answers where a check the
 * verdict depends on landed between 0.3 and 0.7, i.e. where run-to-run noise can flip it.
 */
export function reportAt(samples: Sample[], t: { yes: number; no: number }): CalibrationReport {
  const fixtures = samples.filter((s) => !s.user)
  const sc = scoreAt(fixtures, t)
  const verdict = (s: Sample) => (s.probs ? decide(s.cs, s.probs, t).verdict : 'wrong')
  const disagreements = fixtures
    .map((s) => ({ s, got: verdict(s) }))
    .filter(({ s, got }) => got !== s.expected)
    .map(({ s, got }) => ({ fixture: s.label, answer: s.answer, expected: s.expected, got }))
  const borderline = fixtures
    .filter((s) => s.probs)
    .map((s) => ({
      fixture: s.label,
      answer: s.answer,
      checks: Object.entries(s.probs!)
        .filter(([, p]) => p > BORDER.no && p < BORDER.yes)
        .map(([id, p]) => ({ id, p }))
    }))
    .filter((b) => b.checks.length)
  const users = samples.filter((s) => s.user)
  const userAgree = users.filter((s) => verdict(s) === s.expected).length
  const by_verdict = Object.fromEntries(
    Object.entries(sc.per).map(([k, v]) => [k, { agreement: v!.ok / v!.n, total: v!.n }])
  ) as CalibrationReport['by_verdict']
  return {
    mode: 'search',
    t_yes: t.yes,
    t_no: t.no,
    agreement: sc.agreement,
    balanced_agreement: sc.balanced,
    by_verdict,
    unsure_rate: sc.unsure,
    total: fixtures.length,
    disagreements,
    borderline,
    ...(users.length ? { user_agreement: userAgree / users.length, user_total: users.length } : {}),
    low_agreement: Object.values(by_verdict).some((v) => v!.agreement < MIN_AGREEMENT)
  }
}

/** The report stored on a static Jev profile: fixed thresholds, nothing measured. */
export function staticReport(t: { yes: number; no: number }): CalibrationReport {
  return {
    mode: 'static',
    t_yes: t.yes,
    t_no: t.no,
    agreement: 0,
    balanced_agreement: 0,
    by_verdict: {},
    unsure_rate: 0,
    total: 0,
    disagreements: [],
    borderline: [],
    low_agreement: false
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T, i: number) => Promise<R>, onProgress?: (n: number) => void): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  let done = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++
        out[i] = await fn(items[i], i)
        onProgress?.(++done)
      }
    })
  )
  return out
}

type SampleOptions = { includeUserBank?: boolean; onProgress?: (done: number, total: number) => void }

export class CalibrationService {
  constructor(
    private repo: Repo,
    private fixturesFile: string
  ) {}

  /**
   * The profile to mark with. Jev's probabilities are already calibrated, so its profile is
   * static: TypeSafe's recommended thresholds, created on first use for each model version (an
   * existing row for that version, e.g. from an older health check, is reused). Laya profiles
   * only come from calibration.
   */
  profileFor(marker: Marker['kind'], modelVersion: string): MarkerProfile | undefined {
    const found = this.repo.findMarkerProfile(marker, modelVersion)
    if (found || marker !== 'jev') return found
    return this.repo.saveMarkerProfile(marker, modelVersion, staticReport(DEFAULT_THRESHOLDS))
  }

  /** Runs every case through Laya once, then searches thresholds locally. Jev is never calibrated. */
  async run(
    marker: Marker,
    opts: SampleOptions = {}
  ): Promise<{ report: CalibrationReport; modelVersion: string }> {
    if (marker.kind === 'jev') throw new Error('Jev uses fixed thresholds (0.7 / 0.3) and needs no calibration.')
    const modelVersion = await marker.modelVersion()
    return { report: searchThresholds(await this.collectSamples(marker, opts)), modelVersion }
  }

  /** Runs every fixture (and optionally regression-bank) answer through the marker once. */
  async collectSamples(marker: Marker, opts: SampleOptions = {}): Promise<Sample[]> {
    const cases: Omit<Sample, 'probs'>[] = []
    for (const f of loadFixtures(this.fixturesFile)) {
      for (const a of f.answers) {
        cases.push({ label: `${f.id}/${a.category}`, answer: a.answer, expected: a.expected, cs: f.check_set, user: false })
      }
    }
    const questions = new Map<string, string>()
    for (const f of loadFixtures(this.fixturesFile)) questions.set(f.id, f.question)
    if (opts.includeUserBank) {
      for (const b of this.repo.listAllUserBank()) {
        const card = this.repo.getCard(b.card_id)
        const cs = this.repo.activeCheckSet(b.card_id)
        if (!card || !cs) continue
        questions.set(`card:${card.id}`, card.question)
        cases.push({ label: `card:${card.id}`, answer: b.answer, expected: b.expected_verdict, cs: cs.json, user: true })
      }
    }
    const samples = await mapLimit(
      cases,
      4,
      async (c) => {
        if (!c.answer.trim()) return { ...c, probs: null }
        const q = questions.get(c.label.split('/')[0])!
        const probs = await marker.noul({ question: modelText(q), learner_answer: modelText(c.answer) }, checksFor(c.cs))
        return { ...c, probs }
      },
      (n) => opts.onProgress?.(n, cases.length)
    )
    return samples
  }

  accept(marker: Marker['kind'], modelVersion: string, report: CalibrationReport): MarkerProfile {
    return this.repo.saveMarkerProfile(marker, modelVersion, report)
  }
}
