import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { BackupKind } from '@shared/types'

/** Backup file names: `study-<YYYYMMDD-HHMMSS>-<kind>[-N].db`, in local time. Used by the database layer and the backup service. */

const NAME_RE = /^study-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(daily|quit|manual|pre-migration|pre-restore)(?:-(\d+))?\.db$/

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** The local-date part of a backup name, YYYYMMDD. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`
}

/** `study-<YYYYMMDD-HHMMSS>-<kind>.db` in local time, with `-N` when `seq` > 1. */
export function backupFileName(kind: BackupKind, at: Date, seq = 1): string {
  const time = `${pad(at.getHours())}${pad(at.getMinutes())}${pad(at.getSeconds())}`
  return `study-${localDay(at)}-${time}-${kind}${seq > 1 ? `-${seq}` : ''}.db`
}

/** A name in `dir` for a new backup that doesn't overwrite an existing one. */
export function freshBackupPath(dir: string, kind: BackupKind, at: Date): string {
  for (let seq = 1; ; seq++) {
    const p = join(dir, backupFileName(kind, at, seq))
    if (!existsSync(p) && !existsSync(`${p}.tmp`) && !existsSync(`${p}.failed`)) return p
  }
}

export interface ParsedBackupName {
  kind: BackupKind
  /** Local day, YYYYMMDD. */
  day: string
  createdAt: Date
  seq: number
}

/** Kind and time from a backup file name, or null for anything else in the folder. */
export function parseBackupName(name: string): ParsedBackupName | null {
  const m = NAME_RE.exec(name)
  if (!m) return null
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number)
  const createdAt = new Date(y, mo - 1, d, h, mi, s)
  if (Number.isNaN(createdAt.getTime())) return null
  return { kind: m[7] as BackupKind, day: `${m[1]}${m[2]}${m[3]}`, createdAt, seq: m[8] ? Number(m[8]) : 1 }
}
