// pdfjs-dist ships no types for its worker module; the source reader uses only its message handler (pdf.ts).
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown
}
