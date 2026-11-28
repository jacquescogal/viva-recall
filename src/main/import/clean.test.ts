import { describe, expect, it } from 'vitest'
import { parse, toPlainText } from '@shared/richText'
import { cleanField, htmlToSource, imageSources, isCloze, makesReverseCard } from './clean'

const H = 'a'.repeat(64)
const media = (names: Record<string, string>) => (src: string) => names[src] ?? null
const src = (html: string) => htmlToSource(html).text

describe('cleanField', () => {
  it('turns an Anki HTML answer into plain lines', () => {
    expect(cleanField('Makes <b>ATP</b><br>via&nbsp;respiration [sound:atp.mp3]', true)).toEqual({
      text: 'Makes ATP\nvia respiration',
      mediaRemoved: false
    })
  })

  it('treats block closers as line breaks and collapses blank runs', () => {
    expect(cleanField('<div>One</div><div><br></div><div><br></div><div>Two</div>', true).text).toBe('One\n\nTwo')
  })

  it('drops images and reports it', () => {
    expect(cleanField('Name this organelle <img src="mito.png">', false)).toEqual({ text: 'Name this organelle', mediaRemoved: true })
  })

  it('leaves an image-only question empty', () => {
    expect(cleanField('<img src="x.png">', true).text).toBe('')
  })

  it('decodes named and numeric entities', () => {
    expect(cleanField('a &lt; b &amp;&amp; c &#8805; d &#x2192; e &bogus;', true).text).toBe('a < b && c ≥ d → e &bogus;')
  })

  it('keeps a literal < and spacing in a plain field', () => {
    expect(cleanField('  x < 3 and y > 2\n    indented  ', false)).toEqual({ text: 'x < 3 and y > 2\n    indented', mediaRemoved: false })
  })

  it('does not mistake comparisons for tags', () => {
    expect(cleanField('x<y and z>2', false).text).toBe('x<y and z>2')
  })

  it('removes sound references from plain fields too', () => {
    expect(cleanField('Hola [sound:hola.mp3]', false).text).toBe('Hola')
  })

  it('keeps cloze gap markup, hints included, while stripping HTML around and inside gaps', () => {
    expect(cleanField('The {{c1::<b>nucleus</b>}} holds&nbsp;{{c2::DNA::a <i>molecule</i>}}<br>', true).text).toBe('The {{c1::nucleus}} holds {{c2::DNA::a molecule}}')
    expect(cleanField('{{c1::x < y}} and {{c2::z}}', false).text).toBe('{{c1::x < y}} and {{c2::z}}')
  })
})

describe('isCloze', () => {
  it('detects cloze deletions in the text', () => {
    expect(isCloze('The {{c1::nucleus}} holds DNA')).toBe(true)
    expect(isCloze('What is {{this}}?')).toBe(false)
  })

  it('detects a cloze notetype', () => {
    expect(isCloze('Plain text', 'Cloze')).toBe(true)
    expect(isCloze('Plain text', 'Basic (and reversed card)')).toBe(false)
  })

  it('detects cloze deletions in the answer too', () => {
    expect(isCloze('Which bone?', undefined, 'The {{c1::femur}}')).toBe(true)
    expect(isCloze('Which bone?', undefined, 'The femur')).toBe(false)
  })
})

describe('makesReverseCard', () => {
  it('matches the reversed-card note type names only', () => {
    expect(makesReverseCard('Basic (and reversed card)')).toBe(true)
    expect(makesReverseCard('basic (optional reversed card)')).toBe(true)
    expect(makesReverseCard('Vocab (and reversed card)')).toBe(true)
    expect(makesReverseCard('Irreversible reactions')).toBe(false)
    expect(makesReverseCard('Reverse engineering')).toBe(false)
    expect(makesReverseCard('Basic')).toBe(false)
    expect(makesReverseCard(undefined)).toBe(false)
  })
})

