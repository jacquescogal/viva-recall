import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { DEFAULT_FSRS_SETTINGS, type AgentConfig, type AgentName, type AppConfig, type ConnectionTestResult, type MarkerKind } from '@shared/types'
import { call } from '../api'
import { BackupsPanel } from '../components/BackupsPanel'
import { ThemeControl } from '../components/ThemeControl'
import { Segmented } from '../components/Segmented'
import { LimitSettings, LIMIT_RANGE_ERROR } from '../components/LimitSettings'
import { SchedulingSettings } from '../components/SchedulingSettings'
import { LeechSettings, LEECH_RANGE_ERROR } from '../components/LeechSettings'
import { focusableIn, landOn } from '../components/keyboard'
import { ErrorNotice, ModelCallNote, Panel, useAction } from '../components/ui'

/** Beside Test connections: what it sends, and what it costs. */
export const TEST_COST_NOTE = 'Testing sends one short request to the marker and to each agent (one model call each).'

const MARKER_KINDS: readonly { value: MarkerKind; label: string }[] = [
  { value: 'jev', label: 'Jev (TypeSafe API) · recommended' },
  { value: 'laya', label: 'Laya (local) · experimental' }
]

const PRESETS: { label: string; provider: AgentConfig['provider']; baseUrl: string; model: string }[] = [
  { label: 'Google Gemini (free tier)', provider: 'openai_compat', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: 'gemini-2.5-flash' },
  { label: 'OpenAI', provider: 'openai_compat', baseUrl: 'https://api.openai.com/v1', model: '' },
  { label: 'Anthropic', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-5-5' },
  { label: 'OpenRouter', provider: 'openai_compat', baseUrl: 'https://openrouter.ai/api/v1', model: '' },
  { label: 'Local (Ollama)', provider: 'openai_compat', baseUrl: 'http://localhost:11434/v1', model: '' }
]

type Keys = { marker: string; generator: string; appeal: string }

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** The one-line connection test outcome announced to assistive technology. */
export function testSummary(results: readonly ConnectionTestResult[]): string {
  const failed = results.filter((t) => !t.ok)
  if (!failed.length) return 'All connections passed.'
  return `${failed.length} of ${results.length} connections failed: ${failed.map((t) => t.target).join(', ')}.`
}

/** Radios sharing a name are one Tab stop. */
const sameStop = (a: Element | null, b: Element) =>
  a === b || (a instanceof HTMLInputElement && b instanceof HTMLInputElement && a.type === 'radio' && b.type === 'radio' && !!a.name && a.name === b.name)

/** Focus a Tab stop: a radio group's checked radio, else the control itself. */
const focusStop = (root: Element, el: HTMLElement) => {
  const checked =
    el instanceof HTMLInputElement && el.type === 'radio' && el.name
      ? [...root.querySelectorAll<HTMLInputElement>('input[type="radio"]:checked')].find((r) => r.name === el.name)
      : undefined
  ;(checked ?? el).focus()
}

/**
 * Tab and Shift+Tab wrap inside the wizard (it is the whole window): Shift+Tab on the first control, or from before
 * it (the landed step heading), goes to the last control; Tab on the last control goes to the first.
 */
function wrapTab(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey) return
  const root = e.currentTarget
  const all = focusableIn(root)
  if (!all.length) return
  const at = document.activeElement
  const first = all[0]
  const last = all[all.length - 1]
  if (e.shiftKey) {
    const beforeFirst = !!at && !all.includes(at as HTMLElement) && !!(first.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_PRECEDING)
    if (sameStop(at, first) || beforeFirst) {
      e.preventDefault()
      focusStop(root, last)
    }
  } else if (sameStop(at, last)) {
    e.preventDefault()
    focusStop(root, first)
  }
}

