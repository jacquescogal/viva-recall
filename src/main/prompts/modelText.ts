import { mediaRef, mediaRefs, parse, toModelText, type RichImageNode, type RichInline } from '@shared/richText'

/**
 * Tells an agent how card text reaches it: images as descriptions only, maths as LaTeX between `$` signs. For prompts
 * whose output never gets image references back (notes-to-cards, multiple-choice options).
 */
export const MODEL_TEXT_READ_NOTE =
  'Card text: images appear only as a description, written [Image: description] (or [Image] when there is none); you cannot see the image itself. Maths is written in LaTeX between $ signs ($…$ inline, $$…$$ on its own line).'

/** MODEL_TEXT_READ_NOTE plus the copy instruction, for prompts whose rewrites get their images back (`withImages`). */
export const MODEL_TEXT_NOTE = `${MODEL_TEXT_READ_NOTE} When you write a new question or answer that keeps an image, copy its [Image: …] description exactly.`

/** The model-text view of `text` (see `toModelText`); a missing value reads as empty. */
export const modelText = (text: string | null | undefined): string => toModelText(text ?? '')

/** The image nodes `text` holds, as the parser reads them (references inside code, maths or escapes are not images). */
function imageNodes(text: string): RichImageNode[] {
  const out: RichImageNode[] = []
  const visit = (nodes: RichInline[]): void => {
    for (const n of nodes) {
      if (n.type === 'image') out.push(n)
      else if (n.type === 'strong' || n.type === 'em') visit(n.children)
    }
  }
  for (const b of parse(text)) {
    if (b.type === 'paragraph') visit(b.children)
    else if (b.type === 'list') b.items.forEach(visit)
  }
  return out
}

/**
 * Puts image references back into `text` written by an agent: each `[Image: alt]` / `[Image]` that the model-text
 * view of `sources` produced from an image becomes that image's reference again (the first image with that
 * description wins). Only images the parser reads as images count. Other text is unchanged.
 */
export function restoreImages(text: string, sources: (string | null | undefined)[]): string {
  const refs = new Map<string, string>()
  for (const source of sources) {
    for (const img of imageNodes(source ?? '')) {
      const alt = img.alt.trim()
      const placeholder = alt ? `[Image: ${alt}]` : '[Image]'
      if (!refs.has(placeholder)) refs.set(placeholder, mediaRef(img.hash, img.alt))
    }
  }
  if (!refs.size || !text) return text
  const keys = [...refs.keys()].sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  return text.replace(new RegExp(keys.join('|'), 'g'), (k) => refs.get(k) ?? k)
}

/** Where each rewritten field may take its images from: a field only gets back images its own source text had. */
export interface ImageSources {
  question?: (string | null | undefined)[]
  answer?: (string | null | undefined)[]
}

/** `restoreImages` on a proposal's or option's `new_question` / `new_answer`, each from its own sources. */
export function withImages<T extends { new_question?: string; new_answer?: string }>(p: T, sources: ImageSources): T {
  const out = { ...p }
  if (out.new_question) out.new_question = restoreImages(out.new_question, sources.question ?? [])
  if (out.new_answer) out.new_answer = restoreImages(out.new_answer, sources.answer ?? [])
  return out
}

const hasText = (nodes: RichInline[]): boolean =>
  nodes.some((n) =>
    n.type === 'text' ? !!n.text.trim() : n.type === 'code' ? !!n.text.trim() : n.type === 'math' ? !!n.tex.trim() : n.type === 'strong' || n.type === 'em' ? hasText(n.children) : false
  )

/** Whether `text` holds any text, code or maths outside its image references. */
export function hasTextBesideImages(text: string): boolean {
  return parse(text ?? '').some((b) =>
    b.type === 'paragraph' ? hasText(b.children) : b.type === 'list' ? b.items.some(hasText) : !!b.text.trim()
  )
}

/** Whether `text` references at least one image and holds nothing else: no text, code or maths beside its images. */
export const isImageOnly = (text: string): boolean => mediaRefs(text ?? '').length > 0 && !hasTextBesideImages(text)

