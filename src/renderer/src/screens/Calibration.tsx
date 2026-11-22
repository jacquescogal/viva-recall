import { useEffect, useState } from 'react'
import { EVENTS } from '@shared/ipc'
import type { CalibrationReport } from '@shared/types'
import { call, on } from '../api'
import { ErrorNotice, fmtDate, Panel, useAction, useAsync } from '../components/ui'

const pct = (x: number) => `${Math.round(x * 100)}%`

export function CalibrationScreen({ onAccepted }: { onAccepted: () => void }) {
  const status = useAsync(() => call('marker:status'), [])
  const profiles = useAsync(() => call('calibration:profiles'), [])
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<{ report: CalibrationReport; modelVersion: string } | null>(null)
  const [includeUser, setIncludeUser] = useState(false)

  useEffect(() => on(EVENTS.calibrationProgress, (p) => setProgress(p as { done: number; total: number })), [])

  const run = useAction(async () => {
    setResult(null)
    setProgress(null)
    const r = await call('calibration:run', includeUser)
    setResult(r)
    return r
  })
  const accept = useAction(async () => {
    if (!result) return
    await call('calibration:accept', result.modelVersion, result.report)
    setResult(null)
    status.reload()
    profiles.reload()
    onAccepted()
  })

  const profile = status.data?.profile
  const isJev = status.data?.kind === 'jev'
  return (
    <div>
      <h1>{isJev ? 'Marker health check' : 'Marker calibration'}</h1>
      <Panel title="Active marker">
        {status.data?.error ? (
          <div className="notice bad">{status.data.error}</div>
        ) : (
          <p>
            {status.data?.kind} · <span className="mono">{status.data?.modelVersion ?? '…'}</span>{' '}
            {profile ? (
              <span className="badge ok">
                {profile.report.mode === 'check' ? 'checked' : 'calibrated'}: yes ≥ {profile.t_yes}, no ≤ {profile.t_no} ·{' '}
                {pct(profile.report.balanced_agreement ?? profile.report.agreement)} balanced agreement
              </span>
            ) : (
              <span className="badge warn">not checked yet: study answers can&apos;t be auto-marked yet</span>
            )}
          </p>
        )}
        <p className="muted small">
          {isJev ? (
            <>
              Jev&apos;s probabilities are already calibrated, so it uses TypeSafe&apos;s recommended thresholds (yes ≥ 0.7, no ≤ 0.3).
              This health check runs 60 labelled answers through Jev once and reports how often it agrees. Run it once per model
              version; re-running to chase a better score only measures noise.
            </>
          ) : (
            <>
              Laya&apos;s probabilities are not calibrated, so this runs 60 labelled answers through it once and picks the yes/no
              thresholds that agree most with the known verdicts. Each checkpoint gets its own thresholds.
            </>
          )}
        </p>
        <div className="row">
          <button className="btn primary" disabled={run.busy || !!status.data?.error} onClick={() => run.run()}>
            {run.busy ? 'Running…' : isJev ? (profile ? 'Run health check again' : 'Run health check') : profile ? 'Recalibrate' : 'Run calibration'}
          </button>
          <label style={{ flexDirection: 'row', alignItems: 'center' }}>
            <input type="checkbox" checked={includeUser} onChange={(e) => setIncludeUser(e.target.checked)} />
            Include my own regression-bank answers
          </label>
          {progress && run.busy && (
            <span className="muted small">
              {progress.done}/{progress.total} answers marked
            </span>
          )}
        </div>
        <ErrorNotice error={run.error} />
      </Panel>

      {result && (
        <Panel title="Result">
          {result.report.low_agreement && (
            <div className="notice warn">
              At least one kind of answer is marked right less than 80% of the time (see below). Auto-marking with this marker
              will be unreliable. You can still
              accept, switch marker in Settings, or use manual marking on cards.
            </div>
          )}
          <div className="row" style={{ gap: 20 }}>
            <div>
              <div className="muted small">{result.report.mode === 'check' ? 'Thresholds (fixed)' : 'Thresholds (fitted)'}</div>
              <b>
                yes ≥ {result.report.t_yes} · no ≤ {result.report.t_no}
              </b>
            </div>
            <div>
              <div className="muted small">Balanced agreement</div>
              <b>{pct(result.report.balanced_agreement)}</b>
            </div>
            {(['correct', 'wrong', 'unsure'] as const).map((v) =>
              result.report.by_verdict[v] ? (
                <div key={v}>
                  <div className="muted small">Expected {v}</div>
                  <b style={{ color: result.report.by_verdict[v]!.agreement < 0.8 ? 'var(--bad)' : undefined }}>
                    {pct(result.report.by_verdict[v]!.agreement)} of {result.report.by_verdict[v]!.total}
                  </b>
                </div>
              ) : null
            )}
            <div>
              <div className="muted small">Unsure rate</div>
              <b>{pct(result.report.unsure_rate)}</b>
            </div>
            {result.report.user_total ? (
              <div>
                <div className="muted small">Agreement (your answers)</div>
                <b>
                  {pct(result.report.user_agreement!)} of {result.report.user_total}
                </b>
              </div>
            ) : null}
          </div>
          {result.report.borderline?.length > 0 && (
            <>
              <h3>Borderline answers</h3>
              <p className="small muted">
                At least one check landed between 0.3 and 0.7 on these, so their verdict can flip between runs. If an answer is genuinely
                ambiguous, that&apos;s expected; if it&apos;s clear-cut, the check wording is the weak spot.
              </p>
              <table>
                <tbody>
                  {result.report.borderline.map((b) => (
                    <tr key={b.fixture}>
                      <td className="mono">{b.fixture}</td>
                      <td className="small">{b.answer}</td>
                      <td className="mono">{b.checks.map((c) => `${c.id} ${c.p.toFixed(2)}`).join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {result.report.disagreements.length > 0 && (
            <>
              <h3>Fixtures that disagreed</h3>
              <table>
                <thead>
                  <tr>
                    <th>Fixture</th>
                    <th>Answer</th>
                    <th>Expected</th>
                    <th>Got</th>
                  </tr>
                </thead>
                <tbody>
                  {result.report.disagreements.map((d, i) => (
                    <tr key={i}>
                      <td className="mono">{d.fixture}</td>
                      <td className="small">{d.answer}</td>
                      <td>{d.expected}</td>
                      <td>{d.got}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <ErrorNotice error={accept.error} />
          <div className="row" style={{ marginTop: 12 }}>
            <button className="btn primary" disabled={accept.busy} onClick={() => accept.run()}>
              {result.report.mode === 'check' ? 'Save result' : 'Accept thresholds'}
            </button>
            <button className="btn" onClick={() => setResult(null)}>
              Discard
            </button>
          </div>
        </Panel>
      )}

      {profiles.data && profiles.data.length > 0 && (
        <Panel title="Saved profiles">
          <table>
            <thead>
              <tr>
                <th>Marker</th>
                <th>Model</th>
                <th>Thresholds</th>
                <th>Balanced agreement</th>
                <th>Calibrated</th>
              </tr>
            </thead>
            <tbody>
              {profiles.data.map((p) => (
                <tr key={p.id}>
                  <td>{p.marker}</td>
                  <td className="mono">{p.model_version}</td>
                  <td>
                    {p.t_yes} / {p.t_no}
                  </td>
                  <td>{pct(p.report.balanced_agreement ?? p.report.agreement)}</td>
                  <td className="small">{fmtDate(p.calibrated_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  )
}
