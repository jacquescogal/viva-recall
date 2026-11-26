import { act } from '@testing-library/react'

/**
 * Lets pending React work and IPC promises finish before a negative assertion ("nothing more was
 * sent", "the pane did not reopen"): flushes effects and microtasks inside act(), then waits one
 * macrotask so a stray effect's request has had its turn. Use it instead of an ad hoc setTimeout.
 * Under fake timers, advance them yourself instead: this waits on a real macrotask.
 */
export async function settle(): Promise<void> {
  await act(async () => {})
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)))
}
