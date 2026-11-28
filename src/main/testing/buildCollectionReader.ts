import { readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

/**
 * Vitest global setup: bundles the deck package collection reader (collectionReader.ts) into one CommonJS file, as
 * electron-vite does for the app, so readPackage can fork it under Electron-as-Node during the tests. vitest.config.ts
 * points `VR_COLLECTION_READER` at the result. The source reader (sourceReader.ts) is bundled the same way.
 *
 * Each test run builds into a folder of its own (by the pid of the vitest process, which loads both the config and
 * this setup), so suites run at the same time in one checkout don't empty each other's bundles mid-run.
 */
const CACHE = resolve(__dirname, '../../../node_modules/.cache/viva-recall-test')
const RUN = join(CACHE, `run-${process.pid}`)
export const TEST_COLLECTION_READER = join(RUN, 'collectionReader.js')
/** The deck package import session's worker thread (packageWorker.ts), bundled the same way. */
export const TEST_PACKAGE_WORKER = join(RUN, 'packageWorker.js')
/** The deck package Zstandard worker thread (zstdWorker.ts), bundled the same way. */
export const TEST_ZSTD_WORKER = join(RUN, 'zstdWorker.js')
/** The source reader (sources/sourceReader.ts), which readSource forks, bundled the same way. */
export const TEST_SOURCE_READER = join(RUN, 'sourceReader.js')

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Removes the folders of runs that are no longer running (one killed before its teardown), and older layouts. */
function pruneStale(): void {
  let names: string[]
  try {
    names = readdirSync(CACHE)
  } catch {
    return
  }
  for (const name of names) {
    const pid = /^run-(\d+)$/.exec(name)?.[1]
    if (pid && alive(Number(pid))) continue
    rmSync(join(CACHE, name), { recursive: true, force: true })
  }
}

export default async function setup(): Promise<() => void> {
  pruneStale()
  // Loaded here, not at the top: vitest.config.ts imports this file for the path, and vite's ESM build must be used.
  const { build } = await import('vite')
  await build({
    configFile: false,
    logLevel: 'warn',
    build: {
      ssr: resolve(__dirname, '../import/package/collectionReader.ts'),
      outDir: dirname(TEST_COLLECTION_READER),
      emptyOutDir: true,
      target: 'node20',
      minify: false,
      rollupOptions: {
        external: ['better-sqlite3'],
        output: { format: 'cjs', entryFileNames: 'collectionReader.js' }
      }
    }
  })
  await build({
    configFile: false,
    logLevel: 'warn',
    build: {
      ssr: resolve(__dirname, '../import/package/zstdWorker.ts'),
      outDir: dirname(TEST_ZSTD_WORKER),
      emptyOutDir: false,
      target: 'node20',
      minify: false,
      rollupOptions: { external: ['fzstd'], output: { format: 'cjs', entryFileNames: 'zstdWorker.js' } }
    }
  })
  // It finds the collection reader and the zstd worker through VR_COLLECTION_READER and VR_ZSTD_WORKER, which its
  // thread inherits from the test process.
  await build({
    configFile: false,
    logLevel: 'warn',
    resolve: { alias: { '@shared': resolve(__dirname, '../../shared') } },
    build: {
      ssr: resolve(__dirname, '../import/package/packageWorker.ts'),
      outDir: dirname(TEST_PACKAGE_WORKER),
      emptyOutDir: false,
      target: 'node20',
      minify: false,
      rollupOptions: {
        external: ['better-sqlite3', 'fzstd', 'fflate', 'ts-fsrs', 'zod'],
        output: { format: 'cjs', entryFileNames: 'packageWorker.js' }
      }
    }
  })
  // pdfjs-dist is bundled into the reader, as in the app build (it is a devDependency, which externalizeDepsPlugin
  // leaves in the bundle).
  await build({
    configFile: false,
    logLevel: 'warn',
    ssr: { noExternal: ['pdfjs-dist'] },
    build: {
      ssr: resolve(__dirname, '../import/sources/sourceReader.ts'),
      outDir: dirname(TEST_SOURCE_READER),
      emptyOutDir: false,
      target: 'node20',
      minify: false,
      rollupOptions: { external: ['fflate'], output: { format: 'cjs', entryFileNames: 'sourceReader.js' } }
    }
  })
  return () => rmSync(RUN, { recursive: true, force: true })
}
