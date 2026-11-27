export interface CsvCard {
  deck: string
  question: string
  answer: string
  /** Multiple-choice options in order; omitted or empty for free-text cards. */
  options?: string[]
  /** The card's tags; written space-separated in a `tags` column that is present only when some card has tags. */
  tags?: string[]
}

const quote = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/**
 * RFC 4180 CSV with a `deck,question,answer,options` header and CRLF line endings. A multiple-choice
 * card's options go one per line (LF) inside the quoted options cell; free-text cards leave it empty.
 * When any card has tags, a `tags` column follows with each card's tags separated by spaces (tags hold
 * no whitespace), so files of untagged cards are unchanged.
 * Starts with a byte-order mark so Excel reads it as UTF-8; the importer strips it again.
 */
export function toCsv(cards: CsvCard[]): string {
  const tagged = cards.some((c) => c.tags?.length)
  const lines = [
    'deck,question,answer,options' + (tagged ? ',tags' : ''),
    ...cards.map((c) =>
      [c.deck, c.question, c.answer, (c.options ?? []).join('\n'), ...(tagged ? [(c.tags ?? []).join(' ')] : [])].map(quote).join(',')
    )
  ]
  return '﻿' + lines.join('\r\n') + '\r\n'
}
