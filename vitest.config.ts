import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'
import { TEST_COLLECTION_READER, TEST_PACKAGE_WORKER, TEST_SOURCE_READER, TEST_ZSTD_WORKER } from './src/main/testing/buildCollectionReader'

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
    // Builds the deck package collection reader, which readPackage forks as a separate process, and the source reader,
    // which readSource forks, for the tests. Set VR_COLLECTION_READER=out/main/collectionReader.js (or
    // VR_SOURCE_READER=out/main/sourceReader.js) to test the app build's reader instead.
    globalSetup: ['src/main/testing/buildCollectionReader.ts'],
    env: {
      VR_COLLECTION_READER: process.env.VR_COLLECTION_READER || TEST_COLLECTION_READER,
      VR_ZSTD_WORKER: process.env.VR_ZSTD_WORKER || TEST_ZSTD_WORKER,
      VR_PACKAGE_WORKER: process.env.VR_PACKAGE_WORKER || TEST_PACKAGE_WORKER,
      VR_SOURCE_READER: process.env.VR_SOURCE_READER || TEST_SOURCE_READER
    },
    setupFiles: ['src/main/testing/proxySetup.ts', 'src/renderer/src/testing/setup.ts']
  }
})
