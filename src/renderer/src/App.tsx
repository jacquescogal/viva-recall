import { useCallback, useEffect, useRef, useState } from 'react'
import { EVENTS } from '@shared/ipc'
import { DEFAULT_LEECH } from '@shared/leech'
import { call, on } from './api'
import { isTypingTarget, Kbd, landOn, MAC, useBlockHeldEnter, useKey } from './components/keyboard'
import { missingImagesText } from './components/BackupsPanel'
import { ShortcutsHelp } from './components/ShortcutsHelp'
import { useMirrorSavedTheme } from './components/ThemeControl'
import { ErrorNotice, fmtDate, useAction, useAsync } from './components/ui'
import { AppealScreen } from './screens/Appeal'
import { AuthorScreen } from './screens/Author'
import { CalibrationScreen } from './screens/Calibration'
import { CardDetail } from './screens/CardDetail'
import { ExamScreen } from './screens/Exam'
import { EMPTY_FILTERS, LibraryScreen, type LibraryFilters } from './screens/Library'
import { SetupScreen } from './screens/Setup'
import { StudyScreen } from './screens/Study'
import { globalKey, sectionKeyLabel } from './keys'
import type { SessionRecord } from './studyStats'

export type Route =
  /** `focusFlash`: the flash takes focus once shown (a deck package import's summary). */
  | { name: 'library'; flash?: string; focusFlash?: boolean; focusCard?: string }
  | { name: 'author' }
  /** `focusMissed`: coming back from a missed card the session summary opened, the index of its link. */
  | { name: 'study'; focusMissed?: number }
  | { name: 'exam' }
  | { name: 'calibration' }
  | { name: 'settings' }
  /**
   * `focusRow`: coming back from an appeal the page opened, the mark or appeal id whose row button gets focus.
   * `repair`: open the repair chat once the card has loaded (Study's leech notice).
   */
  | { name: 'card'; id: string; tab?: string; back?: Route; focusRow?: string; repair?: boolean }
  | { name: 'appeal'; appealId: string; back: Route }

export type Nav = (r: Route) => void

/** Increments whenever the main process reports a card change. */
export function useCardsVersion(): number {
  const [v, setV] = useState(0)
  useEffect(() => on(EVENTS.cardsChanged, () => setV((x) => x + 1)), [])
  return v
}

/**
 * After a route change, move focus into the new screen: leave it where the screen put it (its default control,
 * e.g. Start session or the Question field), else its main heading. A screen still loading has no heading yet:
 * the main area takes focus, and the heading takes it over when it appears, unless focus has moved on by then.
 * The heading or main area is only a landing spot (see `landOn`): `nothingFocused()` treats it as nothing in
 * particular, and it stops being focusable once focus leaves it. Returns a cleanup that stops waiting for the heading.
 */
export function focusScreen(main: HTMLElement): () => void {
  const at = document.activeElement
  if (at && at !== document.body && at !== main && main.contains(at)) return () => undefined
  const h1 = main.querySelector<HTMLElement>('h1')
  if (h1) {
    landOn(h1)
    return () => undefined
  }
  landOn(main)
  const watch = new MutationObserver(() => {
    if (document.activeElement !== main) return watch.disconnect()
    const heading = main.querySelector<HTMLElement>('h1')
    if (heading) {
      watch.disconnect()
      landOn(heading)
    }
  })
  watch.observe(main, { childList: true, subtree: true })
  return () => watch.disconnect()
}

type SidebarItem = [Route['name'], string, string?]

/** App-level announcements kept in the live region (older ones were read long ago). */
const ANNOUNCEMENTS_KEPT = 5

