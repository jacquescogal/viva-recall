#!/usr/bin/env node
// Builds THIRD_PARTY_NOTICES.md for every package that ships in the app,
// and fails if any of them has a licence outside the allow-list.
//
//   node scripts/third-party-notices.mjs          write the notices file
//   node scripts/third-party-notices.mjs --check  verify licences + that the file is current
//
// "Ships" means: runtime `dependencies`, plus devDependencies that Vite
// bundles into the app (BUNDLED below), plus everything they pull in.
// pdfjs-dist's optional canvas module is neither bundled nor shipped. Code a
// package embeds from another (EMBEDDED below) gets its own notice.
// Electron and Chromium are covered by electron-builder, which copies
// LICENSE.electron.txt and LICENSES.chromium.html into the packaged app.

import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(root, 'THIRD_PARTY_NOTICES.md')

// Bundled by Vite even though they are devDependencies: react, react-dom and
// katex into the renderer, pdfjs-dist into the source reader (out/main).
const BUNDLED = ['react', 'react-dom', 'katex', 'pdfjs-dist']

// Optional dependencies of bundled packages that are never loaded or shipped,
// by the package that depends on them (the same name reached from any other
// package still ships): the source reader refuses pdfjs-dist's native canvas
// (sourceReader.ts), and the stream polyfill is only needed on Node versions
// older than Electron's.
const NOT_SHIPPED = new Map([['pdfjs-dist', new Set(['@napi-rs/canvas', 'node-readable-to-web-readable-stream'])]])

// Code compiled into a shipped package's own files rather than depended on, so
// it has no package of its own to read. Each of `files` (in the `via` package)
// must hold `marker` with this version, so upgrading `via` fails the check
// until the entry is updated. The licence text is from the core-js@3.47.0 npm package.
const EMBEDDED = [
  {
    name: 'core-js',
    version: '3.47.0',
    license: 'MIT',
    repository: 'https://github.com/zloirock/core-js',
    via: 'pdfjs-dist',
    files: ['legacy/build/pdf.mjs', 'legacy/build/pdf.worker.mjs'],
    marker: /__core-js_shared__[\s\S]{0,200}?version: '([^']+)'/,
    text: `Copyright (c) 2014-2025 Denis Pushkarev, 2025 CoreJS Company

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.`
  }
]

// Permissive licences that allow shipping in proprietary software.
const ALLOWED = new Set([
  'MIT', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', '0BSD',
  'BlueOak-1.0.0', 'CC0-1.0', 'Unlicense', 'WTFPL', 'Python-2.0'
])

const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'))

function licenseOf(pkg) {
  const l = pkg.license ?? pkg.licenses
  if (Array.isArray(l)) return l.map((x) => x.type ?? x).join(' OR ')
  if (l && typeof l === 'object') return l.type
  return l ?? 'UNKNOWN'
}

// "(MIT OR WTFPL)" passes if any alternative is allowed; "A AND B" needs all.
function isAllowed(expr) {
  const e = expr.replace(/[()]/g, '').trim()
  if (/ OR /.test(e)) return e.split(/ OR /).some((x) => isAllowed(x))
  if (/ AND /.test(e)) return e.split(/ AND /).every((x) => isAllowed(x))
  return ALLOWED.has(e)
}

// Resolve a package the way Node does: nearest node_modules walking up.
function resolve(name, fromDir) {
  let dir = fromDir
  for (;;) {
    const candidate = join(dir, 'node_modules', name)
    if (existsSync(join(candidate, 'package.json'))) return candidate
    const parent = dirname(dir)
    if (parent === dir || dir === root) {
      const top = join(root, 'node_modules', name)
      return existsSync(join(top, 'package.json')) ? top : null
    }
    dir = parent
  }
}

function collect() {
  const app = readJson(join(root, 'package.json'))
  const queue = [...Object.keys(app.dependencies ?? {}), ...BUNDLED].map((n) => [n, root])
  const seen = new Map() // dir -> info
  while (queue.length) {
    const [name, from] = queue.shift()
    const dir = resolve(name, from)
    if (!dir) throw new Error(`cannot resolve ${name} from ${from} — run npm install`)
    if (seen.has(dir)) continue
    const pkg = readJson(join(dir, 'package.json'))
    const files = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)).sort()
    seen.set(dir, {
      name: pkg.name,
      version: pkg.version,
      license: licenseOf(pkg),
      repository: typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url,
      texts: files.map((f) => readFileSync(join(dir, f), 'utf8').trim())
    })
    const notShipped = NOT_SHIPPED.get(pkg.name)
    for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      if (notShipped?.has(dep)) continue
      queue.push([dep, dir])
    }
  }
  for (const e of EMBEDDED) {
    const via = [...seen.entries()].find(([, info]) => info.name === e.via)
    if (!via) throw new Error(`${e.name} is listed as embedded in ${e.via}, which doesn't ship`)
    for (const file of e.files) {
      const found = readFileSync(join(via[0], file), 'utf8').match(e.marker)?.[1]
      if (found !== e.version) {
        throw new Error(`${e.via}/${file} embeds ${e.name} ${found ?? '(not found)'}, not ${e.version}: update EMBEDDED`)
      }
    }
    seen.set(`embedded:${e.name}`, {
      name: e.name,
      version: e.version,
      license: e.license,
      repository: e.repository,
      embeddedIn: `${e.via}@${via[1].version}`,
      texts: [e.text]
    })
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
}

function render(pkgs) {
  const lines = [
    '# Third-party notices',
    '',
    'Viva Recall is proprietary software, all rights reserved (see LICENSE). It includes',
    'the third-party software listed below, each under its own licence.',
    'Electron and Chromium notices ship separately as LICENSE.electron.txt and',
    'LICENSES.chromium.html in the packaged app.',
    '',
    '<!-- Generated by scripts/third-party-notices.mjs. Do not edit by hand. -->',
    '',
    '| Package | Version | Licence |',
    '| --- | --- | --- |',
    ...pkgs.map((p) => `| ${p.name} | ${p.version} | ${p.license} |`),
    ''
  ]
  for (const p of pkgs) {
    lines.push(`## ${p.name}@${p.version}`, '', `Licence: ${p.license}`)
    if (p.embeddedIn) lines.push(`Embedded in: ${p.embeddedIn}`)
    if (p.repository) lines.push(`Source: ${p.repository.replace(/^git\+/, '')}`)
    lines.push('')
    if (p.texts.length) for (const t of p.texts) lines.push('```text', t, '```', '')
    else lines.push(`_No licence file is included in the package; it declares ${p.license}._`, '')
  }
  return lines.join('\n')
}

const pkgs = collect()
const bad = pkgs.filter((p) => !isAllowed(p.license))
if (bad.length) {
  console.error('Licences not on the allow-list:')
  for (const p of bad) console.error(`  ${p.name}@${p.version}: ${p.license}`)
  process.exit(1)
}

const text = render(pkgs)
if (process.argv.includes('--check')) {
  const current = existsSync(OUT) ? readFileSync(OUT, 'utf8') : ''
  if (current !== text) {
    console.error('THIRD_PARTY_NOTICES.md is out of date — run: npm run licenses')
    process.exit(1)
  }
  console.log(`OK: ${pkgs.length} shipped packages, all permissively licensed, notices current.`)
} else {
  writeFileSync(OUT, text)
  console.log(`Wrote THIRD_PARTY_NOTICES.md for ${pkgs.length} packages.`)
}
