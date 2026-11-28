import { describe, expect, it } from 'vitest'
import { mediaRef } from '@shared/richText'
import { CHANNELS } from '@shared/ipc'
import type { ChatMessage } from '@shared/types'
import { VARIANT_EDITED_REASON } from '../db/repo'
import { Scheduler } from '../domain/scheduler'
import { STUB_VARIANT_PREFIXES, StubLlm } from '../e2e/stubs'
import type { ChatOptions, LlmClient } from '../llm/llm'
import { GENERATOR_SYSTEM } from '../prompts/generator'
import { VARIANT_RECHECK_SYSTEM, VARIANTS_PROMPT_VERSION, VARIANTS_SYSTEM } from '../prompts/variants'
import { KeywordMarker } from '../testing/fakeMarker'
import { memoryRepo, sampleCheckSet } from '../testing/helpers'
import { CardService } from './cards'
import { GenerationQueue } from './generation'
import { MarkingService } from './marking'
import {
  validateVariants,
  validateVariantText,
  VARIANT_CHANGED_REASON,
  VARIANT_ERROR_PREFIX,
  VARIANT_NOT_STALE,
  SHORT_ANSWER_MAX,
  VARIANT_RECHECK_UNREADABLE,
  variantMaxChars,
  sameWording,
  VARIANTS_BUSY,
  VARIANTS_FREE_ONLY,
  VARIANTS_FULL,
  VariantService
} from './variants'

const Q = 'Why do rate hikes slow inflation?'
const A = 'Borrowing costs more so people buy less.'
const V1 = 'How does raising interest rates bring inflation down?'
const V2 = 'What is the mechanism by which higher central bank rates cool rising prices?'

/** A generator that replies with `outputs` in turn and records every call. */
function scripted(outputs: string[]) {
  const calls: { messages: ChatMessage[]; opts: ChatOptions }[] = []
  const llm: LlmClient = {
    async chat(messages, opts) {
      calls.push({ messages: messages.map((m) => ({ ...m })), opts })
      const next = outputs.shift()
      if (next === undefined) throw new Error('no scripted reply')
      return next
    }
  }
  return { llm, calls, variantCalls: () => calls.filter((c) => c.opts.system === VARIANTS_SYSTEM).length }
}

const reply = (...variants: string[]) => JSON.stringify({ variants })

/** A generator whose replies wait until `release`. */
function held(text: string) {
  let release = () => {}
  const gate = new Promise<void>((r) => (release = r))
  let calls = 0
  const llm: LlmClient = {
    async chat() {
      calls++
      await gate
      return text
    }
  }
  return { llm, release, calls: () => calls }
}

function setup(outputs: string[] = [], concurrency = 2) {
  const repo = memoryRepo()
  const deck = repo.createDeck('econ')
  const gen = scripted(outputs)
  const marking = new MarkingService(repo, () => new KeywordMarker({ kp1: ['cost more'], kp2: ['buy less'], mc1: ['spend more'] }), async () => undefined)
  const scheduler = new Scheduler(repo)
  const changes: (string | null)[] = []
  const variants = new VariantService(repo, () => gen.llm, (id) => changes.push(id))
  const queue = new GenerationQueue({
    repo,
    scheduler,
    marking,
    llm: () => gen.llm,
    concurrency: () => concurrency,
    onChange: () => {},
    variants
  })
  const cards = new CardService(repo, queue, marking, scheduler)
  return { repo, deck, gen, variants, queue, cards, changes }
}

async function until(cond: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (cond()) return
    await new Promise((r) => setTimeout(r, 5))
  }
  throw new Error('condition never held')
}