export function App() {
  const [route, setRoute] = useState<Route>({ name: 'library' })
  useBlockHeldEnter()
  // The theme control only mounts on the Settings page, so the once-per-load send to main lives here.
  useMirrorSavedTheme()
  // Kept here so the Library's filters survive navigating away and back (reset on restart).
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
  // Decks expanded in the Library's deck navigation panel, kept alongside the filters.
  const [libraryExpanded, setLibraryExpanded] = useState<string[]>([])
  // An import summary that finished while another screen showed: the Library's flash on its next visit. The import
  // never navigates (that would discard a draft or an exam); an app-level status announces it instead.
  const routeRef = useRef(route)
  routeRef.current = route
  const [pendingFlash, setPendingFlash] = useState<string | null>(null)
  // App-level announcements, each its own entry in the live region: a repeated text is a new entry, so it is
  // announced again, and a later announcement (the restore notice) never replaces one not yet read.
  const [announcements, setAnnouncements] = useState<{ id: number; text: string }[]>([])
  const announceId = useRef(0)
  const announce = useCallback((text: string) => {
    const id = ++announceId.current
    setAnnouncements((a) => [...a, { id, text }].slice(-ANNOUNCEMENTS_KEPT))
  }, [])
  const onImportDone = useCallback(
    (flash: string, { focus }: { focus: boolean }) => {
      if (routeRef.current.name === 'library') return setRoute({ name: 'library', flash, focusFlash: focus })
      setPendingFlash(flash)
      announce(`${focus ? 'Deck package import' : 'Import'} finished. ${flash}`)
    },
    [announce]
  )
  // The last finished study session, so its summary survives opening a missed card.
  const [studySession, setStudySession] = useState<SessionRecord | null>(null)
  const config = useAsync(() => call('config:get'), [])
  const status = useAsync(() => call('marker:status'), [route.name === 'calibration', config.data?.marker.kind])
  const cardsVersion = useCardsVersion()
  const cards = useAsync(() => call('cards:list', undefined), [cardsVersion])
  const attention = cards.data?.filter((c) => c.status === 'needs_attention' && !c.fixing).length ?? 0
  const [helpOpen, setHelpOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  // The sidebar as last rendered, so the shortcuts below number sections exactly as it shows them.
  const itemsRef = useRef<SidebarItem[]>([])

  // Section shortcuts (⌘/Ctrl+1…N, in sidebar order) and '?' for the shortcuts help. Not while typing; useKey
  // already skips them while a dialog is open. A section key is the same as clicking its sidebar button.
  useKey(!!config.data?.setupComplete, (e) => {
    if (isTypingTarget(document.activeElement)) return
    const k = globalKey(e, { mac: MAC })
    if (k === 'help') {
      e.preventDefault()
      setHelpOpen(true)
    } else if (k) {
      const item = itemsRef.current[k.section - 1]
      if (!item) return
      e.preventDefault()
      setRoute({ name: item[0] } as Route)
    }
  })

  // Focus follows navigation: after every route change (not on the first render), once the new screen has
  // set any default focus of its own (child effects and autoFocus run before this one).
  const shownRoute = useRef(route)
  // Stops waiting for a late heading; kept outside the effect's cleanup, which StrictMode runs between its two passes.
  const stopFocusWatch = useRef<() => void>(() => undefined)
  // While the setup wizard shows there is no main area: its Finish changes the route first, and the screen it opens
  // gets focus once the app shell renders (setupComplete turns true).
  const setupComplete = !!config.data?.setupComplete
  useEffect(() => {
    if (shownRoute.current === route || !mainRef.current) return
    shownRoute.current = route
    stopFocusWatch.current()
    stopFocusWatch.current = focusScreen(mainRef.current)
  }, [route, setupComplete])
  useEffect(() => () => stopFocusWatch.current(), [])
  // After a restore that couldn't find some images, the Library (the screen the app opens on) says so too, as
  // Settings › Backups does. Read whenever the Library shows, so a dismissal in Settings is picked up. It is announced
  // and never moves focus or changes the screen.
  const onLibrary = route.name === 'library'
  const restoreInfo = useAsync(() => (onLibrary && setupComplete ? call('backup:list') : Promise.resolve(null)), [onLibrary, setupComplete])
  const [restoreDismissed, setRestoreDismissed] = useState(false)
  const restoreNotice = restoreDismissed || restoreInfo.loading ? null : (restoreInfo.data?.restoreNotice ?? null)
  // Each notice is announced once, not again on every Library visit.
  const restoreAnnounced = useRef('')
  useEffect(() => {
    if (!restoreNotice) return
    const key = `${restoreNotice.at} ${restoreNotice.missingImages}`
    if (restoreAnnounced.current === key) return
    restoreAnnounced.current = key
    announce(`${missingImagesText(restoreNotice.missingImages)}. Cards that use them show a missing-image placeholder.`)
  }, [restoreNotice, announce])
  // Dismiss removes its own button, so focus goes to the Library's heading (only ever on this key press or click).
  const dismissRestore = useAction(async () => {
    await call('backup:dismissRestoreNotice')
    setRestoreDismissed(true)
    const heading = mainRef.current?.querySelector<HTMLElement>('h1')
    if (heading) landOn(heading)
  })
  // A failed Dismiss's error is for that visit: entering the Library again starts without it.
  const { setError: setDismissError } = dismissRestore
  useEffect(() => {
    if (onLibrary) setDismissError(undefined)
  }, [onLibrary, setDismissError])
  // The next Library visit shows a pending import summary as its flash (unless it brings its own flash). Runs after
  // the focus effect, and marks the route as shown, so the screen's focus isn't moved a second time.
  useEffect(() => {
    if (route.name !== 'library' || !pendingFlash || route.flash) return
    const next: Route = { ...route, flash: pendingFlash }
    shownRoute.current = next
    setPendingFlash(null)
    setRoute(next)
  }, [route, pendingFlash])

  if (config.error) return <ErrorNotice error={config.error} />
  if (!config.data) return null
  // The saved leech threshold, for the Library's leech badge and filter and the card page's leech notice.
  const leechThreshold = config.data.leech?.threshold ?? DEFAULT_LEECH.threshold
  if (!config.data.setupComplete) {
    return (
      <div className="main" style={{ margin: '0 auto' }}>
        <SetupScreen
          mode="wizard"
          config={config.data}
          onDone={(saved) => {
            config.reload()
            status.reload()
            // Only Laya needs calibrating; Jev is ready to mark as soon as it's configured.
            setRoute(saved.marker.kind === 'laya' ? { name: 'calibration' } : { name: 'library' })
          }}
        />
      </div>
    )
  }

  const calibrated = !!status.data?.profile
  const items: SidebarItem[] = [
    ['library', 'Library', attention ? `${attention} !` : undefined],
    ['author', 'Write cards'],
    ['study', 'Study'],
    ['exam', 'Exam'],
    // Jev uses fixed thresholds, so calibration only exists for Laya.
    ...(config.data.marker.kind === 'laya' ? [['calibration', 'Calibration', calibrated ? undefined : 'needed'] as SidebarItem] : []),
    ['settings', 'Settings']
  ]
  itemsRef.current = items

  return (
    <div className="shell">
      <nav className="nav">
        <div className="brand">Viva Recall</div>
        {items.map(([name, label, hint], k) => (
          <button
            key={name}
            className={route.name === name ? 'active' : ''}
            aria-current={route.name === name ? 'page' : undefined}
            title={`${label} (${sectionKeyLabel(k + 1, MAC)})`}
            onClick={() => setRoute({ name } as Route)}
          >
            {label}
            {hint && <span className={`badge ${name === 'library' ? 'bad' : 'warn'}`}>{hint}</span>}
          </button>
        ))}
        {/* Nothing marker-related shows normally; only a failed status check is worth the space. */}
        {status.data?.error && (
          <p className="small" style={{ padding: '14px 10px 0', margin: 0, color: 'var(--bad)' }}>
            Marker unreachable
          </p>
        )}
        <div className="nav-foot">
          <button className="nav-help" onClick={() => setHelpOpen(true)}>
            Shortcuts<Kbd>?</Kbd>
          </button>
        </div>
      </nav>
      <main className="main" ref={mainRef}>
        {route.name === 'library' && (
          <LibraryScreen
            nav={setRoute}
            cardsVersion={cardsVersion}
            filters={libraryFilters}
            setFilters={setLibraryFilters}
            expanded={libraryExpanded}
            setExpanded={setLibraryExpanded}
            flash={route.flash}
            focusFlash={route.focusFlash}
            onImportDone={onImportDone}
            focusCard={route.focusCard}
            defaultLimits={config.data.limits}
            leechThreshold={leechThreshold}
            notice={
              <>
                {restoreNotice && (
                  <div className="notice warn backups-restore-notice app-restore-notice">
                    <p id="app-restore-notice">
                      {missingImagesText(restoreNotice.missingImages)} (restored {fmtDate(restoreNotice.at)}). Cards that use them show a missing-image
                      placeholder.
                    </p>
                    <button
                      className="btn"
                      aria-describedby="app-restore-notice"
                      aria-disabled={dismissRestore.busy || undefined}
                      onClick={() => void (dismissRestore.busy || dismissRestore.run())}
                    >
                      Dismiss
                    </button>
                  </div>
                )}
                {dismissRestore.error != null && <ErrorNotice error={dismissRestore.error} />}
              </>
            }
          />
        )}
        {route.name === 'author' && <AuthorScreen nav={setRoute} cardsVersion={cardsVersion} mcqRows={config.data.mcqDefaultOptions} />}
        {route.name === 'study' && (
          <StudyScreen nav={setRoute} calibrated={calibrated} session={studySession} setSession={setStudySession} focusMissed={route.focusMissed} />
        )}
        {route.name === 'exam' && <ExamScreen nav={setRoute} calibrated={calibrated} />}
        {route.name === 'calibration' && <CalibrationScreen onAccepted={status.reload} />}
        {route.name === 'settings' && (
          <SetupScreen
            mode="settings"
            config={config.data}
            onDone={(saved) => {
              // Settings saves each change: the marker's status is asked for again only when the marker changed.
              const markerChanged = JSON.stringify(saved.marker) !== JSON.stringify(config.data?.marker)
              config.reload()
              if (markerChanged) status.reload()
            }}
          />
        )}
        {route.name === 'card' && (
          <CardDetail
            id={route.id}
            initialTab={route.tab}
            back={route.back}
            focusRow={route.focusRow}
            openRepair={route.repair}
            nav={setRoute}
            cardsVersion={cardsVersion}
            leechThreshold={leechThreshold}
          />
        )}
        {route.name === 'appeal' && <AppealScreen appealId={route.appealId} onClose={() => setRoute(route.back)} />}
      </main>
      <div className="visually-hidden" aria-live="polite" aria-atomic="false" aria-relevant="additions" data-testid="app-announcement">
        {announcements.map((a) => (
          <p key={a.id}>{a.text}</p>
        ))}
      </div>
      {helpOpen && <ShortcutsHelp sections={items.map(([, label]) => label)} onClose={() => setHelpOpen(false)} />}
    </div>
  )
}
