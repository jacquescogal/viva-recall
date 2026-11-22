import { z } from 'zod'

export const CHECK_SET_SCHEMA_VERSION = 1
export const RESERVED_CHECK_IDS = ['is_attempt', 'talks_to_marker'] as const

const checkId = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'ids are lowercase letters, digits and underscores')

export const CriteriaSchema = z.object({
  true: z.string().min(1),
  false: z.string().min(1)
})

export const CheckSchema = z.object({
  id: checkId,
  instructions: z.string().min(1),
  criteria: CriteriaSchema
})

export const KeyPointSchema = CheckSchema.extend({
  /** Generator's claim that this point is stated in, or follows directly from, the card's answer. */
  grounded: z.boolean().default(true)
})

export const MisconceptionSchema = CheckSchema.extend({
  why_wrong: z.string().min(1)
})

export const RuleSchema = z.object({
  groups: z.array(z.object({ any_of: z.array(checkId).min(1) })).min(1),
  min_groups: z.number().int().min(1).optional()
})

export const TestAnswerSchema = z.object({
  answer: z.string().min(1),
  expected: z.enum(['correct', 'wrong']),
  category: z.enum(['paraphrase', 'misconception', 'incomplete', 'off_target'])
})

export const CheckSetSchema = z.object({
  schema_version: z.literal(CHECK_SET_SCHEMA_VERSION).default(CHECK_SET_SCHEMA_VERSION),
  key_points: z.array(KeyPointSchema).min(1).max(6),
  misconceptions: z.array(MisconceptionSchema).max(4).default([]),
  off_target: z.array(CheckSchema).max(2).default([]),
  rule: RuleSchema,
  test_answers: z.array(TestAnswerSchema).min(3).max(5),
  quality_warnings: z.array(z.string()).default([]),
  /** Likely factual errors in the user's answer. Checks still follow the answer; the user decides. */
  accuracy_warnings: z.array(z.string()).default([])
})

export type Criteria = z.infer<typeof CriteriaSchema>
export type Check = z.infer<typeof CheckSchema>
export type KeyPoint = z.infer<typeof KeyPointSchema>
export type Misconception = z.infer<typeof MisconceptionSchema>
export type Rule = z.infer<typeof RuleSchema>
export type TestAnswer = z.infer<typeof TestAnswerSchema>
export type CheckSet = z.infer<typeof CheckSetSchema>

export type ValidationResult =
  | { ok: true; value: CheckSet }
  | { ok: false; errors: string[] }

/** Semantic rules that a JSON schema cannot express. */
export function semanticErrors(cs: CheckSet): string[] {
  const errors: string[] = []
  const all = [...cs.key_points, ...cs.misconceptions, ...cs.off_target]
  const seen = new Set<string>()
  for (const c of all) {
    if (seen.has(c.id)) errors.push(`duplicate check id "${c.id}"`)
    seen.add(c.id)
    if ((RESERVED_CHECK_IDS as readonly string[]).includes(c.id)) {
      errors.push(`check id "${c.id}" is reserved for standard checks`)
    }
  }
  const kpIds = new Set(cs.key_points.map((k) => k.id))
  const grouped = new Map<string, number>()
  for (const g of cs.rule.groups) {
    for (const id of g.any_of) {
      if (!kpIds.has(id)) errors.push(`rule references "${id}", which is not a key point`)
      grouped.set(id, (grouped.get(id) ?? 0) + 1)
    }
  }
  for (const id of kpIds) {
    const n = grouped.get(id) ?? 0
    if (n !== 1) errors.push(`key point "${id}" must be in exactly one rule group (found ${n})`)
  }
  if (cs.rule.min_groups !== undefined && cs.rule.min_groups > cs.rule.groups.length) {
    errors.push(`min_groups (${cs.rule.min_groups}) exceeds the number of groups (${cs.rule.groups.length})`)
  }
  for (const kp of cs.key_points) {
    if (!kp.grounded) errors.push(`key point "${kp.id}" is not grounded in the card's answer`)
  }
  return errors
}

/** Extra requirements for generator output: the seeded test answers must cover the three core categories. */
export function seededTestAnswerErrors(cs: CheckSet): string[] {
  const errors: string[] = []
  const has = (category: TestAnswer['category'], expected: TestAnswer['expected']) =>
    cs.test_answers.some((t) => t.category === category && t.expected === expected)
  if (!has('paraphrase', 'correct')) errors.push('test_answers needs a correct paraphrase')
  if (!has('misconception', 'wrong')) errors.push('test_answers needs a wrong answer containing a misconception')
  // Only multi-part answers can be incomplete; on a single-fact card an "incomplete" answer is contrived.
  if (cs.rule.groups.length >= 2 && !has('incomplete', 'wrong')) {
    errors.push('test_answers needs a wrong incomplete answer (the rule has two or more groups)')
  }
  return errors
}

export function validateCheckSet(input: unknown, opts: { generated?: boolean } = {}): ValidationResult {
  const parsed = CheckSetSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    }
  }
  const errors = semanticErrors(parsed.data)
  if (opts.generated) errors.push(...seededTestAnswerErrors(parsed.data))
  return errors.length ? { ok: false, errors } : { ok: true, value: parsed.data }
}
