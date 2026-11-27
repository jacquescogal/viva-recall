import { open, type FileHandle } from 'node:fs/promises'
import { crc32 } from 'node:zlib'
import { Inflate } from 'fflate'
import { damaged, PackageError, packageUnreadable, type PackageLimits } from './types'

/**
 * Bounded zip reading for untrusted deck packages. The central directory is parsed here rather than by a zip library
 * so that the entry count and the declared total size are checked before anything is inflated, and so that each
 * entry is inflated in small chunks and stopped as soon as it produces more than it declares.
 */

/** A zip entry from the central directory. Only entries with safe names are kept. */
export interface ZipEntry {
  name: string
  /** 0 stored, 8 DEFLATE; anything else is refused when the entry is extracted. */
  method: number
  crc: number
  compressedSize: number
  /** Declared uncompressed size: extraction never yields more than this. */
  size: number
  localHeaderOffset: number
}

export interface ZipDirectory {
  path: string
  fileSize: number
  /** Entries by name, unsafe names and directories left out. */
  entries: Map<string, ZipEntry>
}

const EOCD_SIG = 0x06054b50
const CDH_SIG = 0x02014b50
const LFH_SIG = 0x04034b50
const EOCD_LEN = 22
const CDH_LEN = 46
const LFH_LEN = 30
const MAX_COMMENT = 0xffff
/** Compressed bytes read per inflate step; bounds how far past a lying size output can run before it is stopped. */
const CHUNK = 16 * 1024

const MB = 1024 * 1024
const formatSize = (bytes: number): string =>
  bytes >= 1024 * MB ? `${+(bytes / (1024 * MB)).toFixed(1)} GB` : `${+(bytes / MB).toFixed(1)} MB`

/** The package's contents unpack to more than `limit` bytes. */
export const contentsTooLarge = (limit: number): PackageError =>
  new PackageError('too_large', `This deck package (.apkg) is too large to import: its contents unpack to more than ${formatSize(limit)}.`)

const zip64 = (): PackageError =>
  new PackageError('unsupported', 'This deck package (.apkg) uses a large-archive zip format that can’t be read.')

/**
 * True if `name` could leave the folder it was extracted into, or is otherwise not a plain relative path:
 * empty, absolute, a drive prefix, a backslash, a NUL or a `..` segment.
 */
export function isUnsafeName(name: string): boolean {
  return (
    name === '' ||
    name.startsWith('/') ||
    name.includes('\\') ||
    name.includes('\0') ||
    /^[A-Za-z]:/.test(name) ||
    name.split('/').some((part) => part === '..')
  )
}

async function readAt(fh: FileHandle, position: number, length: number): Promise<Buffer> {
  // A fresh buffer per read: the inflater may keep a reference to its input between pushes.
  const buf = Buffer.alloc(length)
  let done = 0
  while (done < length) {
    const { bytesRead } = await fh.read(buf, done, length - done, position + done)
    if (bytesRead === 0) throw damaged('it ends early')
    done += bytesRead
  }
  return buf
}

/** Reads and checks the central directory. Nothing is inflated. */
export async function readDirectory(path: string, limits: PackageLimits): Promise<ZipDirectory> {
  let fh: FileHandle
  try {
    fh = await open(path, 'r')
  } catch {
    throw new PackageError('not_zip', 'This file can’t be opened as a deck package (.apkg).')
  }
  try {
    const stat = await fh.stat()
    if (!stat.isFile()) throw new PackageError('not_zip', 'This isn’t a deck package (.apkg) file.')
    const fileSize = stat.size
    if (fileSize > limits.maxCompressedBytes) {
      throw new PackageError(
        'too_large',
        `This deck package (.apkg) is too large to import: it is ${formatSize(fileSize)} and the limit is ${formatSize(limits.maxCompressedBytes)}.`
      )
    }
    const notZip = new PackageError('not_zip', 'This file isn’t a deck package (.apkg): it isn’t a zip archive.')
    if (fileSize < EOCD_LEN) throw notZip

    const tailLen = Math.min(fileSize, EOCD_LEN + MAX_COMMENT)
    const tailStart = fileSize - tailLen
    const tail = await readAt(fh, tailStart, tailLen)
    let eocd = -1
    for (let i = tailLen - EOCD_LEN; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIG && i + EOCD_LEN + tail.readUInt16LE(i + 20) <= tailLen) {
        eocd = i
        break
      }
    }
    if (eocd < 0) throw notZip
    if (tail.readUInt16LE(eocd + 4) !== 0 || tail.readUInt16LE(eocd + 6) !== 0) {
      throw new PackageError('unsupported', 'This deck package (.apkg) is split across several files, which can’t be read.')
    }
    const count = tail.readUInt16LE(eocd + 10)
    const cdSize = tail.readUInt32LE(eocd + 12)
    const cdOffset = tail.readUInt32LE(eocd + 16)
    if (count === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw zip64()
    if (count > limits.maxEntries) {
      throw new PackageError(
        'too_many_entries',
        `This deck package (.apkg) holds too many files to import: ${count.toLocaleString('en')}, and the limit is ${limits.maxEntries.toLocaleString('en')}.`
      )
    }
    if (cdOffset + cdSize > tailStart + eocd) throw damaged('its table of contents is out of place')

    const cd = await readAt(fh, cdOffset, cdSize)
    const decoder = new TextDecoder()
    const entries = new Map<string, ZipEntry>()
    let total = 0
    let at = 0
    for (let i = 0; i < count; i++) {
      if (at + CDH_LEN > cd.length || cd.readUInt32LE(at) !== CDH_SIG) throw damaged('its table of contents is unreadable')
      const flags = cd.readUInt16LE(at + 8)
      const method = cd.readUInt16LE(at + 10)
      const crc = cd.readUInt32LE(at + 16)
      const compressedSize = cd.readUInt32LE(at + 20)
      const size = cd.readUInt32LE(at + 24)
      const nameLen = cd.readUInt16LE(at + 28)
      const extraLen = cd.readUInt16LE(at + 30)
      const commentLen = cd.readUInt16LE(at + 32)
      const localHeaderOffset = cd.readUInt32LE(at + 42)
      if (at + CDH_LEN + nameLen > cd.length) throw damaged('its table of contents is unreadable')
      const name = decoder.decode(cd.subarray(at + CDH_LEN, at + CDH_LEN + nameLen))
      at += CDH_LEN + nameLen + extraLen + commentLen

      if (compressedSize === 0xffffffff || size === 0xffffffff || localHeaderOffset === 0xffffffff) throw zip64()
      if (flags & 1) throw new PackageError('unsupported', 'This deck package (.apkg) is password-protected, which can’t be read.')
      total += size
      if (total > limits.maxUncompressedBytes) throw contentsTooLarge(limits.maxUncompressedBytes)
      if (name.endsWith('/') && size === 0) continue // a directory
      if (isUnsafeName(name)) continue // never extracted, never reachable
      if (entries.has(name)) throw damaged('it holds the same file twice')
      entries.set(name, { name, method, crc, compressedSize, size, localHeaderOffset })
    }
    return { path, fileSize, entries }
  } finally {
    await fh.close()
  }
}

