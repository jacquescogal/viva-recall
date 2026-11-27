import { useEffect, useState } from 'react'
import { mediaUrl } from '@shared/media'

/**
 * One card image (card-media spec): `<img src="vr-media://m/<hash>">` with the reference's alt text, or a
 * "Missing image" placeholder showing the alt when it cannot be loaded (deleted file, unknown hash). For the image
 * node of the card renderer (RichText) and anywhere else a `media:` reference is shown.
 */
export function MediaImage({ hash, alt }: { hash: string; alt: string }) {
  const [failed, setFailed] = useState(false)
  // A different image gets a fresh try.
  useEffect(() => setFailed(false), [hash])
  if (failed) {
    const label = alt.trim() ? `Missing image: ${alt.trim()}` : 'Missing image'
    return (
      <span className="media-missing" role="img" aria-label={label} title={label}>
        <span className="media-missing-label">Missing image</span>
        {alt.trim() && <span className="media-missing-alt">{alt.trim()}</span>}
      </span>
    )
  }
  return <img className="media-image" src={mediaUrl(hash)} alt={alt} onError={() => setFailed(true)} />
}
