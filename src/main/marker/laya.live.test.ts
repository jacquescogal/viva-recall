/**
 * Opt-in live check against a running Laya server:
 *   LAYA_LIVE_URL=http://127.0.0.1:8000 npm test -- laya.live
 * Runs the full calibration fixture suite for each checkpoint and prints the report.
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CalibrationService } from '../services/calibration'
import { memoryRepo } from '../testing/helpers'
import { LAYA_CHECKPOINTS, LayaMarker } from './laya'

const url = process.env.LAYA_LIVE_URL
const FIXTURES = resolve(__dirname, '../../../resources/fixtures/fixtures.json')

describe.skipIf(!url)('Laya live calibration', () => {
  for (const checkpoint of LAYA_CHECKPOINTS) {
    it(
      `calibrates ${checkpoint}`,
      async () => {
        const marker = new LayaMarker(url!, checkpoint)
        const { report, modelVersion } = await new CalibrationService(memoryRepo(), FIXTURES).run(marker)
        const byCategory: Record<string, { ok: number; n: number }> = {}
        const failed = new Set(report.disagreements.map((d) => d.fixture))
        // Every fixture label is "<card>/<category>"; count agreement per category.
        for (const label of report.disagreements.map((d) => d.fixture)) void label
        console.log(
          JSON.stringify(
            {
              modelVersion,
              t_yes: report.t_yes,
              t_no: report.t_no,
              agreement: report.agreement,
              unsure_rate: report.unsure_rate,
              balanced: report.balanced_agreement, by_verdict: report.by_verdict, low: report.low_agreement, disagreements_by_category: report.disagreements.reduce<Record<string, number>>((acc, d) => {
                const cat = d.fixture.split('/')[1]
                acc[cat] = (acc[cat] ?? 0) + 1
                return acc
              }, {})
            },
            null,
            1
          )
        )
        void byCategory
        void failed
        expect(report.total).toBe(60)
      },
      600_000
    )
  }
})
