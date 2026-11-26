import { useEffect, useState } from 'react'
import { EVENTS } from '@shared/ipc'
import { call, on } from './api'
import { useBlockHeldEnter } from './components/keyboard'
import { useMirrorSavedTheme } from './components/ThemeControl'
import { ErrorNotice, useAsync } from './components/ui'
import { AppealScreen } from './screens/Appeal'
import { AuthorScreen } from './screens/Author'
import { CalibrationScreen } from './screens/Calibration'
import { CardDetail } from './screens/CardDetail'
import { ExamScreen } from './screens/Exam'
import { EMPTY_FILTERS, LibraryScreen, type LibraryFilters } from './screens/Library'
import { SetupScreen } from './screens/Setup'
import { StudyScreen } from './screens/Study'
import type { SessionRecord } from './studyStats'

export type Route =
  | { name: 'library'; flash?: string }
  | { name: 'author' }
  | { name: 'study' }
  | { name: 'exam' }
  | { name: 'calibration' }
  | { name: 'settings' }
  | { name: 'card'; id: string; tab?: string; back?: Route }
  | { name: 'appeal'; appealId: string; back: Route }

export type Nav = (r: Route) => void

/** Increments whenever the main process reports a card change. */
export function useCardsVersion(): number {
  const [v, setV] = useState(0)
  useEffect(() => on(EVENTS.cardsChanged, () => setV((x) => x + 1)), [])
  return v
}

export function App() {
  const [route, setRoute] = useState<Route>({ name: 'library' })
  useBlockHeldEnter()
  // The theme control only mounts on the Settings page, so the once-per-load send to main lives here.
  useMirrorSavedTheme()
  // Kept here so the Library's filters survive navigating away and back (reset on restart).
  const [libraryFilters, setLibraryFilters] = useState<LibraryFilters>(EMPTY_FILTERS)
  // Decks expanded in the Library's deck navigation panel, kept alongside the filters.
  const [libraryExpanded, setLibraryExpanded] = useState<string[]>([])
  // The last finished study session, so its summary survives opening a missed card.
  const [studySession, setStudySession] = useState<SessionRecord | null>(null)
  const config = useAsync(() => call('config:get'), [])
  const status = useAsync(() => call('marker:status'), [route.name === 'calibration', config.data?.marker.kind])
  const cardsVersion = useCardsVersion()
  const cards = useAsync(() => call('cards:list', undefined), [cardsVersion])
  const attention = cards.data?.filter((c) => c.status === 'needs_attention' && !c.fixing).length ?? 0

  if (config.error) return <ErrorNotice error={config.error} />
  if (!config.data) return null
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
  const items: [Route['name'], string, string?][] = [
    ['library', 'Library', attention ? `${attention} !` : undefined],
    ['author', 'Write cards'],
    ['study', 'Study'],
    ['exam', 'Exam'],
    // Jev uses fixed thresholds, so calibration only exists for Laya.
    ...(config.data.marker.kind === 'laya' ? [['calibration', 'Calibration', calibrated ? undefined : 'needed'] as [Route['name'], string, string?]] : []),
    ['settings', 'Settings']
  ]

  return (
    <div className="shell">
      <nav className="nav">
        <div className="brand">Viva Recall</div>
        {items.map(([name, label, hint]) => (
          <button key={name} className={route.name === name ? 'active' : ''} onClick={() => setRoute({ name } as Route)}>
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
      </nav>
      <main className="main">
        {route.name === 'library' && (
          <LibraryScreen
            nav={setRoute}
            cardsVersion={cardsVersion}
            filters={libraryFilters}
            setFilters={setLibraryFilters}
            expanded={libraryExpanded}
            setExpanded={setLibraryExpanded}
            flash={route.flash}
          />
        )}
        {route.name === 'author' && <AuthorScreen nav={setRoute} cardsVersion={cardsVersion} mcqRows={config.data.mcqDefaultOptions} />}
        {route.name === 'study' && <StudyScreen nav={setRoute} calibrated={calibrated} session={studySession} setSession={setStudySession} />}
        {route.name === 'exam' && <ExamScreen nav={setRoute} calibrated={calibrated} />}
        {route.name === 'calibration' && <CalibrationScreen onAccepted={status.reload} />}
        {route.name === 'settings' && <SetupScreen mode="settings" config={config.data} onDone={() => { config.reload(); status.reload() }} />}
        {route.name === 'card' && <CardDetail id={route.id} initialTab={route.tab} back={route.back} nav={setRoute} cardsVersion={cardsVersion} />}
        {route.name === 'appeal' && <AppealScreen appealId={route.appealId} onClose={() => setRoute(route.back)} />}
      </main>
    </div>
  )
}
