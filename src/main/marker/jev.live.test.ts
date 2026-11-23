/**
 * Opt-in live fixture run against Jev, reported at its fixed 0.7 / 0.3 thresholds. The app never
 * runs this (Jev needs no calibration); it's a development check on a new Jev model or on the
 * fixture suite. Uses your TypeSafe key and a few cents of credit:
 *   TYPESAFE_API_KEY=... npm test -- jev.live
 * Optional: JEV_MODEL (default jev-1.14.0).
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DEFAULT_THRESHOLDS } from '../domain/wording'
import { CalibrationService, reportAt } from '../services/calibration'
import { memoryRepo } from '../testing/helpers'
import { JevMarker } from './jev'

const key = process.env.TYPESAFE_API_KEY
const FIXTURES = resolve(__dirname, '../../../resources/fixtures/fixtures.json')

describe.skipIf(!key)('Jev live fixture run', () => {
  it('reports agreement on the fixture suite at 0.7 / 0.3', async () => {
    const marker = new JevMarker(key!, process.env.JEV_MODEL ?? 'jev-1.14.0')
    const samples = await new CalibrationService(memoryRepo(), FIXTURES).collectSamples(marker)
    const { mode: _mode, ...report } = reportAt(samples, DEFAULT_THRESHOLDS)
    console.log(JSON.stringify({ modelVersion: await marker.modelVersion(), ...report }, null, 1))
    expect(report.total).toBe(60)
  }, 600_000)
})
