import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared') } },
  // Renderer component tests are .tsx; compile their JSX with React's automatic runtime, as the app does.
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // Plain .test.ts suites run in node; renderer component tests (.test.tsx) get a DOM.
    environment: 'node',
    // environmentMatchGlobs is deprecated in vitest 3: move to `projects` (one node, one jsdom) on upgrading.
    environmentMatchGlobs: [['src/**/*.test.tsx', 'jsdom']],
    setupFiles: ['src/main/testing/proxySetup.ts', 'src/renderer/src/testing/setup.ts']
  }
})
