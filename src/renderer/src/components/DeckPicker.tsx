import { useEffect, useMemo, useRef, useState } from 'react'
import { EVENTS } from '@shared/ipc'
import { canCreateTopLevel, deckOptions, deckTree, normaliseDeckQuery, shortPath } from '@shared/deckTree'
import type { Deck } from '@shared/types'
import { call, on } from '../api'
import { pickerMark } from '../deckStates'
import { focusableIn, MAC } from './keyboard'
import { sentenceCase } from './ui'

type Common = {
  /** Offer "Create deck “…”" when the search matches no deck name. */
  create?: boolean
  /** Show each deck's due count. */
  showDue?: boolean
  /** Deck ids that can't be chosen (e.g. the deck being deleted). */
  exclude?: string[]
  placeholder?: string
  /** Start with the list open (when the picker is shown in response to a click). */
  autoOpen?: boolean
  /** Also list effectively archived decks (marked "archived"); they are hidden by default. */
  includeArchived?: boolean
}
type Single = Common & {
  mode: 'single'
  value: string | null
  onChange: (id: string | null) => void
  /** Offer a "Top level" row first; choosing it calls onChange(null), and a null value is labelled "Top level". */
  topLevel?: boolean
}
type Multi = Common & { mode: 'multi'; value: string[]; onChange: (ids: string[]) => void; allLabel?: string }

/**
 * Loads decks and their stats, reloading whenever cards or decks change (including deck states).
 * Effectively archived decks are left out unless `includeArchived`.
 */
export function useDecks(opts: { includeArchived?: boolean } = {}) {
  const includeArchived = !!opts.includeArchived
  const [decks, setDecks] = useState<Deck[] | null>(null)
  const [stats, setStats] = useState<Record<string, { cards: number; due: number }>>({})
  const [n, setN] = useState(0)
  useEffect(() => on(EVENTS.cardsChanged, () => setN((x) => x + 1)), [])
  useEffect(() => {
    let live = true
    Promise.all([call('decks:list', { includeArchived }), call('decks:stats')]).then(([d, s]) => {
      if (!live) return
      setDecks(d)
      setStats(s)
    })
    return () => {
      live = false
    }
  }, [n, includeArchived])
  return { decks, stats, reload: () => setN((x) => x + 1) }
}

const TOP_LEVEL = 'Top level'

/** Whether `el` is rendered and visible: not display:none or visibility:hidden itself or through an ancestor. */
function isShown(el: HTMLElement): boolean {
  if (typeof el.checkVisibility === 'function') return el.checkVisibility({ visibilityProperty: true })
  // jsdom has no checkVisibility (and no layout, so no client rects either): walk the computed styles.
  for (let n: HTMLElement | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n)
    if (cs.display === 'none' || (n === el && (cs.visibility === 'hidden' || cs.visibility === 'collapse'))) return false
  }
  return true
}

/**
 * Where Tab goes from the picker `el`: the first visible focusable control after it, within the open modal dialog
 * if there is one. Past a dialog's last control it wraps to the dialog's first, as the dialog itself does; on the
 * page with nothing after it, undefined.
 */
function controlAfter(el: HTMLElement): HTMLElement | undefined {
  const dialog = el.closest<HTMLElement>('[role="dialog"]')
  const all = focusableIn(dialog ?? document.body).filter((c) => !el.contains(c) && isShown(c))
  const after = all.find((c) => !!(el.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING))
  return after ?? (dialog ? all[0] : undefined)
}

/**
 * Searchable deck dropdown, in single- or multi-select mode, optionally creating top-level decks inline.
 * Browsing shows the deck tree indented; searching matches names (or full paths, when the text has "/") and labels rows by path.
 *
 * Keyboard (listbox pattern): ↓ / ↑ on the button open the list. In the list ↑ / ↓ move the highlight; once the
 * search box is empty or the highlight has been moved with a key, Home / End go to the ends, Space toggles the
 * highlighted deck (multi) and Ctrl/⌘+A selects the shown decks (multi). Enter chooses, Esc closes. Closing by Esc,
 * choosing (single) or creating puts focus back on the button. Tab goes from the search box through the footer's
 * buttons (multi), then closes the list and moves to the next control after the picker; Shift+Tab walks back and from
 * the search box closes it onto the button. Focus leaving the picker any other way closes it.
 */