describe('writing-time reworded questions', () => {
  it('the card’s generation job makes two valid ones with one extra generator call and switches use_variants on', async () => {
    const { repo, deck, gen, cards } = setup([JSON.stringify(sampleCheckSet()), reply(V1, V2)])
    const card = cards.create(deck.id, Q, A, [], { variants: true })
    repo.setUseVariants(card.id, false)
    await until(() => repo.listVariants(card.id).length === 2)
    expect(repo.getCard(card.id)!.status).toBe('ready')
    expect(gen.calls.map((c) => c.opts.system)).toEqual([GENERATOR_SYSTEM, VARIANTS_SYSTEM])
    const vs = repo.listVariants(card.id)
    expect(vs.map((v) => v.text)).toEqual([V1, V2])
    expect(vs.every((v) => !v.stale && v.prompt_version === VARIANTS_PROMPT_VERSION && v.source_question === Q && v.source_answer === A)).toBe(true)
    expect(repo.getCard(card.id)!.use_variants).toBe(true)
    expect(repo.getCard(card.id)!.variant_error).toBeNull()
  })

  it('without the request the job makes only its checks', async () => {
    const { repo, deck, gen, cards } = setup([JSON.stringify(sampleCheckSet()), reply(V1, V2)])
    const card = cards.create(deck.id, Q, A)
    await until(() => repo.getCard(card.id)!.status === 'ready')
    await new Promise((r) => setTimeout(r, 20))
    expect(gen.calls).toHaveLength(1)
    expect(repo.listVariants(card.id)).toEqual([])
  })

  it('a failure never fails the card: it is recorded on the card instead', async () => {
    const { repo, deck, cards } = setup([JSON.stringify(sampleCheckSet()), reply(Q, V2), reply(Q, V2)])
    const card = cards.create(deck.id, Q, A, [], { variants: true })
    await until(() => repo.getCard(card.id)!.variant_error !== null)
    const after = repo.getCard(card.id)!
    expect(after.status).toBe('ready')
    expect(after.status_reason).toBeNull()
    expect(after.variant_error).toMatch(new RegExp(`^${VARIANT_ERROR_PREFIX}: .*is the same as the original question`))
    expect(repo.listVariants(card.id)).toEqual([])
  })

  it('a provider error is recorded too, and the next successful generate clears it', async () => {
    const { repo, deck, cards } = setup([JSON.stringify(sampleCheckSet())])
    const card = cards.create(deck.id, Q, A, [], { variants: true })
    await until(() => repo.getCard(card.id)!.variant_error !== null)
    expect(repo.getCard(card.id)!.status).toBe('ready')
    const ok = new VariantService(repo, () => scripted([reply(V1, V2)]).llm)
    await ok.generate(card.id)
    expect(repo.getCard(card.id)!.variant_error).toBeNull()
  })

  it('the request is stored with the job, so it survives a restart', () => {
    const { repo, deck, queue } = setup()
    queue.stop()
    const card = repo.createCard(deck.id, Q, A)
    queue.enqueue(card.id, { variants: true })
    const other = repo.createCard(deck.id, 'Q2?', 'A2.')
    queue.enqueue(other.id)
    repo.resetInterruptedJobs()
    expect(repo.nextQueuedJobs(10).map((j) => [j.card_id, j.variants])).toEqual([
      [card.id, true],
      [other.id, false]
    ])
  })
})

