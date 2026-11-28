/**
 * Bounded access to the zip archives behind .docx and .pptx files, through the deck package zip reader (zip.ts): the
 * entry count and declared uncompressed total are checked before anything is inflated, unsafe names are never
 * reachable, and a part is never inflated past its declared size. Its errors, worded for deck packages, become
 * `SourceError`s worded for the document type.
 */
import { readDirectory, readEntry, type ZipDirectory } from '../package/zip'
import { PackageError } from '../package/types'
import { cantOpen, contentsTooLarge, MAX_SOURCE_PART_BYTES, partTooLarge, SOURCE_ZIP_LIMITS, tooManyParts } from './limits'
import { SourceError } from './types'
import { decodeXmlBytes, scanXml, XmlError, type XmlHandler } from './xml'

export const damagedDocument = (type: string, cause?: unknown): SourceError =>
  new SourceError('damaged', `This ${type} file is damaged and can’t be read.`, { cause })

/** Maps the zip reader's and the XML scanner's errors to the source error for a `type` file. */
export function sourceErrorOf(type: string, e: unknown): unknown {
  if (e instanceof SourceError) return e
  if (e instanceof XmlError) {
    return e.problem === 'dtd'
      ? new SourceError('unsupported', `This ${type} file can’t be read: it uses an XML feature (a document type declaration) that is never read.`, {
          cause: e
        })
      : damagedDocument(type, e)
  }
  if (!(e instanceof PackageError)) return e
  // The zip reader's message (worded for deck packages) becomes the detail, reworded for this document type.
  const detail = new Error(e.message.replace(/(?:this )?deck package \(\.apkg\)/gi, (m) => (m[0] === 'T' ? `This ${type} file` : `${type} file`)), {
    cause: e
  })
  switch (e.code) {
    case 'too_large':
      return contentsTooLarge(type, SOURCE_ZIP_LIMITS.maxUncompressedBytes)
    case 'too_many_entries':
      return tooManyParts(type)
    case 'not_zip':
      return new SourceError(
        'damaged',
        `This file isn’t a valid ${type} file: it isn’t a zip archive. It may be password-protected or saved in an older format.`,
        { cause: detail }
      )
    case 'unsupported':
      return new SourceError('unsupported', `This ${type} file can’t be read: it is encrypted or uses an unsupported archive format.`, {
        cause: detail
      })
    case 'io':
      return cantOpen(detail)
    default:
      return damagedDocument(type, detail)
  }
}

export interface Relationship {
  type: string
  /** The target part's name inside the archive, resolved; undefined for an external target. */
  part?: string
}

export interface OoxmlArchive {
  /** Reads and decodes an XML part, or undefined if there is no part with that name. */
  readXml(name: string): Promise<string | undefined>
  /** Scans an XML part with `handler`; false if there is no such part. */
  scan(name: string, handler: XmlHandler): Promise<boolean>
  /** A part's relationships by id (from its `_rels/<name>.rels`), empty if it has none. */
  relationships(part: string): Promise<Map<string, Relationship>>
}

/** The folder of a part name, with its trailing slash: `ppt/` for `ppt/presentation.xml`, `` for `[Content_Types].xml`. */
const folderOf = (part: string): string => part.slice(0, part.lastIndexOf('/') + 1)

/** Resolves a relationship target against the folder of the part it belongs to. `..` stops at the archive root. */
export function resolveTarget(folder: string, target: string): string {
  const out: string[] = []
  for (const seg of (target.startsWith('/') ? target.slice(1) : folder + target).split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return out.join('/')
}

/** Opens the archive at `path` (a `type` file, e.g. ".docx"); nothing is inflated yet. */
export async function openArchive(path: string, type: string): Promise<OoxmlArchive> {
  let dir: ZipDirectory
  try {
    dir = await readDirectory(path, SOURCE_ZIP_LIMITS)
  } catch (e) {
    throw sourceErrorOf(type, e)
  }
  const readXml = async (name: string): Promise<string | undefined> => {
    const entry = dir.entries.get(name)
    if (!entry) return undefined
    if (entry.size > MAX_SOURCE_PART_BYTES) throw partTooLarge(type)
    try {
      return decodeXmlBytes(await readEntry(dir, entry))
    } catch (e) {
      throw sourceErrorOf(type, e)
    }
  }
  const scan = async (name: string, handler: XmlHandler): Promise<boolean> => {
    const xml = await readXml(name)
    if (xml === undefined) return false
    try {
      scanXml(xml, handler)
    } catch (e) {
      throw sourceErrorOf(type, e)
    }
    return true
  }
  return {
    readXml,
    scan,
    async relationships(part) {
      const rels = new Map<string, Relationship>()
      const slash = part.lastIndexOf('/') + 1
      const folder = folderOf(part)
      await scan(`${part.slice(0, slash)}_rels/${part.slice(slash)}.rels`, {
        open(name, attrs) {
          if (name !== 'Relationship') return
          const id = attrs.get('Id')
          const target = attrs.get('Target')
          if (id === undefined || target === undefined || rels.has(id)) return
          const external = attrs.get('TargetMode') === 'External'
          rels.set(id, { type: attrs.get('Type') ?? '', part: external ? undefined : resolveTarget(folder, target) })
        }
      })
      return rels
    }
  }
}

const OFFICE_DOCUMENT = /\/officeDocument$/

/** The main part of the package: the `officeDocument` relationship of the package root, else `fallback`. */
export async function mainPart(archive: OoxmlArchive, fallback: string): Promise<string> {
  for (const rel of (await archive.relationships('')).values()) if (rel.part && OFFICE_DOCUMENT.test(rel.type)) return rel.part
  return fallback
}

/**
 * Wraps a handler so it sees nothing inside `mc:Fallback`: markup-compatibility blocks hold the same content twice
 * (a modern `mc:Choice` and an older `mc:Fallback`), and the text must be read once.
 */
export function skippingFallbacks(handler: Required<XmlHandler>): XmlHandler {
  let skip = 0
  return {
    // The scanner reports a self-closing element as an open and a close, so every open is matched.
    open(name, attrs, selfClosing) {
      if (name === 'mc:Fallback') {
        skip++
        return
      }
      if (!skip) handler.open(name, attrs, selfClosing)
    },
    close(name) {
      if (name === 'mc:Fallback') {
        if (skip) skip--
        return
      }
      if (!skip) handler.close(name)
    },
    text(text) {
      if (!skip) handler.text(text)
    }
  }
}
