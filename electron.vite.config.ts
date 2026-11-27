import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': resolve('src/shared') } },
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          // Forked as its own process to read a deck package's collection (see readCollectionInChild.ts).
          collectionReader: resolve('src/main/import/package/collectionReader.ts'),
          // Run as a worker thread to decode a deck package's Zstandard streams (see zstdDecoder.ts).
          zstdWorker: resolve('src/main/import/package/zstdWorker.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: { '@shared': resolve('src/shared') } }
  },
  renderer: {
    root: 'src/renderer',
    resolve: { alias: { '@shared': resolve('src/shared') } },
    plugins: [react()],
    build: {
      // Font files (KaTeX's maths fonts) are always emitted as files: an inlined data: URL would be blocked by the
      // CSP, which allows fonts only from 'self'. Other assets keep Vite's default limit.
      assetsInlineLimit: (file: string) => (/\.(woff2?|ttf|otf)$/i.test(file) ? false : undefined)
    }
  }
})
