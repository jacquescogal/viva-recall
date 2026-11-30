import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { extractSource } from './extract'
import { MAX_SOURCE_CHARACTERS, sourceTimeoutMs } from './limits'
import { liveSourceReaders, readSource } from './readSource'
import { SOURCE_EXTENSIONS } from './registry'
import {
  encryptedPdf,
  firstExtraObject,
  flate,
  imageOnlyPdf,
  manyPagesPdf,
  pdfFile,
  pdfStream,
  pdfString,
  textPdf,
  zeroBomb
} from './testing/pdf'
import { SourceError, type SourceErrorCode, type SourceText } from './types'

// Reading a PDF loads pdf.js (about 2 s of the first test alone) and the reader tests start a reader process, which
// took over 5 s under several suites at once: vitest's 5 s default would time a test out for the machine's load.
// What a test says about time it asserts itself; this is only a guard against a hang.
vi.setConfig({ testTimeout: 60_000 })

let work: string
/** The source reader, noting the process's CPU time as it answers and every 20 ms meanwhile (see `readInReader`). */
let timedReader: string
beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'vr-pdf-'))
  timedReader = join(work, 'timed-reader.cjs')
  writeFileSync(
    timedReader,
    `const { Worker } = require('node:worker_threads')
const { writeFileSync } = require('node:fs')
const file = process.env.VR_TEST_CPU_FILE
const cpuMs = () => {
  const { user, system } = process.cpuUsage()
  return String((user + system) / 1000)
}
// On an answer, exactly: noted on this thread just before the reply goes out (the reader binds process.send on load).
const send = process.send.bind(process)
process.send = (...args) => {
  writeFileSync(file + '.answer', cpuMs())
  return send(...args)
}
// A reader its memory guard stops sends nothing: a thread notes the time meanwhile, the newest note renamed into place.
new Worker(\`
const { workerData: file } = require('node:worker_threads')
const { renameSync, writeFileSync } = require('node:fs')
const note = () => {
  const { user, system } = process.cpuUsage()
  writeFileSync(file + '.part', String((user + system) / 1000))
  renameSync(file + '.part', file + '.sampled')
}
note()
setInterval(note, 20)
\`, { eval: true, workerData: file }).unref()
require(${JSON.stringify(process.env.VR_SOURCE_READER)})
`
  )
})
afterAll(() => rmSync(work, { recursive: true, force: true }))
// A read settles on the reader's answer, before the reader has exited: start each test with none left running. The
// wait is for that event; its timeout only bounds a reader that never goes.
beforeEach(async () => {
  await expect.poll(liveSourceReaders, { timeout: 30_000 }).toBe(0)
}, 60_000)

let n = 0
function file(name: string, content: Uint8Array): string {
  const dir = join(work, String(n++))
  mkdirSync(dir)
  const path = join(dir, name)
  writeFileSync(path, content)
  return path
}

async function refusal(promise: Promise<unknown>, code: SourceErrorCode): Promise<SourceError> {
  const e = await promise.then(
    () => null,
    (err: unknown) => err
  )
  expect(e).toBeInstanceOf(SourceError)
  const err = e as SourceError
  expect(err.code, `${err.message} (${(err.cause as Error | undefined)?.message})`).toBe(code)
  return err
}

/**
 * Generous wall-clock time for a read timed by `readInReader`: only a guard against a read that never ends. The reader
 * is held to the file's own time limit in CPU time instead, which is at most 30 s for these files; a loaded machine
 * (load average 16-19 on 4 cores) stretches wall time about 5x.
 */
const HANG_GUARD_MS = 5 * 30_000
/** A test's time when it reads with `readInReader`: the hang guard plus building and writing its files. */
const TIMED_TEST_MS = HANG_GUARD_MS + 30_000

async function withEnv<T>(vars: Record<string, string>, fn: () => Promise<T>): Promise<T> {
  const saved = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]))
  Object.assign(process.env, vars)
  try {
    return await fn()
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}

/**
 * Reads `bytes` as a .pdf in the capped reader process, returning the CPU time the reader used (all its threads,
 * starting it included) to compare with the file's own time limit. Wall time would also count other processes'
 * turns: under several suites at once a read that needs 5 s of CPU takes over 15 s, and the reader would be killed
 * at the limit for the machine's load, not the file's cost. So the reader runs with only `HANG_GUARD_MS` as its
 * limit and notes its CPU time as it answers. A reader its memory guard stops sends no answer: for it, the newest of
 * the notes a thread in it takes every 20 ms is used.
 */
async function readInReader(bytes: Uint8Array): Promise<{ result: SourceText | SourceError; cpuMs: number; limitMs: number }> {
  const path = file('hostile.pdf', bytes)
  const cpuFile = join(path, '..', 'cpu')
  const result = await withEnv({ VR_SOURCE_READER: timedReader, VR_TEST_CPU_FILE: cpuFile }, () =>
    readSource(path, { timeoutMs: HANG_GUARD_MS }).catch((e: unknown) => e as SourceError)
  )
  const noted = [`${cpuFile}.answer`, `${cpuFile}.sampled`].find((f) => existsSync(f))
  expect(noted, 'the reader noted its CPU time').toBeDefined()
  return { result, cpuMs: Number(readFileSync(noted!, 'utf8')), limitMs: sourceTimeoutMs(bytes.length) }
}

