import { useRef, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MEDIA_MAX_BYTES, MEDIA_TOO_LARGE, MEDIA_UNSUPPORTED } from '@shared/media'
import { ipcError, stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { ClozePreview, ImageTools, useImageInsert } from './ImageInsert'

const HASH = 'ab'.repeat(32)
const OTHER = 'cd'.repeat(32)
const REF = `![](media:${HASH})`
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]
const png = (name = 'image.png') => new File([new Uint8Array(PNG)], name, { type: 'image/png' })

/** Two fields, as an editor wires them: Question and Answer. */
function Editor({ cloze = false }: { cloze?: boolean }) {
  const [q, setQ] = useState('')
  const [a, setA] = useState('')
  const qRef = useRef<HTMLTextAreaElement>(null)
  const aRef = useRef<HTMLTextAreaElement>(null)
  const images = useImageInsert([
    { key: 'q', label: 'Question', ref: qRef, value: q, set: setQ },
    { key: 'a', label: 'Answer', ref: aRef, value: a, set: setA }
  ])
  return (
    <div>
      <label>
        Question
        <textarea ref={qRef} value={q} onChange={(e) => setQ(e.target.value)} {...images.bind('q')} />
      </label>
      <label>
        Answer
        <textarea ref={aRef} value={a} onChange={(e) => setA(e.target.value)} {...images.bind('a')} />
      </label>
      <ImageTools images={images} preview={cloze ? <ClozePreview passage={q} extra={a} /> : undefined} />
    </div>
  )
}

const field = (name: string) => screen.getByLabelText(name) as HTMLTextAreaElement
const mount = (stubs: Parameters<typeof stubApi>[0] = {}, cloze = false) => {
  const api = stubApi({ 'media:add': () => HASH, 'media:pickImage': () => OTHER, ...stubs })
  render(<Editor cloze={cloze} />)
  return { api, user: userEvent.setup() }
}
const paste = (el: HTMLElement, files: File[]) => fireEvent.paste(el, { clipboardData: { files, types: files.length ? ['Files'] : ['text/plain'] } })
const drop = (el: HTMLElement, files: File[]) => fireEvent.drop(el, { dataTransfer: { files, types: ['Files'] } })

