/**
 * Shared vitest setup for renderer component tests (`*.test.tsx`, run in jsdom). It is also loaded
 * for the node suites, where there is no `window` and it does nothing.
 */
import { afterEach } from 'vitest'

if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react')

  // jsdom has no matchMedia; components that read the OS colour scheme get "prefers light".
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: false,
        media: query,
        onchange: null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        addListener: () => undefined,
        removeListener: () => undefined,
        dispatchEvent: () => false
      }) as MediaQueryList
  }
  // jsdom has no layout, so scrolling is a no-op (the chat panes scroll to their last message).
  if (!Element.prototype.scrollTo) Element.prototype.scrollTo = () => undefined
  // jsdom has no CSS.escape; user-event needs it to walk a radio group with the arrow keys.
  if (!window.CSS?.escape) {
    const escape = (value: string) => value.replace(/[^\w-]/g, (c) => `\\${c}`)
    Object.defineProperty(window, 'CSS', { value: { ...window.CSS, escape }, configurable: true })
  }

  afterEach(() => {
    cleanup()
    // Every test installs its own bridge with stubApi().
    delete (window as Partial<Window>).api
    window.localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })
}
