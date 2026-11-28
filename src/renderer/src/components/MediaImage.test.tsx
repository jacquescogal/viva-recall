import { useLayoutEffect } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MediaImage, MediaSourceContext, mediaStored } from './MediaImage'

const HASH = 'ab'.repeat(32)

describe('MediaImage', () => {
  it('loads the image from vr-media://m/<hash> with the alt text', () => {
    render(<MediaImage hash={HASH} alt="a heart" />)
    const img = screen.getByRole('img', { name: 'a heart' }) as HTMLImageElement
    expect(img.tagName).toBe('IMG')
    expect(img.getAttribute('src')).toBe(`vr-media://m/${HASH}`)
  })

  it('shows a missing-image placeholder with the alt text when the image fails to load', () => {
    render(<MediaImage hash={HASH} alt="x" />)
    fireEvent.error(screen.getByRole('img', { name: 'x' }))
    const placeholder = screen.getByRole('img', { name: 'Missing image: x' })
    expect(placeholder.tagName).toBe('SPAN')
    expect(placeholder.textContent).toBe('Missing imagex')
    expect(document.querySelector('img')).toBeNull()
  })

  it('says only "Missing image" without alt text', () => {
    render(<MediaImage hash={HASH} alt="" />)
    fireEvent.error(document.querySelector('img')!)
    expect(screen.getByRole('img', { name: 'Missing image' }).textContent).toBe('Missing image')
  })

  it('shows a new hash as an image on its first render after a missing one, never the old placeholder', () => {
    const OTHER = 'cd'.repeat(32)
    // What the DOM held at each commit of a new hash (a parent's layout effect runs after the child's commit).
    const seen: string[] = []
    function Probe({ hash }: { hash: string }) {
      useLayoutEffect(() => {
        seen.push(`${hash.slice(0, 2)}:${document.querySelector('.media-missing') ? 'placeholder' : 'image'}`)
      })
      return <MediaImage hash={hash} alt="x" />
    }
    const { rerender } = render(<Probe hash={HASH} />)
    fireEvent.error(screen.getByRole('img', { name: 'x' }))
    expect(screen.getByRole('img', { name: 'Missing image: x' })).toBeTruthy()
    seen.length = 0
    rerender(<Probe hash={OTHER} />)
    expect(seen[0]).toBe('cd:image')
    expect(seen).not.toContain('cd:placeholder')
    expect((screen.getByRole('img', { name: 'x' }) as HTMLImageElement).getAttribute('src')).toBe(`vr-media://m/${OTHER}`)
  })

  it('takes its source from a MediaSourceContext, with loading and not-in-preview placeholders', () => {
    const sources = new Map<string, string | null>([[HASH, 'data:image/png;base64,AAAA']])
    const { rerender } = render(
      <MediaSourceContext.Provider value={(h) => sources.get(h)}>
        <MediaImage hash={HASH} alt="cell" />
      </MediaSourceContext.Provider>
    )
    expect(screen.getByRole('img', { name: 'cell' }).getAttribute('src')).toBe('data:image/png;base64,AAAA')
    const OTHER = 'cd'.repeat(32)
    rerender(
      <MediaSourceContext.Provider value={(h) => sources.get(h)}>
        <MediaImage hash={OTHER} alt="cell" />
      </MediaSourceContext.Provider>
    )
    expect(screen.getByRole('img', { name: 'Loading image: cell' }).tagName).toBe('SPAN')
    sources.set(OTHER, null)
    rerender(
      <MediaSourceContext.Provider value={(h) => sources.get(h)}>
        <MediaImage hash={OTHER} alt="" />
      </MediaSourceContext.Provider>
    )
    expect(screen.getByRole('img', { name: 'Image not shown in the preview' }).textContent).toBe('Image not shown in the preview')
  })

  it('tries a hash that failed earlier again when it is shown again, and the image loads', () => {
    const OTHER = 'cd'.repeat(32)
    const { rerender } = render(<MediaImage hash={HASH} alt="x" />)
    fireEvent.error(screen.getByRole('img', { name: 'x' }))
    expect(screen.getByRole('img', { name: 'Missing image: x' })).toBeTruthy()
    rerender(<MediaImage hash={OTHER} alt="x" />)
    rerender(<MediaImage hash={HASH} alt="x" />)
    const img = screen.getByRole('img', { name: 'x' }) as HTMLImageElement
    expect(img.tagName).toBe('IMG')
    expect(img.getAttribute('src')).toBe(`vr-media://m/${HASH}`)
    // It loads this time: no placeholder comes back.
    fireEvent.load(img)
    expect(screen.queryByRole('img', { name: 'Missing image: x' })).toBeNull()
  })

  it('keeps the placeholder on unrelated re-renders, and tries again once the same image is stored again', () => {
    const HASH2 = 'ef'.repeat(32)
    const { rerender } = render(<MediaImage hash={HASH2} alt="x" />)
    fireEvent.error(screen.getByRole('img', { name: 'x' }))
    rerender(<MediaImage hash={HASH2} alt="x" />)
    expect(screen.getByRole('img', { name: 'Missing image: x' }).tagName).toBe('SPAN')
    act(() => mediaStored('12'.repeat(32)))
    expect(screen.getByRole('img', { name: 'Missing image: x' }).tagName).toBe('SPAN')
    act(() => mediaStored(HASH2))
    const img = screen.getByRole('img', { name: 'x' }) as HTMLImageElement
    expect(img.tagName).toBe('IMG')
    expect(img.getAttribute('src')).toBe(`vr-media://m/${HASH2}`)
  })
})
