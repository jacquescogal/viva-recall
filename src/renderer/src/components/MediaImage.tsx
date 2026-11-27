import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { mediaUrl } from '@shared/media'
import { mediaRefs, parse, plainTextOf, type RichInline } from '@shared/richText'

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

/**
 * Stand-in until the card renderer (RichText) lands: card text with its image references shown by MediaImage.
 * Text that references no image is returned exactly as before (plain, as written); otherwise each block is shown
 * as plain text with its images in place.
 */
export function MediaText({ text }: { text: string }) {
  if (mediaRefs(text).length === 0) return <>{text}</>
  const blocks = parse(text)
  return (
    <>
      {blocks.map((b, k) => (
        <span className="media-text-block" key={k}>
          {b.type === 'paragraph' ? inlines(b.children) : b.type === 'list' ? b.items.map((item, j) => <Fragment key={j}>{j > 0 && '\n'}{inlines(item)}</Fragment>) : b.text}
        </span>
      ))}
    </>
  )
}

function inlines(nodes: RichInline[]): ReactNode[] {
  return nodes.map((n, k) =>
    n.type === 'image' ? (
      <MediaImage key={k} hash={n.hash} alt={n.alt} />
    ) : n.type === 'strong' || n.type === 'em' ? (
      <Fragment key={k}>{inlines(n.children)}</Fragment>
    ) : n.type === 'break' ? (
      '\n'
    ) : (
      <Fragment key={k}>{plainTextOf([n])}</Fragment>
    )
  )
}
