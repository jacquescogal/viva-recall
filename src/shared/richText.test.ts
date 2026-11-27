import { describe, expect, it } from 'vitest'
import {
  MEDIA_REF,
  RICH_MAX_NESTING,
  escapeText,
  isMediaHash,
  mediaRef,
  mediaRefs,
  parse,
  parseInline,
  plainTextOf,
  toModelText,
  toPlainText,
  type RichBlock,
  type RichInline
} from './richText'

const A = 'a'.repeat(64)
const B = '0123456789abcdef'.repeat(4)
const text = (t: string): RichInline => ({ type: 'text', text: t })
const para = (...children: RichInline[]): RichBlock => ({ type: 'paragraph', children })
/** The inlines of a text that parses to one paragraph. */
const inl = (t: string): RichInline[] => {
  const blocks = parse(t)
  expect(blocks).toHaveLength(1)
  expect(blocks[0].type).toBe('paragraph')
  return (blocks[0] as { children: RichInline[] }).children
}

/** Every inline node of a tree, with its bold/italic depth. */
function* walk(nodes: RichInline[], depth = 0): Generator<{ node: RichInline; depth: number }> {
  for (const node of nodes) {
    yield { node, depth }
    if (node.type === 'strong' || node.type === 'em') yield* walk(node.children, depth + 1)
  }
}
const inlinesOf = (blocks: RichBlock[]): RichInline[][] =>
  blocks.flatMap((b) => (b.type === 'paragraph' ? [b.children] : b.type === 'list' ? b.items : []))
const types = (t: string): Set<string> => new Set(inlinesOf(parse(t)).flatMap((n) => [...walk(n)].map((w) => w.node.type)))

describe('paragraphs and line breaks', () => {
  it('keeps a single newline as a break', () => {
    expect(parse('line one\nline two')).toEqual([para(text('line one'), { type: 'break' }, text('line two'))])
    expect(parse('a\r\nb')).toEqual([para(text('a'), { type: 'break' }, text('b'))])
  })

  it('separates paragraphs on blank lines, several counting as one', () => {
    expect(parse('first\n\nsecond')).toEqual([para(text('first')), para(text('second'))])
    expect(parse('first\n \n\n\t\nsecond')).toEqual([para(text('first')), para(text('second'))])
    expect(parse('')).toEqual([])
    expect(parse('\n\n')).toEqual([])
  })
})

describe('bold and italic', () => {
  it('reads bold and both italic markers', () => {
    expect(inl('a **strong** and *soft* and _also soft_ word')).toEqual([
      text('a '),
      { type: 'strong', children: [text('strong')] },
      text(' and '),
      { type: 'em', children: [text('soft')] },
      text(' and '),
      { type: 'em', children: [text('also soft')] },
      text(' word')
    ])
  })

  it('nests bold and italic', () => {
    expect(inl('*a **b** c*')).toEqual([
      { type: 'em', children: [text('a '), { type: 'strong', children: [text('b')] }, text(' c')] }
    ])
    expect(inl('***both***')).toEqual([{ type: 'em', children: [{ type: 'strong', children: [text('both')] }] }])
  })

  it('leaves markers inside a word or next to a space as text', () => {
    for (const t of ['2*3*4', 'snake_case_name', 'a * b * c', 'un**believ**able', '* not *'])
      expect(inl(t)).toEqual([text(t)])
  })

  it('reads an emoji beside a marker as one symbol', () => {
    expect(inl('**Well done**🎉')).toEqual([{ type: 'strong', children: [text('Well done')] }, text('🎉')])
    expect(inl('😀*x*')).toEqual([text('😀'), { type: 'em', children: [text('x')] }])
    expect(inl('🎉**yes**🎉')).toEqual([text('🎉'), { type: 'strong', children: [text('yes')] }, text('🎉')])
    // A letter outside the basic plane is still a letter: no emphasis inside a word.
    expect(inl('𝐱*y*𝐱')).toEqual([text('𝐱*y*𝐱')])
    // A lone surrogate stays a character of its own and never throws.
    expect(inl('\uD83C*x*')).toEqual([text('\uD83C*x*')])
  })

  it('leaves an unmatched marker as text', () => {
    expect(inl('**not closed')).toEqual([text('**not closed')])
    expect(inl('*a **b*')).toEqual([text('*a *'), { type: 'em', children: [text('b')] }])
  })
})

