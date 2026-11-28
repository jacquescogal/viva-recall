// pdfjs-dist ships no types for its worker module; the source reader uses only its message handler (pdf.ts).
// Both tsconfigs include this file: the renderer's reaches pdf.ts through src/main/ipc.ts types without including
// src/main.
declare module 'pdfjs-dist/legacy/build/pdf.worker.mjs' {
  export const WorkerMessageHandler: unknown
}
