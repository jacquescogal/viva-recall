/** Card images (card-media spec): the limits and URL shape shared by the main process and the renderer. */

/** The largest image the app stores: 5 MB. */
export const MEDIA_MAX_BYTES = 5 * 1024 * 1024
/** The refusal for an image over MEDIA_MAX_BYTES, from IPC validation and the media service alike. */
export const MEDIA_TOO_LARGE = 'Image is larger than 5 MB'
/** The refusal for anything that is not a PNG, JPEG, GIF or WebP image (by signature in main, by file type in the editors). */
export const MEDIA_UNSUPPORTED = 'This image type is not supported. Use a PNG, JPEG, GIF or WebP image.'

/** The image types the app stores, each detected from the bytes' signature. No SVG. */
export const MEDIA_MIME_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const
export type MediaMime = (typeof MEDIA_MIME_TYPES)[number]

/** The privileged scheme images are served on (src/main/index.ts). */
export const MEDIA_SCHEME = 'vr-media'

/** The only URL form the scheme serves: vr-media://m/<64 lowercase hex>. */
export function mediaUrl(hash: string): string {
  return `${MEDIA_SCHEME}://m/${hash}`
}

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0) => b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))

/** The image type from the bytes' signature, or null for anything else (including SVG and other text). */
export function sniffImage(bytes: Uint8Array): MediaMime | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (startsWith(bytes, ascii('GIF87a')) || startsWith(bytes, ascii('GIF89a'))) return 'image/gif'
  if (startsWith(bytes, ascii('RIFF')) && startsWith(bytes, ascii('WEBP'), 8)) return 'image/webp'
  return null
}
