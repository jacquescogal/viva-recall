import { StrictMode } from 'react'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { CalibrationReport } from '@shared/types'
import { stubApi } from '../testing/api'
import { CalibrationScreen } from './Calibration'

const report: CalibrationReport = {
  mode: 'search',
  t_yes: 0.6,
  t_no: 0.4,
  agreement: 0.9,
  unsure_rate: 0.05,
  total: 60,
  disagreements: [],
  borderline: [],
  by_verdict: { correct: { agreement: 0.9, total: 30 }, wrong: { agreement: 0.9, total: 30 } },
  balanced_agreement: 0.9,
  low_agreement: false
}

const profile = { id: 'p1', marker: 'laya', model_version: 'english', t_yes: 0.6, t_no: 0.4, report, calibrated_at: '2026-11-27T00:00:00Z' }

/** A Laya marker, uncalibrated until `accepted` is set (once `accept`, when given, resolves). */
function setup(run: () => unknown = () => ({ report, modelVersion: 'english' }), accept: () => unknown = () => undefined) {
  const state = { accepted: false }
  const api = stubApi({
    'marker:status': () => ({ kind: 'laya', modelVersion: 'english', profile: state.accepted ? profile : null }),
    'calibration:profiles': () => (state.accepted ? [profile] : []),
    'calibration:run': run,
    'calibration:accept': async () => {
      await accept()
      state.accepted = true
    }
  })
  const onAccepted = vi.fn()
  render(
    <StrictMode>
      <CalibrationScreen onAccepted={onAccepted} />
    </StrictMode>
  )
  return { api, onAccepted }
}

const status = () => screen.getByRole('status').textContent

/** Runs calibration from the keyboard and waits for the result heading. */
async function runFromKeyboard(user: ReturnType<typeof userEvent.setup>) {
  const run = await screen.findByRole('button', { name: 'Run calibration' })
  run.focus()
  await user.keyboard('{Enter}')
  await screen.findByRole('heading', { name: 'Result' })
  return run
}

describe('CalibrationScreen keyboard', () => {
  it('lands on its heading when opened with nothing focused', async () => {
    setup()
    await screen.findByRole('button', { name: 'Run calibration' })
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Marker calibration', level: 1 }))
  })

  it('keeps focus on Run while running, then moves it to the Result heading and Tab reaches Accept and Discard', async () => {
    let finish!: (v: unknown) => void
    const { api } = setup(() => new Promise((r) => (finish = r)))
    const user = userEvent.setup()
    const run = await screen.findByRole('button', { name: 'Run calibration' })
    run.focus()
    await user.keyboard('{Enter}')
    expect(run.textContent).toBe('Running…')
    expect(run.getAttribute('aria-disabled')).toBe('true')
    expect(document.activeElement).toBe(run)
    expect(status()).toBe('Calibrating…')
    // A second press while running is ignored.
    await user.keyboard('{Enter}')
    expect(api.callsTo('calibration:run')).toHaveLength(1)
    await act(async () => finish({ report, modelVersion: 'english' }))
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Result' }))
    expect(status()).toBe('Calibration finished.')
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Accept thresholds' }))
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Discard' }))
  })

  it('does not take focus to the result when the user moved focus away', async () => {
    let finish!: (v: unknown) => void
    setup(() => new Promise((r) => (finish = r)))
    const user = userEvent.setup()
    const run = await screen.findByRole('button', { name: 'Run calibration' })
    run.focus()
    await user.keyboard('{Enter}')
    const box = screen.getByRole('checkbox', { name: 'Include my own regression-bank answers' })
    box.focus()
    await act(async () => finish({ report, modelVersion: 'english' }))
    expect(document.activeElement).toBe(box)
  })

  it('Discard puts focus back on Run calibration', async () => {
    setup()
    const user = userEvent.setup()
    const run = await runFromKeyboard(user)
    screen.getByRole('button', { name: 'Discard' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('heading', { name: 'Result' })).toBeNull()
    expect(document.activeElement).toBe(run)
  })

  it('Accept announces it and puts focus on Recalibrate', async () => {
    const { api, onAccepted } = setup()
    const user = userEvent.setup()
    await runFromKeyboard(user)
    screen.getByRole('button', { name: 'Accept thresholds' }).focus()
    await user.keyboard('{Enter}')
    const recalibrate = await screen.findByRole('button', { name: 'Recalibrate' })
    expect(api.callsTo('calibration:accept')).toHaveLength(1)
    expect(onAccepted).toHaveBeenCalled()
    expect(status()).toBe('Thresholds accepted.')
    expect(document.activeElement).toBe(recalibrate)
  })

  it('ignores Discard while Accept is saving, then accepts', async () => {
    let saved!: () => void
    setup(undefined, () => new Promise<void>((r) => (saved = r)))
    const user = userEvent.setup()
    await runFromKeyboard(user)
    screen.getByRole('button', { name: 'Accept thresholds' }).focus()
    await user.keyboard('{Enter}')
    const discard = screen.getByRole('button', { name: 'Discard' })
    expect(discard.getAttribute('aria-disabled')).toBe('true')
    discard.focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('heading', { name: 'Result' })).toBeTruthy()
    expect(status()).not.toBe('Result discarded.')
    await act(async () => saved())
    expect(status()).toBe('Thresholds accepted.')
    expect(screen.queryByRole('heading', { name: 'Result' })).toBeNull()
  })

  it('announces a failed run and keeps focus on Run', async () => {
    setup(() => {
      throw new Error('Laya is not running')
    })
    const user = userEvent.setup()
    const run = await screen.findByRole('button', { name: 'Run calibration' })
    run.focus()
    await user.keyboard('{Enter}')
    await screen.findByText(/Laya is not running/, { selector: '.notice' })
    expect(status()).toContain('Calibration failed:')
    expect(document.activeElement).toBe(run)
  })
})