describe('inline code and code blocks', () => {
  it('keeps code literal', () => {
    expect(inl('run `a *b* $c$` now')).toEqual([text('run '), { type: 'code', text: 'a *b* $c$' }, text(' now')])
    expect(inl('`` a ` b ``')).toEqual([{ type: 'code', text: 'a ` b' }])
    expect(inl('`\\`')).toEqual([{ type: 'code', text: '\\' }])
    expect(inl('`unclosed')).toEqual([text('`unclosed')])
  })

  it('reads a fenced code block with its language', () => {
    expect(parse('```py\nx = 1\n**y**\n```')).toEqual([{ type: 'code_block', lang: 'py', text: 'x = 1\n**y**' }])
    expect(parse('before\n````\na\n```\n````\nafter')).toEqual([
      para(text('before')),
      { type: 'code_block', lang: '', text: 'a\n```' },
      para(text('after'))
    ])
  })

  it('reads an unclosed fence as text', () => {
    const blocks = parse('```\nx = 1')
    expect(blocks.some((b) => b.type === 'code_block')).toBe(false)
    expect(blocks).toEqual([para(text('```'), { type: 'break' }, text('x = 1'))])
  })
})

describe('lists', () => {
  it('starts a bulleted list after a paragraph line', () => {
    expect(parse('Steps:\n- mix\n- *bake*')).toEqual([
      para(text('Steps:')),
      { type: 'list', ordered: false, start: 1, items: [[text('mix')], [{ type: 'em', children: [text('bake')] }]] }
    ])
  })

  it('starts a numbered list only at 1, later items numbered freely', () => {
    expect(parse('1. first\n5. second')).toEqual([
      { type: 'list', ordered: true, start: 1, items: [[text('first')], [text('second')]] }
    ])
    expect(parse('3. third\n4. fourth')).toEqual([para(text('3. third'), { type: 'break' }, text('4. fourth'))])
  })

  it('keeps a card starting with a year as text', () => {
    expect(parse('1066. Battle of Hastings')).toEqual([para(text('1066. Battle of Hastings'))])
    expect(parse('Dates:\n\n1066. Battle of Hastings')).toEqual([para(text('Dates:')), para(text('1066. Battle of Hastings'))])
  })

  it('splits lists of different kinds and ends a list at a plain line', () => {
    expect(parse('- a\n1. b\nc').map((b) => b.type)).toEqual(['list', 'list', 'paragraph'])
  })

  it('does not read a year inside a paragraph as a list', () => {
    expect(parse('It ended in\n1984. Then peace')).toEqual([
      para(text('It ended in'), { type: 'break' }, text('1984. Then peace'))
    ])
    expect(parse('Order:\n1. first').map((b) => b.type)).toEqual(['paragraph', 'list'])
    expect(parse('-5 degrees\n\\- not an item')).toEqual([
      para(text('-5 degrees'), { type: 'break' }, text('- not an item'))
    ])
  })
})

describe('maths', () => {
  it('reads inline maths among formatting', () => {
    expect(inl('Solve $x^2 = 4$ and **show** working')).toEqual([
      text('Solve '),
      { type: 'math', tex: 'x^2 = 4', display: false },
      text(' and '),
      { type: 'strong', children: [text('show')] },
      text(' working')
    ])
  })

  it('keeps prices as text', () => {
    expect(inl('It costs $5 and $10')).toEqual([text('It costs $5 and $10')])
    expect(inl('$ x$ and $x $ and $x$5')).toEqual([text('$ x$ and $x $ and $x$5')])
  })

  it('reads display maths, also across single newlines', () => {
    expect(inl('$$\\int_0^1 x\\,dx$$')).toEqual([{ type: 'math', tex: '\\int_0^1 x\\,dx', display: true }])
    expect(inl('$$\nx^2\n$$')).toEqual([{ type: 'math', tex: 'x^2', display: true }])
  })

  it('reads an unclosed or empty $$ as text', () => {
    expect(inl('$$x + 1')).toEqual([text('$$x + 1')])
    expect(inl('$$ $$')).toEqual([text('$$ $$')])
  })

  it('pairs dollars by the rules even across a price', () => {
    expect(inl('cost $3, tax $4$')).toEqual([text('cost '), { type: 'math', tex: '3, tax $4', display: false }])
  })

  it('retries inline maths after a failed $$', () => {
    expect(inl('$$x$')).toEqual([text('$'), { type: 'math', tex: 'x', display: false }])
  })

  it('does not close maths on an escaped dollar', () => {
    expect(inl('$a \\$ b$')).toEqual([{ type: 'math', tex: 'a \\$ b', display: false }])
  })
})

