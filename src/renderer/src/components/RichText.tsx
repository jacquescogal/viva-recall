import katex from 'katex'
import type { ReactNode } from 'react'
import { parse, type RichBlock, type RichInline } from '@shared/richText'
import { MediaImage } from './MediaImage'

/**
 * Card text drawn formatted, from the shared parser's tree (see src/shared/richText.ts). Every node becomes a React
 * element built from text, so HTML in a card never becomes markup; the one exception is maths, whose KaTeX output
 * (`mathHtml`) is the only injected HTML in the app.
 *
 * Block mode (default) renders a `div` with paragraphs, lists and code blocks. `inline` renders a `span` holding only
 * phrasing content (blocks are spans laid out as blocks by CSS, list items carry their marker as text), for headings,
 * buttons and other places where a `p` or `ul` may not go.
 */
export function RichText({ text, inline = false, className }: { text: string; inline?: boolean; className?: string }) {
  const cls = `rich-text${className ? ` ${className}` : ''}`
  const blocks = renderBlocks(parse(text), inline, renderInlines)
  return inline ? <span className={cls}>{blocks}</span> : <div className={cls}>{blocks}</div>
}

/** How one run of inline nodes is drawn; ClozeText passes its own to put gaps back. */
export type InlineRenderer = (nodes: RichInline[]) => ReactNode[]

/** Blocks as elements (or block-styled spans when `inline`), each run of inlines drawn by `inlines`. */
export function renderBlocks(blocks: RichBlock[], inline: boolean, inlines: InlineRenderer): ReactNode[] {
  return blocks.map((b, k) => {
    if (b.type === 'paragraph') return inline ? <span key={k} className="rt-p">{inlines(b.children)}</span> : <p key={k} className="rt-p">{inlines(b.children)}</p>
    if (b.type === 'code_block')
      return inline ? (
        <code key={k} className="rt-pre">
          {b.text}
        </code>
      ) : (
        <pre key={k} className="rt-pre">
          <code>{b.text}</code>
        </pre>
      )
    if (inline)
      return (
        <span key={k} className="rt-list">
          {b.items.map((item, j) => (
            <span key={j} className="rt-li">
              {b.ordered ? `${b.start + j}. ` : '• '}
              {inlines(item)}
            </span>
          ))}
        </span>
      )
    const items = b.items.map((item, j) => <li key={j}>{inlines(item)}</li>)
    return b.ordered ? (
      <ol key={k} className="rt-list" start={b.start}>
        {items}
      </ol>
    ) : (
      <ul key={k} className="rt-list">
        {items}
      </ul>
    )
  })
}

/** Inline nodes as elements. */
export function renderInlines(nodes: RichInline[]): ReactNode[] {
  return nodes.map((n, k) => renderInline(n, k, renderInlines))
}

/** One inline node; `children` draws nested bold/italic content (so ClozeText can keep its gap handling inside). */
export function renderInline(n: RichInline, key: number, children: InlineRenderer): ReactNode {
  switch (n.type) {
    case 'text':
      return n.text
    case 'break':
      return <br key={key} />
    case 'strong':
      return <strong key={key}>{children(n.children)}</strong>
    case 'em':
      return <em key={key}>{children(n.children)}</em>
    case 'code':
      return (
        <code key={key} className="rt-code">
          {n.text}
        </code>
      )
    case 'math':
      return <RichMath key={key} tex={n.tex} display={n.display} />
    case 'image':
      return <RichImage key={key} alt={n.alt} hash={n.hash} />
  }
}

/**
 * An image reference, drawn by the media store's MediaImage: the image from `vr-media://m/<hash>` with its alt text,
 * or a "Missing image" placeholder when it cannot be loaded (card-media spec).
 */
export function RichImage({ alt, hash }: { alt: string; hash: string }) {
  return <MediaImage hash={hash} alt={alt} />
}

/** Maths drawn by KaTeX. Display maths is labelled with its source for assistive technology. */
export function RichMath({ tex, display }: { tex: string; display: boolean }) {
  const html = mathHtml(tex, display)
  if (html === null) return <MathError tex={tex} display={display} message="This maths is too long to draw" />
  if (typeof html !== 'string') return <MathError tex={tex} display={display} message={html.error} />
  return display ? (
    <span className="rt-math rt-math-display" role="math" aria-label={tex} dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <span className="rt-math" dangerouslySetInnerHTML={{ __html: html }} />
  )
}

/** Maths that could not be drawn: its source, in the same error style KaTeX uses for a parse error. */
function MathError({ tex, display, message }: { tex: string; display: boolean; message: string }) {
  const src = display ? `$$${tex}$$` : `$${tex}$`
  return (
    <span className="rt-math katex-error" title={message}>
      {src}
    </span>
  )
}

/** Longest maths source handed to KaTeX; longer source shows as an error. */
export const MATH_MAX_SOURCE = 5000
/** KaTeX limits: user sizes are capped at this many em, and macros may expand at most this many times. */
export const MATH_MAX_SIZE = 20
export const MATH_MAX_EXPAND = 500
const CACHE_MAX = 500
const cache = new Map<string, string | { error: string }>()

/**
 * KaTeX's HTML for `tex`, cached; `{ error }` when KaTeX throws something other than a parse error (a parse error
 * comes back as KaTeX's own error span, its source as text and its message as the title), null when the source is
 * over MATH_MAX_SOURCE. Untrusted commands (links, includes, classes, styles, data attributes) are refused
 * (`trust: false`), so the output holds no link or resource reference.
 */
export function mathHtml(tex: string, display: boolean): string | { error: string } | null {
  if (tex.length > MATH_MAX_SOURCE) return null
  const key = `${display ? 'D' : 'I'}${tex}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  let out: string | { error: string }
  try {
    out = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      errorColor: 'inherit',
      trust: false,
      strict: 'ignore',
      maxSize: MATH_MAX_SIZE,
      maxExpand: MATH_MAX_EXPAND,
      output: 'htmlAndMathml'
    })
  } catch (e) {
    out = { error: e instanceof Error ? e.message : String(e) }
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!)
  cache.set(key, out)
  return out
}
