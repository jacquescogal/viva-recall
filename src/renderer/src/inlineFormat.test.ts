import { describe, expect, it } from 'vitest'
import { parseInline, type Span } from './inlineFormat'

const t = (text: string): Span => ({ kind: 'text', text })
const b = (...children: Span[]): Span => ({ kind: 'bold', children })
const em = (...children: Span[]): Span => ({ kind: 'italic', children })
const code = (text: string): Span => ({ kind: 'code', text })

describe('parseInline', () => {
  it('plain text is one text span', () => {
    expect(parseInline('Just words.')).toEqual([t('Just words.')])
    expect(parseInline('')).toEqual([])
  })

  it('bold quote from the answer key', () => {
    expect(parseInline('The key says **“As a dwarf planet.”** In context')).toEqual([
      t('The key says '),
      b(t('“As a dwarf planet.”')),
      t(' In context')
    ])
  })

  it('italic with * and _', () => {
    expect(parseInline('this *broadens* it')).toEqual([t('this '), em(t('broadens')), t(' it')])
    expect(parseInline('this _broadens_ it')).toEqual([t('this '), em(t('broadens')), t(' it')])
  })

  it('inline code is literal', () => {
    expect(parseInline('see `kp1` and `**not bold**`')).toEqual([t('see '), code('kp1'), t(' and '), code('**not bold**')])
  })

  it('bold may contain code and italic', () => {
    expect(parseInline('**check `kp1` *now***')).toEqual([b(t('check '), code('kp1'), t(' '), em(t('now')))])
    expect(parseInline('**a `b**` c**')).toEqual([b(t('a '), code('b**'), t(' c'))])
    expect(parseInline('**a _b_ c**')).toEqual([b(t('a '), em(t('b')), t(' c'))])
  })

  it('arithmetic and stray asterisks stay literal', () => {
    expect(parseInline('2 * 3 = 6')).toEqual([t('2 * 3 = 6')])
    expect(parseInline('2 * 3 * 4')).toEqual([t('2 * 3 * 4')])
    expect(parseInline('an **unclosed bold')).toEqual([t('an **unclosed bold')])
    expect(parseInline('** spaced **')).toEqual([t('** spaced **')])
    expect(parseInline('a ` lone backtick')).toEqual([t('a ` lone backtick')])
  })

  it('identifiers with underscores stay literal', () => {
    expect(parseInline('the off_target check and fix_type')).toEqual([t('the off_target check and fix_type')])
    expect(parseInline('snake_case_name')).toEqual([t('snake_case_name')])
  })

  it('unsupported markdown and HTML stay as text', () => {
    const s = '## Heading\n- item\n[link](https://example.com) <b>hi</b> <img src=x onerror=alert(1)>'
    expect(parseInline(s)).toEqual([t(s)])
  })

  it('keeps newlines and never spans markers across them', () => {
    expect(parseInline('**a\nb**')).toEqual([t('**a\nb**')])
    expect(parseInline('**a**\n*b*')).toEqual([b(t('a')), t('\n'), em(t('b'))])
  })
})