describe('htmlToSource', () => {
  it('converts formatting, maths, images and sounds', () => {
    const r = htmlToSource('<b>Water</b> is H<sub>2</sub>O \\(x^2\\) <img src="a.png"> [sound:a.mp3]', media({ 'a.png': H }))
    expect(r.text).toBe(`**Water** is H2O $x^2$ ![](media:${H})`)
    expect(r).toMatchObject({ sounds: 1, images: ['a.png'], imagesDropped: [], formattingDropped: false })
    expect(parse(r.text)).toEqual([
      {
        type: 'paragraph',
        children: [
          { type: 'strong', children: [{ type: 'text', text: 'Water' }] },
          { type: 'text', text: ' is H2O ' },
          { type: 'math', tex: 'x^2', display: false },
          { type: 'text', text: ' ' },
          { type: 'image', alt: '', hash: H }
        ]
      }
    ])
  })

  it('converts italic, display maths and entities', () => {
    expect(src('<i>in vivo</i> and <em>vitro</em>: \\[\\frac{a}{b}\\] &amp; a &lt; b')).toBe('*in vivo* and *vitro*: $$\\frac{a}{b}$$ & a < b')
  })

  it('escapes literal formatting characters so plain text stays plain', () => {
    const t = src('Costs $5 &amp; 2*3*4 = snake_case &lt;b&gt; `x`')
    expect(toPlainText(t)).toBe('Costs $5 & 2*3*4 = snake_case <b> `x`')
    expect(parse(t)).toEqual([{ type: 'paragraph', children: [{ type: 'text', text: 'Costs $5 & 2*3*4 = snake_case <b> `x`' }] }])
  })

  it('turns blocks and breaks into lines and list items into - items', () => {
    const t = src('Steps<div>first</div><ul><li>one</li><li><b>two</b></li></ul>after<br><br>para')
    expect(t).toBe('Steps\nfirst\n- one\n- **two**\nafter\n\npara')
    expect(parse(t).map((b) => b.type)).toEqual(['paragraph', 'list', 'paragraph', 'paragraph'])
  })

  it('escapes text that would read as a list, numbered item or fence', () => {
    const t = src('<div>- not a list</div><div>1. not numbered</div><div>```</div>')
    expect(toPlainText(t)).toBe('- not a list\n1. not numbered\n```')
    expect(parse(t).every((b) => b.type === 'paragraph')).toBe(true)
  })

  it('collapses HTML whitespace and moves it outside markers', () => {
    expect(src('  a\n  b <b> bold </b>c&nbsp;&nbsp;d  ')).toBe('a b **bold** c d')
  })

  it('reopens bold across a line break and copes with misnested tags', () => {
    expect(src('<b>one<br>two</b>')).toBe('**one**\n**two**')
    expect(src('<b>a <i>b</b> c</i>')).toBe('**a *b*** *c*')
  })

  it('drops formatting the parser would not read back, keeping the text', () => {
    const r = htmlToSource('H<b>2</b>O')
    expect(r).toMatchObject({ text: 'H2O', formattingDropped: true })
    const m = htmlToSource('\\(x\\)5 and <b>bold</b>')
    expect(toPlainText(m.text)).toBe('x5 and bold')
    expect(m.formattingDropped).toBe(true)
  })

  it('keeps maths holding a dollar, or empty, as text', () => {
    expect(toPlainText(src('\\(a$b\\) and \\(\\)'))).toBe('\\(a$b\\) and \\(\\)')
  })

  it('never passes markup through', () => {
    const t = src('<script>alert(1)</script><style>b{}</style><!-- c --><span style="x">kept</span> <a href="u">link</a> <font color=red>red</font>')
    expect(t).toBe('kept link red')
    expect(src('a <unknown-tag> b </p > c')).toBe('a b\nc')
  })

  it('leaves out images that do not resolve and lists them', () => {
    const r = htmlToSource('<img src="missing.png"> text <IMG SRC=\'b&amp;c.png\'>', media({ 'b&c.png': H }))
    expect(r).toMatchObject({ text: `text ![](media:${H})`, images: ['b&c.png'], imagesDropped: ['missing.png'] })
  })

  it('keeps cloze gaps and formats inside them', () => {
    expect(src('The {{c1::<b>nucleus</b>}} holds&nbsp;{{c2::DNA::a <i>molecule</i>}}')).toBe('The {{c1::**nucleus**}} holds {{c2::DNA::a *molecule*}}')
  })

  it('always produces text the parser reads back as its plain text', () => {
    const samples = ['<b>*</b>', '<i>_x_</i>', '**<b></b>**', '<b> </b>', '$$', '<li></li>', '\\(', '<div>\\[x</div>\\]', 'a<b>b<i>c</i></b>d', '![x](media:' + H + ')']
    for (const html of samples) {
      const t = src(html)
      expect(t).not.toMatch(/<[a-z/]/i)
      expect(() => parse(t)).not.toThrow()
    }
    expect(toPlainText(src('![x](media:' + H + ')'))).toBe('![x](media:' + H + ')')
  })
})

describe('htmlToSource on hostile fields', () => {
  it('caps bold/italic nesting instead of overflowing the stack', () => {
    expect(src('<b>'.repeat(5000) + 'x')).toBe('**x**')
    expect(src('<b><b>x</b> y</b> z')).toBe('**x y** z')
    expect(src('<b>x '.repeat(20000))).toBe(`**${'x '.repeat(19999)}x**`)
    expect(toPlainText(src('<i>y '.repeat(4000)))).toBe(`${'y '.repeat(3999)}y`)
    expect(src('<b><i></b>'.repeat(5000))).toBe('')
    expect(src('<b><i>'.repeat(5000) + 'x')).toBe('***x***')
  })

  // Each was quadratic once: a closing delimiter searched for again from every opener.
  it('converts long adversarial fields in linear time', () => {
    const cases: [string, string][] = [
      ['unclosed inline maths', '\\('.repeat(150_000)],
      ['unclosed display maths', '\\['.repeat(150_000)],
      ['empty script elements', '<script></script>'.repeat(20_000)],
      ['unclosed script', '<script>'.repeat(40_000)],
      ['unclosed style, mixed case', '<StYlE>x'.repeat(30_000)],
      ['tags without a closing bracket', '<a'.repeat(150_000)],
      ['declarations without a closing bracket', '<!'.repeat(150_000)],
      ['unclosed comments', '<!--'.repeat(80_000)],
      ['unclosed img', '<img'.repeat(80_000)],
      ['unclosed sound', '[sound:'.repeat(80_000)],
      ['less-than signs in maths', '\\(' + '<'.repeat(300_000) + '\\)'],
      ['whitespace-only spans', '<b>' + ' <span> '.repeat(40_000) + 'x</b>'],
      ['entities without semicolons', '&amp'.repeat(80_000)]
    ]
    for (const [name, html] of cases) {
      const start = performance.now()
      htmlToSource(html)
      imageSources(html)
      expect(performance.now() - start, name).toBeLessThan(1500)
    }
  })

  it('never decodes an entity into a lone surrogate', () => {
    expect(src('&#xD800;&#55296;&#xDFFF;')).toBe('&#xD800;&#55296;&#xDFFF;')
    expect(cleanField('&#xD83D;', true).text).toBe('&#xD83D;')
    expect(src('&#x1F600;')).toBe('😀')
  })
})

describe('imageSources', () => {
  it('lists the image sources a field names', () => {
    expect(imageSources('<img src="a.png"> <img alt=x src=b.jpg> <img> <IMG src=\'c&amp;d.gif\'>')).toEqual(['a.png', 'b.jpg', 'c&d.gif'])
  })
})
