export interface CsvCard {
  deck: string
  question: string
  answer: string
  /** Multiple-choice options in order; omitted or empty for free-text cards. */
  options?: string[]
}

const quote = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/**
 * RFC 4180 CSV with a `deck,question,answer,options` header and CRLF line endings. A multiple-choice
 * card's options go one per line (LF) inside the quoted options cell; free-text cards leave it empty.
 * Starts with a byte-order mark so Excel reads it as UTF-8; the importer strips it again.
 */
export function toCsv(cards: CsvCard[]): string {
  const lines = [
    'deck,question,answer,options',
    ...cards.map((c) => [c.deck, c.question, c.answer, (c.options ?? []).join('\n')].map(quote).join(','))
  ]
  return '﻿' + lines.join('\r\n') + '\r\n'
}
