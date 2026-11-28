import { dirname, join } from 'node:path'
import type { ConnectionTestResult, MarkerProfile } from '@shared/types'
import { ConfigStore, type Cipher } from './config'
import { openDatabase } from './db/connection'
import { Repo } from './db/repo'
import { leechHook, pinnedLeech } from './domain/leech'
import { cardParams, Scheduler } from './domain/scheduler'
import { makeLlmClient, type LlmClient } from './llm/llm'
import { JevMarker } from './marker/jev'
import { LayaMarker } from './marker/laya'
import type { Marker } from './marker/marker'
import { AppealService } from './services/appeals'
import { BackupService } from './services/backup'
import { CalibrationService } from './services/calibration'
import { CardService } from './services/cards'
import { ExamService } from './services/exam'
import { GenerationQueue } from './services/generation'
import { MediaService } from './services/media'
import { MarkingService } from './services/marking'
import { PackageImportService } from './services/packageImport'
import { PlannerService } from './services/planner'
import { RepairService } from './services/repair'
import { StudyService } from './services/study'
import { StudyStatsService } from './services/studyStats'
import { TagService } from './services/tags'
import { VariantService } from './services/variants'
import { TemplateSeeder } from './templates/seed'

/** Wires every main-process service together. */
export class AppContext {
  readonly repo: Repo
  readonly config: ConfigStore
  readonly scheduler: Scheduler
  readonly marking: MarkingService
  readonly queue: GenerationQueue
  readonly cards: CardService
  readonly study: StudyService
  readonly studyStats: StudyStatsService
  /** Exam dates and the advice for them (exam-planner spec). */
  readonly planner: PlannerService
  readonly exams: ExamService
  readonly appeals: AppealService
  readonly calibration: CalibrationService
  readonly repair: RepairService
  readonly templates: TemplateSeeder
  readonly backups: BackupService
  readonly tags: TagService
  /** Reworded questions of free-text cards (question-variants spec). */
  readonly variants: VariantService
  /** Card images under `mediaDir` (card-media spec). */
  readonly media: MediaService
  /** Deck package (.apkg) import sessions (deck-package-import spec). */
  readonly packageImport: PackageImportService
  private markerCache?: { key: string; marker: Marker }
  /** e2e only (src/main/e2e): local stand-ins for the marker and the agents. */
  private stubs?: { marker: Marker; llm: LlmClient }

  constructor(opts: {
    dbFile: string
    /** The backups folder; defaults to `backups` next to the database file. */
    backupsDir?: string
    /** The card image folder; defaults to `media` next to the database file. */
    mediaDir?: string
    fixturesFile: string
    /** The bundled Solar System deck template (resources/templates/solar-system.json). */
    solarSystemTemplateFile: string
    cipher: Cipher
    onCardChanged: (id: string | null) => void
    /** Set only by the e2e switch; normal runs leave it undefined. */
    stubs?: { marker: Marker; llm: LlmClient }
    /** Restarts the app after a backup is restored (production: app.relaunch + app.exit). Without it, restore is refused. */
    relaunch?: () => void
  }) {
    this.stubs = opts.stubs
    const backupsDir = opts.backupsDir ?? join(dirname(opts.dbFile), 'backups')
    const mediaDir = opts.mediaDir ?? join(dirname(opts.dbFile), 'media')
    let preMigrationError: unknown
    this.repo = new Repo(openDatabase(opts.dbFile, { backupsDir, onBackupError: (e) => (preMigrationError = e) }))
    this.config = new ConfigStore(this.repo, opts.cipher)
    this.backups = new BackupService({
      dir: backupsDir,
      db: this.repo.db,
      dbFile: opts.dbFile,
      mediaDir,
      relaunch: opts.relaunch,
      keepDays: () => this.config.get().backups!.keepDays
    })
    if (preMigrationError) this.backups.recordFailure('Could not back up before migrating', preMigrationError)
    // Read once per rating (see `pinnedLeech`); a leech suspension made or lifted announces the card change.
    const leech = pinnedLeech(() => this.config.get().leech!)
    this.scheduler = new Scheduler(this.repo, cardParams(this.repo, () => this.config.get().fsrs!), leechHook(this.repo, leech, opts.onCardChanged))
    this.marking = new MarkingService(this.repo, () => this.marker(), () => this.activeProfile())
    this.variants = new VariantService(this.repo, () => this.llm('generator'), opts.onCardChanged)
    this.queue = new GenerationQueue({
      repo: this.repo,
      scheduler: this.scheduler,
      marking: this.marking,
      llm: () => this.llm('generator'),
      concurrency: () => this.config.get().generationConcurrency,
      onChange: opts.onCardChanged,
      variants: this.variants
    })
    this.cards = new CardService(this.repo, this.queue, this.marking, this.scheduler, opts.onCardChanged)
    const limits = () => this.config.get().limits
    this.study = new StudyService(this.repo, this.marking, this.scheduler, undefined, undefined, limits, leech)
    this.studyStats = new StudyStatsService(this.repo, undefined, limits, () => this.config.get().fsrs!)
    this.planner = new PlannerService(this.repo, undefined, limits, () => this.config.get().fsrs!)
    this.exams = new ExamService(this.repo, () => this.marker(), () => this.activeProfile())
    this.appeals = new AppealService(this.repo, () => this.llm('appeal'), this.marking, this.cards, this.scheduler, leech)
    this.calibration = new CalibrationService(this.repo, opts.fixturesFile)
    this.repair = new RepairService(this.repo, () => this.llm('appeal'), this.cards, this.queue, this.marking, opts.onCardChanged)
    this.tags = new TagService(this.repo, opts.onCardChanged)
    this.templates = new TemplateSeeder(this.repo, this.scheduler, opts.solarSystemTemplateFile)
    this.media = new MediaService(this.repo, mediaDir)
    this.packageImport = new PackageImportService({ repo: this.repo, cards: this.cards, media: this.media, fsrs: () => this.config.get().fsrs! })
  }

