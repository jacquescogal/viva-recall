/**
 * Card images (card-media spec): a content-addressed store under the user-data folder, the vr-media:// responses
 * and the start-up orphan sweep.
 *
 * Files are `<dir>/<sha256 hex>` (no extension) with one `media` row each. Only PNG, JPEG, GIF and WebP bytes,
 * detected from their signature, at most MEDIA_MAX_BYTES, are ever written.
 */
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isMediaHash, mediaRefs } from '@shared/richText'
import { MEDIA_MAX_BYTES, MEDIA_SCHEME, MEDIA_TOO_LARGE, MEDIA_UNSUPPORTED, sniffImage } from '@shared/media'
import type { MediaRow, Repo } from '../db/repo'

const HOUR = 3_600_000
/** An unreferenced image is kept this long after its latest add, so an image in an unsaved draft survives. */
export const MEDIA_SWEEP_GRACE_MS = 24 * HOUR
/** A temporary file this old is a crashed write. */
const TEMP_GRACE_MS = HOUR
const TEMP_PREFIX = '.tmp-'

export { MEDIA_UNSUPPORTED }

/** Re-exported from the shared module, where the package import planner also uses it. */
export { sniffImage }

/** What one sweep removed. */
export interface MediaSweepResult {
  /** Hashes whose row (and file, if any) were removed. */
  rows: string[]
  /** Hash-named files with no row that were removed. */
  strayFiles: string[]
  /** Temporary files from interrupted writes that were removed. */
  tempFiles: string[]
}

export class MediaService {
  constructor(
    private readonly repo: Repo,
    /** The media folder (userData/media). Created on the first add. */
    readonly dir: string,
    private readonly log: (message: string) => void = (m) => console.error(m)
  ) {}

  /**
   * Stores an image and returns its hash. Refuses (throws, writing nothing) bytes over MEDIA_MAX_BYTES or without a
   * PNG/JPEG/GIF/WebP signature. Bytes already stored are not written again; their row's added time is refreshed.
   */
  add(bytes: Uint8Array, now = new Date()): string {
    if (!(bytes instanceof Uint8Array)) throw new Error(MEDIA_UNSUPPORTED)
    if (bytes.byteLength > MEDIA_MAX_BYTES) throw new Error(MEDIA_TOO_LARGE)
    const mime = sniffImage(bytes)
    if (!mime) throw new Error(MEDIA_UNSUPPORTED)
    const hash = createHash('sha256').update(bytes).digest('hex')
    const file = join(this.dir, hash)
    if (!this.holds(file, hash)) {
      mkdirSync(this.dir, { recursive: true })
      const temp = join(this.dir, `${TEMP_PREFIX}${hash}-${randomBytes(6).toString('hex')}`)
      try {
        writeFileSync(temp, bytes, { flag: 'wx' })
        renameSync(temp, file)
      } catch (e) {
        rmSync(temp, { force: true })
        throw e
      }
    }
    this.repo.upsertMedia({ hash, mime, bytes: bytes.byteLength, created_at: now.toISOString() })
    return hash
  }

  /** The stored row for `hash`, if any. */
  get(hash: string): MediaRow | undefined {
    return isMediaHash(hash) ? this.repo.getMedia(hash) : undefined
  }

  /** Whether `hash` has both a row and a file. */
  has(hash: string): boolean {
    return this.path(hash) !== null
  }

  /** The stored file of `hash` when it has both a row and a file, else null. Never names anything but `<dir>/<hash>`. */
  path(hash: string): string | null {
    if (!this.get(hash)) return null
    const file = join(this.dir, hash)
    return isFile(file) ? file : null
  }

  /**
   * Removes every image no card question, answer or multiple-choice option, or exam question or option snapshot
   * references (by `mediaRefs`) whose
   * latest add is older than MEDIA_SWEEP_GRACE_MS: the row and its file, and hash-named files with no row by file
   * age. Temporary files of interrupted writes older than an hour go too. Other files are left alone. Never throws.
   */
  sweep(now = new Date()): MediaSweepResult {
    const result: MediaSweepResult = { rows: [], strayFiles: [], tempFiles: [] }
    let referenced: Set<string>
    try {
      referenced = this.referencedHashes()
    } catch (e) {
      this.log(`Media sweep skipped: could not read references: ${(e as Error).message}`)
      return result
    }
    const cutoff = now.getTime() - MEDIA_SWEEP_GRACE_MS
    const rows = new Set<string>()
    let stored: MediaRow[]
    try {
      stored = this.repo.listMedia()
    } catch (e) {
      this.log(`Media sweep skipped: could not list images: ${(e as Error).message}`)
      return result
    }
    for (const row of stored) {
      rows.add(row.hash)
      const added = Date.parse(row.created_at)
      if (referenced.has(row.hash) || !(added < cutoff)) continue
      try {
        rmSync(join(this.dir, row.hash), { force: true })
        this.repo.deleteMedia(row.hash)
        result.rows.push(row.hash)
      } catch (e) {
        this.log(`Media sweep could not remove ${row.hash}: ${(e as Error).message}`)
      }
    }
    let names: string[] = []
    try {
      names = existsSync(this.dir) ? readdirSync(this.dir) : []
    } catch (e) {
      this.log(`Media sweep could not list ${this.dir}: ${(e as Error).message}`)
    }
    for (const name of names) {
      const isStray = isMediaHash(name) && !rows.has(name) && !referenced.has(name)
      const isTemp = name.startsWith(TEMP_PREFIX)
      if (!isStray && !isTemp) continue
      const file = join(this.dir, name)
      try {
        const st = statSync(file)
        if (!st.isFile() || st.mtimeMs >= now.getTime() - (isTemp ? TEMP_GRACE_MS : MEDIA_SWEEP_GRACE_MS)) continue
        rmSync(file, { force: true })
        ;(isTemp ? result.tempFiles : result.strayFiles).push(name)
      } catch (e) {
        this.log(`Media sweep could not remove ${name}: ${(e as Error).message}`)
      }
    }
    return result
  }

