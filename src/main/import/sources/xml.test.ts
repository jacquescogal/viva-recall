import { describe, expect, it } from 'vitest'
import { decodeEntities, scanXml, XmlError, type XmlHandler } from './xml'

/** The events the scanner reports for `xml`, as short strings. */
function events(xml: string): string[] {
  const out: string[] = []
  const handler: XmlHandler = {
    open: (name, attrs, selfClosing) => out.push(`<${name}${attrs.get('v') !== undefined ? ` v=${attrs.get('v')}` : ''}${selfClosing ? '/' : ''}>`),
    close: (name) => out.push(`</${name}>`),
    text: (t) => out.push(t.value())
  }
  scanXml(xml, handler)
  return out
}

const problem = (xml: string): string | undefined => {
  try {
    scanXml(xml, {})
    return undefined
  } catch (e) {
    expect(e).toBeInstanceOf(XmlError)
    return (e as XmlError).problem
  }
}

describe('scanXml', () => {
  it('reports tags, attributes and text in order, skipping declarations, comments and instructions', () => {
    expect(events(`<?xml version="1.0"?><!-- a > b --><r><a v='x > y'>t</a><b v="1"/><![CDATA[<raw>&amp;]]></r>`)).toEqual([
      '<r>',
      '<a v=x > y>',
      't',
      '</a>',
      '<b v=1/>',
      '</b>',
      '<raw>&amp;',
      '</r>'
    ])
  })

  it('decodes only the predefined entities and numeric references', () => {
    expect(decodeEntities('&lt;&gt;&amp;&quot;&apos;&#65;&#x42;&#0;&#x110000;&nbsp;&lol9;')).toBe('<>&"\'AB��&nbsp;&lol9;')
    expect(events('<a v="&amp;&#x41;&foo;">&lt;b&gt;</a>')).toEqual(['<a v=&A&foo;>', '<b>', '</a>'])
  })

  it('refuses a document type declaration, so no entity is ever declared or expanded', () => {
    const laughs =
      '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">]><r>&lol2;</r>'
    expect(problem(laughs)).toBe('dtd')
    expect(problem('<r><!ENTITY x "y"></r>')).toBe('dtd')
  })

  it('refuses unterminated markup', () => {
    for (const xml of ['<a', '<a v="x>', '</a', '<!-- x', '<![CDATA[x', '<?pi']) expect(problem(xml), xml).toBe('malformed')
  })

  it('scans a million nested elements in linear time without recursing', () => {
    const depth = 1_000_000
    const xml = '<a>'.repeat(depth) + 'deep' + '</a>'.repeat(depth)
    let opens = 0
    let text = ''
    const started = Date.now()
    scanXml(xml, { open: () => void opens++, text: (t) => void (text += t.value()) })
    expect(opens).toBe(depth)
    expect(text).toBe('deep')
    expect(Date.now() - started).toBeLessThan(5000)
  })

  it('scans a 6 MB text run, and a tag with a 5 MB attribute value, in linear time', () => {
    const run = `<t>${'x&amp;'.repeat(1_000_000)}</t>`
    const tag = `<a v="${'y'.repeat(5_000_000)}"/>`
    const started = Date.now()
    let length = 0
    scanXml(run, { text: (t) => void (length += t.value().length) })
    let value = ''
    scanXml(tag, { open: (_n, attrs) => void (value = attrs.get('v') ?? '') })
    // Timed around the two scans only (the inputs are built first): about 0.4 s alone, about 1.3 s with four full
    // suites running at once (load average 16 on 4 cores). Rescanning for each entity or attribute character would be
    // quadratic in millions of characters: minutes.
    expect(Date.now() - started).toBeLessThan(5000)
    expect(length).toBe(2_000_000)
    expect(value.length).toBe(5_000_000)
  })
})
