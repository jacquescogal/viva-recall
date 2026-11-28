import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { MAX_SOURCE_BYTES, readSource, sourceTimeoutMs, SourceError, type SourceErrorCode } from './index'
import { liveSourceReaders } from './readSource'
import { docxBytes, documentXml, E2E_SLIDES, pptxBytes } from './testing/fixtures'

let work: string
beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'vr-read-source-'))
})
afterAll(() => rmSync(work, { recursive: true, force: true }))
// A read settles on the reader's answer, before the reader has exited: start each test with none left running.
beforeEach(async () => {
  await expect.poll(liveSourceReaders).toBe(0)
})

let n = 0
function file(name: string, content: string | Uint8Array): string {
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
  expect((e as SourceError).code, (e as SourceError).message).toBe(code)
  return e as SourceError
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

async function withEnv<T>(name: string, value: string, fn: () => Promise<T>): Promise<T> {
  const saved = process.env[name]
  process.env[name] = value
  try {
    return await fn()
  } finally {
    if (saved === undefined) delete process.env[name]
    else process.env[name] = saved
  }
}

/** Runs `fn` with the source reader script replaced by `source` (the test hook for a reader that hangs or dies). */
async function withReaderScript<T>(source: string, fn: () => Promise<T>): Promise<T> {
  const script = join(work, `reader-${Math.random().toString(36).slice(2)}.cjs`)
  writeFileSync(script, source)
  return withEnv('VR_SOURCE_READER', script, fn)
}

const HANG = 'setInterval(() => {}, 1000)'

describe('readSource', () => {
  it('gives a file 10 s plus 1 s per MB, at most 60 s', () => {
    expect(sourceTimeoutMs(0)).toBe(10_000)
    expect(sourceTimeoutMs(MAX_SOURCE_BYTES)).toBe(30_000)
    expect(sourceTimeoutMs(1024 * 1024 * 1024)).toBe(60_000)
  })

  it('reads a three-slide presentation in a reader process, which then exits', async () => {
    const pids: number[] = []
    const got = await readSource(file('deck.pptx', pptxBytes(E2E_SLIDES)), { onStart: (pid) => pids.push(pid) })
    expect(got.kind).toBe('pptx')
    expect(got.sections).toEqual([
      { label: 'Slide 1', text: 'Cells\nThe basic unit of life.' },
      { label: 'Slide 2', text: 'Mitochondria\nMake ATP.' },
      { label: 'Slide 3', text: 'Ribosomes\nBuild proteins.' }
    ])
    expect(pids).toHaveLength(1)
    await expect.poll(() => alive(pids[0])).toBe(false)
  })

  it('passes on the reader’s refusal with its code and message', async () => {
    const err = await refusal(readSource(file('notes.docx', 'not a zip')), 'damaged')
    expect(err.message).toMatch(/isn’t a valid \.docx file/)
  })

  it('refuses an unsupported type or a file over 20 MB without starting a reader', async () => {
    const pids: number[] = []
    const onStart = (pid: number): number => pids.push(pid)
    await refusal(readSource(file('notes.odt', 'x'), { onStart }), 'unsupported_type')
    const big = file('big.docx', '')
    truncateSync(big, 51 * 1024 * 1024)
    expect((await refusal(readSource(big, { onStart }), 'too_large')).message).toMatch(/limit is 20 MB/)
    await refusal(readSource(join(work, 'missing.txt'), { onStart }), 'io')
    await refusal(readSource(work + '/', { onStart }), 'unsupported_type')
    expect(pids).toEqual([])
  })

  it('kills a reader that hangs once its time limit passes, and refuses with a timeout', async () => {
    const pids: number[] = []
    const exitListeners = process.listenerCount('exit')
    const path = file('a.txt', 'hello')
    let started = 0
    const onStart = (pid: number): void => {
      started = Date.now()
      pids.push(pid)
    }
    const err = await withReaderScript(HANG, () => refusal(readSource(path, { timeoutMs: 500, onStart }), 'timeout'))
    expect(err.message).toMatch(/time limit for a file this size is 1 seconds|took too long/)
    // Timed from the reader's start: about 520 ms (its limit is 500 ms) alone, about 0.6 s with four full suites
    // running at once (load average 16 on 4 cores). Without the kill, a reader that hangs would never answer.
    expect(Date.now() - started).toBeLessThan(5000)
    expect(pids).toHaveLength(1)
    expect(alive(pids[0])).toBe(false)
    expect(process.listenerCount('exit')).toBe(exitListeners)
  }, 30_000)

  it('kills the reader when the read is aborted, and refuses as cancelled', async () => {
    const controller = new AbortController()
    const pids: number[] = []
    const path = file('a.md', '# hi')
    let abortedAt = 0
    const err = await withReaderScript(HANG, () =>
      refusal(
        readSource(path, {
          signal: controller.signal,
          timeoutMs: 60_000,
          onStart: (pid) => {
            pids.push(pid)
            setTimeout(() => {
              abortedAt = Date.now()
              controller.abort()
            }, 200)
          }
        }),
        'cancelled'
      )
    )
    expect(err.message).toBe('Reading this file was cancelled.')
    // Timed from the abort: a few ms alone, about 20 ms with four full suites running at once (load average 16 on 4
    // cores). Without the kill this read would run to its 60 s limit.
    expect(Date.now() - abortedAt).toBeLessThan(5000)
    expect(alive(pids[0])).toBe(false)
  }, 30_000)

  it('settles on the reader’s first answer and stops a reader that hangs after it', async () => {
    const answerThenHang = (reply: string): string => `process.once('message', () => process.send(${reply})); setInterval(() => {}, 1000)`
    for (const [reply, code] of [
      [`{ ok: false, code: 'damaged', message: 'Bad file.' }`, 'damaged'],
      [`{ nonsense: true }`, 'failed']
    ] as const) {
      const pids: number[] = []
      const path = file('a.txt', 'x')
      let started = 0
      const onStart = (pid: number): void => {
        started = Date.now()
        pids.push(pid)
      }
      await withReaderScript(answerThenHang(reply), () =>
        refusal(readSource(path, { timeoutMs: 20_000, onStart }), code)
      )
      // Timed from the reader's start: about 100 ms alone, about 0.75 s with four full suites running at once (load
      // average 16 on 4 cores). Waiting for the reader to exit instead would take until its 20 s limit.
      expect(Date.now() - started).toBeLessThan(5000)
      await expect.poll(() => alive(pids[0]), { timeout: 10_000 }).toBe(false)
    }
  }, 60_000)

  it('runs many reads at once with one exit listener', async () => {
    const exitListeners = process.listenerCount('exit')
    const warnings: Error[] = []
    const onWarning = (w: Error): number => warnings.push(w)
    process.on('warning', onWarning)
    try {
      let peak = 0
      const reads = Array.from({ length: 15 }, (_v, i) =>
        readSource(file(`r${i}.txt`, `read ${i}`), { onStart: () => void (peak = Math.max(peak, process.listenerCount('exit'))) })
      )
      const got = await Promise.all(reads)
      expect(got.map((g) => g.sections[0].text)).toEqual(Array.from({ length: 15 }, (_v, i) => `read ${i}`))
      expect(peak).toBe(exitListeners + 1)
      await new Promise((r) => setTimeout(r, 50))
      expect(warnings.filter((w) => w.name === 'MaxListenersExceededWarning')).toEqual([])
    } finally {
      process.off('warning', onWarning)
    }
    await expect.poll(() => process.listenerCount('exit')).toBe(exitListeners)
  })

  it('caps the reader’s memory and refuses a read that runs out of it as too large', async () => {
    const hog = 'const keep = []; for (;;) keep.push(new Array(1e6).fill(Math.random()))'
    const started = Date.now()
    const err = await withReaderScript(hog, () => refusal(readSource(file('a.txt', 'x'), { timeoutMs: 30_000 }), 'too_large'))
    expect(err.message).toMatch(/256 MB of memory/)
    expect(Date.now() - started).toBeLessThan(20_000)
  }, 30_000)

  it('says a PDF that fills the reader’s heap has too much text or is too complex', async () => {
    const hog = 'const keep = []; for (;;) keep.push(new Array(1e6).fill(Math.random()))'
    const err = await withReaderScript(hog, () => refusal(readSource(file('a.pdf', 'x'), { timeoutMs: 30_000 }), 'too_large'))
    expect(err.message).toBe('This PDF has too much text or is too complex to read: reading it needs more than the 256 MB of memory allowed.')
  }, 30_000)

  it('runs the reader with code generation from strings turned off', async () => {
    const probe = `process.once('message', () => {
      let message = 'eval ran'
      try { eval('1') } catch { message = 'no eval' }
      process.send({ ok: false, code: 'damaged', message })
    })`
    expect((await withReaderScript(probe, () => refusal(readSource(file('a.txt', 'x')), 'damaged'))).message).toBe('no eval')
  })

  it('runs the reader with no fetch and no native canvas module', async () => {
    // The real reader is loaded first, so its lockDown runs; its request handler is then swapped for the probe's.
    const reader = JSON.stringify(process.env.VR_SOURCE_READER)
    const probe = `require(${reader})
    process.removeAllListeners('message')
    process.once('message', () => {
      let canvas = 'loaded'
      try { require('@napi-rs/canvas') } catch (e) { canvas = e.message }
      process.send({ ok: false, code: 'damaged', message: JSON.stringify({ fetch: typeof fetch, canvas }) })
    })`
    const err = await withReaderScript(probe, () => refusal(readSource(file('a.txt', 'x')), 'damaged'))
    expect(JSON.parse(err.message)).toEqual({ fetch: 'undefined', canvas: "the source reader doesn't load @napi-rs/canvas" })
  })

  it('refuses hostile entity-filled documents quickly in the capped reader', async () => {
    const doc = docxBytes({ document: documentXml(`<w:p><w:r><w:t>${'&amp;'.repeat(6_300_000)}</w:t></w:r></w:p>`) }, {}, 9)
    const path = file('amp.docx', doc)
    let started = 0
    await refusal(readSource(path, { onStart: () => void (started = Date.now()) }), 'too_long')
    // Timed from the reader's start: about 0.4 s alone, about 1.4 s with four full suites running at once (load
    // average 16 on 4 cores). It is refused on the run's length as written; decoding the 31.5 MB of entities first
    // would take far longer.
    expect(Date.now() - started).toBeLessThan(5000)
  }, 30_000)

  it('starts no reader when the signal has already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const pids: number[] = []
    await refusal(readSource(file('a.txt', 'x'), { signal: controller.signal, onStart: (pid) => pids.push(pid) }), 'cancelled')
    expect(pids).toEqual([])
  })

  it('fails readably when the reader dies or can’t be started', async () => {
    const err = await withReaderScript('process.exit(3)', () => refusal(readSource(file('a.txt', 'x')), 'failed'))
    expect((err.cause as Error).message).toMatch(/exited/)
    const spawn = await withEnv('VR_SOURCE_READER_EXEC', join(work, 'no-such-binary'), () => refusal(readSource(file('a.txt', 'x')), 'failed'))
    expect((spawn.cause as NodeJS.ErrnoException).code).toBe('ENOENT')
  })

  it('throws a plain error when the reader script is missing (a broken build)', async () => {
    const e = await withEnv('VR_SOURCE_READER', join(work, 'missing.js'), () => readSource(file('a.txt', 'x')).catch((err: unknown) => err))
    expect(e).toBeInstanceOf(Error)
    expect(e).not.toBeInstanceOf(SourceError)
  })

  it('reads the file in place: nothing is written to the temporary folder and the file is unchanged', async () => {
    const temp = mkdtempSync(join(work, 'tmp-'))
    const path = file('bio.docx', docxBytes([{ text: 'Cells', style: 'Heading1' }, { text: 'Small.' }]))
    const before = { bytes: readFileSync(path), mtime: statSync(path).mtimeMs }
    const got = await withEnv('TMPDIR', temp, () => withEnv('TEMP', temp, () => withEnv('TMP', temp, () => readSource(path))))
    expect(got.sections).toEqual([{ label: 'Cells', text: 'Cells\nSmall.' }])
    expect(readdirSync(temp)).toEqual([])
    expect(readFileSync(path).equals(before.bytes)).toBe(true)
    expect(statSync(path).mtimeMs).toBe(before.mtime)
    expect(readdirSync(join(path, '..'))).toEqual(['bio.docx'])
  })
})
