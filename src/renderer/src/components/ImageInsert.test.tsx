import { useRef, useState } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MEDIA_MAX_BYTES, MEDIA_TOO_LARGE, MEDIA_UNSUPPORTED } from '@shared/media'
import { ipcError, stubApi } from '../testing/api'
import { settle } from '../testing/settle'
import { IMAGE_ADD_IGNORED, ImageTools, useImageInsert } from './ImageInsert'

const HASH = 'ab'.repeat(32)
const OTHER = 'cd'.repeat(32)
const REF = `![](media:${HASH})`
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]
const png = (name = 'image.png') => new File([new Uint8Array(PNG)], name, { type: 'image/png' })

/** Two fields, as an editor wires them: Question and Answer. */
function Editor() {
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
      <ImageTools images={images} />
    </div>
  )
}

const field = (name: string) => screen.getByLabelText(name) as HTMLTextAreaElement
const mount = (stubs: Parameters<typeof stubApi>[0] = {}) => {
  const api = stubApi({ 'media:add': () => HASH, 'media:pickImage': () => OTHER, ...stubs })
  render(<Editor />)
  return { api, user: userEvent.setup() }
}
const paste = (el: HTMLElement, files: File[]) => fireEvent.paste(el, { clipboardData: { files, types: files.length ? ['Files'] : ['text/plain'] } })
const drop = (el: HTMLElement, files: File[]) => fireEvent.drop(el, { dataTransfer: { files, types: ['Files'] } })

/**
 * A media:add stub that answers only when released. An add reads the file before it calls the store (jsdom's
 * FileReader takes two setImmediate turns), so a test waits for `reached()` before it releases the add or checks
 * what happens while it is pending, rather than hoping one macrotask was enough. Releasing an add that has not
 * reached the store yet throws instead of silently doing nothing.
 */
function heldAdd() {
  let answer: ((hash: string) => void) | undefined
  let reach: () => void = () => {}
  const reachedStore = new Promise<void>((r) => (reach = r))
  return {
    stubs: {
      'media:add': () =>
        new Promise<string>((r) => {
          answer = r
          reach()
        })
    },
    reached: () => act(() => reachedStore),
    release: (hash: string) => {
      if (!answer) throw new Error('media:add has not been called yet')
      answer(hash)
    }
  }
}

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

  it('draws gap markup as written: no gap is filled in or highlighted', async () => {
    const { user } = mount()
    await user.click(field('Question'))
    await user.paste('The capital is {{c1::Paris}}.')
    await user.click(screen.getByRole('button', { name: 'Preview' }))
    const region = screen.getByRole('region', { name: 'Preview' })
    expect(region.textContent).toContain('The capital is {{c1::Paris}}.')
    expect(region.querySelector('mark')).toBeNull()
  })
})

describe('typing while an image is being added', () => {
  it('keeps what was typed and puts the reference at the caret as it is when the store answers', async () => {
    const held = heldAdd()
    const { user } = mount(held.stubs)
    const q = field('Question')
    await user.type(q, 'ab')
    q.setSelectionRange(1, 1)
    paste(q, [png()])
    await held.reached()
    // The field stays editable: typing goes in at the caret while the add is pending.
    await user.type(q, 'XY', { initialSelectionStart: 1, initialSelectionEnd: 1 })
    expect(q.value).toBe('aXYb')
    expect(q.readOnly).toBe(false)
    await act(async () => held.release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(`aXY${REF}b`))
    expect(q.selectionStart).toBe(3 + REF.length)
  })

  it('a caret moved during the add (text typed earlier in the field) still gets the reference where the caret is', async () => {
    const held = heldAdd()
    const { user } = mount(held.stubs)
    const q = field('Question')
    await user.type(q, 'one two')
    paste(q, [png()])
    await held.reached()
    await user.type(q, 'zero ', { initialSelectionStart: 0, initialSelectionEnd: 0 })
    expect(q.value).toBe('zero one two')
    await act(async () => held.release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(`zero ${REF}one two`))
    // Nothing typed was lost or split.
    expect(q.value.replace(REF, '')).toBe('zero one two')
  })
})

describe('busy', () => {
  it('ignores a second image while one is being added', async () => {
    const held = heldAdd()
    const { api } = mount(held.stubs)
    const q = field('Question')
    paste(q, [png()])
    paste(q, [png()])
    await held.reached()
    await settle()
    expect(api.callsTo('media:add')).toHaveLength(1)
    await act(async () => held.release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(REF))
  })

  it('announces a second paste, drop or Insert image… during an add as ignored, each time, in the polite status line', async () => {
    const held = heldAdd()
    const { api, user } = mount(held.stubs)
    const q = field('Question')
    paste(q, [png()])
    await held.reached()
    const live = screen.getByText('Adding image…').parentElement!
    expect(live.getAttribute('aria-live')).toBe('polite')
    const added: string[] = []
    const observer = new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) added.push(n.textContent ?? '')
    })
    observer.observe(live, { childList: true, subtree: true })
    paste(q, [png()])
    await settle()
    expect(live.textContent).toBe(IMAGE_ADD_IGNORED)
    drop(field('Answer'), [png()])
    await user.click(screen.getByRole('button', { name: 'Insert image…' }))
    await settle()
    observer.disconnect()
    expect(added.filter((t) => t === IMAGE_ADD_IGNORED)).toHaveLength(3)
    expect(api.callsTo('media:add')).toHaveLength(1)
    expect(api.callsTo('media:pickImage')).toEqual([])
    await act(async () => held.release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(REF))
    expect(live.textContent).toBe('Image added to Question.')
  })
})