describe('generate on demand', () => {
  it('fills the one free slot, then refuses with a readable message and no call', async () => {
    const { repo, deck, gen, variants } = setup([reply(V2)])
    const card = repo.createCard(deck.id, Q, A)
    repo.insertVariant({ card_id: card.id, text: V1, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: A })
    const after = await variants.generate(card.id, 2)
    expect(after.map((v) => v.text)).toEqual([V1, V2])
    expect(gen.calls[0].messages[0].content).toContain('Write 1 reworded question.')
    expect(gen.calls[0].messages[0].content).toContain(`<existing_rewordings>\n- ${V1}\n</existing_rewordings>`)
    await expect(variants.generate(card.id)).rejects.toThrow(VARIANTS_FULL)
    expect(gen.calls).toHaveLength(1)
    expect(repo.listVariants(card.id)).toHaveLength(2)
  })

  it('refuses multiple-choice cards without a call', async () => {
    const { repo, deck, gen, variants } = setup([reply(V1)])
    const card = repo.createMcqCard(deck.id, 'Which planet is largest?', { options: ['Jupiter', 'Mars'], correct: 0 })
    await expect(variants.generate(card.id)).rejects.toThrow(VARIANTS_FREE_ONLY)
    await expect(Promise.resolve().then(() => variants.setUseVariants(card.id, false))).rejects.toThrow(VARIANTS_FREE_ONLY)
    expect(gen.calls).toHaveLength(0)
  })

  it('replaces the oldest stale ones and switches use_variants on', async () => {
    const { repo, deck, variants } = setup([reply(V1, V2)])
    const card = repo.createCard(deck.id, Q, A)
    const base = { card_id: card.id, prompt_version: VARIANTS_PROMPT_VERSION, source_question: 'Old?', source_answer: 'Old.', stale_reason: VARIANT_EDITED_REASON }
    repo.insertVariant({ ...base, text: 'Old one?' })
    repo.insertVariant({ ...base, text: 'Old two?' })
    repo.setUseVariants(card.id, false)
    const after = await variants.generate(card.id)
    expect(after.map((v) => [v.text, v.stale])).toEqual([
      [V1, false],
      [V2, false]
    ])
    expect(repo.getCard(card.id)!.use_variants).toBe(true)
  })

  it('saves them stale when the card changed during the call', async () => {
    const { repo, deck } = setup()
    const card = repo.createCard(deck.id, Q, A)
    const llm: LlmClient = {
      async chat() {
        repo.updateCardText(card.id, Q, 'Loans get dearer.')
        return reply(V1, V2)
      }
    }
    const after = await new VariantService(repo, () => llm).generate(card.id)
    expect(after.every((v) => v.stale && v.stale_reason === VARIANT_CHANGED_REASON)).toBe(true)
  })
})

describe('validation', () => {
  const ctx = { question: Q, answer: A, others: [V1] }

  it('rejects the original (ignoring case and spacing), repeats, answer text, bad length and foreign images', () => {
    expect(validateVariantText('  why DO rate   hikes slow inflation? ', ctx)).toEqual(['is the same as the original question'])
    expect(validateVariantText(V1.toUpperCase(), ctx)).toEqual(['is the same as another reworded question'])
    expect(validateVariantText('Explain, given that borrowing costs more so people buy less, the effect of rate hikes.', ctx)).toEqual(['contains the answer'])
    expect(validateVariantText('ok', ctx)).toEqual(['is too short (under 3 characters)'])
    expect(validateVariantText('x'.repeat(variantMaxChars(Q) + 1), ctx)).toEqual([`is longer than ${variantMaxChars(Q)} characters`])
    expect(validateVariantText(`Which effect? ${mediaRef('a'.repeat(64))}`, ctx)).toEqual(["uses an image the question doesn't have"])
    expect(validateVariantText(V2, ctx)).toEqual([])
  })

  it('matches the answer as whole words, and not when the question already contains it', () => {
    const c = { question: 'Which planet is closest to the Sun?', answer: 'Mercury', others: [] }
    expect(validateVariantText('Name the planet nearest the Sun, Mercury?', c)).toEqual(['contains the answer'])
    expect(validateVariantText('Name the planet nearest the Sun?', c)).toEqual([])
    const given = { question: 'Is Paris or Lyon the capital of France?', answer: 'Paris', others: [] }
    expect(validateVariantText('Which is the French capital: Lyon or Paris?', given)).toEqual([])
  })

  it('needs exactly the number asked for, each different from the others', () => {
    expect(validateVariants({ variants: [V1] }, { ...ctx, others: [], count: 2 })).toEqual({ ok: false, errors: ['"variants" must have exactly 2, got 1'] })
    expect(validateVariants({ variants: [V2, V2] }, { ...ctx, others: [], count: 2 })).toEqual({
      ok: false,
      errors: ['reworded question 2 is the same as another reworded question']
    })
    expect(validateVariants({ nope: 1 }, { ...ctx, count: 1 }).ok).toBe(false)
    expect(validateVariants({ variants: [V2] }, { ...ctx, count: 1 })).toEqual({ ok: true, value: [V2] })
  })

  it('restores image descriptions to the question’s images', () => {
    const img = mediaRef('b'.repeat(64), 'heart')
    const q = `Name chamber A ${img}`
    expect(validateVariants({ variants: ['Which chamber is labelled A? [Image: heart]'] }, { question: q, answer: 'Left atrium', others: [], count: 1 })).toEqual({
      ok: true,
      value: [`Which chamber is labelled A? ${img}`]
    })
  })

  it('a reply equal to the original is rejected and repaired once', async () => {
    const { repo, deck, gen, variants } = setup([reply(Q.toUpperCase(), V2), reply(V1, V2)])
    const card = repo.createCard(deck.id, Q, A)
    const after = await variants.generate(card.id)
    expect(after.map((v) => v.text)).toEqual([V1, V2])
    expect(gen.calls).toHaveLength(2)
    expect(gen.calls[1].messages[2].content).toContain('- reworded question 1 is the same as the original question')
  })

  it('a reply containing the answer twice saves nothing and says why', async () => {
    const leak = 'Given that borrowing costs more so people buy less, why do hikes slow inflation?'
    const { repo, deck, gen, variants } = setup([reply(V1, leak), reply(leak, V2)])
    const card = repo.createCard(deck.id, Q, A)
    await expect(variants.generate(card.id)).rejects.toThrow(/invalid twice: reworded question 1 contains the answer/)
    expect(gen.calls).toHaveLength(2)
    expect(repo.listVariants(card.id)).toEqual([])
  })

  it('a reply with the wrong count is repaired', async () => {
    const { repo, deck, gen, variants } = setup([reply(V1), reply(V1, V2)])
    const card = repo.createCard(deck.id, Q, A)
    expect((await variants.generate(card.id)).map((v) => v.text)).toEqual([V1, V2])
    expect(gen.variantCalls()).toBe(2)
  })
})

