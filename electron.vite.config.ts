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
          zstdWorker: resolve('src/main/import/package/zstdWorker.ts'),
          // Run as a worker thread to read, check and plan a deck package import (see session.ts).
          packageWorker: resolve('src/main/import/package/packageWorker.ts'),
          // Forked as its own process to read a source file for writing cards (see sources/readSource.ts). pdfjs-dist,
          // a devDependency, is bundled with it (as chunks it loads only for a PDF), so the packaged app needs no copy
          // of the package.
          sourceReader: resolve('src/main/import/sources/sourceReader.ts')
        },
        // Shared chunks sit next to the entries, not in chunks/: code that finds a script with join(__dirname, …)
        // (zstdWorker.js, collectionReader.js, packageWorker.js, sourceReader.js) must see out/main as __dirname
        // wherever it lands.
        output: { chunkFileNames: '[name]-[hash].js' }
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
