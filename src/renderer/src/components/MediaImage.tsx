import { createContext, useContext, useState, useSyncExternalStore } from 'react'
import { mediaUrl } from '@shared/media'

/**
 * Where images come from, for a preview of cards whose images aren't stored yet (the deck package import): a source
 * by hash, `null` when the image can't be shown in the preview, `undefined` while it is still being fetched. Without
 * a provider, images load from the media store.
 */
export type MediaSource = (hash: string) => string | null | undefined
export const MediaSourceContext = createContext<MediaSource | null>(null)

// How many times each hash was stored in this window, so an image that failed before its file existed is tried again.
const storedTimes = new Map<string, number>()
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Tells shown images that `hash` is now in the media store (after media:add or media:pickImage), so a placeholder for it loads again. */
export function mediaStored(hash: string) {
  storedTimes.set(hash, (storedTimes.get(hash) ?? 0) + 1)
  for (const l of [...listeners]) l()
}

/**
 * One card image (card-media spec): `<img src="vr-media://m/<hash>">` with the reference's alt text, or a
 * "Missing image" placeholder showing the alt when it cannot be loaded (deleted file, unknown hash). For the image
 * node of the card renderer (RichText) and anywhere else a `media:` reference is shown. Inside a MediaSourceContext
 * the source comes from the context, with "Loading image" and "Image not shown in the preview" placeholders.
 * A failed image is tried again when it is shown again: its source changes and back, or its hash is stored again.
 */
export function MediaImage({ hash, alt }: { hash: string; alt: string }) {
  const source = useContext(MediaSourceContext)
  const src = source ? source(hash) : mediaUrl(hash)
  const stored = useSyncExternalStore(subscribe, () => storedTimes.get(hash) ?? 0)
  // The source that failed to load, forgotten whenever what is shown changes (another source, or this hash stored
  // again): reset during render, so the first commit after a change is a fresh try, never the old placeholder.
  const key = `${stored}:${src}`
  const [failed, setFailed] = useState<string | null>(null)
  const [shown, setShown] = useState(key)
  if (shown !== key) {
    setShown(key)
    setFailed(null)
  }
  if (src === undefined) return <Placeholder label="Loading image" alt={alt} />
  if (src === null) return <Placeholder label="Image not shown in the preview" alt={alt} />
  if (failed === key) return <Placeholder label="Missing image" alt={alt} />
  return <img className="media-image" src={src} alt={alt} onError={() => setFailed(key)} />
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
