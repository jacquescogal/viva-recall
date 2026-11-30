import { useEffect, useId, useRef, useState } from 'react'
import { MAX_CARD_VARIANTS, type Card, type CardVariant } from '@shared/types'
import { call } from '../api'
import { nothingFocused } from './keyboard'
import { RichText } from './RichText'
import { ErrorNotice, ModelCallNote, useAsync } from './ui'

/** Shown while the card has two fresh reworded questions (the service's refusal says the same). */
export const VARIANTS_LIMIT_MESSAGE = 'This card already has two reworded questions. Delete one to make another.'
/** Shown while a model call for the card's reworded questions runs, waits, or the writing-time job will make them. */
export const VARIANTS_BUSY_MESSAGE = 'Making reworded questions for this card… Generate, Recheck and Regenerate come back when it finishes.'
export const VARIANTS_COST_NOTE = 'Generate one more, Recheck and Regenerate each ask the check generator about one reworded question (one model call each).'
export const VARIANT_STALE_LABEL = 'Out of date: question or answer changed'
/** The stale reason main records when the card's question or answer is edited (repo's VARIANT_EDITED_REASON). */
const EDITED_REASON = 'The question or answer was edited after this was written'

/** Regenerate's delete went through but its new one wasn't made: say the stale one is gone. */
export const regenerateFailed = (e: unknown) =>
  `The stale reworded question was deleted, and making a new one failed: ${String(e instanceof Error ? e.message : e).replace(/[.\s]+$/, '')}. Press Generate one more to try again.`

/** Where focus goes once the list has reloaded after an action. */
type FocusTarget = { to: 'generate' } | { to: 'delete'; id: string } | { to: 'newDelete'; before: string[] } | null
type Outcome = { text: string; focus: FocusTarget }

/**
 * The card page's Reworded questions section (question-variants spec): the card's reworded questions, Generate one
 * more, Delete, the "Use reworded questions" toggle, and Recheck / Regenerate for stale ones. It follows `cardsVersion`
 * (bumped by every card change event), so a call finishing anywhere updates it. Buttons that make a model call stay
 * focusable while unavailable (aria-disabled, described by the reason). Nothing here navigates.
 */
