import { validateCheckSet, type CheckSet } from '@shared/checkSet'
import { FIX_UNFINISHED_REASON, IMAGE_ANSWER_REASON as SHARED_IMAGE_ANSWER_REASON, type ChatMessage } from '@shared/types'
import type { Repo } from '../db/repo'
import type { Scheduler } from '../domain/scheduler'
import { extractJsonObject, type LlmClient } from '../llm/llm'
import { GENERATOR_PROMPT_VERSION, GENERATOR_SYSTEM, generatorUserMessage, repairMessage } from '../prompts/generator'
import { isImageOnly } from '../prompts/modelText'
import type { MarkingService } from './marking'

export class GenerationError extends Error {}

/** The error on a generation job that no longer applies to its card. */
export const SUPERSEDED_REASON = 'Superseded: the card changed while its checks were generated'

/** The status reason of a card made self-marked because its answer is only images: there is nothing to write checks from. */
export const IMAGE_ANSWER_REASON = SHARED_IMAGE_ANSWER_REASON

/** Generate + validate, with one repair retry that feeds validation errors back. */
export async function generateCheckSet(llm: LlmClient, question: string, answer: string): Promise<CheckSet> {
  const messages: ChatMessage[] = [{ role: 'user', content: generatorUserMessage(question, answer) }]
  let lastErrors: string[] = []
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await llm.chat(messages, { system: GENERATOR_SYSTEM, json: true })
    let parsed: unknown
    try {
      parsed = extractJsonObject(raw)
    } catch {
      lastErrors = ['output was not a JSON object']
      messages.push({ role: 'assistant', content: raw }, { role: 'user', content: repairMessage(lastErrors) })
      continue
    }
    const v = validateCheckSet(parsed, { generated: true })
    if (v.ok) return v.value
    lastErrors = v.errors
    messages.push({ role: 'assistant', content: raw }, { role: 'user', content: repairMessage(v.errors) })
  }
  throw new GenerationError(`Generator output was invalid twice: ${lastErrors.join('; ')}`)
}

export interface QueueDeps {
  repo: Repo
  scheduler: Scheduler
  marking: MarkingService
  llm: () => LlmClient
  concurrency: () => number
  /** Null: several cards changed at once. */
  onChange: (cardId: string | null) => void
  /**
   * Writes a card's reworded questions for a job queued with `variants`, or alone for a self-marked card; never
   * throws (see VariantService.afterChecks). `wait` marks a card whose call waits for a free slot, so it counts as
   * in progress.
   */
  variants?: { afterChecks(cardId: string): Promise<void>; wait?(cardId: string): void }
}

/** Background generation queue in the main process. Jobs persist in generation_jobs. */
export class GenerationQueue {
  private inFlight = new Set<string>()
  private stopped = false
  /** Self-marked cards whose reworded questions wait for a slot, oldest first; and how many of those calls run. */
  private variantsOnly: string[] = []
  private variantsOnlyRunning = 0

  constructor(private d: QueueDeps) {}

  start(): void {
    this.d.repo.resetInterruptedJobs()
    this.pump()
  }

  stop(): void {
    this.stopped = true
  }

  /** Queues a card's checks; with `variants` the job also writes its reworded questions once the checks are ready. */
  enqueue(cardId: string, opts: { variants?: boolean } = {}): void {
    this.d.repo.setCardStatus(cardId, 'queued')
    this.d.repo.enqueueJob(cardId, opts)
    this.d.onChange(cardId)
    this.pump()
  }

  /** Queues many cards with one job write, one change notification and one pump. */
  enqueueMany(cardIds: string[]): void {
    if (!cardIds.length) return
    this.d.repo.tx(() => {
      for (const cardId of cardIds) {
        this.d.repo.setCardStatus(cardId, 'queued')
        this.d.repo.enqueueJob(cardId)
      }
    })
    this.d.onChange(null)
    this.pump()
  }

  /**
   * Reworded questions alone, for a self-marked card that has no checks to generate: one background generator call
   * (plus at most one repair), never a check generation. Not persisted, so closing the app first means none are made.
   */
  writeVariantsOnly(cardId: string): void {
    if (this.stopped || !this.d.variants) return
    this.d.variants.wait?.(cardId)
    this.variantsOnly.push(cardId)
    this.pump()
  }

  /** Starts waiting jobs and self-marked variant calls while fewer than `concurrency` of them run in all. */
  pump(): void {
    if (this.stopped) return
    const variants = this.d.variants
    while (variants && this.variantsOnly.length && this.inFlight.size + this.variantsOnlyRunning < this.d.concurrency()) {
      const cardId = this.variantsOnly.shift()!
      this.variantsOnlyRunning++
      variants.afterChecks(cardId).finally(() => {
        this.variantsOnlyRunning--
        this.pump()
      })
    }
    const free = this.d.concurrency() - this.inFlight.size - this.variantsOnlyRunning
    if (free <= 0) return
    const jobs = this.d.repo
      .nextQueuedJobs(free + this.inFlight.size)
      .filter((j) => !this.inFlight.has(j.id))
      .slice(0, free)
    for (const job of jobs) {
      this.inFlight.add(job.id)
      this.run(job.id, job.card_id, job.variants)
        .catch(() => {})
        .finally(() => {
          this.inFlight.delete(job.id)
          this.pump()
        })
    }
  }

