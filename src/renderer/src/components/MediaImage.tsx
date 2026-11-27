import { createContext, useContext, useState } from 'react'
import { mediaUrl } from '@shared/media'

/**
 * Where images come from, for a preview of cards whose images aren't stored yet (the deck package import): a source
 * by hash, `null` when the image can't be shown in the preview, `undefined` while it is still being fetched. Without
 * a provider, images load from the media store.
 */
export type MediaSource = (hash: string) => string | null | undefined
export const MediaSourceContext = createContext<MediaSource | null>(null)

/**
 * One card image (card-media spec): `<img src="vr-media://m/<hash>">` with the reference's alt text, or a
 * "Missing image" placeholder showing the alt when it cannot be loaded (deleted file, unknown hash). For the image
 * node of the card renderer (RichText) and anywhere else a `media:` reference is shown. Inside a MediaSourceContext
 * the source comes from the context, with "Loading image" and "Image not shown in the preview" placeholders.
 */
export function MediaImage({ hash, alt }: { hash: string; alt: string }) {
  const source = useContext(MediaSourceContext)
  // The source that failed to load: a different image gets a fresh try on its first render, never the old placeholder.
  const [failed, setFailed] = useState<string | null>(null)
  const src = source ? source(hash) : mediaUrl(hash)
  if (src === undefined) return <Placeholder label="Loading image" alt={alt} />
  if (src === null) return <Placeholder label="Image not shown in the preview" alt={alt} />
  if (failed === src) return <Placeholder label="Missing image" alt={alt} />
  return <img className="media-image" src={src} alt={alt} onError={() => setFailed(src)} />
}

function Placeholder({ label, alt }: { label: string; alt: string }) {
  const full = alt.trim() ? `${label}: ${alt.trim()}` : label
  return (
    <span className="media-missing" role="img" aria-label={full} title={full}>
      <span className="media-missing-label">{label}</span>
      {alt.trim() && <span className="media-missing-alt">{alt.trim()}</span>}
    </span>
  )
}
