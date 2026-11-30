import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { deckPaths, shortPath } from '@shared/deckTree'
import { DEFAULT_LEECH, isLeech } from '@shared/leech'
import { toPlainText } from '@shared/richText'
import { readTagText, sameTag, sortTags, tagKey, type TagCount } from '@shared/tags'
import type { Card, DailyLimits, ImportMode, ImportResult } from '@shared/types'
import { call } from '../api'
import type { Nav, Route } from '../App'
import { DeckNav, useCardSearch } from '../components/DeckNav'
import { DeckHeader, SubdeckList, type DeckForm } from '../components/DeckPane'
import { DeckPicker, useDecks } from '../components/DeckPicker'
import { landOn, nothingFocused, useInlinePanel } from '../components/keyboard'
import { SuspensionBadge } from '../components/SuspensionBadge'
import { ErrorNotice, Panel, StatusBadge, useAction, useAsync } from '../components/ui'
import { commonAncestor, currentDeck, expandTo, importedInto, navRows, searchRows, selectFromSearch, subtreeCounts, toggleExpanded } from '../deckNav'
import {
  afterCreate,
  afterDelete,
  afterMove,
  clearSearch,
  importDefaults,
  navigateTo,
  paneSections,
  relativeDeckNames,
  searching,
  sectionCount,
  sectionEmpty,
  subdeckRows,
  type PaneSelection
} from '../deckPane'
import { archivedNote, archivedPaths, isArchived } from '../deckStates'
import { filterCards, flagged, visibleCards, type LibraryFilters } from '../libraryFilter'
import {
  bulkMessage,
  filtersKey,
  movedMessage,
  moveExclude,
  NO_SELECTION,
  selectAllState,
  selectedShown,
  taggedMessage,
  toggleAllShown,
  toggleId,
  type Selection
} from '../librarySelection'
import { ImportPanel } from './ImportPanel'

export { EMPTY_FILTERS, type LibraryFilters } from '../libraryFilter'

type RowSelection = { selected: Selection; onChange: (s: Selection) => void }

/** A card's page, opened from the Library: Back returns to the Library with focus on that card's row. */
export const cardRoute = (id: string): Route => ({ name: 'card', id, back: { name: 'library', focusCard: id } })

