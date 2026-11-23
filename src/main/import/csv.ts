export interface CsvCard {
  deck: string
  question: string
  answer: string
}

const quote = (v: string): string => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/**
 * RFC 4180 CSV with a `deck,question,answer` header and CRLF line endings. Starts with a
 * byte-order mark so Excel reads it as UTF-8; the importer strips it again.
 */
export function toCsv(cards: CsvCard[]): string {
  const lines = ['deck,question,answer', ...cards.map((c) => [c.deck, c.question, c.answer].map(quote).join(','))]
  return '﻿' + lines.join('\r\n') + '\r\n'
}
