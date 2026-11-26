import type { Args, Channel, IpcError } from '@shared/ipc'
import type { PreloadApi } from '../../../preload/api'

/**
 * A stand-in for one IPC channel in a component test. It gets the channel's typed arguments and
 * returns (or resolves to) what the main process would. Return `ipcError(...)` for a main-process
 * error; throw to simulate an IPC transport failure. Results are not type-checked against the real
 * handlers, so fixtures can be partial: give only the fields the component reads.
 */
export type ChannelStub<C extends Channel> = (...args: Args<C>) => unknown

export type ApiStubs = { [C in Channel]?: ChannelStub<C> }

export interface ApiCall {
  channel: string
  args: unknown[]
}

export interface StubbedApi {
  /** Every `invoke` made so far, in order, including calls to channels with no stub. */
  readonly calls: ApiCall[]
  /** The argument lists of every call made to `channel`. */
  callsTo<C extends Channel>(channel: C): Args<C>[]
  /** Fires a main-process event (e.g. EVENTS.cardsChanged) to every listener registered with `on`. */
  emit(event: string, payload?: unknown): void
}

/** A main-process error, as `call()` receives it over IPC; it is rethrown as ApiError with this code. */
export function ipcError(message: string, code?: string): IpcError {
  return { __ipcError: true, message, ...(code ? { code } : {}) }
}

/**
 * Installs a fake `window.api` (the preload bridge) for the current test, serving each channel
 * from `stubs`. A channel with no stub answers with an IpcError naming it, so a missing stub shows
 * up as an error in the component instead of a hang. The stub is removed after each test by the
 * shared setup file, so every test starts without one.
 */
export function stubApi(stubs: ApiStubs = {}): StubbedApi {
  const calls: ApiCall[] = []
  const listeners = new Map<string, Set<(payload: unknown) => void>>()
  const api: PreloadApi = {
    async invoke(channel, args) {
      calls.push({ channel, args })
      const stub = (stubs as Record<string, ((...a: unknown[]) => unknown) | undefined>)[channel]
      if (!stub) return ipcError(`No window.api stub for ${channel}`)
      return await stub(...args)
    },
    on(event, cb) {
      const set = listeners.get(event) ?? new Set()
      set.add(cb)
      listeners.set(event, set)
      return () => set.delete(cb)
    }
  }
  window.api = api
  return {
    calls,
    callsTo: <C extends Channel>(channel: C) => calls.filter((c) => c.channel === channel).map((c) => c.args as Args<C>),
    emit: (event, payload) => listeners.get(event)?.forEach((cb) => cb(payload))
  }
}