/**
 * Extracts one entry, passing its bytes to `sink` in order. Stops and throws as soon as the entry yields more than
 * its declared size; also throws if it yields less or its CRC-32 doesn't match. Nothing beyond the declared size is
 * ever passed to `sink`.
 */
export async function extractEntry(
  dir: ZipDirectory,
  entry: ZipEntry,
  sink: (chunk: Uint8Array) => void | Promise<void>
): Promise<void> {
  if (entry.method !== 0 && entry.method !== 8) {
    throw new PackageError('unsupported', 'This deck package (.apkg) uses a compression method that can’t be read.')
  }
  if (entry.method === 0 && entry.compressedSize !== entry.size) throw damaged(`a file inside it has inconsistent sizes`)
  // The file was readable when its directory was read; failing now means it moved, vanished or the disk failed.
  const fh = await open(dir.path, 'r').catch((e: unknown) => {
    throw packageUnreadable(e)
  })
  const read = (position: number, length: number): Promise<Buffer> =>
    readAt(fh, position, length).catch((e: unknown) => {
      throw e instanceof PackageError ? e : packageUnreadable(e)
    })
  try {
    const header = await read(entry.localHeaderOffset, LFH_LEN)
    if (header.readUInt32LE(0) !== LFH_SIG) throw damaged(`a file inside it can’t be found`)
    const dataStart = entry.localHeaderOffset + LFH_LEN + header.readUInt16LE(26) + header.readUInt16LE(28)
    if (dataStart + entry.compressedSize > dir.fileSize) throw damaged(`a file inside it is cut short`)

    let produced = 0
    let crc = 0
    let pending: Uint8Array[] = []
    const accept = (chunk: Uint8Array): void => {
      produced += chunk.length
      if (produced > entry.size) throw damaged(`a file inside it unpacks to more than its listed size`)
      crc = crc32(chunk, crc)
      pending.push(chunk)
    }
    const inflater = entry.method === 8 ? new Inflate((data) => accept(data)) : null

    let pos = 0
    for (;;) {
      const len = Math.min(CHUNK, entry.compressedSize - pos)
      const chunk = len > 0 ? await read(dataStart + pos, len) : new Uint8Array(0)
      pos += len
      const last = pos >= entry.compressedSize
      if (inflater) {
        try {
          inflater.push(chunk, last)
        } catch (e) {
          if (e instanceof PackageError) throw e
          throw damaged(`a file inside it can’t be unpacked`, e)
        }
      } else if (chunk.length) {
        accept(chunk)
      }
      const out = pending
      pending = []
      for (const c of out) await sink(c)
      if (last) break
    }
    if (produced !== entry.size) throw damaged(`a file inside it is shorter than its listed size`)
    if ((crc >>> 0) !== entry.crc) throw damaged(`a file inside it fails its checksum`)
  } finally {
    await fh.close()
  }
}

/** Extracts one entry into memory (at most its declared size), calling `checkAborted` (which throws to stop) before each chunk. */
export async function readEntry(dir: ZipDirectory, entry: ZipEntry, checkAborted?: () => void): Promise<Uint8Array> {
  checkAborted?.()
  const out = new Uint8Array(entry.size)
  let at = 0
  await extractEntry(dir, entry, (chunk) => {
    checkAborted?.()
    out.set(chunk, at)
    at += chunk.length
  })
  return out
}
