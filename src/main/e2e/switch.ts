import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { isAbsolute, relative } from 'node:path'

/**
 * The e2e-only switch. `npm run e2e` sets VIVA_RECALL_E2E=1 plus a throwaway user-data directory and a
 * fixture file; the main process then seeds that fixture, stubs the marker and agents, and refuses all
 * outbound HTTP(S). Without the flag, or in a packaged app, this returns null and nothing changes.
 */
export const E2E_FLAG = 'VIVA_RECALL_E2E'
export const E2E_USER_DATA = 'VIVA_RECALL_E2E_USER_DATA'
export const E2E_FIXTURE = 'VIVA_RECALL_E2E_FIXTURE'

export interface E2eSwitch {
  userDataDir: string
  fixtureFile: string
}

/** True when `dir` resolves (symlinks followed) to a path strictly inside `parent`. */
export function isInside(dir: string, parent: string): boolean {
  let real: string
  let realParent: string
  try {
    real = realpathSync(dir)
    realParent = realpathSync(parent)
  } catch {
    return false
  }
  const rel = relative(realParent, real)
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)
}

export function readE2eSwitch(env: Record<string, string | undefined>, isPackaged: boolean, tempDir = tmpdir()): E2eSwitch | null {
  if (isPackaged || env[E2E_FLAG] !== '1') return null
  const userDataDir = env[E2E_USER_DATA]
  const fixtureFile = env[E2E_FIXTURE]
  // Fail loudly rather than run e2e against the real user-data directory: seeding overwrites the config.
  if (!userDataDir || !isAbsolute(userDataDir)) throw new Error(`${E2E_FLAG}=1 needs an absolute ${E2E_USER_DATA}`)
  if (!isInside(userDataDir, tempDir)) {
    throw new Error(`${E2E_FLAG}=1 refuses ${E2E_USER_DATA}=${userDataDir}: it must be an existing directory inside the temp directory (${tempDir})`)
  }
  if (!fixtureFile || !isAbsolute(fixtureFile)) throw new Error(`${E2E_FLAG}=1 needs an absolute ${E2E_FIXTURE}`)
  return { userDataDir, fixtureFile }
}
