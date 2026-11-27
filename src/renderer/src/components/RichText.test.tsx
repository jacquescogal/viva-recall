import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { ClozeText } from './ClozeText'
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

describe('ClozeText', () => {
  const passage = (text: string, n: number, extra?: string) =>
    render(<ClozeText text={text} n={n} extra={extra} />).container.querySelector('.cloze-text') as HTMLElement

  it('draws maths inside a gap, highlighted', () => {
    const el = passage('{{c1::$E=mc^2$}} was proposed by {{c2::Einstein}}', 1)
    const marks = el.querySelectorAll('mark.cloze-gap')
    expect(marks).toHaveLength(1)
    expect(marks[0].querySelector('.katex')).toBeTruthy()
    expect(el.querySelector('.cloze-passage-filled')?.textContent).toContain(' was proposed by Einstein')
  })

  it('keeps formatting that spans a gap', () => {
    const el = passage('**The {{c1::nucleus}} holds DNA**', 1)
    const strong = el.querySelector('strong')!
    expect(strong.textContent).toBe('The nucleus holds DNA')
    expect(strong.querySelector('mark')?.textContent).toBe('nucleus')
  })

  it('formats the text inside a gap and between gaps', () => {
    const el = passage('A {{c1::**bold** word}} and *soft* {{c2::$x$}}', 2, 'See **page 4**')
    expect(el.querySelector('mark strong')).toBeNull()
    expect(el.querySelector('strong')?.textContent).toBe('bold')
    expect(el.querySelector('em')?.textContent).toBe('soft')
    expect(el.querySelector('mark .katex')).toBeTruthy()
    expect(el.querySelector('.cloze-extra-text strong')?.textContent).toBe('page 4')
  })

  it('shows maths that crosses a gap boundary as its source', () => {
    const el = passage('$E={{c1::mc^2}}$', 1)
    expect(el.querySelector('.katex')).toBeNull()
    expect(el.querySelector('.cloze-passage-filled')?.textContent).toBe('$E=mc^2$')
    expect(el.querySelector('mark')?.textContent).toBe('mc^2')
  })

  it('puts a gap back literally inside code', () => {
    const el = passage('Run `ls {{c1::-la}}` now', 1)
    const code = el.querySelector('code.rt-code')!
    expect(code.textContent).toBe('ls -la')
    expect(code.querySelector('mark')?.textContent).toBe('-la')
  })

  it('keeps plain passages as before', () => {
    const el = passage('The {{c1::mitochondria}} makes {{c2::ATP}}.\nNew line', 1)
    expect(el.querySelector('.cloze-passage-filled')?.textContent).toBe('The mitochondria makes ATP.New line')
    expect(el.querySelectorAll('br')).toHaveLength(1)
    expect([...el.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['mitochondria'])
  })

  it('falls back to formatting each fragment when the passage holds a placeholder character', () => {
    const el = passage('\uE000 **a** {{c1::*b*}}', 1)
    expect(el.querySelector('.cloze-passage-filled')?.textContent).toBe('\uE000 a b')
    expect(el.querySelector('mark em')?.textContent).toBe('b')
  })

  it('never creates elements from HTML in a passage', () => {
    const el = passage('<img src=x onerror=alert(1)> {{c1::<b>x</b>}}', 1)
    expect(el.querySelectorAll('img, b')).toHaveLength(0)
    expect(el.textContent).toBe('<img src=x onerror=alert(1)> <b>x</b>')
  })
})
