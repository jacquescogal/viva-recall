import { Fragment, type ReactNode } from 'react'
import { parseCloze, type ClozeGap } from '@shared/cloze'
import { parse, parseInline, type RichBlock, type RichInline } from '@shared/richText'
import { RichText, renderBlocks, renderInline, renderInlines, type InlineRenderer } from './RichText'

/**
 * A cloze note's passage with every gap filled in and the gaps numbered `n` highlighted (a `<mark>`), then its extra
 * when it has one, both formatted like other card text. Shared by the card page and the Study result. A passage that
 * doesn't parse (never saved, but possible in principle) shows as written.
 *
 * Formatting may span gaps ("**The {{c1::nucleus}} holds DNA**" is bold throughout): each gap is swapped for a
 * private-use placeholder character, the whole passage is parsed, and the gaps are put back while drawing, each gap's
 * own text formatted on its own. In inline code, a code block or an image's alt text a gap is put back literally;
 * maths whose source holds a gap (it crosses a gap boundary) shows as its source. A passage already holding a
 * placeholder character falls back to formatting the text between gaps and inside each gap separately.
 */
export function ClozeText({ text, extra, n, className }: { text: string; extra?: string; n: number; className?: string }) {
  const p = parseCloze(text)
  return (
    <div className={`cloze-text${className ? ` ${className}` : ''}`}>
      <div className="rich-text cloze-passage-filled">{p.ok ? filledPassage(text, p.gaps, n) : text}</div>
      {extra?.trim() && <RichText className="cloze-extra-text small muted" text={extra} />}
    </div>
  )
}

const PLACEHOLDER_FIRST = 0xe000
const PLACEHOLDER_LAST = 0xf8ff
const PLACEHOLDER = /[\uE000-\uF8FF]/
const PLACEHOLDERS = /[\uE000-\uF8FF]/g

function filledPassage(text: string, gaps: ClozeGap[], n: number): ReactNode[] {
  const gapText = (g: ClozeGap): ReactNode => renderInlines(parseInline(g.text))
  const marked = (g: ClozeGap, inner: ReactNode, key: number | string): ReactNode =>
    g.n === n ? (
      <mark key={key} className="cloze-gap">
        {inner}
      </mark>
    ) : (
      <Fragment key={key}>{inner}</Fragment>
    )

  if (PLACEHOLDER.test(text) || gaps.length > PLACEHOLDER_LAST - PLACEHOLDER_FIRST + 1) {
    const parts: ReactNode[] = []
    let pos = 0
    for (const g of gaps) {
      if (g.start > pos) parts.push(<Fragment key={`t${g.start}`}>{renderInlines(parseInline(text.slice(pos, g.start)))}</Fragment>)
      parts.push(marked(g, gapText(g), g.start))
      pos = g.end
    }
    if (pos < text.length) parts.push(<Fragment key="end">{renderInlines(parseInline(text.slice(pos)))}</Fragment>)
    return [
      <p key="p" className="rt-p">
        {parts}
      </p>
    ]
  }

  let src = ''
  let pos = 0
  gaps.forEach((g, k) => {
    src += text.slice(pos, g.start) + String.fromCharCode(PLACEHOLDER_FIRST + k)
    pos = g.end
  })
  src += text.slice(pos)

  const gapOf = (c: string): ClozeGap => gaps[c.charCodeAt(0) - PLACEHOLDER_FIRST]
  /** `s` with its placeholders put back, each gap drawn by `draw`. */
  const fill = (s: string, draw: (g: ClozeGap, key: number) => ReactNode): ReactNode[] => {
    const out: ReactNode[] = []
    let from = 0
    for (const m of s.matchAll(PLACEHOLDERS)) {
      if (m.index > from) out.push(s.slice(from, m.index))
      out.push(draw(gapOf(m[0]), m.index))
      from = m.index + 1
    }
    if (from < s.length) out.push(s.slice(from))
    return out
  }
  const plain = (s: string): string => s.replace(PLACEHOLDERS, (c) => gapOf(c).text)
  const formattedGap = (g: ClozeGap, key: number) => marked(g, gapText(g), key)
  const literalGap = (g: ClozeGap, key: number) => marked(g, g.text, key)

  const inlines: InlineRenderer = (nodes: RichInline[]) =>
    nodes.map((node, k) => {
      if (node.type === 'text') return <Fragment key={k}>{fill(node.text, formattedGap)}</Fragment>
      if (node.type === 'code' && PLACEHOLDER.test(node.text))
        return (
          <code key={k} className="rt-code">
            {fill(node.text, literalGap)}
          </code>
        )
      if (node.type === 'math' && PLACEHOLDER.test(node.tex)) {
        const dollars = node.display ? '$$' : '$'
        return <Fragment key={k}>{fill(`${dollars}${node.tex}${dollars}`, literalGap)}</Fragment>
      }
      if (node.type === 'image' && PLACEHOLDER.test(node.alt)) return renderInline({ ...node, alt: plain(node.alt) }, k, inlines)
      return renderInline(node, k, inlines)
    })
  const blocks: RichBlock[] = parse(src).map((b) => (b.type === 'code_block' && PLACEHOLDER.test(b.text) ? { ...b, text: plain(b.text) } : b))
  return renderBlocks(blocks, false, inlines)
}