describe('escapes and HTML', () => {
  it('makes escaped punctuation literal', () => {
    expect(inl('\\$5, \\*not italic\\* and \\\\')).toEqual([text('$5, *not italic* and \\')])
    expect(inl('a\\b \\_x\\_')).toEqual([text('a\\b _x_')])
  })

  it('never reads HTML', () => {
    expect(inl('<b>hi</b>')).toEqual([text('<b>hi</b>')])
    expect(toPlainText('<script>alert(1)</script>')).toBe('<script>alert(1)</script>')
  })

  it('produces no maths, italic or HTML for the plain examples', () => {
    for (const t of ['It costs $5 and $10', '2*3*4', '<b>hi</b>']) {
      expect([...types(t)]).toEqual(['text'])
      expect(toPlainText(t)).toBe(t)
      expect(toModelText(t)).toBe(t)
    }
  })
})

describe('image references', () => {
  it('reads an image reference', () => {
    expect(inl(`See ![heart](media:${A}) here`)).toEqual([text('See '), { type: 'image', alt: 'heart', hash: A }, text(' here')])
    expect(inl(`![a \\] b](media:${A})`)).toEqual([{ type: 'image', alt: 'a ] b', hash: A }])
  })

  it('leaves a malformed reference as text', () => {
    for (const hash of [A.slice(1), A.toUpperCase(), `${A.slice(1)}g`, `${A}0`]) {
      const t = `See ![heart](media:${hash}) here`
      expect(inl(t)).toEqual([text(t)])
      expect(mediaRefs(t)).toEqual([])
      expect(toModelText(t)).toBe(t)
    }
    expect(inl(`![a\nb](media:${A})`).some((n) => n.type === 'image')).toBe(false)
    expect(inl(`![x](https://example.com/a.png)`)).toEqual([text('![x](https://example.com/a.png)')])
  })

  it('builds references that parse back', () => {
    const ref = mediaRef(A, 'a [weird] \\ alt\nline')
    expect(inl(ref)).toEqual([{ type: 'image', alt: 'a [weird] \\ alt line', hash: A }])
    expect(mediaRef(B)).toBe(`![](media:${B})`)
    expect(() => mediaRef('abc')).toThrow()
    expect(isMediaHash(A)).toBe(true)
    expect(isMediaHash(A.toUpperCase())).toBe(false)
    expect(MEDIA_REF.exec(`x ![heart](media:${A}) y`)?.slice(1)).toEqual(['heart', A])
    expect(MEDIA_REF.exec(`![heart](media:${A.slice(1)})`)).toBeNull()
  })
})

describe('plain-text view', () => {
  it('drops markers and shows maths as source', () => {
    expect(toPlainText('Solve $x^2 = 4$ and **show** working')).toBe('Solve x^2 = 4 and show working')
    expect(toPlainText('`code` and _it_ and $$y$$')).toBe('code and it and y')
  })

  it('shows images by alt', () => {
    expect(toPlainText(`See ![heart](media:${A}) here`)).toBe('See [image: heart] here')
    expect(toPlainText(`![  ](media:${A})`)).toBe('[image]')
  })

  it('keeps breaks, list markers and separates blocks', () => {
    expect(toPlainText('a\nb\n\n- x\n- y\n\n2. p\n3. q\n\n```\ncode\n```')).toBe('a\nb\n\n- x\n- y\n\n2. p\n3. q\n\ncode')
    expect(plainTextOf(parseInline('**a**\nb'))).toBe('a\nb')
  })

  it('numbers numbered items by position from 1', () => {
    expect(toPlainText('1. first\n5. second\n- tip')).toBe('1. first\n2. second\n\n- tip')
  })
})