export function DeckPicker(props: Single | Multi) {
  const { decks, stats } = useDecks({ includeArchived: props.includeArchived })
  const [open, setOpen] = useState(!!props.autoOpen)
  const [q, setQ] = useState('')
  const [hi, setHi] = useState(0)
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  // True once the highlight was moved with a key since the search text last changed: Space, Home and End then act
  // on the list rather than the search box.
  const [inList, setInList] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // Whether this is the list auto-opened on mount (see the focus effect below).
  const firstOpen = useRef(!!props.autoOpen)

  const selected = props.mode === 'multi' ? props.value : props.value ? [props.value] : []
  const byId = useMemo(() => new Map((decks ?? []).map((d) => [d.id, d])), [decks])
  const tree = useMemo(() => deckTree(decks ?? []), [decks])
  const paths = useMemo(() => new Map(tree.map((r) => [r.deck.id, r.path])), [tree])

  // Drop selections whose deck no longer exists.
  useEffect(() => {
    if (!decks) return
    if (props.mode === 'multi') {
      const kept = props.value.filter((id) => byId.has(id))
      if (kept.length !== props.value.length) props.onChange(kept)
    } else if (props.value && !byId.has(props.value)) props.onChange(null)
  }, [decks]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    if (firstOpen.current) {
      // Auto-opened with its panel: let the panel's own focus handling (a parent effect in the same flush, e.g.
      // useInlinePanel) see what opened it first, then take focus.
      firstOpen.current = false
      queueMicrotask(() => {
        if (search.current && !search.current.contains(document.activeElement)) search.current.focus()
      })
    } else search.current?.focus()
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  const term = normaliseDeckQuery(q)
  const shown = deckOptions(tree, q, new Set(props.exclude ?? []))
  const canCreate = !!props.create && canCreateTopLevel(tree, q)
  // Optional "Top level" row, before the decks; it is filtered by the search like a deck name.
  const top = props.mode === 'single' && !!props.topLevel && TOP_LEVEL.toLowerCase().includes(term) ? 1 : 0
  const rows = top + shown.length + (canCreate ? 1 : 0)

  useEffect(() => {
    setHi(0)
    setInList(false)
  }, [q, open])

  /** Close the list; focus inside the picker (the search box, about to unmount) goes to the button. */
  const closeList = () => {
    setOpen(false)
    if (root.current?.contains(document.activeElement)) button.current?.focus()
  }

  const choose = (id: string) => {
    if (props.mode === 'multi') {
      props.onChange(props.value.includes(id) ? props.value.filter((x) => x !== id) : [...props.value, id])
    } else {
      props.onChange(id)
      closeList()
      setQ('')
    }
  }
  const createDeck = async () => {
    setCreating(true)
    setCreateError(null)
    try {
      const d = await call('decks:create', q.trim(), null)
      setQ('')
      if (props.mode === 'multi') props.onChange([...props.value, d.id])
      else {
        props.onChange(d.id)
        closeList()
      }
    } catch (e) {
      setCreateError((e as Error).message)
    } finally {
      setCreating(false)
    }
  }
  const chooseTopLevel = () => {
    if (props.mode !== 'single') return
    props.onChange(null)
    closeList()
    setQ('')
  }
  const activate = (i: number) =>
    i < top ? chooseTopLevel() : i < top + shown.length ? choose(shown[i - top].deck.id) : canCreate && createDeck()

  const selectShown = () => {
    if (props.mode === 'multi') props.onChange([...new Set([...props.value, ...shown.map((o) => o.deck.id)])])
  }

  const onKey = (e: React.KeyboardEvent) => {
    // Keys that confirm an IME composition belong to the search box, not the list.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return
    // The picker owns Enter / Esc while open: keep them from reaching screen shortcuts.
    if (e.key === 'Enter' || e.key === 'Escape') e.stopPropagation()
    // On the footer's buttons only Esc and Tab are the list's; other keys work the button.
    if (e.target !== search.current && e.key !== 'Escape' && e.key !== 'Tab') return
    // Space, Home, End and Ctrl+A edit the search text until the user moves into the list.
    const listKeys = inList || q === ''
    const move = (to: (h: number) => number) => {
      e.preventDefault()
      setInList(true)
      setHi((h) => Math.max(0, Math.min(rows - 1, to(h))))
    }
    if (e.key === 'ArrowDown') move((h) => h + 1)
    else if (e.key === 'ArrowUp') move((h) => h - 1)
    else if (e.key === 'Home' && listKeys) move(() => 0)
    else if (e.key === 'End' && listKeys) move(() => rows - 1)
    else if (e.key === ' ' && listKeys && props.mode === 'multi') {
      e.preventDefault()
      if (hi >= top && hi < top + shown.length) choose(shown[hi - top].deck.id)
    } else if (e.key.toLowerCase() === 'a' && (e.ctrlKey || e.metaKey) && !e.altKey && listKeys && props.mode === 'multi') {
      e.preventDefault()
      selectShown()
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (rows) activate(hi)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closeList()
    } else if (e.key === 'Tab') {
      // Never a trap: Tab walks the search box and the footer's buttons, then leaves the list for the next control
      // after the picker; Shift+Tab from the search box goes back to the button. Handled here (and kept from an
      // enclosing dialog's own Tab wrapping) so focus is never left on an unmounting element.
      e.preventDefault()
      e.stopPropagation()
      const inPop = focusableIn(e.currentTarget as HTMLElement)
      const i = inPop.indexOf(document.activeElement as HTMLElement)
      const step = i < 0 ? undefined : inPop[i + (e.shiftKey ? -1 : 1)]
      if (step) return step.focus()
      const to = e.shiftKey || !root.current ? button.current : (controlAfter(root.current) ?? button.current)
      setOpen(false)
      to?.focus()
    }
  }

  const onButtonKey = (e: React.KeyboardEvent) => {
    if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    setOpen(true)
  }

  /** Focus moving to a control outside the picker closes the list (null: the window or an unmounting element). */
  const onBlur = (e: React.FocusEvent) => {
    const to = e.relatedTarget as Node | null
    if (open && to && !root.current?.contains(to)) setOpen(false)
  }

  const empty = decks && decks.length === 0
  const label =
    props.mode === 'multi'
      ? selected.length === 0
        ? props.allLabel ?? 'All decks'
        : null
      : props.value
        ? shortPath(paths.get(props.value) ?? '…')
        : props.topLevel
          ? TOP_LEVEL
          : props.placeholder ?? (empty && props.create ? 'Type a name to create a deck' : 'Choose a deck')

  return (
    <div className="picker" ref={root} onBlur={onBlur}>
      <button
        ref={button}
        type="button"
        className={`picker-button ${open ? 'open' : ''}`}
        onClick={() => setOpen(!open)}
        onKeyDown={onButtonKey}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        {label !== null ? (
          <span className={props.mode === 'single' && !props.value && !props.topLevel ? 'muted' : ''} title={props.mode === 'single' && props.value ? paths.get(props.value) : undefined}>
            {label}
            {props.mode === 'single' && props.value && byId.get(props.value) && pickerMark(byId.get(props.value)!) === 'archived' && (
              <span className="badge state">Archived</span>
            )}
          </span>
        ) : (
          <span className="chips">
            {selected.map((id) => (
              <span key={id} className={`chip ${byId.get(id) && pickerMark(byId.get(id)!) ? `deck-${pickerMark(byId.get(id)!)}` : ''}`} title={paths.get(id)}>
                {shortPath(paths.get(id) ?? '…')}
                {byId.get(id) && pickerMark(byId.get(id)!) === 'archived' && <span className="badge state">Archived</span>}
                <span
                  role="button"
                  aria-label={`Remove ${paths.get(id) ?? 'deck'}`}
                  className="chip-x"
                  onClick={(e) => {
                    e.stopPropagation()
                    choose(id)
                  }}
                >
                  ×
                </span>
              </span>
            ))}
          </span>
        )}
        <span className="caret">▾</span>
      </button>

      {open && (
        <div className="picker-pop" role="listbox" onKeyDown={onKey}>
          <input
            ref={search}
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setCreateError(null)
            }}
            placeholder={props.create ? 'Search or create a deck…' : 'Search decks…'}
          />
          <div className="picker-list">
            {top > 0 && (
              <div
                role="option"
                aria-selected={props.mode === 'single' && props.value === null}
                className={`picker-row top-level ${hi === 0 ? 'hi' : ''} ${props.mode === 'single' && props.value === null ? 'on' : ''}`}
                onMouseEnter={() => setHi(0)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={chooseTopLevel}
              >
                <span className="grow">{TOP_LEVEL}</span>
              </div>
            )}
            {shown.map(({ deck: d, indent, label: text, path }, j) => {
              const i = top + j
              const mark = pickerMark(d)
              return (
                <div
                  key={d.id}
                  role="option"
                  aria-selected={selected.includes(d.id)}
                  aria-label={path}
                  aria-level={indent + 1}
                  title={path}
                  className={`picker-row ${i === hi ? 'hi' : ''} ${selected.includes(d.id) ? 'on' : ''} ${mark ? `deck-${mark}` : ''}`}
                  style={indent ? { paddingLeft: `calc(8px + ${indent} * var(--tree-indent))` } : undefined}
                  onMouseEnter={() => setHi(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(d.id)}
                >
                  {props.mode === 'multi' && <input type="checkbox" readOnly checked={selected.includes(d.id)} tabIndex={-1} />}
                  <span className="grow">{text}</span>
                  {mark && <span className="badge state">{sentenceCase(mark)}</span>}
                  {props.showDue && stats[d.id]?.due ? <span className="badge info">{stats[d.id].due} due</span> : null}
                </div>
              )
            })}
            {canCreate && (
              <div
                role="option"
                aria-selected={false}
                className={`picker-row create ${hi === top + shown.length ? 'hi' : ''}`}
                onMouseEnter={() => setHi(top + shown.length)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => createDeck()}
              >
                {creating ? 'Creating…' : `+ Create deck “${q.trim()}”`}
              </div>
            )}
            {!rows && <div className="picker-row muted">{empty ? 'No decks yet' : 'No matching decks'}</div>}
          </div>
          {createError && <div className="small" style={{ color: 'var(--bad)', padding: '4px 8px' }}>{createError}</div>}
          {props.mode === 'multi' && (
            <div className="picker-foot">
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  props.onChange([])
                  // Clear disables itself: keep focus in the list.
                  search.current?.focus()
                }}
                disabled={!selected.length}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn small"
                disabled={!shown.length}
                title={`Select every deck shown (${MAC ? '⌘' : 'Ctrl+'}A in the list)`}
                onClick={selectShown}
              >
                Select shown
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