  /** Every hash a stored text references as an image. */
  referencedHashes(): Set<string> {
    return referencedHashesIn(this.repo.mediaReferenceTexts())
  }

  /** Whether `file` is a regular file whose bytes hash to `hash` (a damaged or replaced file is written again). */
  private holds(file: string, hash: string): boolean {
    return fileHoldsHash(file, hash)
  }
}

/**
 * Every hash `texts` reference as an image (by `mediaRefs`): plain texts, and strings anywhere in a parsed JSON text
 * (multiple-choice options). Shared by the media sweep and the restore's missing-image count.
 */
export function referencedHashesIn(texts: Iterable<{ kind: 'text' | 'json'; text: string }>): Set<string> {
  const out = new Set<string>()
  // Strings anywhere in a parsed value: multiple-choice options (an array inside an object).
  const scan = (value: unknown, depth = 0): void => {
    if (typeof value === 'string') for (const h of mediaRefs(value)) out.add(h)
    else if (value && typeof value === 'object') {
      // Past the cap, scan the value as raw text rather than skip it: keeping too much is the safe side of a sweep.
      if (depth >= 4) scan(JSON.stringify(value), depth)
      else for (const v of Object.values(value)) scan(v, depth + 1)
    }
  }
  for (const t of texts) {
    if (t.kind === 'text') scan(t.text)
    else {
      let value: unknown
      try {
        value = JSON.parse(t.text)
      } catch {
        // Text that does not parse keeps whatever it seems to reference.
        scan(t.text)
        continue
      }
      if (value && typeof value === 'object') scan(value)
      else scan(t.text)
    }
  }
  return out
}

/** Whether `file` is a regular file (not a symlink) whose bytes hash to `hash`. Never throws. */
export function fileHoldsHash(file: string, hash: string): boolean {
  try {
    if (!lstatSync(file).isFile()) return false
    return createHash('sha256').update(readFileSync(file)).digest('hex') === hash
  } catch {
    return false
  }
}

/** A regular file, not followed through a symlink, so only files in the media folder itself are ever served. */
function isFile(file: string): boolean {
  try {
    return lstatSync(file).isFile()
  } catch {
    return false
  }
}

const URL_PATH = /^\/([0-9a-f]{64})$/

/**
 * The answer to one vr-media:// request. Only `vr-media://m/<64 lowercase hex>` (no credentials, port, query or
 * fragment), by GET or HEAD, for a hash with a row and a file, gets 200 with the bytes; anything else gets 404 and
 * reads no file. The file path is built from the validated hash alone, never from the URL text.
 */
export function mediaResponse(media: Pick<MediaService, 'get' | 'path'>, url: string, method = 'GET'): Response {
  const hash = mediaUrlHash(url)
  const row = hash && (method === 'GET' || method === 'HEAD') ? media.get(hash) : undefined
  const file = row ? media.path(row.hash) : null
  let body: Buffer | null = null
  if (file) {
    try {
      body = readFileSync(file)
    } catch {
      body = null
    }
  }
  if (!row || !body) return notFound()
  return new Response(method === 'HEAD' ? null : new Uint8Array(body), {
    status: 200,
    headers: {
      'Content-Type': row.mime,
      'Content-Length': String(body.byteLength),
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'no-store'
    }
  })
}

/** The hash of a well-formed `vr-media://m/<hash>` URL, else null. */
export function mediaUrlHash(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if (u.protocol !== `${MEDIA_SCHEME}:` || u.hostname !== 'm' || u.username || u.password || u.port || u.search || u.hash) return null
  // The raw text too: `new URL` may normalise `..` segments or percent escapes into a valid-looking path.
  if (!url.startsWith(`${MEDIA_SCHEME}://m/`) || !URL_PATH.test(url.slice(`${MEDIA_SCHEME}://m`.length))) return null
  const m = URL_PATH.exec(u.pathname)
  return m ? m[1] : null
}

function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain', 'X-Content-Type-Options': 'nosniff' } })
}
