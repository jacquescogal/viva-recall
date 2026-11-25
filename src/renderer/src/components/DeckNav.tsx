import { useEffect, useRef, useState } from 'react'
import type { Deck } from '@shared/types'
import { badgeText, stateBadge } from '../deckStates'
import { enterTarget, moveHighlight, nameHighlight, type NavRow } from '../deckNav'

/**
 * The Library's deck navigation panel: a deck-name search box, an "All decks" root and the deck tree. Rows, counts and
 * the current deck are worked out by the caller (see deckNav.ts); while `query` has text, `rows` are the search results
 * (`searchRows`), whose ancestors are shown expanded without a toggle so the remembered expansion is left alone.
 */
export function DeckNav({
  rows,
  decks,
  counts,
  total,
  current,
  onSelect,
  onToggle,
  query,
  onQuery
}: {
  rows: NavRow[]
  /** Every deck (archived ones included), for inherited state badges. */
  decks: Deck[]
  /** Cards each deck's entry covers, by deck id. */
  counts: ReadonlyMap<string, number>
  /** Cards under "All decks". */
  total: number
  /** Current deck id, or null for All decks. */
  current: string | null
  onSelect: (deckId: string | null) => void
  onToggle: (deckId: string) => void
  /** The deck search; rows are its results while it has text. */
  query: string
  onQuery: (q: string) => void
}) {
  const searching = !!query.trim()
  // The matching deck the arrow keys have reached; Enter selects it.
  const [hi, setHi] = useState<string | null>(null)
  useEffect(() => setHi(null), [query])
  const hiRef = useRef<HTMLButtonElement>(null)
  useEffect(() => hiRef.current?.scrollIntoView?.({ block: 'nearest' }), [hi])

  const onKey = (e: React.KeyboardEvent) => {
    // Keys that confirm an IME composition belong to the search box.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    if (e.key === 'Escape' && query) {
      e.preventDefault()
      e.stopPropagation()
      onQuery('')
    } else if (!searching) {
      return
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setHi(moveHighlight(rows, hi, e.key === 'ArrowDown' ? 1 : -1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      const id = enterTarget(rows, hi)
      if (id) onSelect(id)
    }
  }

  return (
    <nav className="deck-nav" aria-label="Decks">
      <input
        type="search"
        className="deck-nav-search"
        aria-label="Search deck names"
        placeholder="Search decks"
        title="Deck names; use / to search full paths"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={onKey}
      />
      {searching && !rows.length && (
        <p className="deck-nav-empty" role="status">
          No decks match
        </p>
      )}
      <ul>
        <li>
          <div className={`deck-nav-row root ${current === null ? 'current' : ''}`}>
            <span className="deck-nav-toggle" aria-hidden />
            <button className="deck-nav-name" onClick={() => onSelect(null)} aria-current={current === null ? 'true' : undefined}>
              All decks
            </button>
            <span className="deck-nav-count">{total}</span>
          </div>
        </li>
        {rows.map((r) => {
          const badge = stateBadge(r.deck, decks)
          const selected = current === r.deck.id
          const [before, hit, after] = r.match ? nameHighlight(r.deck.name, query) : ['', '', '']
          return (
            <li key={r.deck.id}>
              <div
                className={`deck-nav-row ${selected ? 'current' : ''} ${r.match ? 'match' : ''} ${hi === r.deck.id ? 'hi' : ''} ${badge ? `deck-${badge.state}` : ''}`}
                style={{ '--depth': r.depth } as React.CSSProperties}
              >
                {searching && r.hasChildren ? (
                  <span className="deck-nav-toggle" aria-hidden>
                    ▾
                  </span>
                ) : r.hasChildren ? (
                  <button
                    className="deck-nav-toggle"
                    onClick={() => onToggle(r.deck.id)}
                    aria-expanded={r.expanded}
                    aria-label={`Subdecks of ${r.path}`}
                    title={r.expanded ? 'Collapse' : 'Expand'}
                  >
                    {r.expanded ? '▾' : '▸'}
                  </button>
                ) : (
                  <span className="deck-nav-toggle" aria-hidden />
                )}
                <button
                  ref={hi === r.deck.id ? hiRef : undefined}
                  className="deck-nav-name"
                  title={r.path}
                  onClick={() => onSelect(r.deck.id)}
                  aria-current={selected ? 'true' : undefined}
                >
                  {r.match ? (
                    <>
                      {before}
                      <mark>{hit}</mark>
                      {after}
                    </>
                  ) : (
                    r.deck.name
                  )}
                </button>
                {badge && (
                  <span className={`badge state ${badge.state}`} title={badgeText(badge, true)}>
                    {badgeText(badge)}
                  </span>
                )}
                <span className="deck-nav-count">{counts.get(r.deck.id) ?? 0}</span>
              </div>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