describe('model-text view', () => {
  it('describes images and keeps everything else as source', () => {
    expect(toModelText(`See ![heart](media:${A}) here`)).toBe('See [Image: heart] here')
    expect(toModelText(`![](media:${A}) and ![ x ](media:${B})`)).toBe('[Image] and [Image: x]')
    expect(toModelText('Solve $x^2$ and **show** it')).toBe('Solve $x^2$ and **show** it')
    expect(toModelText(`a\r\n\n- ![i](media:${A})\n`)).toBe('a\r\n\n- [Image: i]\n')
  })

  it('leaves references inside code as written', () => {
    const t = `\`![a](media:${A})\`\n\n\`\`\`\n![b](media:${B})\n\`\`\``
    expect(toModelText(t)).toBe(t)
    expect(mediaRefs(t)).toEqual([])
  })
})

describe('mediaRefs', () => {
  it('lists each hash once in order', () => {
    expect(mediaRefs(`![1](media:${A}) **![2](media:${B})**\n- ![3](media:${A})`)).toEqual([A, B])
    expect(mediaRefs(`See ![heart](media:${A}) here`)).toEqual([A])
    expect(mediaRefs('no images')).toEqual([])
  })
})

describe('cloze gaps', () => {
  it('passes gap syntax through unchanged', () => {
    const t = 'The {{c1::mitochondria::organelle}} makes {{c2::ATP}}'
    expect(toPlainText(t)).toBe(t)
    expect(toModelText(t)).toBe(t)
    expect(inl(t)).toEqual([text(t)])
  })

  it('parses a gap fragment', () => {
    expect(parseInline('**ATP**')).toEqual([{ type: 'strong', children: [text('ATP')] }])
    expect(parseInline('- not a list\n1. nor this')).toEqual([text('- not a list'), { type: 'break' }, text('1. nor this')])
    expect(parseInline('')).toEqual([])
  })
})