describe('staleness', () => {
  it('editing the answer marks variants stale and keeps them, with no model call', async () => {
    const { repo, deck, gen, cards, queue } = setup()
    queue.stop()
    const card = repo.createCard(deck.id, Q, A)
    for (const text of [V1, V2]) repo.insertVariant({ card_id: card.id, text, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: A })
    cards.editText(card.id, Q, 'Loans get dearer, so spending falls.', true)
    const vs = repo.listVariants(card.id)
    expect(vs.map((v) => [v.text, v.stale, v.stale_reason])).toEqual([
      [V1, true, VARIANT_EDITED_REASON],
      [V2, true, VARIANT_EDITED_REASON]
    ])
    expect(gen.calls).toHaveLength(0)
  })

  it('saving the same text leaves them fresh; a question edit (appeal clarification) marks them stale', () => {
    const { repo, deck, cards } = setup()
    const card = repo.createCard(deck.id, Q, A)
    repo.insertVariant({ card_id: card.id, text: V1, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: A })
    repo.updateCardText(card.id, Q, A)
    expect(repo.listVariants(card.id)[0].stale).toBe(false)
    cards.clarifyQuestion(card.id, 'Why do interest rate rises slow inflation?')
    expect(repo.listVariants(card.id)[0].stale).toBe(true)
  })

  it('deleting the card deletes its variants', () => {
    const { repo, deck } = setup()
    const card = repo.createCard(deck.id, Q, A)
    repo.insertVariant({ card_id: card.id, text: V1, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: A })
    repo.deleteCard(card.id)
    expect(repo.db.prepare('SELECT COUNT(*) FROM card_variants').pluck().get()).toBe(0)
  })
})

