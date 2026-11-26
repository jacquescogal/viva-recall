import type { App, Session } from 'electron'
import { guardMainFetch, StubLlm, StubMarker, type BlockedRequest } from './stubs'
import { loadFixture, seedE2eFixture, type SeedTarget } from './seed'
import type { E2eSwitch } from './switch'

/** What the e2e runner reads back with `electronApp.evaluate(() => globalThis.__vivaRecallE2e)`. */
export interface E2eProbe {
  blocked: BlockedRequest[]
  markerCalls: () => number
  llmCalls: () => number
  /** Holds the stub marker's requests until released (the exam marking screen mid-way). */
  holdMarker: () => void
  releaseMarker: () => void
}

export interface E2eRun {
  stubs: { marker: StubMarker; llm: StubLlm }
  guardRenderer(s: Session): void
  seed(t: SeedTarget): void
  /** Records a link the app would open in the system browser, instead of opening it. */
  blockExternal(url: string): void
}

/** Where the e2e switch keeps its guard: `fetch` is replaced, `__vivaRecallE2e` is the runner's probe. */
type Host = { fetch: typeof fetch; __vivaRecallE2e?: E2eProbe }

/**
 * Applies the e2e switch: a throwaway user-data directory, stubbed marker and agents, and every outbound
 * HTTP(S) request refused and recorded. Only called when readE2eSwitch returned a switch.
 */
export function startE2e(app: Pick<App, 'setPath'>, sw: E2eSwitch, host: Host = globalThis as Host): E2eRun {
  app.setPath('userData', sw.userDataDir)
  const blocked: BlockedRequest[] = []
  guardMainFetch(host, blocked)
  const stubs = { marker: new StubMarker(), llm: new StubLlm() }
  host.__vivaRecallE2e = {
    blocked,
    markerCalls: () => stubs.marker.calls,
    llmCalls: () => stubs.llm.calls,
    holdMarker: () => stubs.marker.hold(),
    releaseMarker: () => stubs.marker.release()
  }
  return {
    blockExternal(url) {
      blocked.push({ via: 'external', url })
    },
    stubs,
    guardRenderer(s) {
      s.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (details, cb) => {
        blocked.push({ via: 'renderer', url: details.url })
        cb({ cancel: true })
      })
    },
    seed(t) {
      seedE2eFixture(t, loadFixture(sw.fixtureFile))
    }
  }
}
