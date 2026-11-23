/** Calendar-date arithmetic on YYYY-MM-DD / YYYY-MM strings, shared by the main process and the renderer. */

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

export const monthOf = (date: string) => date.slice(0, 7)

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7)
}

/** Every date in a YYYY-MM month. */
export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Array.from({ length: n }, (_, k) => `${month}-${String(k + 1).padStart(2, '0')}`)
}
