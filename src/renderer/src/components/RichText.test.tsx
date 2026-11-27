import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { mathHtml, MATH_MAX_SOURCE, RichText } from './RichText'

const HASH = 'a'.repeat(64)
const draw = (text: string, inline = false) => render(<RichText text={text} inline={inline} />).container.firstElementChild as HTMLElement

describe('RichText', () => {
  it('draws bold, italic, code, breaks and paragraphs', () => {
    const el = draw('Name the **largest** *cell* part\nwith `code`\n\nNext')
    expect(el.tagName).toBe('DIV')
    expect(el.querySelector('strong')?.textContent).toBe('largest')
    expect(el.querySelector('em')?.textContent).toBe('cell')
    expect(el.querySelector('code.rt-code')?.textContent).toBe('code')
    expect(el.querySelectorAll('br')).toHaveLength(1)
    expect([...el.querySelectorAll('p.rt-p')].map((p) => p.textContent)).toEqual(['Name the largest cell partwith code', 'Next'])
    expect(el.textContent).not.toContain('**')
  })

  it('draws lists and code blocks', () => {
    const el = draw('Steps:\n- mix\n- bake\n\n1. one\n2. two\n\n```\n**x**\n```')
    expect([...el.querySelectorAll('ul li')].map((li) => li.textContent)).toEqual(['mix', 'bake'])
    expect([...el.querySelectorAll('ol li')].map((li) => li.textContent)).toEqual(['one', 'two'])
    expect(el.querySelector('pre.rt-pre code')?.textContent).toBe('**x**')
  })

  it('holds only phrasing content in inline mode', () => {
    const el = draw('Steps:\n- mix\n- bake\n\n1. one\n\n```\nx\n```', true)
    expect(el.tagName).toBe('SPAN')
    expect(el.querySelectorAll('p, ul, ol, li, pre, div')).toHaveLength(0)
    expect([...el.querySelectorAll('.rt-li')].map((li) => li.textContent)).toEqual(['• mix', '• bake', '1. one'])
    expect(el.querySelector('code.rt-pre')?.textContent).toBe('x')
  })

  it('draws a fraction with KaTeX', () => {
    const el = draw('Simplify $\\frac{a}{b}$ now')
    expect(el.querySelector('.katex .mfrac')).toBeTruthy()
    // KaTeX's MathML copy gives assistive technology the formula.
    expect(el.querySelector('.katex math annotation')?.textContent).toBe('\\frac{a}{b}')
    expect(el.textContent?.startsWith('Simplify ')).toBe(true)
    expect(el.textContent?.endsWith(' now')).toBe(true)
  })

  it('labels display maths with its source', () => {
    const el = draw('$$x^2 + 1$$')
    const m = el.querySelector('.rt-math-display')!
    expect(m.getAttribute('role')).toBe('math')
    expect(m.getAttribute('aria-label')).toBe('x^2 + 1')
    expect(m.querySelector('.katex-display')).toBeTruthy()
  })

  it('shows unparseable maths as its source with the message as its title, then the rest', () => {
    for (const src of ['\\frac{1}{', 'x^{']) {
      const el = draw(`$${src}$ and more`)
      const err = el.querySelector('.katex-error')!
      expect(err.textContent).toBe(src)
      expect(err.getAttribute('title')).toMatch(/ParseError/)
      expect(el.textContent?.endsWith(' and more')).toBe(true)
    }
  })

  it('does not draw maths source over the length limit', () => {
    const long = 'x+'.repeat(MATH_MAX_SOURCE)
    const el = draw(`$${long}x$`)
    expect(el.querySelector('.katex')).toBeNull()
    const err = el.querySelector('.katex-error')!
    expect(err.textContent).toBe(`$${long}x$`)
    expect(err.getAttribute('title')).toBe('This maths is too long to draw')
    expect(mathHtml(long, false)).toBeNull()
  })

  it('never creates elements from HTML in card text', () => {
    const t = '<img src=x onerror=alert(1)> <script>alert(1)</script> <b>bold</b>'
    for (const inline of [false, true]) {
      const el = draw(t, inline)
      expect(el.querySelectorAll('img, script, b')).toHaveLength(0)
      expect(el.textContent).toBe(t)
    }
  })

  it('draws maths without links, resources, classes or styles from the source', () => {
    for (const tex of ['\\href{javascript:alert(1)}{x}', '\\url{javascript:alert(1)}', '\\includegraphics{http://example.invalid/x.png}', '\\htmlClass{evil}{x}', '\\htmlStyle{color:red}{x}', '\\htmlData{x=1}{x}', '\\htmlId{evil}{x}']) {
      const el = draw(`$${tex}$`)
      expect(el.querySelectorAll('a, img, [href], [src], .evil, #evil, [data-x]')).toHaveLength(0)
      // The source is kept only as text (KaTeX's MathML annotation), never in an attribute.
      const attrs = [...el.querySelectorAll('*')].flatMap((e) => [...e.attributes].map((a) => `${a.name}=${a.value}`))
      expect(attrs.filter((a) => /javascript:|example\.invalid|evil|color:red|data-x/.test(a))).toEqual([])
    }
  })

  it('caps sizes and macro expansion', () => {
    const el = draw('$\\rule{99999em}{1em}$')
    const styles = [...el.querySelectorAll('[style]')].map((e) => e.getAttribute('style')).join(' ')
    expect(styles).not.toContain('99999')
    expect(styles).toMatch(/20em/)
    const bomb = draw('$\\def\\a{xxxxxxxxxx}\\def\\b{\\a\\a\\a\\a\\a\\a\\a\\a\\a\\a}\\def\\c{\\b\\b\\b\\b\\b\\b\\b\\b\\b\\b}\\def\\d{\\c\\c\\c\\c\\c\\c\\c\\c\\c\\c}\\d$')
    expect(bomb.querySelector('.katex-error')?.getAttribute('title')).toMatch(/expansion/i)
  })

  it('draws an image from the media store with its alt text', () => {
    const el = draw(`See ![heart diagram](media:${HASH}) and ![](media:${HASH})`)
    const imgs = [...el.querySelectorAll('img')]
    expect(imgs.map((i) => [i.getAttribute('src'), i.getAttribute('alt')])).toEqual([
      [`vr-media://m/${HASH}`, 'heart diagram'],
      [`vr-media://m/${HASH}`, '']
    ])
  })
})