describe('recheck', () => {
  const NEW_A = 'Loans get dearer, so spending falls.'
  function staleCard(outputs: string[], text = V1) {
    const s = setup(outputs)
    const card = s.repo.createCard(s.deck.id, Q, A)
    const v = s.repo.insertVariant({ card_id: card.id, text, prompt_version: 'variants-old', source_question: Q, source_answer: A })
    s.repo.updateCardText(card.id, Q, NEW_A)
    return { ...s, card, v }
  }

  it('clears stale when the generator says it still matches, recording the current text', async () => {
    const { repo, gen, variants, v } = staleCard([JSON.stringify({ same_answer: true, reason: '' })])
    const r = await variants.recheck(v.id)
    expect(r.status).toBe('fresh')
    const after = repo.getVariant(v.id)!
    expect([after.stale, after.stale_reason, after.source_answer, after.prompt_version]).toEqual([false, null, NEW_A, VARIANTS_PROMPT_VERSION])
    expect(gen.calls).toHaveLength(1)
    expect(gen.calls[0].opts.system).toBe(VARIANT_RECHECK_SYSTEM)
    expect(gen.calls[0].messages[0].content).toContain(`<answer_key>\n${NEW_A}\n</answer_key>`)
    expect(gen.calls[0].messages[0].content).toContain(`<reworded_question>\n${V1}\n</reworded_question>`)
  })

  it('stays stale with the generator’s reason when it no longer matches', async () => {
    const { repo, variants, v } = staleCard([JSON.stringify({ same_answer: false, reason: 'It asks about prices, the answer is about spending.' })])
    expect(await variants.recheck(v.id)).toMatchObject({ status: 'stale', reason: 'It asks about prices, the answer is about spending.' })
    expect(repo.getVariant(v.id)!).toMatchObject({ stale: true, stale_reason: 'It asks about prices, the answer is about spending.' })
  })

  it('fails the deterministic checks without a call', async () => {
    const { repo, gen, variants, v } = staleCard([], 'Why, if loans get dearer, so spending falls, do hikes slow inflation?')
    const r = await variants.recheck(v.id)
    expect(r).toMatchObject({ status: 'stale', reason: 'This reworded question contains the answer.' })
    expect(repo.getVariant(v.id)!.stale_reason).toBe('This reworded question contains the answer.')
    expect(gen.calls).toHaveLength(0)
  })

  it('an unreadable reply leaves it stale; a fresh one is refused without a call', async () => {
    const { repo, gen, variants, v, card } = staleCard(['not json'])
    await expect(variants.recheck(v.id)).rejects.toThrow(VARIANT_RECHECK_UNREADABLE)
    expect(repo.getVariant(v.id)!.stale).toBe(true)
    const fresh = repo.insertVariant({ card_id: card.id, text: V2, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: NEW_A })
    await expect(variants.recheck(fresh.id)).rejects.toThrow(VARIANT_NOT_STALE)
    expect(gen.calls).toHaveLength(1)
  })
})

describe('delete and the per-card setting', () => {
  it('deletes one variant and toggles use_variants', () => {
    const { repo, deck, variants, changes } = setup()
    const card = repo.createCard(deck.id, Q, A)
    expect(card.use_variants).toBe(true)
    const a = repo.insertVariant({ card_id: card.id, text: V1, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: A })
    repo.insertVariant({ card_id: card.id, text: V2, prompt_version: VARIANTS_PROMPT_VERSION, source_question: Q, source_answer: A })
    variants.delete(a.id)
    expect(variants.list(card.id).map((v) => v.text)).toEqual([V2])
    expect(variants.setUseVariants(card.id, false).use_variants).toBe(false)
    expect(variants.list(card.id)).toHaveLength(1)
    expect(variants.setUseVariants(card.id, true).use_variants).toBe(true)
    expect(changes).toEqual([card.id, card.id, card.id])
  })
})