export function CardTable({
  cards,
  nav,
  deckNames,
  deckLabels,
  selection,
  archivedDecks,
  leechThreshold = DEFAULT_LEECH.threshold
}: {
  cards: Card[]
  nav: Nav
  /** Full deck paths by id: shows the Deck column, with the full path as each cell's tooltip. */
  deckNames?: Map<string, string>
  /** What the Deck column shows instead of the full path (e.g. paths relative to the current deck); shortened like it. */
  deckLabels?: Map<string, string>
  selection?: RowSelection
  /** Ids of effectively archived decks, tagged "archived" in the deck column. */
  archivedDecks?: ReadonlySet<string>
  /** Lapses that make a ready card a leech: its row shows a "Leech" badge. */
  leechThreshold?: number
}) {
  if (!cards.length) return <p className="muted">No cards.</p>
  const ids = cards.map((c) => c.id)
  return (
    <table>
      <thead>
        <tr>
          {selection && (
            <th className="select-col">
              <SelectAll state={selectAllState(selection.selected, ids)} onClick={() => selection.onChange(toggleAllShown(selection.selected, ids))} />
            </th>
          )}
          <th>Question</th>
          {deckNames && <th style={{ width: 160 }}>Deck</th>}
          <th style={{ width: 150 }}>Status</th>
        </tr>
      </thead>
      <tbody>
        {cards.map((c) => (
          <tr key={c.id} className="clickable" onClick={() => nav(cardRoute(c.id))}>
            {selection && (
              // The checkbox cell selects without opening the card.
              <td className="select-col" onClick={(e) => e.stopPropagation()}>
                <input
                  type="checkbox"
                  checked={selection.selected.has(c.id)}
                  onChange={() => selection.onChange(toggleId(selection.selected, c.id))}
                  aria-label={`Select “${toPlainText(c.question)}”`}
                />
              </td>
            )}
            <td>
              {/* The row is clickable; the question gives keyboard users the same action. */}
              <button
                type="button"
                className="link card-link"
                data-card-link={c.id}
                onClick={(e) => {
                  e.stopPropagation()
                  nav(cardRoute(c.id))
                }}
              >
                {toPlainText(c.question)}
              </button>
              <TagChips tags={c.tags} />
              {c.status_reason && flagged(c) && (
                <div className="small" style={{ color: 'var(--bad)' }}>
                  {c.status_reason}
                </div>
              )}
            </td>
            {deckNames && (
              <td className="muted" title={deckNames.get(c.deck_id)}>
                {shortPath(deckLabels?.get(c.deck_id) ?? deckNames.get(c.deck_id) ?? '')}
                {archivedDecks?.has(c.deck_id) && <span className="badge state archived">Archived</span>}
              </td>
            )}
            <td>
              <StatusBadge status={c.status} manual={c.manual_marking} fixing={c.fixing} />
              <SuspensionBadge card={c} variant="row" />
              {isLeech(c, leechThreshold) && <span className="badge leech">Leech</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** A card's tags as plain-text chips under its question (not Tab stops). */
function TagChips({ tags }: { tags: readonly string[] | undefined }) {
  if (!tags?.length) return null
  return (
    <div className="tag-chips">
      <span className="visually-hidden">Tags: </span>
      {tags.map((t) => (
        <span key={t} className="tag-chip">
          {t}
        </span>
      ))}
    </div>
  )
}

/** The distinct tags (case-insensitively) of the cards with `ids`, sorted. */
function tagsOf(cards: readonly Card[], ids: readonly string[]): string[] {
  const want = new Set(ids)
  const seen = new Map<string, string>()
  for (const c of cards) if (want.has(c.id)) for (const t of c.tags ?? []) if (!seen.has(tagKey(t))) seen.set(tagKey(t), t)
  return sortTags([...seen.values()])
}

/** Whether `cards` (reloaded) show a tag edit: every edited card still listed has the added tags, or lacks the removed. */
function tagEditShown(cards: readonly Card[], edit: { mode: 'add' | 'remove'; keys: string[]; ids: string[] }): boolean {
  const want = new Set(edit.ids)
  return cards
    .filter((c) => want.has(c.id))
    .every((c) => {
      const has = new Set((c.tags ?? []).map(tagKey))
      return edit.keys.every((k) => has.has(k) === (edit.mode === 'add'))
    })
}

/** The Tag filter's options: every tag in use, plus the filtered tag (count 0) when no card carries it any more. */
function tagOptions(list: readonly TagCount[], current: string | null): TagCount[] {
  if (!current || list.some((t) => sameTag(t.tag, current))) return [...list]
  const all = [...list, { tag: current, count: 0 }]
  const order = sortTags(all.map((t) => t.tag))
  return order.map((tag) => all.find((t) => t.tag === tag)!)
}

/**
 * The bulk Add tag / Remove tag panel: a tag field (Enter applies), its inline error, and Cancel. The tag text is
 * checked here first (add: at most the per-card limit) so a bad tag is reported without a request.
 */
function TagPanel({
  mode,
  count,
  suggestions,
  busy,
  error,
  panelRef,
  onApply,
  onCancel
}: {
  mode: 'add' | 'remove'
  count: number
  suggestions: readonly string[]
  busy: boolean
  /** The request's error, e.g. a card would carry too many tags. */
  error: unknown
  panelRef: RefObject<HTMLFormElement>
  onApply: (tags: string[]) => void
  onCancel: () => void
}) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const id = useId()
  const message = problem ?? (error ? (error instanceof Error ? error.message : String(error)) : null)
  const cards = `${count} card${count === 1 ? '' : 's'}`
  const submit = () => {
    // Read as Write cards and the card page read tag text, so a broken rule gets the same message; tags to remove
    // aren't one card's whole set, so any number may be given.
    const read = readTagText(text, mode === 'remove' ? { max: Infinity } : {})
    if (!read.tags) return setProblem(read.problem)
    if (!read.tags.length) return setProblem('Type a tag')
    setProblem(null)
    if (!busy) onApply(read.tags)
  }
  return (
    <form
      ref={panelRef}
      className="row tag-panel"
      aria-label={mode === 'add' ? 'Add tag' : 'Remove tag'}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      <label className="inline">
        {mode === 'add' ? `Tag to add to ${cards}` : `Tag to remove from ${cards}`}
        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setProblem(null)
          }}
          list={`${id}-tags`}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${id}-error` : undefined}
        />
      </label>
      <datalist id={`${id}-tags`}>
        {suggestions.map((t) => (
          <option key={tagKey(t)} value={t} />
        ))}
      </datalist>
      <button type="submit" className="btn small primary" disabled={busy}>
        {mode === 'add' ? 'Add' : 'Remove'}
      </button>
      <button type="button" className="btn small" onClick={onCancel}>
        Cancel
      </button>
      {message && (
        <span id={`${id}-error`} className="small tag-error" role="alert">
          {message}
        </span>
      )}
    </form>
  )
}

function SelectAll({ state, onClick }: { state: 'none' | 'some' | 'all'; onClick: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some'
  }, [state])
  return <input ref={ref} type="checkbox" checked={state === 'all'} onChange={onClick} aria-label="Select all shown cards" />
}

/** The library has no cards at all: offer writing or importing some. */
function EmptyLibrary({ nav, onImport }: { nav: Nav; onImport: () => void }) {
  return (
    <div className="row">
      <span className="muted">No cards yet. Write your first, or import them from a CSV or a plain-text note export.</span>
      <button className="btn small" onClick={() => nav({ name: 'author' })}>
        Write cards
      </button>
      <button className="btn small" onClick={onImport}>
        Import
      </button>
    </div>
  )
}

function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="row">
      <span className="muted">No cards match.</span>
      <button className="btn small" onClick={onClear}>
        Clear search
      </button>
    </div>
  )
}

/** One of the current deck's card sections: its title and count, and its table or empty state. */
function CardSection({
  title,
  kind,
  cards,
  total,
  narrowing,
  onClear,
  empty: emptyState,
  children
}: {
  title: string
  kind: 'own' | 'sub'
  cards: Card[]
  /** The section's cards before the search and attention filter. */
  total: number
  narrowing: boolean
  onClear: () => void
  /** Replaces the section's own empty message (e.g. the empty-library offer). */
  empty?: ReactNode
  children: ReactNode
}) {
  const empty = sectionEmpty(kind, cards.length, total)
  return (
    <Panel title={`${title} · ${sectionCount(cards.length, total, narrowing)}`}>
      {!empty ? children : empty.offerClear ? <NoMatch onClear={onClear} /> : (emptyState ?? <p className="muted">{empty.text}</p>)}
    </Panel>
  )
}

export function LibraryScreen({
  nav,
  cardsVersion,
  filters,
  setFilters,
  expanded,
  setExpanded,
  flash,
  focusFlash: focusFlashOnShow,
  onImportDone,
  focusCard,
  defaultLimits,
  leechThreshold = DEFAULT_LEECH.threshold,
  notice
}: {
  nav: Nav
  cardsVersion: number
  filters: LibraryFilters
  setFilters: (f: LibraryFilters) => void
  /** Decks expanded in the deck navigation panel; kept by the caller with the filters. */
  expanded: string[]
  /** Takes the new list, or (as a state setter does) a function of the latest one. */
  setExpanded: (ids: string[] | ((latest: string[]) => string[])) => void
  flash?: string
  /** Focus the flash once shown (a deck package import's summary). */
  focusFlash?: boolean
  /**
   * Shows an import's summary as the Library's flash (focused when `focus`). The caller (App) shows it now only while
   * the Library is the current screen, else keeps it for the next visit: an import that finishes after the user left
   * must never navigate. Without it, the Library navigates to itself.
   */
  onImportDone?: (flash: string, opts: { focus: boolean }) => void
  /** The card whose row gets focus once listed (coming Back from its page, see `cardRoute`). */
  focusCard?: string
  /** The Settings daily limits, for the deck header's Study options. */
  defaultLimits: DailyLimits
  /** The saved leech threshold: leech rows get a badge, and "Leeches only" lists them. */
  leechThreshold?: number
  /** An app notice shown at the top of the content pane, beside the deck panel (the restore notice). */
  notice?: ReactNode
}) {
  // Archived decks' cards are always fetched; the Show archived filter decides whether they are listed.
  const cards = useAsync(() => call('cards:list', undefined, { includeArchived: true }), [cardsVersion])
  // Archived decks are loaded too, so the header's counts, delete dialog and name clashes cover them.
  const { decks, stats } = useDecks({ includeArchived: true })
  // The header's one inline slot: the import panel or one deck action form.
  const [panel, setPanel] = useState<'none' | 'import' | DeckForm>('none')
  const deckNames = useMemo(() => deckPaths(decks ?? []), [decks])
  const set = (patch: Partial<LibraryFilters>) => setFilters({ ...filters, ...patch })

  const archivedDecks = useMemo(() => new Set((decks ?? []).filter(isArchived).map((d) => d.id)), [decks])
  // Until decks load, which cards are archived is unknown: show none rather than flash hidden ones.
  const fetched = decks ? (cards.data ?? []) : []
  const all = visibleCards(fetched, decks ?? [], filters.showArchived)
  // The current deck as used: All decks when it is gone (or, until decks load, unknown); never a hidden archived deck.
  const current = currentDeck(decks ?? [], filters.deckId, filters.showArchived)
  const applied: LibraryFilters = { ...filters, deckId: current }
  const inDeck = filterCards(all, clearSearch(applied), decks ?? [])
  const attention = inDeck.filter(flagged).length
  const shown = filterCards(all, applied, decks ?? [], leechThreshold)
  // A search, the attention, suspended, leech or tag filter is narrowing the card sections (their counts read "N of M").
  const narrowing = searching(filters)
  const sections = paneSections(shown, inDeck, current)
  const labels = useMemo(() => relativeDeckNames(decks ?? [], current), [decks, current])
  // The panel's deck search shows its results instead of the tree, leaving `expanded` as it was.
  const [deckQuery, setDeckQuery] = useState('')
  const rows = useMemo(
    () => (deckQuery.trim() ? searchRows(decks ?? [], deckQuery, filters.showArchived) : navRows(decks ?? [], expanded, filters.showArchived)),
    [decks, expanded, filters.showArchived, deckQuery]
  )
  const counts = subtreeCounts(all, decks ?? [])
  // Card text matches for the panel search arrive from main a moment after typing pauses; deck matches don't wait.
  const cardResults = useCardSearch(deckQuery, filters.showArchived, cardsVersion)
  // A card picked from the search opens; its deck becomes current (and stays listed), so Back shows it with the card.
  const openCard = (cardId: string, deckId: string) => {
    setFilters({ ...filters, deckId })
    setExpanded(selectFromSearch(decks ?? [], expanded, deckId, true))
    nav(cardRoute(cardId))
  }
  const subRows = subdeckRows(decks ?? [], current, filters.showArchived, counts, stats)
  // A deck action form belongs to the deck it was opened on; the import panel stays open.
  useEffect(() => setPanel((p) => (p === 'import' ? p : 'none')), [current])
  const select = (next: PaneSelection) => {
    setPanel('none')
    setFilters({ ...filters, deckId: next.deckId })
    setExpanded(next.expanded)
  }
  // A breadcrumb ancestor or a subdeck: like selecting it in the panel (filters kept, the import panel stays open).
  // The panel's deck search is cleared, so the tree shows and marks the new current deck.
  const go = (deckId: string) => {
    setDeckQuery('')
    const next = navigateTo(decks ?? [], expanded, deckId)
    setFilters({ ...filters, deckId: next.deckId })
    setExpanded(next.expanded)
  }

  // Back from a card: focus its row's question once it is listed, unless focus has moved on to something by then.
  const refocus = useRef(focusCard)
  useEffect(() => {
    const id = refocus.current
    if (!id || !cards.data || !decks) return
    const link = [...document.querySelectorAll<HTMLElement>('[data-card-link]')].find((el) => el.dataset.cardLink === id)
    refocus.current = undefined
    if (link && nothingFocused()) link.focus()
  })

  // Only shown cards can be selected; changing a filter starts a fresh selection.
  const [selection, setSelection] = useState<Selection>(NO_SELECTION)
  const [picking, setPicking] = useState(false)
  const selectedIds = selectedShown(selection, shown.map((c) => c.id))
  const key = filtersKey(applied)
  useEffect(() => setSelection(NO_SELECTION), [key])
  useEffect(() => {
    if (!selectedIds.length) setPicking(false)
  }, [selectedIds.length])
  // The bulk picker: focus into it, Esc cancels. "Move to…" is replaced by the picker while it is open, so the hook's
  // trigger is gone by the time it closes: focus goes to the "Move to…" shown again here (never to a tag panel's
  // trigger that took focus back as the picker opened, hence no trigger for the hook).
  const picker = useInlinePanel<HTMLSpanElement>(picking, () => setPicking(false), { trigger: null })
  const moveButton = useRef<HTMLButtonElement>(null)
  const wasPicking = useRef(false)
  useEffect(() => {
    const closed = wasPicking.current && !picking
    wasPicking.current = picking
    const at = document.activeElement
    if (closed && (!at || at === document.body) && moveButton.current && !moveButton.current.disabled) moveButton.current.focus()
  }, [picking])

  // Every tag in use, for the Tag filter and Add tag's suggestions; reloaded when cards change (a tag edit included).
  const tagList = useAsync(() => call('tags:list'), [cardsVersion])
  const tagChoices = tagOptions(tagList.data ?? [], filters.tag)
  const tagValue = filters.tag ? (tagChoices.find((t) => sameTag(t.tag, filters.tag!))?.tag ?? filters.tag) : ''

  // Bulk Add tag / Remove tag: an inline panel under the toolbar, opened by its trigger, which stays shown (and
  // enabled) so focus returns to it on Esc or after the edit. The selection is kept, so more tags can follow.
  const [tagging, setTagging] = useState<'add' | 'remove' | null>(null)
  const closeTagging = () => setTagging(null)
  const addPanel = useInlinePanel<HTMLFormElement>(tagging === 'add', closeTagging)
  const removePanel = useInlinePanel<HTMLFormElement>(tagging === 'remove', closeTagging)
  useEffect(() => {
    if (!selectedIds.length) setTagging(null)
  }, [selectedIds.length])
  // Remove tag's suggestions: the selected cards' tags.
  const selectedTags = tagging === 'remove' ? tagsOf(all, selectedIds) : []
  // A tag edit that changed cards, until the reloaded cards show it: if they then leave the view (the selection empties
  // and the trigger is disabled), focus goes to the flash. Starting any other bulk action or panel forgets it.
  const tagReload = useRef<{ mode: 'add' | 'remove'; keys: string[]; ids: string[] } | null>(null)
  const editTags = useAction(async (mode: 'add' | 'remove', tags: string[]) => {
    tagReload.current = null
    const ids = selectedIds
    const changed = await call(mode === 'add' ? 'cards:addTags' : 'cards:removeTags', ids, tags)
    tagReload.current = changed ? { mode, keys: tags.map(tagKey), ids } : null
    setTagging(null)
    nav({ name: 'library', flash: taggedMessage(mode, tags, changed, ids.length) })
  })
  const toggleTagging = (mode: 'add' | 'remove') => {
    tagReload.current = null
    editTags.setError(undefined)
    setPicking(false)
    setTagging((t) => (t === mode ? null : mode))
  }
  useEffect(() => {
    const edit = tagReload.current
    if (!edit || !cards.data || !tagEditShown(cards.data, edit)) return
    tagReload.current = null
    const at = document.activeElement
    if (!selectedIds.length && flashRef.current && (!at || at === document.body || (at as HTMLButtonElement).disabled)) landOn(flashRef.current)
  })
  const openPicker = () => {
    tagReload.current = null
    setTagging(null)
    setPicking(true)
  }

  const moveCards = useAction(async (deckId: string) => {
    tagReload.current = null
    await call('cards:move', selectedIds, deckId)
    setSelection(NO_SELECTION)
    setPicking(false)
    // The bulk actions go with the selection: focus goes to the flash rather than the page.
    focusFlash.current = true
    nav({ name: 'library', flash: movedMessage(selectedIds.length, deckNames.get(deckId) ?? 'the deck') })
  })

  // Bulk suspend, unsuspend and bury: like Move, the selection is cleared and a flash says what happened. The buttons
  // are then disabled, so focus moves to the flash (as a landing spot) before the route change would put it elsewhere.
  const flashRef = useRef<HTMLDivElement>(null)
  const focusFlash = useRef(false)
  useEffect(() => {
    if (!focusFlash.current || !flashRef.current) return
    focusFlash.current = false
    landOn(flashRef.current)
  })
  // A flash is about the deck it was shown on: choosing another deck clears it. Keyed on the chosen deck (not the
  // resolved one, which reads All decks for a moment while a deck an import just made is loading).
  const flashShown = useRef<{ flash: string; deckId: string | null } | null>(null)
  useEffect(() => {
    if (!flash) {
      flashShown.current = null
      return
    }
    if (flashShown.current?.flash !== flash) flashShown.current = { flash, deckId: filters.deckId }
    else if (flashShown.current.deckId !== filters.deckId) nav({ name: 'library' })
  }, [flash, filters.deckId]) // eslint-disable-line react-hooks/exhaustive-deps
  // A summary shown with focusFlash (a deck package import's, see onImportDone) takes focus once it renders.
  useEffect(() => {
    if (focusFlashOnShow && flash && flashRef.current) landOn(flashRef.current)
  }, [flash, focusFlashOnShow])
  const bulk = useAction(async (action: 'suspend' | 'unsuspend' | 'bury') => {
    if (action === 'bury') await call('cards:bury', selectedIds, new Date().getTimezoneOffset())
    else await call('cards:suspend', selectedIds, action === 'suspend')
    setSelection(NO_SELECTION)
    focusFlash.current = true
    nav({ name: 'library', flash: bulkMessage(action, selectedIds.length) })
  })
  const runBulk = (action: 'suspend' | 'unsuspend' | 'bury') => () => {
    tagReload.current = null
    return !bulk.busy && selectedIds.length > 0 && bulk.run(action)
  }

  // Once nothing needs attention (e.g. right after a repair), the attention-only filter would just show an empty list.
  useEffect(() => {
    if (cards.data && filters.attentionOnly && attention === 0) setFilters({ ...filters, attentionOnly: false })
  }, [cards.data, attention]) // eslint-disable-line react-hooks/exhaustive-deps

  const exportCards = useAction(async () => {
    const res = await call('cards:export', shown.map((c) => c.id))
    if (res.saved) nav({ name: 'library', flash: `Exported ${res.count} card${res.count === 1 ? '' : 's'}` })
  })

  // A deck package import committing in the import panel: Close import waits for it (its summary must be shown).
  const [importBusy, setImportBusy] = useState(false)
  const onImported = async (res: ImportResult, mode: ImportMode, details: string[] = []) => {
    setImportBusy(false)
    setPanel('none')
    // The import may have created decks the loaded list doesn't have yet.
    const fresh = await call('decks:list', { includeArchived: true }).catch(() => decks ?? [])
    // Cards imported into an archived deck would otherwise be hidden: show archived decks and say why.
    const archived = archivedPaths(res.deckIds, fresh)
    const target = commonAncestor(fresh, res.deckIds)
    setFilters({ deckId: target, q: '', attentionOnly: false, suspendedOnly: false, leechOnly: false, tag: null, showArchived: filters.showArchived || archived.length > 0 })
    // Expand down to the target and the target itself, so the decks that received cards are listed.
    // A functional update: this runs after an await, so `expanded` may be stale by now.
    if (target) setExpanded((latest) => expandTo(fresh, latest, target, { includeSelf: true }))
    const what = mode === 'generate' ? 'checks are being generated' : 'marked as self-marked'
    const into = importedInto(res.deckIds, fresh)
    const extra = details.map((d) => ` · ${d}`).join('')
    const message = `Imported ${res.imported} card${res.imported === 1 ? '' : 's'}${into} · ${what}${extra}${archivedNote(archived)}`
    // A deck package import's summary (its details) is the result to read: focus goes to it, not back to Import.
    // This may run after the user left the Library (a commit outlives the panel): App decides where it shows.
    const focus = details.length > 0
    if (onImportDone) onImportDone(message, { focus })
    else nav({ name: 'library', flash: message, focusFlash: focus })
  }
  const importTitle = current ? `Import cards; those without a deck go into ${deckNames.get(current) ?? 'this deck'}` : undefined
  // Turning it off on an archived current deck moves up to its nearest listed ancestor, or All decks.
  const setShowArchived = (showArchived: boolean) =>
    set(showArchived ? { showArchived } : { showArchived, deckId: currentDeck(decks ?? [], filters.deckId, false) })

  return (
    <div className="library">
      <DeckNav
        rows={rows}
        decks={decks ?? []}
        counts={counts}
        total={all.length}
        current={current}
        onSelect={(deckId) => {
          set({ deckId })
          // A deck picked from search results stays listed once the search is cleared.
          if (deckId && deckQuery.trim()) setExpanded(selectFromSearch(decks ?? [], expanded, deckId, true))
        }}
        onToggle={(id) => setExpanded(toggleExpanded(expanded, id))}
        query={deckQuery}
        onQuery={setDeckQuery}
        cardResults={cardResults}
        onOpenCard={(hit) => openCard(hit.id, hit.deck_id)}
      />
      <div className="library-pane">
        {notice}
        <DeckHeader
          deckId={current}
          decks={decks ?? []}
          stats={stats}
          defaultLimits={defaultLimits}
          form={panel === 'none' || panel === 'import' ? null : panel}
          setForm={(f) => setPanel(f ?? 'none')}
          onCreated={(d) => select(afterCreate(decks ?? [], expanded, d))}
          onMoved={(d) => select(afterMove(decks ?? [], expanded, d))}
          onDeleted={(id, mode) => select(afterDelete(decks ?? [], expanded, id, mode))}
          onNavigate={go}
        >
          {/* Opens the import panel, or closes it when open (the panel's own Close does the same). */}
          <button
            className="btn small"
            aria-disabled={importBusy || undefined}
            aria-expanded={panel === 'import'}
            onClick={() => !importBusy && setPanel(panel === 'import' ? 'none' : 'import')}
            title={importTitle}
          >
            Import
          </button>
          <button className="btn small" disabled={!shown.length || exportCards.busy} onClick={() => exportCards.run()}>
            Export {shown.length} card{shown.length === 1 ? '' : 's'}…
          </button>
        </DeckHeader>
        <ErrorNotice error={exportCards.error || moveCards.error || bulk.error} />

        {flash && (
          <div className="notice ok spread" role="status" ref={flashRef}>
            <span>{flash}</span>
            <button className="btn small" onClick={() => nav({ name: 'library' })} aria-label="Dismiss">
              ×
            </button>
          </div>
        )}

        {panel === 'import' && (
          <ImportPanel
            cardsVersion={cardsVersion}
            defaults={importDefaults(current, filters.showArchived)}
            onClose={() => setPanel('none')}
            onImported={onImported}
            onBusy={setImportBusy}
          />
        )}

        <div className="toolbar">
          <input
            className="library-filter"
            type="search"
            value={filters.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder="Filter this list…"
            aria-label="Filter this list by question or answer"
          />
          <label className="inline">
            <input type="checkbox" checked={filters.attentionOnly} onChange={(e) => set({ attentionOnly: e.target.checked })} />
            Needs attention only
          </label>
          <label className="inline">
            <input type="checkbox" checked={filters.suspendedOnly} onChange={(e) => set({ suspendedOnly: e.target.checked })} />
            Suspended only
          </label>
          <label className="inline">
            <input type="checkbox" checked={filters.leechOnly} onChange={(e) => set({ leechOnly: e.target.checked })} />
            Leeches only
          </label>
          <label className="inline">
            <input type="checkbox" checked={filters.showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
          <label className="inline">
            Tag
            <select className="tag-filter" value={tagValue} onChange={(e) => set({ tag: e.target.value || null })}>
              <option value="">Any tag</option>
              {tagChoices.map((t) => (
                <option key={tagKey(t.tag)} value={t.tag}>
                  {t.tag} ({t.count})
                </option>
              ))}
            </select>
          </label>
          {/* The bulk actions show only with a selection, beside its count. They appear and go as rows are (un)ticked,
              which keeps focus on the row's checkbox; an action that clears the selection puts focus on its flash. */}
          {selectedIds.length > 0 && (
          <span className="row selection-actions">
            <span className="small">{selectedIds.length} selected</span>
            {picking ? (
              <span className="row" ref={picker}>
                <DeckPicker
                  mode="single"
                  value={null}
                  onChange={(id) => id && !moveCards.busy && moveCards.run(id)}
                  exclude={moveExclude(all, selectedIds)}
                  placeholder={`Move ${selectedIds.length} to…`}
                  autoOpen
                />
                <button className="btn small" onClick={() => setPicking(false)}>
                  Cancel
                </button>
              </span>
            ) : (
              <button ref={moveButton} className="btn small" disabled={!selectedIds.length} onClick={openPicker}>
                Move to…
              </button>
            )}
            <button className="btn small" disabled={!selectedIds.length} onClick={runBulk('suspend')}>
              Suspend
            </button>
            <button className="btn small" disabled={!selectedIds.length} onClick={runBulk('unsuspend')}>
              Unsuspend
            </button>
            <button className="btn small" disabled={!selectedIds.length} onClick={runBulk('bury')}>
              Bury
            </button>
            <button className="btn small" disabled={!selectedIds.length} aria-expanded={tagging === 'add'} onClick={() => toggleTagging('add')}>
              Add tag
            </button>
            <button className="btn small" disabled={!selectedIds.length} aria-expanded={tagging === 'remove'} onClick={() => toggleTagging('remove')}>
              Remove tag
            </button>
          </span>
          )}
        </div>
        {tagging && (
          <TagPanel
            key={tagging}
            mode={tagging}
            count={selectedIds.length}
            suggestions={tagging === 'add' ? (tagList.data ?? []).map((t) => t.tag) : selectedTags}
            busy={editTags.busy}
            error={editTags.error}
            panelRef={tagging === 'add' ? addPanel : removePanel}
            onApply={(tags) => editTags.run(tagging, tags)}
            onCancel={closeTagging}
          />
        )}

        {attention > 0 && !filters.attentionOnly && (
          <div className="notice bad spread">
            <span>
              <span className="bang">!</span> {attention} card{attention > 1 ? 's need' : ' needs'} attention and {attention > 1 ? 'are' : 'is'} held out of
              study until resolved.
            </span>
            <button className="btn small" onClick={() => set({ attentionOnly: true })}>
              Show only these
            </button>
          </div>
        )}

        <ErrorNotice error={cards.error} />
        {/* The deck's sections, below the header: Subdecks, In this deck, In subdecks (Decks and Cards for All decks). */}
        {decks && (
          <Panel title={`${current ? 'Subdecks' : 'Decks'} · ${subRows.length}`}>
            <SubdeckList
              rows={subRows}
              decks={decks}
              onOpen={go}
              empty={
                current
                  ? { text: 'No subdecks.', action: 'New subdeck', onAction: () => setPanel('subdeck') }
                  : { text: 'No decks yet.', action: 'New deck', onAction: () => setPanel('newdeck') }
              }
            />
          </Panel>
        )}

        {cards.data &&
          decks &&
          (current ? (
            <>
              <CardSection
                title="In this deck"
                kind="own"
                cards={sections.own}
                total={sections.ownTotal}
                narrowing={narrowing}
                onClear={() => setFilters(clearSearch(filters))}
                empty={!fetched.length ? <EmptyLibrary nav={nav} onImport={() => setPanel('import')} /> : undefined}
              >
                <CardTable cards={sections.own} nav={nav} selection={{ selected: selection, onChange: setSelection }}
                  leechThreshold={leechThreshold} />
              </CardSection>
              <CardSection title="In subdecks" kind="sub" cards={sections.sub} total={sections.subTotal} narrowing={narrowing} onClear={() => setFilters(clearSearch(filters))}>
                <CardTable
                  cards={sections.sub}
                  nav={nav}
                  deckNames={deckNames}
                  deckLabels={labels}
                  archivedDecks={archivedDecks}
                  selection={{ selected: selection, onChange: setSelection }}
                  leechThreshold={leechThreshold}
                />
              </CardSection>
            </>
          ) : (
            <Panel title={`Cards · ${sectionCount(shown.length, all.length, narrowing)}`}>
              {!fetched.length ? (
                <EmptyLibrary nav={nav} onImport={() => setPanel('import')} />
              ) : !all.length ? (
                <div className="row">
                  <span className="muted">Every card is in an archived deck.</span>
                  <button className="btn small" onClick={() => setShowArchived(true)}>
                    Show archived
                  </button>
                </div>
              ) : shown.length ? (
                <CardTable
                  cards={shown}
                  nav={nav}
                  deckNames={deckNames}
                  archivedDecks={archivedDecks}
                  selection={{ selected: selection, onChange: setSelection }}
                  leechThreshold={leechThreshold}
                />
              ) : (
                <NoMatch onClear={() => setFilters(clearSearch(filters))} />
              )}
            </Panel>
          ))}
      </div>
    </div>
  )
}