describe('focus after an add', () => {
  const pending = heldAdd

  it('is not pulled back when the user Tabbed to another control during the add', async () => {
    const p = pending()
    const { user } = mount(p.stubs)
    const q = field('Question')
    await user.click(q)
    paste(q, [png()])
    await p.reached()
    await user.tab()
    const answer = field('Answer')
    expect(document.activeElement).toBe(answer)
    await act(async () => p.release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(REF))
    await settle()
    expect(document.activeElement).toBe(answer)
    // The caret still went after the reference, for when the user comes back.
    expect(q.selectionStart).toBe(REF.length)
  })

  it('is not pulled back from a control outside the editor (e.g. Preview)', async () => {
    const p = pending()
    const { user } = mount(p.stubs)
    paste(field('Answer'), [png()])
    await p.reached()
    const toggle = screen.getByRole('button', { name: 'Preview' })
    toggle.focus()
    await user.keyboard('{Enter}')
    await act(async () => p.release(HASH))
    await vi.waitFor(() => expect(field('Answer').value).toBe(REF))
    await settle()
    expect(document.activeElement).toBe(toggle)
  })

  it('goes into the field when focus is still there or on nothing (the body)', async () => {
    const p = pending()
    mount(p.stubs)
    const a = field('Answer')
    paste(a, [png()])
    await p.reached()
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(document.activeElement).toBe(document.body)
    await act(async () => p.release(HASH))
    await vi.waitFor(() => expect(a.value).toBe(REF))
    expect(document.activeElement).toBe(a)
    expect([a.selectionStart, a.selectionEnd]).toEqual([REF.length, REF.length])
  })

  it('is not pulled back to the field when the control the user moved to is removed (focus fell to the body)', async () => {
    const held = heldAdd()
    stubApi(held.stubs)
    function WithRemovable() {
      const [q, setQ] = useState('')
      const [shown, setShown] = useState(true)
      const qRef = useRef<HTMLTextAreaElement>(null)
      const images = useImageInsert([{ key: 'q', label: 'Question', ref: qRef, value: q, set: setQ }])
      return (
        <div>
          <textarea aria-label="Question" ref={qRef} value={q} onChange={(e) => setQ(e.target.value)} {...images.bind('q')} />
          {shown && (
            <button type="button" onClick={() => setShown(false)}>
              Goes away
            </button>
          )}
          <ImageTools images={images} />
        </div>
      )
    }
    render(<WithRemovable />)
    const user = userEvent.setup()
    const q = field('Question')
    await user.click(q)
    paste(q, [png()])
    await held.reached()
    await user.tab()
    const gone = screen.getByRole('button', { name: 'Goes away' })
    expect(document.activeElement).toBe(gone)
    await user.keyboard('{Enter}')
    expect(screen.queryByRole('button', { name: 'Goes away' })).toBeNull()
    expect(document.activeElement).toBe(document.body)
    await act(async () => held.release(HASH))
    await vi.waitFor(() => expect(q.value).toBe(REF))
    await settle()
    expect(document.activeElement).toBe(document.body)
    expect(q.selectionStart).toBe(REF.length)
  })
})

describe('target field gone', () => {
  it('inserts nothing and clears "Adding image…" when the field is removed during the add', async () => {
    const held = heldAdd()
    stubApi(held.stubs)
    function OneOrTwo() {
      const [two, setTwo] = useState(true)
      const [q, setQ] = useState('')
      const [a, setA] = useState('')
      const qRef = useRef<HTMLTextAreaElement>(null)
      const aRef = useRef<HTMLTextAreaElement>(null)
      const images = useImageInsert([
        { key: 'q', label: 'Question', ref: qRef, value: q, set: setQ },
        ...(two ? [{ key: 'a', label: 'Answer', ref: aRef, value: a, set: setA }] : [])
      ])
      return (
        <div>
          <textarea aria-label="Question" ref={qRef} value={q} onChange={(e) => setQ(e.target.value)} {...images.bind('q')} />
          {two && <textarea aria-label="Answer" ref={aRef} value={a} onChange={(e) => setA(e.target.value)} {...images.bind('a')} />}
          <button type="button" onClick={() => setTwo(false)}>
            One field
          </button>
          <ImageTools images={images} />
        </div>
      )
    }
    render(<OneOrTwo />)
    paste(field('Answer'), [png()])
    // Removed only once the add has read the file and reached the store, so it is the store's answer that finds the
    // field gone (releasing before then would answer nothing and leave the add pending for good).
    await held.reached()
    expect(screen.getByText('Adding image…')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'One field' }))
    await act(async () => held.release(HASH))
    await settle()
    expect(screen.queryByText('Adding image…')).toBeNull()
    expect(field('Question').value).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