function AgentForm({
  name,
  cfg,
  keyValue,
  onChange,
  onKey
}: {
  name: string
  cfg: AgentConfig
  keyValue: string
  onChange: (c: AgentConfig) => void
  onKey: (k: string) => void
}) {
  return (
    <div className="col">
      <h3>{name}</h3>
      <label>
        Preset
        <select
          value=""
          onChange={(e) => {
            const p = PRESETS[Number(e.target.value)]
            if (p) onChange({ ...cfg, provider: p.provider, baseUrl: p.baseUrl, model: p.model || cfg.model })
          }}
        >
          <option value="">Choose a provider…</option>
          {PRESETS.map((p, i) => (
            <option key={p.label} value={i}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        API type
        <select value={cfg.provider} onChange={(e) => onChange({ ...cfg, provider: e.target.value as AgentConfig['provider'] })}>
          <option value="openai_compat">OpenAI-compatible chat completions</option>
          <option value="anthropic">Anthropic Messages</option>
        </select>
      </label>
      <label>
        Base URL
        <input value={cfg.baseUrl} onChange={(e) => onChange({ ...cfg, baseUrl: e.target.value })} />
      </label>
      <label>
        Model
        <input value={cfg.model} placeholder="e.g. gemini-2.5-flash" onChange={(e) => onChange({ ...cfg, model: e.target.value })} />
      </label>
      <label>
        API key {cfg.apiKeyMasked && <span>(saved: {cfg.apiKeyMasked}; leave blank to keep)</span>}
        <input type="password" value={keyValue} onChange={(e) => onKey(e.target.value)} autoComplete="off" />
      </label>
    </div>
  )
}

export function SetupScreen({ mode, config, onDone }: { mode: 'wizard' | 'settings'; config: AppConfig; onDone: (saved: AppConfig) => void }) {
  const [cfg, setCfg] = useState<AppConfig>(config)
  const [keys, setKeys] = useState<Keys>({ marker: '', generator: '', appeal: '' })
  const [step, setStep] = useState(0)
  const [tests, setTests] = useState<ConnectionTestResult[] | null>(null)
  // Announced through status regions; cleared when an action starts so a repeated message is announced again.
  const [testStatus, setTestStatus] = useState('')
  const [saveStatus, setSaveStatus] = useState('')
  // Successful saves so far: the Scheduling section fetches its workload estimate again after each.
  const [saves, setSaves] = useState(0)
  // Why a Settings section can't be saved now (a field holds an invalid value), by section; checked by Save settings
  // and Test connections alike, since both save.
  const [problems, setProblems] = useState<Record<string, string | null>>({})
  const problem = Object.values(problems).find((p) => !!p) ?? null
  const setProblem = (section: string, p: string | null) => setProblems((ps) => (ps[section] === p ? ps : { ...ps, [section]: p }))
  const stepRef = useRef<HTMLDivElement>(null)
  const shownStep = useRef(step)
  // After Back / Next, focus lands on the new step's heading (its panel title), not the first render.
  useEffect(() => {
    if (shownStep.current === step) return
    shownStep.current = step
    const heading = stepRef.current?.querySelector<HTMLElement>('h3')
    if (heading) landOn(heading)
  }, [step])
  // Only Laya is calibrated; Jev uses fixed thresholds for every model version.
  const needsRecalibration =
    cfg.marker.kind === 'laya' &&
    (cfg.marker.kind !== config.marker.kind || cfg.marker.layaUrl !== config.marker.layaUrl || cfg.marker.layaModel !== config.marker.layaModel)

  const persist = async (setupComplete: boolean) => {
    for (const k of ['marker', 'generator', 'appeal'] as const) {
      if (keys[k]) await call('config:setKey', k, keys[k])
    }
    setKeys({ marker: '', generator: '', appeal: '' })
    const saved = await call('config:save', { ...cfg, setupComplete })
    setCfg(saved)
    setSaves((n) => n + 1)
    return saved
  }

  const test = useAction(async () => {
    if (problem) {
      // Empty the status region first (flushed, not batched with the next line) so a repeated refusal is announced
      // again. The status says it all: no error is thrown, so no second notice repeats it.
      flushSync(() => setTestStatus(''))
      setTestStatus(`Connections not tested: ${problem}`)
      return undefined
    }
    setTestStatus('Testing connections…')
    try {
      await persist(config.setupComplete)
      const r = await call('config:test')
      setTests(r)
      setTestStatus(testSummary(r))
      return r
    } catch (e) {
      setTestStatus(`Connection test failed: ${errorText(e)}`)
      throw e
    }
  })
  const finish = useAction(async () => {
    if (problem) {
      // As Test connections does: emptied first (flushed) so a repeated refusal is announced again, and not thrown,
      // so the status is its only notice.
      flushSync(() => setSaveStatus(''))
      setSaveStatus(`Settings not saved: ${problem}`)
      return
    }
    setSaveStatus('')
    try {
      const saved = await persist(true)
      if (mode === 'settings') setSaveStatus('Settings saved.')
      onDone(saved)
    } catch (e) {
      setSaveStatus(`Settings not saved: ${errorText(e)}`)
      throw e
    }
  })
  // Busy buttons stay focusable (a disabled button drops keyboard focus): marked unavailable, presses ignored.
  const runTest = () => void (test.busy || test.run())
  const runFinish = () => void (finish.busy || finish.run())

  const setAgent = (a: AgentName) => (c: AgentConfig) => setCfg({ ...cfg, agents: { ...cfg.agents, [a]: c } })
  const allPassed = !!tests && tests.every((t) => t.ok)

  const markerStep = (
    <Panel title="Marker">
      <p className="small muted">The marker answers each yes/no check about your answers. Jev is a paid hosted API; Laya is open source and runs on your machine.</p>
      <div>
        <Segmented name="marker-kind" label="Marker" value={cfg.marker.kind} options={MARKER_KINDS} onChange={(kind) => setCfg({ ...cfg, marker: { ...cfg.marker, kind } })} />
      </div>
      {cfg.marker.kind === 'jev' ? (
        <div className="grid2" style={{ marginTop: 10 }}>
          <label>
            TypeSafe API key {cfg.marker.apiKeyMasked && <span>(saved: {cfg.marker.apiKeyMasked})</span>}
            <input type="password" value={keys.marker} onChange={(e) => setKeys({ ...keys, marker: e.target.value })} autoComplete="off" />
          </label>
          <label>
            Pinned model version
            <input value={cfg.marker.jevModel} onChange={(e) => setCfg({ ...cfg, marker: { ...cfg.marker, jevModel: e.target.value } })} />
          </label>
        </div>
      ) : (
        <div className="col" style={{ marginTop: 10 }}>
          <div className="grid2">
            <label>
              Laya server URL
              <input value={cfg.marker.layaUrl} onChange={(e) => setCfg({ ...cfg, marker: { ...cfg.marker, layaUrl: e.target.value } })} />
            </label>
            <label>
              Checkpoint (pinned on every request)
              <select value={cfg.marker.layaModel} onChange={(e) => setCfg({ ...cfg, marker: { ...cfg.marker, layaModel: e.target.value } })}>
                <option value="english">english</option>
                <option value="multilingual">multilingual</option>
                <option value="typed-decisions">typed-decisions</option>
              </select>
            </label>
          </div>
          <div className="notice warn small">
            Experimental. Out of the box, Laya credits very few correct answers on our calibration set, so calibration will likely
            warn and many reviews will need manual marking or appeals. Use Jev for reliable auto-marking.
          </div>
          <div className="notice info small">
            Viva Recall does not install Laya. Run it yourself, for example on Apple Silicon:
            <pre className="mono">{'pip install "laya-mlx[serve]"\nLAYA_HOST=127.0.0.1 laya-mlx-serve'}</pre>
            or anywhere with Python: <span className="mono">pip install &quot;laya[serve]&quot; &amp;&amp; laya-serve</span>
          </div>
        </div>
      )}
      {mode === 'settings' && needsRecalibration && (
        <div className="notice warn">Changing the marker requires a new calibration before answers can be auto-marked.</div>
      )}
    </Panel>
  )

  const agentsStep = (
    <Panel title="LLM agents">
      <p className="small muted">
        The check generator writes yes/no checks from each card. The appeal agent talks disputes through with you. Any OpenAI-compatible
        endpoint works, including Gemini&apos;s free tier.
      </p>
      <label className="inline">
        <input type="checkbox" checked={cfg.shareAgentConfig} onChange={(e) => setCfg({ ...cfg, shareAgentConfig: e.target.checked })} />
        Use the same settings for all agents
      </label>
      <div className={cfg.shareAgentConfig ? '' : 'grid2'}>
        <AgentForm
          name={cfg.shareAgentConfig ? 'All agents' : 'Check generator'}
          cfg={cfg.agents.generator}
          keyValue={keys.generator}
          onChange={setAgent('generator')}
          onKey={(k) => setKeys({ ...keys, generator: k })}
        />
        {!cfg.shareAgentConfig && (
          <AgentForm name="Appeal agent" cfg={cfg.agents.appeal} keyValue={keys.appeal} onChange={setAgent('appeal')} onKey={(k) => setKeys({ ...keys, appeal: k })} />
        )}
      </div>
      <label style={{ marginTop: 10, maxWidth: 240 }}>
        Concurrent generations
        <input
          className="number-field"
          type="number"
          min={1}
          max={8}
          value={cfg.generationConcurrency}
          onChange={(e) => setCfg({ ...cfg, generationConcurrency: Math.max(1, Math.min(8, Number(e.target.value) || 1)) })}
        />
      </label>
      <label style={{ marginTop: 10, maxWidth: 240 }}>
        Default multiple-choice options
        <select value={cfg.mcqDefaultOptions} onChange={(e) => setCfg({ ...cfg, mcqDefaultOptions: Number(e.target.value) })}>
          {[2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="small muted">Rows a new multiple-choice card starts with, the answer included.</span>
      </label>
    </Panel>
  )

  const testStep = (
    <Panel
      title="Connection test"
      actions={
        <button className="btn" aria-disabled={test.busy || undefined} aria-describedby={tests ? undefined : 'settings-test-cost'} onClick={runTest}>
          {test.busy ? 'Testing…' : 'Test connections'}
        </button>
      }
    >
      <p className="settings-status" role="status">
        {testStatus}
      </p>
      <ErrorNotice error={test.error} />
      {!tests && (
        <p>
          <ModelCallNote id="settings-test-cost">{TEST_COST_NOTE}</ModelCallNote>
        </p>
      )}
      {tests && (
        <table>
          <tbody>
            {tests.map((t) => (
              <tr key={t.target}>
                <td style={{ width: 110 }}>{t.target}</td>
                <td>
                  <span className={`badge ${t.ok ? 'ok' : 'bad'}`}>{t.ok ? 'Pass' : 'Fail'}</span>
                </td>
                <td className="small">{t.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  )

  const marker = cfg.marker.kind === 'jev' ? 'TypeSafe (Jev)' : `Laya at ${cfg.marker.layaUrl}`
  const gen = `${cfg.agents.generator.model || '(no model)'} at ${cfg.agents.generator.baseUrl}`
  const app = cfg.shareAgentConfig ? gen : `${cfg.agents.appeal.model || '(no model)'} at ${cfg.agents.appeal.baseUrl}`
  const disclosureStep = (
    <Panel title="What leaves your machine">
      <ul>
        <li>
          <b>Check generator</b> ({gen}): each card&apos;s question and answer.
        </li>
        <li>
          <b>Appeal agent</b> ({app}): the disputed card, its checks, your answer and the chat.
        </li>
        <li>
          <b>Marker</b> ({marker}): the question and your study answer for every review.
          {cfg.marker.kind === 'laya' && ' Laya runs on your own machine, so marking stays local.'}
        </li>
      </ul>
      <p className="muted small">API keys are encrypted with your operating system&apos;s key storage and never shown again in full.</p>
    </Panel>
  )

  if (mode === 'settings') {
    return (
      <div className="settings-screen">
        <h1>Settings</h1>
        {/* Applies on pick; not part of the saved app config, so Save settings isn't needed. */}
        <Panel title="Appearance">
          <ThemeControl />
        </Panel>
        <LimitSettings
          value={cfg.limits}
          onChange={(limits) => {
            setProblem('limits', limits ? null : `Daily limits: ${LIMIT_RANGE_ERROR}`)
            if (limits) setCfg((c) => ({ ...c, limits }))
          }}
        />
        <SchedulingSettings
          refreshKey={saves}
          value={cfg.fsrs ?? DEFAULT_FSRS_SETTINGS}
          onChange={(fsrs, p) => {
            setProblem('scheduling', p)
            if (fsrs) setCfg((c) => ({ ...c, fsrs }))
          }}
        />
        <LeechSettings
          value={cfg.leech}
          onChange={(leech) => {
            setProblem('leech', leech ? null : `Leech threshold: ${LEECH_RANGE_ERROR}`)
            if (leech) setCfg((c) => ({ ...c, leech }))
          }}
        />
        {markerStep}
        {agentsStep}
        {testStep}
        {disclosureStep}
        {/* Backups (T-069): its actions apply at once; only the keep-days field is saved with Save settings. */}
        <BackupsPanel
          keepDays={cfg.backups?.keepDays ?? 7}
          onKeepDaysChange={(keepDays) => setCfg((c) => ({ ...c, backups: { ...c.backups, keepDays } }))}
        />
        <ErrorNotice error={finish.error} />
        <button className="btn primary" aria-disabled={finish.busy || undefined} onClick={runFinish}>
          Save settings
        </button>
        <p className="settings-status" role="status">
          {saveStatus}
        </p>
      </div>
    )
  }

  const steps = ['Marker', 'Agents', 'Test', 'Finish']
  return (
    <div onKeyDown={wrapTab}>
      <h1>Set up Viva Recall</h1>
      <div className="steps">
        {steps.map((s, i) => (
          <span key={s} className={i === step ? 'on' : ''} aria-current={i === step ? 'step' : undefined}>
            {i + 1}. {s}
          </span>
        ))}
      </div>
      <div className="setup-step" ref={stepRef}>
        {[markerStep, agentsStep, testStep, disclosureStep][step]}
      </div>
      <ErrorNotice error={finish.error} />
      <div className="row">
        {step > 0 && (
          <button className="btn" onClick={() => setStep(step - 1)}>
            Back
          </button>
        )}
        {step < 3 && (
          <button className="btn primary" disabled={step === 2 && !allPassed} onClick={() => setStep(step + 1)}>
            {step === 2 && !allPassed ? 'All tests must pass' : 'Next'}
          </button>
        )}
        {step === 3 && (
          <button className="btn primary" disabled={!allPassed} aria-disabled={finish.busy || undefined} onClick={runFinish}>
            {cfg.marker.kind === 'laya' ? 'Finish and calibrate' : 'Finish'}
          </button>
        )}
      </div>
    </div>
  )
}
