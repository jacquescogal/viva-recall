import { resolve } from 'node:path'
import { ESLint } from 'eslint'
import { describe, expect, it } from 'vitest'

// Lints source strings with the project's eslint.config.mjs, as `npm run lint` would.
const root = resolve(__dirname, '../..')
const lint = async (code: string) => {
  const [result] = await new ESLint({ cwd: root }).lintText(code, {
    filePath: resolve(root, 'src/renderer/src/components/LintFixture.tsx')
  })
  return result.messages
}

describe('eslint config', () => {
  it('reports a conditionally called hook as a rules-of-hooks error', async () => {
    const messages = await lint(`import { useState } from 'react'
export function Fixture({ on }: { on: boolean }) {
  if (on) {
    const [n] = useState(0)
    return <p>{n}</p>
  }
  return null
}
`)
    expect(messages).toContainEqual(expect.objectContaining({ ruleId: 'react-hooks/rules-of-hooks', severity: 2 }))
  })

  it('reports a missing effect dependency as a warning only', async () => {
    const messages = await lint(`import { useEffect } from 'react'
export function Fixture({ n }: { n: number }) {
  useEffect(() => console.log(n), [])
  return null
}
`)
    expect(messages).toContainEqual(expect.objectContaining({ ruleId: 'react-hooks/exhaustive-deps', severity: 1 }))
    expect(messages.filter((m) => m.severity === 2)).toEqual([])
  })

  it('ignores build output and tool state but not source', async () => {
    const eslint = new ESLint({ cwd: root })
    for (const dir of ['out', 'dist', '.foreman', 'coverage', 'node_modules']) {
      expect(await eslint.isPathIgnored(resolve(root, dir, 'some/file.js')), dir).toBe(true)
    }
    expect(await eslint.isPathIgnored(resolve(root, 'src/main/index.ts'))).toBe(false)
  })
})