  start(): void {
    // Prunes and (synchronously) copies the images the backups list into their store first, so the sweep below never
    // removes one a backup still needs; then today's daily backup (if none yet, queued after the sweep) and hourly
    // re-checks. Failures are logged, never thrown.
    void this.backups.startDaily()
    // Images no card or exam result uses and not added in the last 24 hours. Never throws.
    this.media.sweep()
    // Every launch, not just setup, so existing users get the starter deck too. Never blocks startup.
    try {
      this.templates.seedSolarSystem()
    } catch (e) {
      console.error('Could not seed the Solar System deck:', (e as Error).message)
    }
    // Before the queue resumes interrupted jobs, so a fix that expired while the app was closed isn't restarted.
    this.repair.startFixWatch()
    if (this.config.get().setupComplete) this.queue.start()
  }

  marker(): Marker {
    if (this.stubs) return this.stubs.marker
    const m = this.config.get().marker
    const key = m.kind === 'jev' ? (this.config.getKey('marker') ?? '') : ''
    const cacheKey = JSON.stringify([m.kind, m.jevModel, m.layaUrl, m.layaModel, key])
    if (this.markerCache?.key === cacheKey) return this.markerCache.marker
    const marker = m.kind === 'jev' ? new JevMarker(key, m.jevModel) : new LayaMarker(m.layaUrl, m.layaModel)
    this.markerCache = { key: cacheKey, marker }
    return marker
  }

  async activeProfile(): Promise<MarkerProfile | undefined> {
    const marker = this.marker()
    return this.calibration.profileFor(marker.kind, await marker.modelVersion())
  }

  llm(agent: 'generator' | 'appeal'): LlmClient {
    if (this.stubs) return this.stubs.llm
    const { cfg, key } = this.config.agent(agent)
    if (!cfg.model) throw new Error(`No model configured for the ${agent} agent`)
    return makeLlmClient(cfg, key)
  }

  async testConnections(): Promise<ConnectionTestResult[]> {
    const results: ConnectionTestResult[] = []
    try {
      const marker = this.marker()
      const version = await marker.modelVersion()
      const p = await marker.noul(
        { question: 'What colour is the sky on a clear day?', learner_answer: 'Blue.' },
        { t: { instructions: 'Does `learner_answer` name a colour?', criteria: { true: 'A colour is named.', false: 'No colour is named.' } } }
      )
      results.push({ target: 'marker', ok: true, message: `${marker.kind} ${version} answered (p=${p.t.toFixed(2)})` })
    } catch (e) {
      results.push({ target: 'marker', ok: false, message: (e as Error).message })
    }
    const agents: ('generator' | 'appeal')[] = this.config.get().shareAgentConfig ? ['generator'] : ['generator', 'appeal']
    for (const a of agents) {
      try {
        const reply = await this.llm(a).chat([{ role: 'user', content: 'Reply with the single word OK.' }], {
          // No token limit: OpenAI reasoning models reject max_tokens and can spend a small budget entirely on reasoning.
          system: 'You are a connection test.'
        })
        results.push({ target: a, ok: true, message: `replied: ${reply.trim().slice(0, 40)}` })
      } catch (e) {
        results.push({ target: a, ok: false, message: (e as Error).message })
      }
    }
    if (this.config.get().shareAgentConfig) {
      const g = results.find((r) => r.target === 'generator')!
      results.push({ ...g, target: 'appeal', message: `${g.message} (shared settings)` })
    }
    return results
  }
}
