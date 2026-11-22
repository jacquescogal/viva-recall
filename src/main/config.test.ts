import { describe, expect, it } from 'vitest'
import { ConfigStore, DEFAULT_CONFIG, type Cipher } from './config'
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

  it('refuses to store keys when OS encryption is unavailable', () => {
    const store = new ConfigStore(memoryRepo(), { ...fakeCipher, isAvailable: () => false })
    expect(() => store.setKey('marker', 'k')).toThrow(/key storage/)
  })
})
