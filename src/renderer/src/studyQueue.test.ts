import { describe, expect, it } from 'vitest'
import { mcqCard } from './testing/fixtures'
import { requeue, unrequeue, withoutCard, type QueueItem } from './studyQueue'

const q = (n: number): QueueItem[] =>
  Array.from({ length: n }, (_, k) => ({ card: mcqCard({ id: `c${k + 1}` }), due_at: '2026-01-01T00:00:00.000Z', choices: ['1918', '1945'] }))
const ids = (queue: QueueItem[]) => queue.map((it) => `${it.card.id}${it.retry ? `r${it.retry}` : ''}`)

describe('requeue', () => {
  it('puts a missed card back after three more cards', () => {
    expect(ids(requeue(q(5), 0))).toEqual(['c1', 'c2', 'c3', 'c4', 'c1r1', 'c5'])
  })
  it('puts it at the end when fewer than three cards remain', () => {
    expect(ids(requeue(q(5), 3))).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c4r1'])
    expect(ids(requeue(q(5), 4))).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c5r1'])
  })
  it('counts repeated retries', () => {
    const once = requeue(q(2), 0)
    const twice = requeue(once, 2)
    expect(ids(twice)).toEqual(['c1', 'c2', 'c1r1', 'c1r2'])
  })
  it('gives a multiple-choice retry a fresh order of the same options', () => {
    const queue = [{ ...q(1)[0], choices: ['a', 'b', 'c'] }]
    // With random() = 0, Fisher–Yates rotates [a, b, c] to [b, c, a].
    const out = requeue(queue, 0, 3, () => 0)
    expect(out[1].choices).toEqual(['b', 'c', 'a'])
    expect(out[1].choices).not.toBe(queue[0].choices)
    expect([...out[1].choices!].sort()).toEqual(['a', 'b', 'c'])
    expect(queue[0].choices).toEqual(['a', 'b', 'c'])
    expect(out[1].card.mcq).toEqual(queue[0].card.mcq)
  })
  it('leaves free-text cards without choices', () => {
    const queue: QueueItem[] = [{ card: mcqCard({ kind: 'free', mcq: null }), due_at: '2026-01-01T00:00:00.000Z' }]
    expect(requeue(queue, 0)[1].choices).toBeUndefined()
  })
  it('does not change the input', () => {
    const queue = q(3)
    requeue(queue, 0)
    expect(ids(queue)).toEqual(['c1', 'c2', 'c3'])
  })
})

describe('unrequeue', () => {
  it('takes back the retry a requeue put in', () => {
    const queue = q(5)
    expect(ids(unrequeue(requeue(queue, 0), 0))).toEqual(ids(queue))
    expect(ids(unrequeue(requeue(queue, 4), 4))).toEqual(ids(queue))
  })
  it('removes only the copy with one more retry, after the card', () => {
    const twice = requeue(requeue(q(2), 0), 2)
    expect(ids(twice)).toEqual(['c1', 'c2', 'c1r1', 'c1r2'])
    expect(ids(unrequeue(twice, 2))).toEqual(['c1', 'c2', 'c1r1'])
    expect(ids(unrequeue(twice, 0))).toEqual(['c1', 'c2', 'c1r2'])
  })
  it('leaves a queue without that copy unchanged', () => {
    const queue = q(3)
    expect(unrequeue(queue, 1)).toBe(queue)
    expect(unrequeue(queue, 9)).toBe(queue)
  })
})

describe('withoutCard', () => {
  it('drops every entry for the card and maps the old indices to the new ones', () => {
    const queue = requeue(q(5), 0) // c1 c2 c3 c4 c1r1 c5
    const { queue: out, shift } = withoutCard(queue, 'c1')
    expect(ids(out)).toEqual(['c2', 'c3', 'c4', 'c5'])
    expect([0, 1, 2, 3, 4, 5].map(shift)).toEqual([0, 0, 1, 2, 3, 3])
    // The retry's place maps to the card after it; the input is unchanged.
    expect(out[shift(4)].card.id).toBe('c5')
    expect(ids(queue)).toEqual(['c1', 'c2', 'c3', 'c4', 'c1r1', 'c5'])
  })
  it('drops an unanswered card in place, so the next card takes its index', () => {
    const { queue: out, shift } = withoutCard(q(5), 'c2')
    expect(ids(out)).toEqual(['c1', 'c3', 'c4', 'c5'])
    expect(shift(1)).toBe(1)
    expect(shift(0)).toBe(0)
  })
  it('returns the same queue when the card is not in it', () => {
    const queue = q(2)
    const { queue: out, shift } = withoutCard(queue, 'nope')
    expect(out).toBe(queue)
    expect(shift(1)).toBe(1)
  })
})