describe('useImageInsert paste and drop', () => {
  it('a pasted PNG is stored and its reference inserted at the caret, replacing the selection, caret after it', async () => {
    const { api, user } = mount()
    const q = field('Question')
    await user.type(q, 'one XX two')
    q.setSelectionRange(4, 6)
    paste(q, [png()])
    await vi.waitFor(() => expect(q.value).toBe(`one ${REF} two`))
    expect(api.callsTo('media:add')).toHaveLength(1)
    expect(api.callsTo('media:add')[0][0]).toEqual(new Uint8Array(PNG))
    expect(document.activeElement).toBe(q)
    expect([q.selectionStart, q.selectionEnd]).toEqual([4 + REF.length, 4 + REF.length])
    expect(screen.getByText('Image added to Question.')).toBeTruthy()
  })

  it('a dropped image file goes into the answer: answers take images too', async () => {
    const { user } = mount()
    const a = field('Answer')
    await user.type(a, 'See ')
    drop(a, [new File([new Uint8Array([0xff, 0xd8, 0xff, 0])], 'photo.jpg', { type: 'image/jpeg' })])
    await vi.waitFor(() => expect(a.value).toBe(`See ${REF}`))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('a paste without files is an ordinary text paste and stores nothing', async () => {
    const { api, user } = mount()
    const q = field('Question')
    await user.click(q)
    await user.paste('plain text')
    expect(q.value).toBe('plain text')
    expect(api.callsTo('media:add')).toEqual([])
  })

  it('a non-image file inserts nothing, sends nothing and says why', async () => {
    const { api } = mount()
    const q = field('Question')
    drop(q, [new File(['%PDF-1.7'], 'notes.pdf', { type: 'application/pdf' })])
    expect((await screen.findByRole('alert')).textContent).toBe(`Image not added: ${MEDIA_UNSUPPORTED}`)
    expect(q.value).toBe('')
    expect(api.callsTo('media:add')).toEqual([])
  })

  it('an image over 5 MB inserts nothing and says so', async () => {
    const { api } = mount()
    const a = field('Answer')
    paste(a, [new File([new Uint8Array(MEDIA_MAX_BYTES + 1)], 'big.png', { type: 'image/png' })])
    expect((await screen.findByRole('alert')).textContent).toContain(MEDIA_TOO_LARGE)
    expect(a.value).toBe('')
    expect(api.callsTo('media:add')).toEqual([])
  })

  it('several files with one refused insert none; a refusal from the store is shown and cleared by the next add', async () => {
    let refuse = true
    const { api } = mount({ 'media:add': () => (refuse ? ipcError(MEDIA_UNSUPPORTED) : HASH) })
    const q = field('Question')
    drop(q, [png(), new File(['x'], 'a.txt', { type: 'text/plain' })])
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(api.callsTo('media:add')).toEqual([])
    // Claims to be a PNG; the store reads the bytes and refuses it.
    paste(q, [png('fake.png')])
    await vi.waitFor(() => expect(api.callsTo('media:add')).toHaveLength(1))
    expect((await screen.findByRole('alert')).textContent).toBe(`Image not added: ${MEDIA_UNSUPPORTED}`)
    expect(q.value).toBe('')
    refuse = false
    paste(q, [png(), png()])
    await vi.waitFor(() => expect(q.value).toBe(`${REF} ${REF}`))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('Insert image…', () => {
  it('inserts the chosen image into the field that last had focus and puts focus back there', async () => {
    const { api, user } = mount()
    const a = field('Answer')
    await user.type(a, 'ab')
    a.setSelectionRange(1, 1)
    await user.tab()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Insert image…' }))
    await user.keyboard('{Enter}')
    const ref = `![](media:${OTHER})`
    await vi.waitFor(() => expect(a.value).toBe(`a${ref}b`))
    expect(api.callsTo('media:pickImage')).toEqual([[]])
    expect(document.activeElement).toBe(a)
    expect(a.selectionStart).toBe(1 + ref.length)
  })

  it('goes into the first field when none had focus; a cancelled dialog changes nothing and keeps focus on the button', async () => {
    let pick: string | null = null
    const { user } = mount({ 'media:pickImage': () => pick })
    const button = screen.getByRole('button', { name: 'Insert image…' })
    button.focus()
    await user.keyboard('{Enter}')
    await settle()
    expect(field('Question').value).toBe('')
    expect(field('Answer').value).toBe('')
    expect(document.activeElement).toBe(button)
    pick = OTHER
    await user.keyboard('{Enter}')
    await vi.waitFor(() => expect(field('Question').value).toBe(`![](media:${OTHER})`))
    expect(document.activeElement).toBe(field('Question'))
  })

  it("shows main's refusal of the chosen file", async () => {
    const { user } = mount({ 'media:pickImage': () => ipcError(MEDIA_TOO_LARGE) })
    await user.click(screen.getByRole('button', { name: 'Insert image…' }))
    expect((await screen.findByRole('alert')).textContent).toBe(`Image not added: ${MEDIA_TOO_LARGE}`)
  })
})

describe('Preview', () => {
  it('toggles from the keyboard, reports pressed, and draws the draft with its image and maths', async () => {
    const { user } = mount()
    await user.type(field('Answer'), 'The area is $\\pi r^2$.')
    paste(field('Question'), [png()])
    await vi.waitFor(() => expect(field('Question').value).toBe(REF))
    const toggle = screen.getByRole('button', { name: 'Preview' })
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull()
    toggle.focus()
    await user.keyboard('{Enter}')
    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    const region = screen.getByRole('region', { name: 'Preview' })
    expect(region.querySelector('img.media-image')?.getAttribute('src')).toBe(`vr-media://m/${HASH}`)
    expect(region.querySelector('.katex')).toBeTruthy()
    // It follows typing.
    await user.type(field('Answer'), ' **More**')
    expect(region.querySelector('strong')?.textContent).toBe('More')
    await user.keyboard('{Shift>}{Tab}{/Shift}')
    toggle.focus()
    await user.keyboard(' ')
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
    expect(screen.queryByRole('region', { name: 'Preview' })).toBeNull()
    expect(document.activeElement).toBe(toggle)
  })

  it('a cloze preview fills every gap in, highlights none, and shows the extra', async () => {
    const { user } = mount({}, true)
    await user.click(field('Question'))
    await user.paste('The capital is {{c1::Paris}}.')
    paste(field('Answer'), [png()])
    await vi.waitFor(() => expect(field('Answer').value).toBe(REF))
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    const region = screen.getByRole('region', { name: 'Preview' })
    expect(region.textContent).toContain('The capital is Paris.')
    expect(region.querySelector('mark')).toBeNull()
    expect(region.querySelector('img.media-image')).toBeTruthy()
  })
})

describe('typing while an image is being added', () => {
  it('keeps what was typed and puts the reference at the caret as it is when the store answers', async () => {
    let release: (v: string) => void = () => {}
    const { user } = mount({ 'media:add': () => new Promise<string>((r) => (release = r)) })
    const q = field('Question')
    await user.type(q, 'ab')
    q.setSelectionRange(1, 1)
    paste(q, [png()])
    await settle()
    // The field stays editable: typing goes in at the caret while the add is pending.
    await user.type(q, 'XY', { initialSelectionStart: 1, initialSelectionEnd: 1 })
    expect(q.value).toBe('aXYb')
    expect(q.readOnly).toBe(false)
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(`aXY${REF}b`))
    expect(q.selectionStart).toBe(3 + REF.length)
  })

  it('a caret moved during the add (text typed earlier in the field) still gets the reference where the caret is', async () => {
    let release: (v: string) => void = () => {}
    const { user } = mount({ 'media:add': () => new Promise<string>((r) => (release = r)) })
    const q = field('Question')
    await user.type(q, 'one two')
    paste(q, [png()])
    await settle()
    await user.type(q, 'zero ', { initialSelectionStart: 0, initialSelectionEnd: 0 })
    expect(q.value).toBe('zero one two')
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(`zero ${REF}one two`))
    // Nothing typed was lost or split.
    expect(q.value.replace(REF, '')).toBe('zero one two')
  })
})

describe('busy', () => {
  it('ignores a second image while one is being added', async () => {
    let release: (v: string) => void = () => {}
    const { api } = mount({ 'media:add': () => new Promise<string>((r) => (release = r)) })
    const q = field('Question')
    paste(q, [png()])
    paste(q, [png()])
    await settle()
    expect(api.callsTo('media:add')).toHaveLength(1)
    await act(async () => release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(REF))
  })
})
