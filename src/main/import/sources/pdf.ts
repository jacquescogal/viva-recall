// The worker module's ambient types, referenced here so every program that reaches this file has them (the renderer's
// tsconfig reaches it through src/main/ipc.ts types without including src/main). An import can't bring in a
// declaration-only file.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="./pdfjs-worker.d.ts" />
/**
 * .pdf sources: the text layer of each page, in page order, one section per page labelled "Page N". Only text the
 * PDF itself holds is read; nothing is recognised from pictures, so a scanned PDF has no text.
 *
 * The parser is pdfjs-dist's legacy Node build, run on the file's bytes in this process (the source reader child):
 * no worker, no eval, no font loading, no system fonts, no WebAssembly, and nothing fetched. Pages are read one at a
 * time and reading stops as soon as the text budget is spent. sourceReader.ts adds the process-wide guards (memory,
 * no network globals, no native canvas module).
 */
import type * as Pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import type { DocumentInitParameters, PDFDocumentProxy, PDFPageProxy, TextItem, TextMarkedContent } from 'pdfjs-dist/types/src/display/api'
import { isBlank, type SourceFormat, type TextBudget } from './format'
import { SourceError } from './types'

/** The parser, loaded the first time a PDF is read: other formats never pay for it. */
let pdfjs: Promise<typeof Pdfjs> | undefined
function loadPdfjs(): Promise<typeof Pdfjs> {
  pdfjs ??= (async () => {
    // pdfjs makes a DOMMatrix when it loads, for drawing pages, which text never needs. Node has none, and the canvas
    // module pdfjs would take one from is never loaded (sourceReader.ts) nor shipped: give it an inert one.
    const g = globalThis as { DOMMatrix?: unknown }
    g.DOMMatrix ??= class InertDOMMatrix {}
    // It warns as it loads about the canvas module it can't have; reads set its verbosity to errors only after that.
    const warn = console.warn
    console.warn = () => {}
    let api: typeof Pdfjs
    let worker: { WorkerMessageHandler: unknown }
    try {
      ;[api, worker] = await Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.mjs')])
    } finally {
      console.warn = warn
    }
    // With its message handler on globalThis, pdfjs runs its "worker" side in this thread instead of starting a worker
    // or importing a script by URL.
    ;(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = { WorkerMessageHandler: worker.WorkerMessageHandler }
    return api
  })()
  return pdfjs
}

/** Stands in for every pdfjs resource loader (CMaps, standard fonts, WebAssembly, ICC profiles): it never fetches. */
class NoFetch {
  constructor(_options: unknown) {}
  async fetch(): Promise<never> {
    throw new Error('the source reader never fetches PDF resources')
  }
}

/** Stands in for pdfjs's canvas factory: no page is ever drawn. */
class NoCanvas {
  constructor(_options: unknown) {}
  create(): never {
    throw new Error('the source reader never draws PDF pages')
  }
  reset(): never {
    throw new Error('the source reader never draws PDF pages')
  }
  destroy(): void {}
}

/** Everything pdfjs is allowed to do, as `getDocument` options besides the data; a renamed option fails typecheck. */
const LOCKED_DOWN = {
  isEvalSupported: false,
  disableFontFace: true,
  useSystemFonts: false,
  useWasm: false,
  useWorkerFetch: false,
  isOffscreenCanvasSupported: false,
  isImageDecoderSupported: false,
  enableXfa: false,
  fontExtraProperties: false,
  disableAutoFetch: true,
  disableStream: true,
  disableRange: true,
  stopAtErrors: false,
  // No image is decoded for text, and none may be.
  maxImageSize: 0,
  verbosity: 0,
  CMapReaderFactory: NoFetch,
  StandardFontDataFactory: NoFetch,
  WasmFactory: NoFetch,
  CanvasFactory: NoCanvas
} as const satisfies Partial<DocumentInitParameters>

export const noSelectableText = (): SourceError =>
  new SourceError('no_text', 'This PDF has no selectable text (scanned pages aren’t supported).')

export const encryptedPdf = (cause?: unknown): SourceError =>
  new SourceError('unsupported', 'This PDF is password-protected, so it can’t be read. Remove the password and try again.', { cause })

export const damagedPdf = (cause?: unknown): SourceError => new SourceError('damaged', 'This PDF is damaged and can’t be read.', { cause })

const outOfMemory = (cause?: unknown): SourceError =>
  new SourceError('too_large', 'This PDF is too large to read: reading it needs more memory than is allowed.', { cause })

/** Maps what pdfjs throws to the source error for a PDF. */
export function pdfErrorOf(e: unknown): SourceError {
  if (e instanceof SourceError) return e
  const name = (e as { name?: unknown })?.name
  if (name === 'PasswordException') return encryptedPdf(e)
  const message = e instanceof Error ? e.message : String(e)
  if (e instanceof RangeError && /allocation failed|invalid (typed )?array length/i.test(message)) return outOfMemory(e)
  return damagedPdf(e)
}

const isTextItem = (item: TextItem | TextMarkedContent): item is TextItem => typeof (item as TextItem).str === 'string'

/** One page's text, a line per line of the text layer, counted through `budget` as it streams in. */
async function pageText(page: PDFPageProxy, budget: TextBudget): Promise<string> {
  const reader = page.streamTextContent({ includeMarkedContent: false }).getReader()
  const parts: string[] = []
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      for (const item of value.items) {
        if (!isTextItem(item)) continue
        if (item.str) parts.push(budget.add(item.str))
        if (item.hasEOL) parts.push(budget.add('\n'))
      }
    }
  } catch (e) {
    // The budget is spent (or the page is broken): stop the page's parse here rather than let it run on.
    await reader.cancel(e).catch(() => {})
    throw e
  }
  return parts.join('')
}

export const pdfFormat: SourceFormat = {
  kind: 'pdf',
  extensions: ['.pdf'],
  async extract(file, budget) {
    const api = await loadPdfjs()
    const task = api.getDocument({ ...LOCKED_DOWN, data: await file.readAll() })
    try {
      let doc: PDFDocumentProxy
      try {
        doc = await task.promise
      } catch (e) {
        throw pdfErrorOf(e)
      }
      const sections = []
      let anyText = false
      for (let n = 1; n <= doc.numPages; n++) {
        let text: string
        try {
          const page = await doc.getPage(n)
          text = await pageText(page, budget)
          page.cleanup()
        } catch (e) {
          throw pdfErrorOf(e)
        }
        if (!isBlank(text)) anyText = true
        sections.push({ label: `Page ${n}`, text })
      }
      if (!anyText) throw noSelectableText()
      return sections
    } catch (e) {
      // A PDF of nothing but whitespace is one with no selectable text too.
      throw e instanceof SourceError && e.code === 'no_text' ? noSelectableText() : e
    } finally {
      await task.destroy().catch(() => {})
    }
  }
}