describe('IPC and e2e stub', () => {
  it('cards:create takes an optional options object; older calls still parse', () => {
    const s = CHANNELS['cards:create']
    expect(s.safeParse(['d', 'Q', 'A']).success).toBe(true)
    expect(s.safeParse(['d', 'Q', 'A', ['t']]).success).toBe(true)
    expect(s.safeParse(['d', 'Q', 'A', [], { variants: true }]).success).toBe(true)
    expect(s.safeParse(['d', 'Q', 'A', [], { variants: 'yes' }]).success).toBe(false)
    expect(CHANNELS['variants:generate'].safeParse(['c', 3]).success).toBe(false)
    expect(CHANNELS['variants:generate'].safeParse(['c']).success).toBe(true)
    expect(CHANNELS['variants:setUse'].safeParse(['c', false]).success).toBe(true)
  })

  it('the stub answers the variant and recheck prompts with valid replies', async () => {
    const { repo, deck } = setup()
    const stub = new StubLlm()
    const variants = new VariantService(repo, () => stub)
    const card = repo.createCard(deck.id, Q, A)
    const made = await variants.generate(card.id)
    expect(made.map((v) => v.text)).toEqual(STUB_VARIANT_PREFIXES.map((p) => `${p} ${Q}`))
    repo.updateCardText(card.id, Q, 'Loans get dearer.')
    expect((await variants.recheck(made[0].id)).status).toBe('fresh')
    await expect(stub.chat([{ role: 'user', content: 'x' }], { system: GENERATOR_SYSTEM })).rejects.toThrow(/disabled in e2e runs/)
  })
})

describe('self-marked cards with reworded questions', () => {
  it('makes them with exactly one generator call and never generates checks', async () => {
    const { repo, deck, gen, cards } = setup([reply(V1, V2)])
    const card = cards.create(deck.id, Q, A, [], { manual: true, variants: true })
    expect(card).toMatchObject({ status: 'ready', manual_marking: true })
    await until(() => repo.listVariants(card.id).length === 2)
    expect(gen.calls.map((c) => c.opts.system)).toEqual([VARIANTS_SYSTEM])
    expect(repo.activeCheckSet(card.id)).toBeUndefined()
    expect(repo.db.prepare('SELECT COUNT(*) FROM generation_jobs').pluck().get()).toBe(0)
    expect(repo.getCard(card.id)!).toMatchObject({ status: 'ready', manual_marking: true, use_variants: true, variant_error: null })
  })

  it('an invalid first reply gets one repair: two calls at most, and a failure leaves the card ready', async () => {
    const repaired = setup([reply(Q, V2), reply(V1, V2)])
    const a = repaired.cards.create(repaired.deck.id, Q, A, [], { manual: true, variants: true })
    await until(() => repaired.repo.listVariants(a.id).length === 2)
    expect(repaired.gen.calls.map((c) => c.opts.system)).toEqual([VARIANTS_SYSTEM, VARIANTS_SYSTEM])

    const failing = setup([reply(Q, V2), reply(Q, V2), reply(V1, V2)])
    const b = failing.cards.create(failing.deck.id, Q, A, [], { manual: true, variants: true })
    await until(() => failing.repo.getCard(b.id)!.variant_error !== null)
    expect(failing.gen.calls).toHaveLength(2)
    expect(failing.repo.getCard(b.id)!.status).toBe('ready')
  })

  it('a self-marked card without the request makes no call', async () => {
    const { deck, gen, cards } = setup([reply(V1, V2)])
    cards.create(deck.id, Q, A, [], { manual: true })
    await new Promise((r) => setTimeout(r, 20))
    expect(gen.calls).toHaveLength(0)
  })
})

