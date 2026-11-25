import type { Deck } from '@shared/types'
import { badgeText, stateBadge } from '../deckStates'
import type { NavRow } from '../deckNav'

/**
 * The Library's deck navigation panel: an "All decks" root and the deck tree. Rows, counts and the current deck are
 * worked out by the caller (see deckNav.ts), so a later deck-name search can pass filtered rows in.
 */
export function DeckNav({
  rows,
  decks,
  counts,
  total,
  current,
  onSelect,
  onToggle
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
}) {
  return (
    <nav className="deck-nav" aria-label="Decks">
      <ul role="tree" aria-label="Decks">
        <li role="treeitem" aria-selected={current === null}>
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
          return (
            <li key={r.deck.id} role="treeitem" aria-selected={selected} aria-expanded={r.hasChildren ? r.expanded : undefined} aria-level={r.depth + 1}>
              <div
                className={`deck-nav-row ${selected ? 'current' : ''} ${badge ? `deck-${badge.state}` : ''}`}
                style={{ '--depth': r.depth } as React.CSSProperties}
              >
                {r.hasChildren ? (
                  <button
                    className="deck-nav-toggle"
                    onClick={() => onToggle(r.deck.id)}
                    aria-label={`${r.expanded ? 'Collapse' : 'Expand'} ${r.path}`}
                    title={r.expanded ? 'Collapse' : 'Expand'}
                  >
                    {r.expanded ? '▾' : '▸'}
                  </button>
                ) : (
                  <span className="deck-nav-toggle" aria-hidden />
                )}
                <button className="deck-nav-name" title={r.path} onClick={() => onSelect(r.deck.id)} aria-current={selected ? 'true' : undefined}>
                  {r.deck.name}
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
