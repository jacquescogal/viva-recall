import { MCQ_AUTHORING_MAX_OPTIONS, MCQ_MIN_OPTIONS } from '@shared/mcq'
import {
  DAILY_LIMIT_MAX,
  MAX_INTERVAL_MAX,
  MAX_INTERVAL_MIN,
  RETENTION_MAX,
  RETENTION_MIN,
  type AgentConfig,
  type AgentName,
  type AppConfig,
  type DailyLimits,
  type FsrsSettings,
  type MarkerConfig
} from '@shared/types'
import { DEFAULT_LEECH, LEECH_THRESHOLD_MAX, LEECH_THRESHOLD_MIN, type LeechSettings } from '@shared/leech'
import type { Repo } from './db/repo'
import { DEFAULT_LIMITS } from './domain/limits'
import { DEFAULT_FSRS_SETTINGS } from './domain/scheduler'

/** Encrypts/decrypts secrets. In the app this is Electron safeStorage; tests use a fake. */
export interface Cipher {
  isAvailable(): boolean
  encrypt(plain: string): Buffer
  decrypt(cipher: Buffer): string
}

export const SECRET_NAMES = {
  marker: 'marker_api_key',
  generator: 'agent_generator_api_key',
  appeal: 'agent_appeal_api_key'
} as const
export type SecretTarget = keyof typeof SECRET_NAMES

export const DEFAULT_CONFIG: AppConfig = {
  marker: { kind: 'jev', jevModel: 'jev-1.14.0', layaUrl: 'http://localhost:8000', layaModel: 'english' },
  agents: {
    generator: { provider: 'openai_compat', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: '' },
    appeal: { provider: 'openai_compat', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/', model: '' }
  },
  shareAgentConfig: true,
  generationConcurrency: 2,
  mcqDefaultOptions: 2,
  setupComplete: false,
  limits: { ...DEFAULT_LIMITS },
  backups: { keepDays: 7 },
  fsrs: { ...DEFAULT_FSRS_SETTINGS },
  leech: { ...DEFAULT_LEECH }
}

/** Default daily limits kept within 0–DAILY_LIMIT_MAX (rounded); missing or unreadable values fall back to the defaults. */
export function clampLimits(v: unknown): DailyLimits {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof DailyLimits, unknown>>
  const one = (x: unknown, d: number) =>
    typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.min(DAILY_LIMIT_MAX, Math.round(x))) : d
  return {
    newPerDay: one(o.newPerDay, DEFAULT_CONFIG.limits.newPerDay),
    reviewsPerDay: one(o.reviewsPerDay, DEFAULT_CONFIG.limits.reviewsPerDay)
  }
}

/**
 * Scheduling settings kept within range: retention 0.70–0.97, maximum interval a whole number of days 1–36500, fuzz a
 * boolean. Missing or unreadable values fall back to the defaults.
 */
export function clampFsrs(v: unknown): FsrsSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof FsrsSettings, unknown>>
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
  return {
    desiredRetention: num(o.desiredRetention)
      ? Math.max(RETENTION_MIN, Math.min(RETENTION_MAX, o.desiredRetention))
      : DEFAULT_FSRS_SETTINGS.desiredRetention,
    maximumInterval: num(o.maximumInterval)
      ? Math.max(MAX_INTERVAL_MIN, Math.min(MAX_INTERVAL_MAX, Math.round(o.maximumInterval)))
      : DEFAULT_FSRS_SETTINGS.maximumInterval,
    enableFuzz: typeof o.enableFuzz === 'boolean' ? o.enableFuzz : DEFAULT_FSRS_SETTINGS.enableFuzz
  }
}

/** Leech settings kept within range: threshold a whole number 2–99, auto-suspend a boolean; otherwise the defaults. */
export function clampLeech(v: unknown): LeechSettings {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof LeechSettings, unknown>>
  return {
    threshold:
      typeof o.threshold === 'number' && Number.isFinite(o.threshold)
        ? Math.max(LEECH_THRESHOLD_MIN, Math.min(LEECH_THRESHOLD_MAX, Math.round(o.threshold)))
        : DEFAULT_LEECH.threshold,
    autoSuspend: typeof o.autoSuspend === 'boolean' ? o.autoSuspend : DEFAULT_LEECH.autoSuspend
  }
}

