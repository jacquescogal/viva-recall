import { useEffect, useMemo, useRef, useState } from 'react'
import { shortPath } from '@shared/deckTree'
import type { CardSearchHit, CardSearchResults, Deck } from '@shared/types'
import { call } from '../api'
import { badgeText, stateBadge } from '../deckStates'
import { enterTarget, groupCardHits, moveHighlight, nameHighlight, textSnippet, type NavRow } from '../deckNav'

/** The card search's answer for the current query (see `useCardSearch`): its results, 'failed', or null for none yet. */
export type CardSearch = CardSearchResults | 'failed' | null

/** How long the panel waits after the last keystroke before searching card text. */
export const CARD_SEARCH_DELAY_MS = 200
/** At most one refetch per this many ms while cards keep changing (generation sends several changes per card). */
export const CARD_REFRESH_MS = 250

/**
 * The panel's card text search: `cards:search` for the trimmed query once typing pauses or Show archived flips, and
 * again (throttled, not debounced) when cards change (`version`). Null while the query is blank or results for the
 * current query and Show archived setting haven't arrived; 'failed' when the latest answer for them was an error. While
 * a refetch for changed cards is on its way the previous results stay, so the list doesn't flash; a reply older than
 * one already shown is dropped.
 */
export function useCardSearch(query: string, includeArchived: boolean, version: number): CardSearch {
  const q = query.trim()
  // Results are kept with the inputs they answer, so they show only while those are still current.
  const [found, setFound] = useState<{ q: string; includeArchived: boolean; results: CardSearchResults | 'failed' } | null>(null)
  const current = useRef({ q, includeArchived })
  current.current = { q, includeArchived }
  const mounted = useRef(false)
  // Requests are numbered; a reply is applied only if no later request's reply has been applied already.
  const sent = useRef(0)
  const applied = useRef(0)
  const fetchNow = useRef(() => {})
  fetchNow.current = () => {
    const key = current.current
    if (!key.q) return
    const n = ++sent.current
    const apply = (results: CardSearchResults | 'failed') => {
      if (!mounted.current || n < applied.current) return
      applied.current = n
      setFound({ ...key, results })
    }
    call('cards:search', key.q, { includeArchived: key.includeArchived }).then(apply, () => apply('failed'))
  }
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  useEffect(() => {
    if (!q) {
      setFound(null)
      return
    }
    const timer = setTimeout(() => fetchNow.current(), CARD_SEARCH_DELAY_MS)
    return () => clearTimeout(timer)
  }, [q, includeArchived])

  // Changed cards: refetch at most once per CARD_REFRESH_MS, however often changes arrive.
  const seenVersion = useRef(version)
  const refresh = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (seenVersion.current === version) return
    seenVersion.current = version
    refresh.current ??= setTimeout(() => {
      refresh.current = null
      fetchNow.current()
    }, CARD_REFRESH_MS)
  }, [version])
  useEffect(
    () => () => {
      if (refresh.current) clearTimeout(refresh.current)
      refresh.current = null
    },
    []
  )

  return found && found.q === q && found.includeArchived === includeArchived ? found.results : null
}

function Snippet({ text, query }: { text: string; query: string }) {
  const [before, hit, after] = textSnippet(text, query)
  return (
    <>
      {before}
      {hit && <mark>{hit}</mark>}
      {after}
    </>
  )
}

/** The panel's card matches, grouped under their decks, with the count of matches beyond those listed. */
function CardResults({ results, decks, query, onOpen }: { results: CardSearchResults; decks: Deck[]; query: string; onOpen: (hit: CardSearchHit) => void }) {
  const groups = useMemo(() => groupCardHits(results.hits, decks), [results, decks])
  if (!groups.length) return null
  return (
    <section className="deck-nav-cards" aria-label="Matching cards">
      <h3 className="deck-nav-heading">Cards</h3>
      {groups.map((g) => (
        <div key={g.deck.id} role="group" aria-label={g.path} className="deck-nav-card-group">
          <div className="deck-nav-card-deck" title={g.path}>
            {shortPath(g.path)}
          </div>
          <ul>
            {g.hits.map((h) => (
              <li key={h.id}>
                <button className="deck-nav-card" onClick={() => onOpen(h)} title={h.question}>
                  <span className="deck-nav-card-q">
                    <Snippet text={h.question} query={query} />
                  </span>
                  {h.in_answer && (
                    <span className="deck-nav-card-note">
                      Answer: <Snippet text={h.answer} query={query} />
                    </span>
                  )}
                  {h.option !== null && (
                    <span className="deck-nav-card-note">
                      Option: <Snippet text={h.option} query={query} />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {results.more > 0 && (
        <p className="deck-nav-more" role="status">
          {results.more} more card{results.more === 1 ? '' : 's'} match
        </p>
      )}
    </section>
  )
}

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
  onQuery,
  cardResults = null,
  onOpenCard = () => {}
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
  /** Card text matches for the search (see `useCardSearch`), listed below the decks; null for none yet, 'failed' after an error. */
  cardResults?: CardSearch
  onOpenCard?: (hit: CardSearchHit) => void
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
        aria-label="Search decks and cards"
        placeholder="Search decks and cards"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={onKey}
      />
      {searching && !rows.length && cardResults && cardResults !== 'failed' && !cardResults.hits.length && !cardResults.more && (
        <p className="deck-nav-empty" role="status">
          No matches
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
      {searching && cardResults === 'failed' && (
        <p className="deck-nav-empty" role="status">
          Search failed
        </p>
      )}
      {searching && cardResults && cardResults !== 'failed' && <CardResults results={cardResults} decks={decks} query={query} onOpen={onOpenCard} />}
    </nav>
  )
}
