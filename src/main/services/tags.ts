import { mergeTags, normaliseTags, type TagCount } from '@shared/tags'
import type { Repo } from '../db/repo'

/**
 * Edits and lists card tags (rules in @shared/tags). Every edit checks the tags first, then runs in one
 * transaction that throws, changing nothing, if an id names no card or a card would exceed the tag limit.
 * A successful edit announces a card change (`onChange(null)`) so lists and tag listings reload.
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
      for (const c of new Set(cardIds)) this.repo.replaceCardTags(c, clean)
    })
    this.onChange(null)
  }

  /** Adds `tags` to every card in `cardIds`; a tag a card already has (in any case) keeps the card's spelling. */
  addTags(cardIds: readonly string[], tags: readonly string[]): void {
    const clean = normaliseTags(tags)
    this.repo.tx(() => {
      this.repo.requireCards(cardIds)
      for (const c of new Set(cardIds)) {
        mergeTags(this.repo.cardTags(c), clean)
        this.repo.insertCardTags(c, clean)
      }
    })
    this.onChange(null)
  }

  /** Removes `tags` (matched case-insensitively) from every card in `cardIds`; tags a card lacks are ignored. */
  removeTags(cardIds: readonly string[], tags: readonly string[]): void {
    const clean = normaliseTags(tags, { max: Infinity })
    this.repo.tx(() => {
      this.repo.requireCards(cardIds)
      for (const c of new Set(cardIds)) this.repo.deleteCardTags(c, clean)
    })
    this.onChange(null)
  }

  /** Every tag in use across all decks, once per tag (case-insensitive) with its card count, sorted. */
  listTags(): TagCount[] {
    return this.repo.listTagCounts()
  }
}
