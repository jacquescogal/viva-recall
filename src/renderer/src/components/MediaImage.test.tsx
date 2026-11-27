import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MediaImage } from './MediaImage'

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
})
