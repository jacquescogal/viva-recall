export interface PreloadApi {
  invoke(channel: string, args: unknown[]): Promise<unknown>
  on(event: string, cb: (payload: unknown) => void): () => void
}

declare global {
  interface Window {
    api: PreloadApi
  }
}