  private async run(jobId: string, cardId: string, variants = false): Promise<void> {
    const { repo } = this.d
    const card = repo.getCard(cardId)
    if (!card) return repo.setJobStatus(jobId, 'failed', 'card deleted')
    if (isImageOnly(card.answer)) {
      this.selfMarked(jobId, cardId)
      return this.writeVariants(variants, cardId)
    }
    repo.setJobStatus(jobId, 'generating')
    repo.setCardStatus(cardId, 'generating')
    this.d.onChange(cardId)
    // A job is stale once expiry failed it, or the card's fix changed (re-applied, expired, card deleted) since it
    // started; a stale job leaves the card alone.
    const since = card.fixing_since
    const current = () => repo.getJobStatus(jobId) === 'generating' && repo.getCard(cardId)?.fixing_since === since
    try {
      const cs = await generateCheckSet(this.d.llm(), card.question, card.answer)
      const row = repo.tx(() => {
        if (!current()) return null
        const previous = repo.activeCheckSet(cardId)
        const r = repo.insertCheckSet({
          card_id: cardId,
          parent_id: previous?.id ?? null,
          author: 'generator',
          prompt_version: GENERATOR_PROMPT_VERSION,
          json: cs
        })
        repo.setActiveCheckSet(cardId, r.id)
        repo.replaceSeededBank(
          cardId,
          cs.test_answers.map((t) => ({ answer: t.answer, expected: t.expected }))
        )
        return r
      })
      if (!row || !(await this.assess(cardId, row.id, current))) return this.supersede(jobId)
      repo.setJobStatus(jobId, 'done')
      await this.writeVariants(variants, cardId)
    } catch (e) {
      const msg = (e as Error).message
      if (!current()) return this.supersede(jobId, msg)
      repo.setJobStatus(jobId, 'failed', msg)
      // A repair assistant fix that fails goes back to needing attention, so it can be fixed again.
      if (repo.getCard(cardId)?.fixing) repo.setCardStatus(cardId, 'needs_attention', `${FIX_UNFINISHED_REASON}: ${msg}`)
      else repo.setCardStatus(cardId, 'failed', msg)
    } finally {
      this.d.onChange(cardId)
    }
  }

  /**
   * A job's reworded questions, once its checks are ready (the job is already done, so a restart never writes the
   * checks again). Never throws: a failure is recorded on the card and never fails it.
   */
  private async writeVariants(requested: boolean, cardId: string): Promise<void> {
    if (requested && this.d.variants) await this.d.variants.afterChecks(cardId)
  }

  /**
   * An answer that is only images never reaches the generator: the card becomes ready and self-marked, with the
   * reason. Checks written for its earlier text stop being active, so unticking manual marking queues it again
   * instead of trusting them.
   */
  private selfMarked(jobId: string, cardId: string): void {
    const { repo } = this.d
    repo.tx(() => {
      repo.setActiveCheckSet(cardId, null)
      repo.setManualMarking(cardId, true)
      repo.setCardStatus(cardId, 'ready', IMAGE_ANSWER_REASON)
      this.d.scheduler.ensureScheduled(cardId)
      repo.setJobStatus(jobId, 'done')
    })
    this.d.onChange(cardId)
  }

  /** Ends a stale job without touching its card; a job already failed by expiry keeps its error. */
  private supersede(jobId: string, error?: string): void {
    if (this.d.repo.getJobStatus(jobId) !== 'generating') return
    this.d.repo.setJobStatus(jobId, 'failed', `${SUPERSEDED_REASON}${error ? `: ${error}` : ''}`)
  }

  /**
   * Markability test + quality warnings → ready / needs_attention. Also used when manual marking is turned off.
   * If `isCurrent` returns false once the test has run, nothing is written and this returns false.
   */
  async assess(cardId: string, checkSetId: string, isCurrent: () => boolean = () => true): Promise<boolean> {
    const { repo } = this.d
    const card = repo.getCard(cardId)!
    const row = repo.getCheckSet(checkSetId)!
    let result
    try {
      result = await this.d.marking.markability(card.question, row.json)
    } catch (e) {
      throw new Error(`Markability test could not run: ${(e as Error).message}`)
    }
    if (!isCurrent()) return false
    repo.setMarkability(checkSetId, result.passed, result.run)
    const warnings = row.json.quality_warnings
    const accuracy = row.json.accuracy_warnings
    if (card.manual_marking) {
      this.ready(cardId)
    } else if (accuracy.length) {
      repo.setCardStatus(cardId, 'needs_attention', `Your answer may be wrong: ${accuracy.join(' ')}`)
    } else if (!result.passed) {
      repo.setCardStatus(cardId, 'needs_attention', result.reason)
    } else if (warnings.length) {
      repo.setCardStatus(cardId, 'needs_attention', `Question may be hard to mark: ${warnings.join('; ')}`)
    } else {
      this.ready(cardId)
    }
    this.d.onChange(cardId)
    return true
  }

  private ready(cardId: string) {
    this.d.repo.setCardStatus(cardId, 'ready')
    this.d.scheduler.ensureScheduled(cardId)
  }
}
