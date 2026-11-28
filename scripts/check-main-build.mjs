#!/usr/bin/env node
/**
 * Checks the main-process build (out/main) after `electron-vite build`: every script the main process starts by
 * path (a worker thread or a child process, found with join(__dirname, '<name>.js')) must exist in out/main, and every
 * built file naming one must sit directly in out/main, so its __dirname is out/main. A shared chunk emitted into a
 * subfolder would look for the script there and fail only at run time. Every relative require or import in a built
 * file (an entry loading a shared chunk, the source reader loading its pdfjs chunks only when it reads a PDF) must
 * name a file that exists inside out/main, so a chunk loaded lazily can't be missing from the build. Run by
 * `npm run e2e`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'out', 'main')
const SCRIPTS = ['collectionReader.js', 'zstdWorker.js', 'packageWorker.js', 'sourceReader.js']

const files = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]))
const problems = []
if (!existsSync(out)) problems.push(`${out} is missing: run electron-vite build first`)
else {
  for (const s of SCRIPTS) if (!existsSync(join(out, s))) problems.push(`out/main/${s} is missing`)
  const named = new Map(SCRIPTS.map((s) => [s, []]))
  for (const f of files(out).filter((f) => f.endsWith('.js'))) {
    const text = readFileSync(f, 'utf8')
    for (const s of SCRIPTS) {
      if (!text.includes(`"${s}"`) && !text.includes(`'${s}'`)) continue
      named.get(s).push(relative(out, f))
      if (dirname(f) !== out) problems.push(`${relative(root, f)} names ${s} but is not directly in out/main, so __dirname would miss it`)
    }
  }
  // Relative requires and dynamic imports, as Rollup writes them in CommonJS output.
  const RELATIVE = /\b(?:require|import)\(\s*(["'])(\.{1,2}\/[^"']+)\1\s*\)/g
  let relatives = 0
  for (const f of files(out).filter((f) => f.endsWith('.js'))) {
    for (const [, , spec] of readFileSync(f, 'utf8').matchAll(RELATIVE)) {
      relatives++
      const target = resolve(dirname(f), spec)
      const inside = !relative(out, target).startsWith('..')
      if (!inside) problems.push(`${relative(root, f)} requires ${spec}, which is outside out/main`)
      else if (!existsSync(target) && !existsSync(`${target}.js`)) problems.push(`${relative(root, f)} requires ${spec}, which is missing`)
    }
  }
  if (!relatives) problems.push('no built file in out/main requires another: the relative require check found nothing to check')
  // The app starts every one of them, so some built file must name each.
  for (const [s, by] of named) if (!by.length) problems.push(`no file in out/main names ${s}`)
  if (!problems.length) {
    for (const [s, by] of named) console.log(`check-main-build: ${s} found by ${by.join(', ')}`)
    console.log(`check-main-build: ${relatives} relative requires all resolve inside out/main`)
  }
}
if (problems.length) {
  for (const p of problems) console.error(`check-main-build: ${p}`)
  process.exit(1)
}
