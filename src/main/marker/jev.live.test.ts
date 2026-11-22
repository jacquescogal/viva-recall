/**
 * Opt-in live calibration against Jev (uses your TypeSafe key and a few cents of credit):
 *   TYPESAFE_API_KEY=... npm test -- jev.live
 * Optional: JEV_MODEL (default jev-1.14.0).
 */
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CalibrationService } from '../services/calibration'
import { memoryRepo } from '../testing/helpers'
import { JevMarker } from './jev'

const key = process.env.TYPESAFE_API_KEY
const FIXTURES = resolve(__dirname, '../../../resources/fixtures/fixtures.json')

describe.skipIf(!key)('Jev live calibration', () => {
  it('calibrates against the fixture suite', async () => {
    const marker = new JevMarker(key!, process.env.JEV_MODEL ?? 'jev-1.14.0')
    const { report, modelVersion } = await new CalibrationService(memoryRepo(), FIXTURES).run(marker)
    console.log(JSON.stringify({ modelVersion, ...report }, null, 1))
    expect(report.total).toBe(60)
  }, 600_000)
})