export const BACKUP_KEEP_DAYS_MIN = 1
export const BACKUP_KEEP_DAYS_MAX = 60

/** The default-rows setting kept within 2–4; missing or unreadable values fall back to the default. */
export function clampMcqDefault(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_CONFIG.mcqDefaultOptions
  return Math.max(MCQ_MIN_OPTIONS, Math.min(MCQ_AUTHORING_MAX_OPTIONS, Math.round(v)))
}

/** Days of automatic backups to keep, within 1–60; missing or unreadable values fall back to the default. */
export function clampKeepDays(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return DEFAULT_CONFIG.backups!.keepDays
  return Math.max(BACKUP_KEEP_DAYS_MIN, Math.min(BACKUP_KEEP_DAYS_MAX, Math.round(v)))
}

export function maskKey(key: string | undefined): string | undefined {
  if (!key) return undefined
  if (key.length <= 8) return '••••'
  return `${key.slice(0, 3)}…${key.slice(-4)}`
}

/** Holds configuration and keys. Keys never leave this class except to the clients that need them. */
export class ConfigStore {
  constructor(
    private repo: Repo,
    private cipher: Cipher
  ) {}

  get(): AppConfig {
    const stored = this.repo.getSetting<AppConfig>('config')
    return {
      ...DEFAULT_CONFIG,
      ...stored,
      marker: { ...DEFAULT_CONFIG.marker, ...stored?.marker },
      agents: { ...DEFAULT_CONFIG.agents, ...stored?.agents },
      mcqDefaultOptions: clampMcqDefault(stored?.mcqDefaultOptions),
      limits: clampLimits(stored?.limits),
      backups: { keepDays: clampKeepDays(stored?.backups?.keepDays) },
      fsrs: clampFsrs(stored?.fsrs),
      leech: clampLeech(stored?.leech)
    }
  }

  /** Renderer view: keys replaced by masked values. */
  getMasked(): AppConfig {
    const c = this.get()
    const agentKey = (a: AgentName) => maskKey(this.getKey(this.secretFor(a)))
    return {
      ...c,
      marker: { ...c.marker, apiKeyMasked: maskKey(this.getKey('marker')) },
      agents: {
        generator: { ...c.agents.generator, apiKeyMasked: agentKey('generator') },
        appeal: { ...c.agents.appeal, apiKeyMasked: agentKey('appeal') }
      }
    }
  }

  save(next: AppConfig): void {
    const strip = <T extends { apiKeyMasked?: string }>(o: T) => {
      const { apiKeyMasked: _, ...rest } = o
      return rest
    }
    const agents = next.shareAgentConfig
      ? { generator: strip(next.agents.generator), appeal: strip(next.agents.generator) }
      : { generator: strip(next.agents.generator), appeal: strip(next.agents.appeal) }
    const backups = next.backups ?? this.get().backups
    // Older payloads may omit the daily limits; keep the stored ones then.
    const limits = (next.limits as DailyLimits | undefined) ?? this.get().limits
    // Likewise the scheduling settings.
    const fsrs = next.fsrs ?? this.get().fsrs
    // And the leech settings.
    const leech = next.leech ?? this.get().leech
    this.repo.setSetting('config', { ...next, marker: strip(next.marker as MarkerConfig), agents, backups, limits, fsrs, leech })
  }

  /** When agents share config, the appeal agent uses the generator's key. */
  secretFor(agent: AgentName): SecretTarget {
    return agent === 'appeal' && this.get().shareAgentConfig ? 'generator' : agent
  }

  setKey(target: SecretTarget, key: string): void {
    if (!key) {
      this.repo.deleteSecret(SECRET_NAMES[target])
      return
    }
    if (!this.cipher.isAvailable()) throw new Error('OS key storage is not available; cannot store API keys securely')
    this.repo.setSecret(SECRET_NAMES[target], this.cipher.encrypt(key))
  }

  getKey(target: SecretTarget): string | undefined {
    const buf = this.repo.getSecret(SECRET_NAMES[target])
    return buf ? this.cipher.decrypt(buf) : undefined
  }

  agent(agent: AgentName): { cfg: AgentConfig; key: string } {
    const c = this.get()
    const cfg = c.shareAgentConfig ? c.agents.generator : c.agents[agent]
    return { cfg, key: this.getKey(this.secretFor(agent)) ?? '' }
  }
}