export function VariantsList({
  card,
  cardsVersion,
  onChanged,
  announce
}: {
  card: Pick<Card, 'id' | 'use_variants' | 'variant_error'>
  cardsVersion: number
  /** The card changed here (the toggle): reload it. */
  onChanged?: () => void
  /** Says an outcome in the page's polite status line. */
  announce: (text: string) => void
}) {
  // Counts finished actions; each one's end reloads the list, and its focus waits for that reload (see below).
  const [n, setN] = useState(0)
  const actionsDone = useRef(0)
  const state = useAsync(
    async () => {
      const [variants, inProgress] = await Promise.all([call('variants:list', card.id), call('variants:inProgress', card.id)])
      return { variants, inProgress, afterActions: n }
    },
    [card.id, cardsVersion, n]
  )
  // The action running here (one at a time) and its error.
  const [working, setWorking] = useState<string | null>(null)
  const [error, setError] = useState<unknown>()
  const pendingFocus = useRef<FocusTarget>(null)
  /** The `afterActions` a list must have been read with to place `pendingFocus`: the reload that ends its action. */
  const focusAfter = useRef(0)
  // Set synchronously on press, so a second press before React re-renders can't start a second (paid) request.
  const inFlight = useRef(false)
  const sectionRef = useRef<HTMLElement>(null)
  const generateRef = useRef<HTMLButtonElement>(null)
  const ids = useId()
  const busyId = `${ids}-busy`
  const limitId = `${ids}-limit`
  const headingId = `${ids}-heading`
  const costId = `${ids}-cost`

  // Another card on this screen (a new copy): start fresh.
  useEffect(() => {
    setError(undefined)
    pendingFocus.current = null
  }, [card.id])

  const variants: CardVariant[] = state.data?.variants ?? []
  const fresh = variants.filter((v) => !v.stale).length
  const full = fresh >= MAX_CARD_VARIANTS
  const callBusy = !!state.data?.inProgress || (working !== null && working !== 'delete' && working !== 'toggle')

  // Once the list has reloaded after an action, place focus, but only if it is still in this section or on nothing in
  // particular: a call that finishes after the user moved on must not take focus back. Only a list read after the
  // action ended counts: a reload a change event started mid-action may have read the list before the action's last
  // step (Regenerate's new one), and can land in the same render as the action's end.
  useEffect(() => {
    const target = pendingFocus.current
    if (!target || state.loading || working !== null || (state.data?.afterActions ?? -1) < focusAfter.current) return
    pendingFocus.current = null
    const at = document.activeElement
    if (!nothingFocused() && !(at && sectionRef.current?.contains(at))) return
    const byId = (id: string) => sectionRef.current?.querySelector<HTMLElement>(`[data-variant-delete="${CSS.escape(id)}"]`)
    let el: HTMLElement | null | undefined
    if (target.to === 'delete') el = byId(target.id)
    if (target.to === 'newDelete') {
      const added = variants.find((v) => !target.before.includes(v.id))
      el = added ? byId(added.id) : undefined
    }
    ;(el ?? generateRef.current)?.focus()
    // Not keyed on `working`: right after an action ends, the list still holds the old data until its reload starts.
  }, [state.data, state.loading]) // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (key: string, fn: () => Promise<Outcome>) => {
    if (inFlight.current) return
    inFlight.current = true
    setWorking(key)
    setError(undefined)
    try {
      const out = await fn()
      pendingFocus.current = out.focus
      announce(out.text)
    } catch (e) {
      setError(e)
    } finally {
      inFlight.current = false
      setWorking(null)
      focusAfter.current = ++actionsDone.current
      setN(actionsDone.current)
    }
  }

  const generate = () => {
    if (callBusy || full) return
    void act('generate', async () => {
      await call('variants:generate', card.id, 1)
      return { text: 'Reworded question made', focus: { to: 'generate' } }
    })
  }
  const remove = (v: CardVariant) =>
    act('delete', async () => {
      await call('variants:delete', v.id)
      return { text: 'Reworded question deleted', focus: { to: 'generate' } }
    })
  const recheck = (v: CardVariant) => {
    if (callBusy) return
    void act('recheck', async () => {
      const r = await call('variants:recheck', v.id)
      if (r.status === 'fresh') return { text: 'Reworded question is up to date again', focus: { to: 'delete', id: v.id } }
      return { text: `Still stale: ${r.reason}`, focus: null }
    })
  }
  const regenerate = (v: CardVariant) => {
    if (callBusy) return
    const before = variants.map((x) => x.id)
    void act('regenerate', async () => {
      // Deleted first (free), so the new one replaces the one picked rather than the oldest stale one.
      await call('variants:delete', v.id)
      try {
        await call('variants:generate', card.id, 1)
      } catch (e) {
        pendingFocus.current = { to: 'generate' }
        throw new Error(regenerateFailed(e))
      }
      return { text: 'Reworded question regenerated', focus: { to: 'newDelete', before } }
    })
  }
  const toggle = (on: boolean) => {
    if (working !== null) return
    void act('toggle', async () => {
      await call('variants:setUse', card.id, on)
      onChanged?.()
      return { text: on ? 'Reworded questions on for this card' : 'Reworded questions off for this card', focus: null }
    })
  }

  /**
   * Props for a button that makes a model call: unavailable (but focusable) while busy, described by the reason while
   * unavailable, and always by the cost note.
   */
  const modelButton = (unavailable: boolean, describedBy: string[]) => ({
    'aria-disabled': unavailable || undefined,
    'aria-describedby': [...(unavailable ? describedBy : []), costId].join(' ')
  })
  const busyReason = callBusy ? [busyId] : []

  return (
    <section className="panel variants-section" ref={sectionRef} aria-labelledby={headingId}>
      <div className="spread" style={{ marginBottom: 4 }}>
        <h3 id={headingId} style={{ margin: 0 }}>
          Reworded questions
        </h3>
        <span className="small muted">
          {variants.length} of {MAX_CARD_VARIANTS}
        </span>
      </div>
      <p className="small muted" style={{ marginTop: 0 }}>
        Reworded versions of the question that ask for the same answer, marked with this card&apos;s checks.{' '}
        <ModelCallNote id={costId}>{VARIANTS_COST_NOTE}</ModelCallNote>
      </p>
      {card.variant_error && <div className="notice warn">{card.variant_error}</div>}
      <ErrorNotice error={state.error} />
      {state.data && variants.length === 0 && <p className="muted small">No reworded questions yet.</p>}
      {variants.length > 0 && (
        <ul className="variants-list">
          {variants.map((v, i) => (
            <li key={v.id} className={`variant-row${v.stale ? ' stale' : ''}`}>
              <div className="variant-text">
                <span className="visually-hidden">Reworded question {i + 1}: </span>
                <RichText inline text={v.text} />
                {v.stale && (
                  <div className="small">
                    <span className="badge warn">{VARIANT_STALE_LABEL}</span>
                    {v.stale_reason && v.stale_reason !== EDITED_REASON && <span className="muted"> {v.stale_reason}</span>}
                  </div>
                )}
              </div>
              <div className="row variant-actions">
                {v.stale && (
                  <>
                    <button type="button" className="btn small" {...modelButton(callBusy, busyReason)} onClick={() => recheck(v)} aria-label={`Recheck reworded question ${i + 1}`}>
                      Recheck
                    </button>
                    <button type="button" className="btn small" {...modelButton(callBusy, busyReason)} onClick={() => regenerate(v)} aria-label={`Regenerate reworded question ${i + 1}`}>
                      Regenerate
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn small danger"
                  data-variant-delete={v.id}
                  aria-disabled={working !== null || undefined}
                  onClick={() => void remove(v)}
                  aria-label={`Delete reworded question ${i + 1}`}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        <button
          ref={generateRef}
          type="button"
          className="btn small"
          {...modelButton(callBusy || full, [...busyReason, ...(full ? [limitId] : [])])}
          onClick={generate}
        >
          {working === 'generate' || working === 'regenerate' ? 'Generating…' : 'Generate one more'}
        </button>
        <label className="inline">
          <input type="checkbox" checked={card.use_variants} onChange={(e) => toggle(e.target.checked)} />
          Use reworded questions
        </label>
      </div>
      {callBusy && (
        <p id={busyId} className="small variants-busy">
          {VARIANTS_BUSY_MESSAGE}
        </p>
      )}
      {full && (
        <p id={limitId} className="small muted">
          {VARIANTS_LIMIT_MESSAGE}
        </p>
      )}
      {state.data && fresh === 0 && <p className="small muted">Use reworded questions has no effect until this card has an up-to-date reworded question.</p>}
      {!!error && (
        <div role="alert">
          <ErrorNotice error={error} />
        </div>
      )}
    </section>
  )
}