describe('in-flight guard', () => {
  it('refuses a second request for the same card before any model call', async () => {
    const { repo, deck } = setup()
    const card = repo.createCard(deck.id, Q, A)
    const other = repo.createCard(deck.id, 'Which planet is closest to the Sun?', 'Mercury')
    const h = held(reply(V1, V2))
    const variants = new VariantService(repo, () => h.llm)
    const first = variants.generate(card.id)
    expect(variants.inProgress(card.id)).toBe(true)
    expect(variants.inProgress(other.id)).toBe(false)
    await expect(variants.generate(card.id)).rejects.toThrow(VARIANTS_BUSY)
    expect(h.calls()).toBe(1)
    h.release()
    expect(await first).toHaveLength(2)
    expect(variants.inProgress(card.id)).toBe(false)
  })

  it('the guard is released when the call fails', async () => {
    const { repo, deck } = setup()
    const card = repo.createCard(deck.id, Q, A)
    const variants = new VariantService(repo, () => scripted(['x', 'y', reply(V1, V2)]).llm)
    await expect(variants.generate(card.id)).rejects.toThrow(/invalid twice/)
    expect(variants.inProgress(card.id)).toBe(false)
  })

  it('covers the writing-time job, both while it is queued and while it writes them', async () => {
    const { deck, queue, cards, variants } = setup()
    queue.stop()
    const card = cards.create(deck.id, Q, A, [], { variants: true })
    expect(variants.inProgress(card.id)).toBe(true)
    await expect(variants.generate(card.id)).rejects.toThrow(VARIANTS_BUSY)

    // The job's own call is running: a click on the card page is refused and the job's outcome is unaffected.
    const h = held(reply(V1, V2))
    const s2 = setup()
    const busy = new VariantService(s2.repo, () => h.llm)
    const c2 = s2.repo.createCard(s2.deck.id, Q, A)
    const job = busy.afterChecks(c2.id)
    await expect(busy.generate(c2.id)).rejects.toThrow(VARIANTS_BUSY)
    expect(busy.inProgress(c2.id)).toBe(true)
    h.release()
    await job
    expect(s2.repo.listVariants(c2.id)).toHaveLength(2)
    expect(s2.repo.getCard(c2.id)!.variant_error).toBeNull()
    expect(h.calls()).toBe(1)
  })

  it('a writing-time attempt that finds one already running records no error', async () => {
    const { repo, deck } = setup()
    const card = repo.createCard(deck.id, Q, A)
    const h = held(reply(V1, V2))
    const variants = new VariantService(repo, () => h.llm)
    const click = variants.generate(card.id)
    await variants.afterChecks(card.id)
    expect(repo.getCard(card.id)!.variant_error).toBeNull()
    h.release()
    await click
    expect(h.calls()).toBe(1)
  })
})

describe('near-duplicates', () => {
  const ctx = { question: 'Why do rate hikes slow inflation', answer: A, others: [] }

  it('rejects punctuation-only and hyphenation-only changes', () => {
    expect(validateVariantText('Why do rate hikes slow inflation?', ctx)).toEqual(['is the same as the original question'])
    expect(validateVariantText('Why do rate-hikes slow inflation', ctx)).toEqual(['is the same as the original question'])
    expect(validateVariantText('Why, do rate hikes... slow "inflation"!', ctx)).toEqual(['is the same as the original question'])
  })

  it('rejects adding or removing one filler word, not a real word', () => {
    expect(sameWording('Why do rate hikes slow inflation', 'Why do rate hikes really slow inflation?')).toBe(true)
    expect(sameWording('Why do the rate hikes slow inflation', 'Why do rate hikes slow inflation')).toBe(true)
    expect(sameWording('Why do rate hikes slow inflation', 'Why do rate hikes slow inflation, then?')).toBe(true)
    expect(sameWording('Why do rate hikes slow inflation', 'Why do rate hikes slow wage inflation')).toBe(false)
    expect(sameWording('Why do rate hikes slow inflation', 'Why do rate hikes really really slow inflation')).toBe(false)
    expect(validateVariantText('How do rate hikes slow inflation?', ctx)).toEqual([])
  })

  it('compares with the other reworded questions the same way', () => {
    expect(validateVariantText('How do rate-hikes bring inflation down', { ...ctx, others: ['How do rate hikes bring inflation down?'] })).toEqual([
      'is the same as another reworded question'
    ])
  })
})