describe('robustness', () => {
  /** Deterministic PRNG (mulberry32), so a failing fuzz case reproduces. */
  const rng = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const PIECES = ['*', '**', '_', '`', '```', '$', '$$', '\\', '!', '[', ']', '(', ')', '](media:', A, 'a', 'b', '2', ' ', ' ', '\n', '\n\n', '\r\n', '- ', '1. ', '{{c1::', '}}', '<b>', 'é', '😀']

  /** Tree invariants: bounded depth, no empty or multi-line text, adjacent top-level text merged. */
  const checkTree = (blocks: RichBlock[]): void => {
    const problems: string[] = []
    for (const nodes of inlinesOf(blocks)) {
      for (const { node, depth } of walk(nodes)) {
        if (depth > RICH_MAX_NESTING) problems.push(`depth ${depth}`)
        if (node.type === 'text' && (!node.text || node.text.includes('\n'))) problems.push(JSON.stringify(node.text))
      }
      nodes.forEach((n, k) => {
        if (k && n.type === 'text' && nodes[k - 1].type === 'text') problems.push('unmerged text')
      })
    }
    expect(problems).toEqual([])
  }

  it('never throws on random marker soup', () => {
    const next = rng(42)
    for (let k = 0; k < 3000; k++) {
      let t = ''
      const len = Math.floor(next() * 60)
      for (let j = 0; j < len; j++) t += PIECES[Math.floor(next() * PIECES.length)]
      const blocks = parse(t)
      checkTree(blocks)
      expect(typeof toPlainText(t)).toBe('string')
      expect(typeof toModelText(t)).toBe('string')
      expect(Array.isArray(mediaRefs(t))).toBe(true)
      expect(Array.isArray(parseInline(t))).toBe(true)
    }
  })

  /** Adversarial shapes, each built from `n` repetitions of its unit. */
  const SHAPES: ((n: number) => string)[] = [
    (n) => `$$${'a $'.repeat(n)}`,
    (n) => '*a '.repeat(n),
    (n) => '_a_'.repeat(n),
    (n) => '**_*'.repeat(n),
    (n) => Array.from({ length: n }, (_, k) => `${'`'.repeat((k % 40) + 1)}x`).join(''),
    (n) => `${'**a '.repeat(n)}x${' a**'.repeat(n)}`,
    (n) => `${'*a '.repeat(n)}x${' a**'.repeat(n)}`,
    (n) => '!['.repeat(n),
    (n) => `${'![a\\['.repeat(n)}](media:${A})`,
    (n) => '```a\n'.repeat(n),
    (n) => '- a\n1. b\n2) c\n'.repeat(n),
    (n) => `${'\\'.repeat(n)}$x$`,
    (n) => '$x $'.repeat(n),
    (n) => '$$x$'.repeat(n)
  ]
  /** Every shape at about `chars` characters. */
  const adversarial = (chars: number): string[] =>
    SHAPES.map((shape) => shape(Math.ceil(chars / (shape(100).length / 100))))

  it('falls back to text on unterminated $$ and deep nesting', () => {
    expect(toPlainText(`$$${'a $'.repeat(1000)}`)).toBe(`$$${'a $'.repeat(1000)}`)
    const deep = `${'**a '.repeat(200)}x${' a**'.repeat(200)}`
    const blocks = parse(deep)
    checkTree(blocks)
    const maxDepth = Math.max(...[...walk(inlinesOf(blocks)[0])].map((w) => w.depth))
    expect(maxDepth).toBe(RICH_MAX_NESTING)
    const plain = toPlainText(deep)
    expect(plain.split('**').length - 1).toBe(2 * (200 - RICH_MAX_NESTING))
    expect(plain.replace(/\*/g, '')).toBe(deep.replace(/\*/g, ''))
  })

  it('parses long adversarial inputs in linear time', () => {
    for (const t of adversarial(20_000)) checkTree(parse(t))
    // An absolute budget rather than a ratio, so timer noise can't make it flaky: ~200k characters per shape take
    // this parser around a second in all, while a quadratic parser would need minutes. The budget is well under the
    // test's own timeout, so a slow machine fails on the budget with a clear message rather than timing out.
    const inputs = adversarial(200_000)
    const t0 = performance.now()
    for (const t of inputs) {
      parse(t)
      toModelText(t)
    }
    expect(performance.now() - t0).toBeLessThan(20_000)
  }, 60_000)
})

describe('escapeText', () => {
  const tricky = [
    'It costs $5 and $10',
    '$x$ and $$y$$',
    '**not bold** and *not italic* and _not_ __either__',
    '2*3*4 = snake_case',
    '`not code` and ```',
    '```js\nconst x = 1\n```',
    '- not a list\n1. not numbered\n  - indented\n12. twelve',
    `![alt](media:${A}) is text`,
    'a \\ backslash \\$ and \\*',
    'trailing backslash \\',
    '<b>hi</b> & <img src="x.png">',
    '{{c1::Paris}} stays a gap',
    'mixed: \\(x\\) [link](url) !important',
    'emoji 😀*x*😀 and \u00e9_t_\u00e9',
    'line one\nline two'
  ]

  it('round-trips plain text through the parser', () => {
    for (const x of tricky) {
      const src = escapeText(x)
      expect(toPlainText(src)).toBe(x)
      expect([...types(src)].filter((t) => t !== 'text' && t !== 'break')).toEqual([])
    }
  })

  it('round-trips random punctuation-heavy text', () => {
    const alphabet = 'ab 1.-*_$`\\![]()<>{}:~#\n'
    let seed = 7
    const rand = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    for (let n = 0; n < 2000; n++) {
      let x = ''
      const len = Math.floor(rand() * 30)
      for (let i = 0; i < len; i++) x += alphabet[Math.floor(rand() * alphabet.length)]
      // Blank lines, whitespace-only lines and edge newlines are normalised by the paragraph rules, not escapes.
      x = x.replace(/\n[ \t]*(?=\n)/g, '\n').replace(/\n[ \t]*\n/g, '\n')
      x = x.split('\n').filter((l) => l.trim()).join('\n')
      expect(toPlainText(escapeText(x))).toBe(x)
    }
  })

  it('keeps ordinary text readable', () => {
    expect(escapeText('What is ATP? It’s energy (mostly).')).toBe('What is ATP? It’s energy (mostly).')
    expect(escapeText('- item\n3. step')).toBe('\\- item\n3\\. step')
    // Ten digits never start a numbered item, so the dot stays as written.
    expect(escapeText('1234567890. year')).toBe('1234567890. year')
    expect(toPlainText('1234567890. year')).toBe('1234567890. year')
  })
})