/** A hostile PDF must end in its text or a readable refusal, never a timeout, a crash or running out of memory. */
function expectHandled(result: SourceText | SourceError, allowed: readonly SourceErrorCode[]): void {
  if (result instanceof SourceError) expect(allowed, `${result.code}: ${result.message}`).toContain(result.code)
  else expect(result.sections.length).toBeGreaterThan(0)
}

describe('.pdf', () => {
  it('is a supported source type', () => {
    expect(SOURCE_EXTENSIONS).toContain('.pdf')
  })

  it('reads a two-page PDF as Page 1 and Page 2, a line per line', async () => {
    const got = await extractSource(file('two.pdf', textPdf([['Cells', 'The basic unit of life.'], ['Mitochondria (organelles)']])))
    expect(got.kind).toBe('pdf')
    expect(got.sections).toEqual([
      { label: 'Page 1', text: 'Cells\nThe basic unit of life.' },
      { label: 'Page 2', text: 'Mitochondria (organelles)' }
    ])
    expect(got.characters).toBe('Cells\nThe basic unit of life.'.length + 'Mitochondria (organelles)'.length)
  })

  it('reads compressed content and leaves out pages with no text but keeps the numbering', async () => {
    const got = await extractSource(file('gap.pdf', textPdf([['One'], [], ['Three']], { encode: flate })))
    expect(got.sections).toEqual([
      { label: 'Page 1', text: 'One' },
      { label: 'Page 3', text: 'Three' }
    ])
  })

  it('refuses an image-only PDF as having no selectable text', async () => {
    const err = await refusal(extractSource(file('scan.pdf', imageOnlyPdf())), 'no_text')
    expect(err.message).toBe('This PDF has no selectable text (scanned pages aren’t supported).')
  })

  it('refuses a PDF whose text is only whitespace, or that has no pages, as having no selectable text', async () => {
    for (const bytes of [textPdf([['   ', '\t']]), textPdf([])]) {
      expect((await refusal(extractSource(file('blank.pdf', bytes)), 'no_text')).message).toMatch(/no selectable text/)
    }
  })

  it('refuses a password-protected PDF readably', async () => {
    const err = await refusal(extractSource(file('locked.pdf', encryptedPdf([['Secret notes']], 'hunter2'))), 'unsupported')
    expect(err.message).toBe('This PDF is password-protected, so it can’t be read. Remove the password and try again.')
  })

  it('reads an encrypted PDF that opens without a password', async () => {
    const got = await extractSource(file('restricted.pdf', encryptedPdf([['Open notes']], '')))
    expect(got.sections).toEqual([{ label: 'Page 1', text: 'Open notes' }])
  })

  it('refuses a file that is not a PDF as damaged', async () => {
    const err = await refusal(extractSource(file('notes.pdf', new TextEncoder().encode('just some text, not a PDF'))), 'damaged')
    expect(err.message).toBe('This PDF is damaged and can’t be read.')
  })

  it('reads exactly 20,000 characters and refuses more, naming the limit', async () => {
    // Text off the page isn't read, so the limit is spread over pages of one 100-character line each.
    const pages = (count: number): string[][] => Array.from({ length: count }, () => ['i'.repeat(100)])
    const limit = MAX_SOURCE_CHARACTERS / 100
    expect((await extractSource(file('exact.pdf', textPdf(pages(limit))))).characters).toBe(MAX_SOURCE_CHARACTERS)
    const err = await refusal(extractSource(file('over.pdf', textPdf([...pages(limit), ['i']]))), 'too_long')
    expect(err.message).toMatch(/20,000 characters/)
  })

  it('stops reading pages once the text budget is spent', async () => {
    // 50,000 tiny pages of 100 characters: the budget (four times the limit) is spent within the first thousand.
    const bytes = manyPagesPdf(50_000, `BT /F1 0.01 Tf 0 0.5 Td ${pdfString('z'.repeat(100))} Tj ET`, 32)
    const started = Date.now()
    await refusal(extractSource(file('long.pdf', bytes)), 'too_long')
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('hostile .pdf files in the reader process', () => {
  it('refuses an encrypted PDF and an image-only PDF, and reads a JavaScript action’s PDF without running it', async () => {
    expect(((await readInReader(encryptedPdf([['Secret']], 'pw'))).result as SourceError).code).toBe('unsupported')
    expect(((await readInReader(imageOnlyPdf())).result as SourceError).message).toMatch(/no selectable text/)
    const js = pdfStream('', "app.alert('hi'); while (true) {}")
    const action = textPdf([['Read me']], {
      catalog: `/OpenAction << /S /JavaScript /JS ${firstExtraObject(1)} 0 R >> /Names << /JavaScript << /Names [(a) << /S /JavaScript /JS ${pdfString("eval('1')")} >>] >> >>`,
      extra: [js]
    })
    const { result, cpuMs, limitMs } = await readInReader(action)
    expect(result).toEqual({ kind: 'pdf', sections: [{ label: 'Page 1', text: 'Read me' }], characters: 7 })
    expect(cpuMs).toBeLessThan(limitMs)
  }, TIMED_TEST_MS)

  it('reads a PDF with a broken cross-reference table by recovering it, or refuses it as damaged', async () => {
    const { result, cpuMs, limitMs } = await readInReader(textPdf([['Recovered']], { brokenXref: true }))
    expectHandled(result, ['damaged'])
    if (!(result instanceof SourceError)) expect(result.sections[0].text).toBe('Recovered')
    expect(cpuMs).toBeLessThan(limitMs)
  }, TIMED_TEST_MS)

  it('handles objects nested a hundred thousand deep', async () => {
    const deep = '['.repeat(100_000) + ']'.repeat(100_000)
    const inPage = textPdf([{ content: ['Deep'], resources: `/Deep ${deep}` }])
    const inContent = textPdf([{ content: `BT /F1 12 Tf 72 720 Td (Deep) Tj ET ${deep} pop` }])
    const inObject = pdfFile([
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [3 0 R] /Count 1 /Nest ${'<< /A '.repeat(50_000)}1${' >>'.repeat(50_000)} >>`,
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>'
    ])
    for (const bytes of [inPage, inContent, inObject]) {
      const { result, cpuMs, limitMs } = await readInReader(bytes)
      expectHandled(result, ['damaged', 'no_text'])
      expect(cpuMs).toBeLessThan(limitMs)
    }
  }, 3 * TIMED_TEST_MS)

  it('reads every one of a huge number of tiny pages within the time limit', async () => {
    // 50,000 empty 1×1 pages in a balanced page tree, about 5 MB: there is no page limit, so all are read.
    const { result, cpuMs, limitMs } = await readInReader(manyPagesPdf(50_000, 'q Q', 32))
    expect((result as SourceError).message).toMatch(/no selectable text/)
    expect(cpuMs).toBeLessThan(limitMs)
  }, TIMED_TEST_MS)

  it('stops a huge flat page list at the time limit if it can’t be read within it', async () => {
    // 30,000 empty pages all kids of the root: the parser finds each page by walking the list, so reading them all
    // takes far longer than the 13 s this file is given. The reader is killed at the limit.
    const bytes = manyPagesPdf(30_000, 'q Q')
    const pids: number[] = []
    const path = file('flat.pdf', bytes)
    let started = 0
    const result = await readSource(path, {
      onStart: (pid) => {
        pids.push(pid)
        started = Date.now()
      }
    }).catch((e: unknown) => e as SourceError)
    const ms = Date.now() - started
    expectHandled(result, ['timeout', 'no_text'])
    // Timed from the reader's start, which comes after its time limit has started: what is left over the limit is
    // stopping the reader, not starting it (which took seconds under several suites at once).
    expect(ms).toBeLessThan(sourceTimeoutMs(bytes.length) + 2000)
    expect(() => process.kill(pids[0], 0)).toThrow()
  }, 60_000)

  it('stops a compressed stream bomb at the memory limit, within the time limit', async () => {
    // About 4 MB of file inflating to 4 GB of zeros in one content stream: the decoded stream is a buffer outside the
    // JavaScript heap, so it is the reader's whole-memory guard that stops it.
    const bomb = zeroBomb(4 * 1024 * 1024 * 1024)
    const bytes = textPdf([{ content: '' }], { encode: () => bomb })
    expect(bytes.length).toBeLessThan(8 * 1024 * 1024)
    const { result, cpuMs, limitMs } = await readInReader(bytes)
    expect(result).toBeInstanceOf(SourceError)
    expect((result as SourceError).code, (result as SourceError).message).toBe('too_large')
    expect((result as SourceError).message).toMatch(/1024 MB of memory/)
    expect(cpuMs).toBeLessThan(limitMs)
  }, TIMED_TEST_MS)

  it('reads a PDF in place, writing nothing to the temporary folder', async () => {
    const temp = mkdtempSync(join(work, 'tmp-'))
    const path = file('notes.pdf', textPdf([['In place']]))
    // Not timed: the hang guard as its limit, so a reader slow to start on a loaded machine isn't refused as too slow.
    const got = await withEnv({ TMPDIR: temp, TEMP: temp, TMP: temp }, () => readSource(path, { timeoutMs: HANG_GUARD_MS }))
    expect(got.sections).toEqual([{ label: 'Page 1', text: 'In place' }])
    // The read settles on the reader's answer; look once the reader has exited, so nothing it does after is missed.
    await expect.poll(liveSourceReaders, { timeout: HANG_GUARD_MS }).toBe(0)
    expect(readdirSync(temp)).toEqual([])
    expect(readdirSync(join(path, '..'))).toEqual(['notes.pdf'])
  }, TIMED_TEST_MS)
})
