/**
 * A minimal protobuf reader for the few messages a newer-format deck package stores (package information, media
 * list, note type, template and deck settings). It reads fields one level deep; nested messages are read by calling
 * it again on a length-delimited field's bytes. Anything malformed throws `ProtobufError`, which callers turn into a
 * damaged-package error.
 */

export class ProtobufError extends Error {
  constructor(message = 'malformed protobuf') {
    super(message)
    this.name = 'ProtobufError'
  }
}

export type ProtobufField =
  | { field: number; wire: 0; value: number }
  | { field: number; wire: 2; value: Uint8Array }
  | { field: number; wire: 1 | 5; value: null }

/** Reads a varint at `at`; returns the value (a safe integer) and the offset after it. */
export function readVarint(bytes: Uint8Array, at: number): [value: number, next: number] {
  let value = 0
  let scale = 1
  for (let k = 0; k < 10; k++) {
    if (at >= bytes.length) throw new ProtobufError('truncated varint')
    const b = bytes[at++]
    value += (b & 0x7f) * scale
    if (!(b & 0x80)) {
      if (!Number.isSafeInteger(value)) throw new ProtobufError('varint too large')
      return [value, at]
    }
    scale *= 128
  }
  throw new ProtobufError('varint too long')
}

/** The top-level fields of one message, in stored order. Fixed-width fields are skipped (their value is null). */
export function* fields(bytes: Uint8Array): Generator<ProtobufField> {
  let at = 0
  while (at < bytes.length) {
    const [key, afterKey] = readVarint(bytes, at)
    at = afterKey
    const field = Math.floor(key / 8)
    const wire = key % 8
    if (field === 0) throw new ProtobufError('field number 0')
    if (wire === 0) {
      const [value, next] = readVarint(bytes, at)
      at = next
      yield { field, wire, value }
    } else if (wire === 2) {
      const [len, next] = readVarint(bytes, at)
      if (len > bytes.length - next) throw new ProtobufError('truncated field')
      at = next + len
      yield { field, wire, value: bytes.subarray(next, at) }
    } else if (wire === 1 || wire === 5) {
      const len = wire === 1 ? 8 : 4
      if (len > bytes.length - at) throw new ProtobufError('truncated field')
      at += len
      yield { field, wire, value: null }
    } else {
      throw new ProtobufError(`unsupported wire type ${wire}`)
    }
  }
}

/** Reads every field of a message first, so a malformed one throws before any value is used. */
export const readMessage = (bytes: Uint8Array): ProtobufField[] => [...fields(bytes)]

const utf8 = new TextDecoder('utf-8', { fatal: true })

/** A length-delimited field's bytes as UTF-8 text; invalid UTF-8 throws. */
export function protoString(value: Uint8Array): string {
  try {
    return utf8.decode(value)
  } catch {
    throw new ProtobufError('invalid UTF-8')
  }
}

/** The last value of varint field `field` (protobuf's rule for repeated scalars), or `fallback` if absent. */
export function varintField(message: ProtobufField[], field: number, fallback = 0): number {
  let value = fallback
  for (const f of message) {
    if (f.field !== field) continue
    if (f.wire !== 0) throw new ProtobufError(`field ${field} is not a varint`)
    value = f.value
  }
  return value
}

/** The last value of length-delimited field `field`, or undefined if absent. */
export function bytesField(message: ProtobufField[], field: number): Uint8Array | undefined {
  let value: Uint8Array | undefined
  for (const f of message) {
    if (f.field !== field) continue
    if (f.wire !== 2) throw new ProtobufError(`field ${field} is not length-delimited`)
    value = f.value
  }
  return value
}

/** Whether `field` appears in the message at all. */
export const hasField = (message: ProtobufField[], field: number): boolean => message.some((f) => f.field === field)
