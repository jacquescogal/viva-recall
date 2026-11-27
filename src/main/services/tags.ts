import { mergeTags, normaliseTags, type TagCount } from '@shared/tags'
import type { Repo } from '../db/repo'

/**
 * Edits and lists card tags (rules in @shared/tags). Every edit checks the tags first, then runs in one
 * transaction that throws, changing nothing, if an id names no card or a card would exceed the tag limit.
 * A successful edit announces a card change (`onChange(null)`) so lists and tag listings reload; an add or remove
 * that changes no card's tags touches no card and announces nothing. Each edit works on all cards in one batch.
 */
export class TagService {
  constructor(
    private repo: Repo,
    /** Tells the renderer cards changed (the cards-changed broadcast). */
    private onChange: (cardId: string | null) => void = () => {}
  ) {}

  /** Replaces the tags of every card in `cardIds` with `tags` (an empty list clears them). */
  setTags(cardIds: readonly string[], tags: readonly string[]): void {
    const clean = normaliseTags(tags)
    this.repo.tx(() => {
      this.repo.requireCards(cardIds)
      this.repo.replaceTagsOn(cardIds, clean)
    })
    this.onChange(null)
  }

  /**
   * Adds `tags` to every card in `cardIds`; a tag a card already has (in any case) keeps the card's spelling.
   * Returns how many cards gained a tag (0 when every card already had them all).
   */
  addTags(cardIds: readonly string[], tags: readonly string[]): number {
    const clean = normaliseTags(tags)
    const changed = this.repo.tx(() => {
      this.repo.requireCards(cardIds)
      for (const existing of this.repo.tagsOfCards(cardIds).values()) mergeTags(existing, clean)
      return this.repo.insertTagsOn(cardIds, clean)
    })
    if (changed.length) this.onChange(null)
    return changed.length
  }

  /**
   * Removes `tags` (matched case-insensitively) from every card in `cardIds`; tags a card lacks are ignored.
   * Returns how many cards lost a tag (0 when none had any of them).
   */
  removeTags(cardIds: readonly string[], tags: readonly string[]): number {
    const clean = normaliseTags(tags, { max: Infinity })
    const changed = this.repo.tx(() => {
      this.repo.requireCards(cardIds)
      return this.repo.deleteTagsFrom(cardIds, clean)
    })
    if (changed.length) this.onChange(null)
    return changed.length
  }

  /** Every tag in use across all decks, once per tag (case-insensitive) with its card count, sorted. */
  listTags(): TagCount[] {
    return this.repo.listTagCounts()
  }
}