describe('recheck in-flight guard', () => {
  const OK = JSON.stringify({ same_answer: true, reason: '' })
  function staleOne() {
    const s = setup()
    const card = s.repo.createCard(s.deck.id, Q, A)
    const v = s.repo.insertVariant({ card_id: card.id, text: V1, prompt_version: 'variants-old', source_question: Q, source_answer: A })
    s.repo.updateCardText(card.id, Q, 'Loans get dearer, so spending falls.')
    return { ...s, card, v }
  }

  it('a double recheck makes one call; the second is refused', async () => {
    const { repo, card, v } = staleOne()
    const h = held(OK)
    const variants = new VariantService(repo, () => h.llm)
    const first = variants.recheck(v.id)
    expect(variants.inProgress(card.id)).toBe(true)
    await expect(variants.recheck(v.id)).rejects.toThrow(VARIANTS_BUSY)
    h.release()
    expect((await first).status).toBe('fresh')
    expect(h.calls()).toBe(1)
    expect(variants.inProgress(card.id)).toBe(false)
  })

  it('a generate during a recheck is refused, so the rechecked variant is not deleted under it', async () => {
    const { repo, card, v } = staleOne()
    const h = held(OK)
    const variants = new VariantService(repo, () => h.llm)
    const first = variants.recheck(v.id)
    await expect(variants.generate(card.id)).rejects.toThrow(VARIANTS_BUSY)
    h.release()
    expect((await first).status).toBe('fresh')
    expect(repo.getVariant(v.id)!.stale).toBe(false)
    expect(h.calls()).toBe(1)
  })

  it('a recheck during a generate is refused', async () => {
    const { repo, card, v } = staleOne()
    const h = held(reply(V2))
    const variants = new VariantService(repo, () => h.llm)
    const gen = variants.generate(card.id, 1)
    await expect(variants.recheck(v.id)).rejects.toThrow(VARIANTS_BUSY)
    h.release()
    await gen
    expect(h.calls()).toBe(1)
  })

  it('the guard is released when the recheck call fails', async () => {
    const { repo, card, v } = staleOne()
    const variants = new VariantService(repo, () => ({
      async chat() {
        throw new Error('provider down')
      }
    }))
    await expect(variants.recheck(v.id)).rejects.toThrow('provider down')
    expect(variants.inProgress(card.id)).toBe(false)
    expect(repo.getVariant(v.id)!.stale).toBe(true)
  })
})

describe('very short answers', () => {
  it('a one-word answer of two characters or fewer is not looked for', () => {
    expect(SHORT_ANSWER_MAX).toBe(2)
    for (const answer of ['No', 'A', '4']) {
      expect(validateVariantText('Is there a way to say no to a 4 year deal, A or B?', { question: 'Can a deal be refused?', answer, others: [] }), answer).toEqual([])
    }
    expect(validateVariantText('Is the answer yes here?', { question: 'Can it be done?', answer: 'Yes', others: [] })).toEqual(['contains the answer'])
    expect(validateVariantText('Did it end in 1945, do you think?', { question: 'When did it end?', answer: 'In 1945', others: [] })).toEqual(['contains the answer'])
  })
})

describe('self-marked variant calls respect generationConcurrency', () => {
  it('runs at most `concurrency` at once and the rest wait, counting as in progress', async () => {
    const repo = memoryRepo()
    const deck = repo.createDeck('econ')
    let running = 0
    let peak = 0
    let calls = 0
    const gates: (() => void)[] = []
    const llm: LlmClient = {
      async chat() {
        calls++
        running++
        peak = Math.max(peak, running)
        await new Promise<void>((r) => gates.push(r))
        running--
        return reply(V1, V2)
      }
    }
    const marking = new MarkingService(repo, () => new KeywordMarker({}), async () => undefined)
    const scheduler = new Scheduler(repo)
    const variants = new VariantService(repo, () => llm)
    const queue = new GenerationQueue({ repo, scheduler, marking, llm: () => llm, concurrency: () => 2, onChange: () => {}, variants })
    const cards = new CardService(repo, queue, marking, scheduler)
    const made = Array.from({ length: 5 }, (_, i) => cards.create(deck.id, `${Q} (${i})`, A, [], { manual: true, variants: true }))
    expect(calls).toBe(2)
    expect(made.every((c) => variants.inProgress(c.id))).toBe(true)
    await expect(variants.generate(made[4].id)).rejects.toThrow(VARIANTS_BUSY)
    while (made.some((c) => repo.listVariants(c.id).length < 2)) {
      await until(() => gates.length > 0)
      gates.shift()!()
      await new Promise((r) => setTimeout(r, 5))
    }
    expect(peak).toBe(2)
    expect(calls).toBe(5)
    expect(made.some((c) => variants.inProgress(c.id))).toBe(false)
  })
})
