import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, EVENTS } from '@shared/ipc'

const allowedChannels = new Set(Object.keys(CHANNELS))
const allowedEvents = new Set<string>(Object.values(EVENTS))

contextBridge.exposeInMainWorld('api', {
  invoke(channel: string, args: unknown[]) {
    if (!allowedChannels.has(channel)) return Promise.reject(new Error(`unknown channel ${channel}`))
    return ipcRenderer.invoke(channel, args)
  },
  on(event: string, cb: (payload: unknown) => void) {
    if (!allowedEvents.has(event)) throw new Error(`unknown event ${event}`)
    const listener = (_e: unknown, payload: unknown) => cb(payload)
    ipcRenderer.on(event, listener)
    return () => ipcRenderer.removeListener(event, listener)
  }
})
