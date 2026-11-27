import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mediaRef } from '@shared/richText'
import { MediaImage, MediaText } from './MediaImage'

const HASH = 'ab'.repeat(32)
const OTHER = 'cd'.repeat(32)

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

describe('MediaText', () => {
  it('leaves text without images exactly as written', () => {
    const { container } = render(<div>{<MediaText text={'**Bold** and $x$\n\nnext'} />}</div>)
    expect(container.firstElementChild!.innerHTML).toBe('**Bold** and $x$\n\nnext')
  })

  it('shows each referenced image in place, and a missing one as a placeholder while the rest keeps working', () => {
    const text = `What is ${mediaRef(HASH, 'a heart')}?\n\nAnd ${mediaRef(OTHER, 'x')}`
    render(<MediaText text={text} />)
    const heart = screen.getByRole('img', { name: 'a heart' })
    expect(heart.getAttribute('src')).toBe(`vr-media://m/${HASH}`)
    fireEvent.error(screen.getByRole('img', { name: 'x' }))
    expect(screen.getByRole('img', { name: 'Missing image: x' })).toBeTruthy()
    expect(screen.getByRole('img', { name: 'a heart' })).toBe(heart)
    expect(document.body.textContent).toContain('What is ')
  })

  it('does not show a reference inside code as an image', () => {
    render(<MediaText text={`${mediaRef(HASH, 'a')} and \`${mediaRef(OTHER, 'b')}\``} />)
    expect(screen.getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['a'])
  })
})
