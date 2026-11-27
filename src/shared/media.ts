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
