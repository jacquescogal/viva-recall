import type { Args, Channel, IpcError } from '@shared/ipc'
import type { buildHandlers } from '../../main/ipc'

type Handlers = ReturnType<typeof buildHandlers>
export type Returns<C extends Channel> = Awaited<ReturnType<Handlers[C]>>

export class ApiError extends Error {
  constructor(
    message: string,
    /** IpcError.code, when the main process sent one. */
    readonly code?: string
  ) {
    super(message)
  }
}

/** Typed IPC call. Main-process errors come back as values and are rethrown here. */
export async function call<C extends Channel>(channel: C, ...args: Args<C>): Promise<Returns<C>> {
  const res = (await window.api.invoke(channel, args as unknown[])) as Returns<C> | IpcError
  if (res && typeof res === 'object' && '__ipcError' in res) throw new ApiError((res as IpcError).message, (res as IpcError).code)
  return res as Returns<C>
}

export function on(event: string, cb: (payload: unknown) => void): () => void {
  return window.api.on(event, cb)
}
