import { parseCloze } from '@shared/cloze'

/**
 * A cloze note's passage with every gap filled in and the gaps numbered `n` highlighted (a `<mark>`), then its extra
 * when it has one. Shared by the card page and the Study result. A passage that doesn't parse (never saved, but
 * possible in principle) shows as written.
 */
export function ClozeText({ text, extra, n, className }: { text: string; extra?: string; n: number; className?: string }) {
  const p = parseCloze(text)
  const parts: React.ReactNode[] = []
  if (!p.ok) parts.push(text)
  else {
    let pos = 0
    for (const g of p.gaps) {
      if (g.start > pos) parts.push(text.slice(pos, g.start))
      parts.push(
        g.n === n ? (
          <mark key={g.start} className="cloze-gap">
            {g.text}
          </mark>
        ) : (
          g.text
        )
      )
      pos = g.end
    }
    if (pos < text.length) parts.push(text.slice(pos))
  }
  return (
    <div className={`cloze-text${className ? ` ${className}` : ''}`}>
      <p className="cloze-passage-filled">{parts}</p>
      {extra?.trim() && <p className="cloze-extra-text small muted">{extra}</p>}
    </div>
  )
}
