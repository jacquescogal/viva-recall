import { describe, expect, it } from 'vitest'
import { AppConfigSchema } from '@shared/ipc'
import { ConfigStore, DEFAULT_CONFIG, type Cipher } from './config'
import { DEFAULT_LIMITS } from './domain/limits'
import { memoryRepo } from './testing/helpers'

const fakeCipher: Cipher = {
  isAvailable: () => true,
  encrypt: (s) => Buffer.from([...Buffer.from(s)].map((b) => b ^ 0x5a)),
  decrypt: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString()
}

describe('ConfigStore', () => {
  it('never stores keys in plaintext and masks them for the renderer', () => {
    const repo = memoryRepo()
    const store = new ConfigStore(repo, fakeCipher)
    store.setKey('marker', 'fake-test-key-1234567890abcd')
    const raw = repo.getSecret('marker_api_key')!
    expect(raw.toString()).not.toContain('fake-test-key')
    expect(store.getKey('marker')).toBe('fake-test-key-1234567890abcd')
    const masked = store.getMasked()
    expect(masked.marker.apiKeyMasked).toBe('fak…abcd')
    expect(JSON.stringify(masked)).not.toContain('1234567890')
    expect(JSON.stringify(repo.getSetting('config') ?? {})).not.toContain('fake-test-key')
  })

  it('shared agent config gives the appeal agent the generator settings and key', () => {
    const store = new ConfigStore(memoryRepo(), fakeCipher)
    store.save({ ...DEFAULT_CONFIG, shareAgentConfig: true, agents: { ...DEFAULT_CONFIG.agents, generator: { ...DEFAULT_CONFIG.agents.generator, model: 'gemini-2.5-flash' } } })
    store.setKey('generator', 'gkey')
    expect(store.agent('appeal')).toEqual({ cfg: expect.objectContaining({ model: 'gemini-2.5-flash' }), key: 'gkey' })
  })

  it('defaults the multiple-choice rows setting to 2 and keeps stored values within 2–4', () => {
    const repo = memoryRepo()
    const store = new ConfigStore(repo, fakeCipher)
    expect(store.get().mcqDefaultOptions).toBe(2)
    store.save({ ...DEFAULT_CONFIG, mcqDefaultOptions: 3 })
    expect(store.get().mcqDefaultOptions).toBe(3)
    const { mcqDefaultOptions: _, ...older } = DEFAULT_CONFIG
    repo.setSetting('config', older)
    expect(store.get().mcqDefaultOptions).toBe(2)
    repo.setSetting('config', { ...DEFAULT_CONFIG, mcqDefaultOptions: 9 })
    expect(store.get().mcqDefaultOptions).toBe(4)
  })

  it('takes its default daily limits from the limit engine, so 30/300 is defined once', () => {
    expect(DEFAULT_CONFIG.limits).toEqual(DEFAULT_LIMITS)
    expect(DEFAULT_CONFIG.limits).not.toBe(DEFAULT_LIMITS)
  })

  it('defaults the daily limits to 30 new and 300 reviews and keeps stored values within 0–9999', () => {
    const repo = memoryRepo()
    const store = new ConfigStore(repo, fakeCipher)
    expect(store.get().limits).toEqual({ newPerDay: 30, reviewsPerDay: 300 })
    store.save({ ...DEFAULT_CONFIG, limits: { newPerDay: 0, reviewsPerDay: 9999 } })
    expect(store.get().limits).toEqual({ newPerDay: 0, reviewsPerDay: 9999 })
    const { limits: _, ...older } = DEFAULT_CONFIG
    repo.setSetting('config', older)
    expect(store.get().limits).toEqual({ newPerDay: 30, reviewsPerDay: 300 })
    repo.setSetting('config', { ...DEFAULT_CONFIG, limits: { newPerDay: -4, reviewsPerDay: 12345 } })
    expect(store.get().limits).toEqual({ newPerDay: 0, reviewsPerDay: 9999 })
    repo.setSetting('config', { ...DEFAULT_CONFIG, limits: { newPerDay: 'x' } })
    expect(store.get().limits).toEqual({ newPerDay: 30, reviewsPerDay: 300 })
    // A save that omits the limits keeps the stored ones.
    store.save({ ...DEFAULT_CONFIG, limits: { newPerDay: 12, reviewsPerDay: 120 } })
    store.save(older as typeof DEFAULT_CONFIG)
    expect(store.get().limits).toEqual({ newPerDay: 12, reviewsPerDay: 120 })
  })

  it('defaults the scheduling settings (fuzz on), clamps stored values and keeps them when a save omits them', () => {
    const repo = memoryRepo()
    const store = new ConfigStore(repo, fakeCipher)
    expect(store.get().fsrs).toEqual({ desiredRetention: 0.9, maximumInterval: 36500, enableFuzz: true })
    store.save({ ...DEFAULT_CONFIG, fsrs: { desiredRetention: 0.85, maximumInterval: 30, enableFuzz: false } })
    expect(store.get().fsrs).toEqual({ desiredRetention: 0.85, maximumInterval: 30, enableFuzz: false })
    const { fsrs: _, ...older } = DEFAULT_CONFIG
    expect(AppConfigSchema.safeParse(older).success).toBe(true)
    store.save(older)
    expect(store.get().fsrs).toEqual({ desiredRetention: 0.85, maximumInterval: 30, enableFuzz: false })
    repo.setSetting('config', { ...DEFAULT_CONFIG, fsrs: { desiredRetention: 0.5, maximumInterval: 99999, enableFuzz: 'yes' } })
    expect(store.get().fsrs).toEqual({ desiredRetention: 0.7, maximumInterval: 36500, enableFuzz: true })
    repo.setSetting('config', { ...DEFAULT_CONFIG, fsrs: { desiredRetention: 1, maximumInterval: 0.2 } })
    expect(store.get().fsrs).toEqual({ desiredRetention: 0.97, maximumInterval: 1, enableFuzz: true })
    repo.setSetting('config', older)
    expect(store.get().fsrs).toEqual({ desiredRetention: 0.9, maximumInterval: 36500, enableFuzz: true })
  })

  it('refuses scheduling settings outside their ranges', () => {
    const ok = { desiredRetention: 0.9, maximumInterval: 36500, enableFuzz: true }
    expect(AppConfigSchema.safeParse({ ...DEFAULT_CONFIG, fsrs: ok }).success).toBe(true)
    for (const bad of [{ desiredRetention: 0.69 }, { desiredRetention: 0.98 }, { maximumInterval: 0 }, { maximumInterval: 36501 }, { maximumInterval: 1.5 }, { enableFuzz: 1 }])
      expect(AppConfigSchema.safeParse({ ...DEFAULT_CONFIG, fsrs: { ...ok, ...bad } }).success).toBe(false)
  })

  it('defaults the leech settings, clamps stored ones and keeps them when a save omits them', () => {
    const repo = memoryRepo()
    const store = new ConfigStore(repo, fakeCipher)
    expect(store.get().leech).toEqual({ threshold: 8, autoSuspend: false })
    store.save({ ...DEFAULT_CONFIG, leech: { threshold: 5, autoSuspend: true } })
    const { leech: _, ...older } = DEFAULT_CONFIG
    expect(AppConfigSchema.safeParse(older).success).toBe(true)
    store.save(older)
    expect(store.get().leech).toEqual({ threshold: 5, autoSuspend: true })
    repo.setSetting('config', { ...DEFAULT_CONFIG, leech: { threshold: 1.2, autoSuspend: 'yes' } })
    expect(store.get().leech).toEqual({ threshold: 2, autoSuspend: false })
    repo.setSetting('config', { ...DEFAULT_CONFIG, leech: { threshold: 500 } })
    expect(store.get().leech).toEqual({ threshold: 99, autoSuspend: false })
  })

  it('refuses leech settings outside their ranges', () => {
    const ok = { threshold: 8, autoSuspend: false }
    expect(AppConfigSchema.safeParse({ ...DEFAULT_CONFIG, leech: ok }).success).toBe(true)
    for (const bad of [{ threshold: 1 }, { threshold: 100 }, { threshold: 3.5 }, { autoSuspend: 'no' }])
      expect(AppConfigSchema.safeParse({ ...DEFAULT_CONFIG, leech: { ...ok, ...bad } }).success).toBe(false)
  })

  it('defaults backups.keepDays to 7 and keeps stored values within 1–60', () => {
    const repo = memoryRepo()
    const store = new ConfigStore(repo, fakeCipher)
    expect(store.get().backups).toEqual({ keepDays: 7 })
    store.save({ ...DEFAULT_CONFIG, backups: { keepDays: 14 } })
    expect(store.get().backups?.keepDays).toBe(14)
    const { backups: _, ...older } = DEFAULT_CONFIG
    repo.setSetting('config', older)
    expect(store.get().backups?.keepDays).toBe(7)
    repo.setSetting('config', { ...DEFAULT_CONFIG, backups: { keepDays: 0 } })
    expect(store.get().backups?.keepDays).toBe(1)
    repo.setSetting('config', { ...DEFAULT_CONFIG, backups: { keepDays: 90 } })
    expect(store.get().backups?.keepDays).toBe(60)
  })

  it('keeps the stored backups setting when a save omits it and rejects keepDays outside 1–60', () => {
    const { backups: _, ...older } = DEFAULT_CONFIG
    expect(AppConfigSchema.safeParse(older).success).toBe(true)
    const store = new ConfigStore(memoryRepo(), fakeCipher)
    store.save({ ...DEFAULT_CONFIG, backups: { keepDays: 21 } })
    store.save(older)
    expect(store.get().backups).toEqual({ keepDays: 21 })
    expect(AppConfigSchema.safeParse({ ...DEFAULT_CONFIG, backups: { keepDays: 61 } }).success).toBe(false)
    expect(AppConfigSchema.safeParse({ ...DEFAULT_CONFIG, backups: { keepDays: 0 } }).success).toBe(false)
  })

  it('refuses to store keys when OS encryption is unavailable', () => {
    const store = new ConfigStore(memoryRepo(), { ...fakeCipher, isAvailable: () => false })
    expect(() => store.setKey('marker', 'k')).toThrow(/key storage/)
  })
})
