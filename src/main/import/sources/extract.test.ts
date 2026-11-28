import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { docxFormat } from './docx'
import { extractSource } from './extract'
import { TextBudget } from './format'
import { MAX_SOURCE_BYTES, MAX_SOURCE_CHARACTERS } from './limits'
import { docxBody, docxBytes, documentXml, pptxBytes, withDeclaredSize } from './testing/fixtures'
import { countCharacters, SourceError, type SourceErrorCode } from './types'

let work: string
beforeAll(() => {
  work = mkdtempSync(join(tmpdir(), 'vr-sources-'))
})
afterAll(() => rmSync(work, { recursive: true, force: true }))

let n = 0
/** Writes `content` to a fresh file called `name` and returns its path. */
function file(name: string, content: string | Uint8Array): string {
  const dir = join(work, String(n++))
  mkdirSync(dir)
  const path = join(dir, name)
  writeFileSync(path, content)
  return path
}

async function refusal(promise: Promise<unknown>, code: SourceErrorCode): Promise<SourceError> {
  const e = await promise.then(
    () => null,
    (err: unknown) => err
  )
  expect(e).toBeInstanceOf(SourceError)
  const err = e as SourceError
  expect(err.code, err.message).toBe(code)
  expect(err.message).not.toMatch(/anki|\.apkg|deck package|\bword\b|powerpoint/i)
  return err
}

describe('plain text', () => {
  it('reads a .txt file as one section with plain line breaks', async () => {
    const got = await extractSource(file('notes.txt', 'First line\r\nSecond line  \r\n\r\n'))
    expect(got).toEqual({ kind: 'txt', sections: [{ label: 'Whole file', text: 'First line\nSecond line' }], characters: 22 })
  })

  it('reads UTF-16 with either byte-order mark, and drops a UTF-8 one', async () => {
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Zellkern – ü', 'utf16le')])
    expect((await extractSource(file('le.txt', le))).sections[0].text).toBe('Zellkern – ü')
    const be = Buffer.from(le)
    for (let i = 0; i < be.length; i += 2) [be[i], be[i + 1]] = [be[i + 1], be[i]]
    expect((await extractSource(file('be.TXT', be))).sections[0].text).toBe('Zellkern – ü')
    expect((await extractSource(file('bom.txt', Buffer.from('﻿hi', 'utf8')))).sections[0].text).toBe('hi')
  })

  it('refuses invalid UTF-8', async () => {
    const err = await refusal(extractSource(file('latin1.txt', Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x20, 0x21]))), 'not_text')
    expect(err.message).toMatch(/isn’t UTF-8 or UTF-16 text/)
  })

  it('refuses a binary file named .txt', async () => {
    const bytes = new Uint8Array(4096)
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7919) % 256
    const err = await refusal(extractSource(file('photo.txt', bytes)), 'not_text')
    expect(err.message).toMatch(/isn’t a text file/)
    // No NUL, valid UTF-8, but mostly control characters.
    await refusal(extractSource(file('controls.md', '\u0001\u0002\u0003 abc'.repeat(100))), 'not_text')
    // UTF-16 without a byte-order mark has NULs.
    await refusal(extractSource(file('nobom.txt', Buffer.from('hello', 'utf16le'))), 'not_text')
  })

  it('reads exactly 20,000 characters and refuses 20,001, naming the limit', async () => {
    const at = await extractSource(file('at.md', 'é'.repeat(MAX_SOURCE_CHARACTERS)))
    expect(at.characters).toBe(20_000)
    const err = await refusal(extractSource(file('over.txt', 'a'.repeat(MAX_SOURCE_CHARACTERS + 1))), 'too_long')
    expect(err.message).toMatch(/20,000 characters/)
  })

  it('refuses a file of only whitespace as having no text, and drops byte-order marks anywhere', async () => {
    const err = await refusal(extractSource(file('blank.txt', '\ufeff' + ' \n\t'.repeat(400_000) + '\ufeff')), 'no_text')
    expect(err.message).toMatch(/no text/)
    expect((await extractSource(file('marks.md', 'a\ufeffb\n\ufeff'))).sections[0].text).toBe('ab')
  })

  it('counts characters as code points', async () => {
    expect(countCharacters('a😀b')).toBe(3)
    expect((await extractSource(file('emoji.txt', '😀'.repeat(MAX_SOURCE_CHARACTERS)))).characters).toBe(20_000)
  })

  it('refuses a huge single line quickly, as too long', async () => {
    const path = file('line.txt', 'x'.repeat(19 * 1024 * 1024))
    const started = Date.now()
    await refusal(extractSource(path), 'too_long')
    // Timed around the read only (the 19 MB file is written first): about 0.2 s alone, about 1.1 s with four full
    // suites running at once (load average 16 on 4 cores). A backtracking regular expression run over the 19 MB line
    // could take minutes.
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('Markdown', () => {
  it('splits at headings outside fenced code', async () => {
    const md = ['Intro line.', '', '# Cells', 'Cells are small.', '```', '# not a heading', '```', '', '## Mitochondria ##', 'They make ATP.'].join('\n')
    const got = await extractSource(file('bio.md', md))
    expect(got.kind).toBe('md')
    expect(got.sections).toEqual([
      { label: 'Before the first heading', text: 'Intro line.' },
      { label: 'Cells', text: '# Cells\nCells are small.\n```\n# not a heading\n```' },
      { label: 'Mitochondria', text: '## Mitochondria ##\nThey make ATP.' }
    ])
  })

  it('takes a backtick run whose info string holds a backtick as text, not a fence', async () => {
    const got = await extractSource(file('inline.md', '```a`b\n# Real heading\ntext'))
    expect(got.sections.map((s) => s.label)).toEqual(['Before the first heading', 'Real heading'])
  })

  it('needs a space after the #s, and cuts a long heading’s label', async () => {
    const long = 'L'.repeat(500)
    const got = await extractSource(file('h.md', `#hashtag\n####### seven\n# ${long}\nbody`))
    expect(got.sections.map((s) => s.label)).toEqual(['Before the first heading', `${'L'.repeat(119)}…`])
    expect(got.sections[1].text).toContain(long)
  })
})

describe('.docx', () => {
  it('reads paragraphs and splits at heading paragraphs', async () => {
    const path = file(
      'bio.docx',
      docxBytes([
        { text: 'Notes for week 3.' },
        { text: 'Photosynthesis', style: 'Heading1' },
        { text: 'Light reactions & the Calvin cycle.' },
        { text: 'Happens in chloroplasts.' }
      ])
    )
    expect(await extractSource(path)).toEqual({
      kind: 'docx',
      sections: [
        { label: 'Before the first heading', text: 'Notes for week 3.' },
        { label: 'Photosynthesis', text: 'Photosynthesis\nLight reactions & the Calvin cycle.\nHappens in chloroplasts.' }
      ],
      characters: 17 + 14 + 1 + 35 + 1 + 24
    })
  })

  it('keeps tabs and breaks, takes outline levels as headings, skips deleted text and reads text boxes once', async () => {
    const body =
      '<w:p><w:pPr><w:outlineLvl w:val="1"/></w:pPr><w:r><w:t>Part A</w:t></w:r></w:p>' +
      '<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r>' +
      '<w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:instrText>PAGE</w:instrText></w:r>' +
      '<w:r><mc:AlternateContent><mc:Choice><w:txbxContent><w:p><w:r><w:t>In the box</w:t></w:r></w:p></w:txbxContent></mc:Choice>' +
      '<mc:Fallback><w:txbxContent><w:p><w:r><w:t>In the box</w:t></w:r></w:p></w:txbxContent></mc:Fallback></mc:AlternateContent></w:r>' +
      '<w:r><w:t>after</w:t></w:r></w:p>'
    const got = await extractSource(file('t.docx', docxBytes({ document: documentXml(body) })))
    expect(got.sections).toEqual([{ label: 'Part A', text: 'Part A\na\tb\nc\nIn the box\nafter' }])
  })

  it('keeps a heading whose paragraph holds a text box before its text', async () => {
    const body =
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:txbxContent><w:p><w:r><w:t>Boxed</w:t></w:r></w:p></w:txbxContent></w:r>' +
      '<w:r><w:t>Cells</w:t></w:r></w:p><w:p><w:r><w:t>Small.</w:t></w:r></w:p>'
    const got = await extractSource(file('boxed.docx', docxBytes({ document: documentXml(body) })))
    expect(got.sections).toEqual([
      { label: 'Before the first heading', text: 'Boxed' },
      { label: 'Cells', text: 'Cells\nSmall.' }
    ])
  })

  it('refuses a document of only whitespace as having no text, however much of it there is', async () => {
    // 9 million spaces in runs short enough to decode: more than the 8 million characters kept in all.
    const runs = Array.from({ length: 18 }, () => `<w:r><w:t xml:space="preserve">${' '.repeat(500_000)}</w:t></w:r>`).join('')
    const doc = docxBytes({ document: documentXml(`<w:p>${runs}</w:p>`) }, {}, 9)
    await refusal(extractSource(file('spaces.docx', doc)), 'no_text')
    await refusal(extractSource(file('spaces.pptx', pptxBytes([[' '.repeat(500_000)], [' '.repeat(500_000)]]))), 'no_text')
  })

  it('counts tabs and breaks toward the text kept', async () => {
    const body = (inner: string): string => `<w:p><w:r>${inner}</w:r></w:p>`
    const read = (inner: string): Promise<unknown> => {
      const bytes = docxBytes({ document: documentXml(body(inner)) })
      return docxFormat.extract({ path: file('tabs.docx', bytes), size: bytes.length, readAll: async () => bytes }, new TextBudget(10, 100))
    }
    await refusal(read('<w:tab/><w:br/><w:cr/>'.repeat(40)), 'no_text')
    await refusal(read('<w:t>x</w:t>' + '<w:tab/>'.repeat(120)), 'too_long')
    await expect(read('<w:t>x</w:t>' + '<w:tab/>'.repeat(50))).resolves.toBeTruthy()
  })

  it('reads the main document named by the package relationships', async () => {
    const rels =
      '<Relationships><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="/doc/main.xml"/></Relationships>'
    const path = file(
      'moved.docx',
      docxBytes({ document: documentXml(docxBody([{ text: 'wrong' }])) }, { '_rels/.rels': strToU8(rels), 'doc/main.xml': strToU8(documentXml(docxBody([{ text: 'right' }]))) })
    )
    expect((await extractSource(path)).sections[0].text).toBe('right')
  })

  it('refuses a document with no text', async () => {
    const err = await refusal(extractSource(file('empty.docx', docxBytes([{ text: '' }, { text: '   ' }]))), 'no_text')
    expect(err.message).toMatch(/no text/)
  })

  it('refuses a document type declaration without expanding its entities', async () => {
    const laughs = `<?xml version="1.0"?><!DOCTYPE w:document [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]><w:document><w:body><w:p><w:r><w:t>&c;&c;&c;</w:t></w:r></w:p></w:body></w:document>`
    const err = await refusal(extractSource(file('laughs.docx', docxBytes({ document: laughs }))), 'unsupported')
    expect(err.message).toMatch(/document type declaration/)
  })

  it('reads a document nested a hundred thousand elements deep', async () => {
    const depth = 100_000
    const body = `<w:p><w:r>${'<w:x>'.repeat(depth)}<w:t>deep</w:t>${'</w:x>'.repeat(depth)}</w:r></w:p>`
    const path = file('deep.docx', docxBytes({ document: documentXml(body) }))
    const started = Date.now()
    expect((await extractSource(path)).sections[0].text).toBe('deep')
    // Timed around the read only (the document is built and written first): about 60 ms alone, about 150 ms with four
    // full suites running at once (load average 16 on 4 cores). Work that grew with the square of the depth would
    // take minutes at 100,000 levels.
    expect(Date.now() - started).toBeLessThan(5000)
  })

  it('refuses a zip bomb as too large without unpacking it', async () => {
    // 40 MB of the same paragraph squeezes to well under 1 MB: over the 32 MB part limit, and refused before inflating.
    const bomb = docxBytes({ document: documentXml('<w:p><w:r><w:t>x</w:t></w:r></w:p>'.repeat(1_200_000)) }, {}, 9)
    expect(bomb.length).toBeLessThan(MAX_SOURCE_BYTES)
    const started = Date.now()
    const err = await refusal(extractSource(file('bomb.docx', bomb)), 'too_large')
    expect(err.message).toMatch(/one of its parts unpacks to more than 32 MB/)
    expect(Date.now() - started).toBeLessThan(2000)
    // A part declaring 4 GB: the declared total is over the archive limit, checked before anything is inflated.
    const declared = withDeclaredSize(docxBytes([{ text: 'hi' }]), 'word/document.xml', 0xfffffff0)
    expect((await refusal(extractSource(file('declared.docx', declared)), 'too_large')).message).toMatch(/unpack to more than 200 MB/)
  })

  it('refuses a small file holding one huge run of entities as too long, without decoding it', async () => {
    // 50 KB compressed, one 31.5 MB w:t of &amp;: refused on its length as written, before any decoding.
    const doc = docxBytes({ document: documentXml(`<w:p><w:r><w:t>${'&amp;'.repeat(6_300_000)}</w:t></w:r></w:p>`) }, {}, 9)
    expect(doc.length).toBeLessThan(200_000)
    const started = Date.now()
    await refusal(extractSource(file('amp.docx', doc)), 'too_long')
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('refuses the reworded zip detail without deck package wording', async () => {
    const err = await refusal(extractSource(file('plain.docx', 'Just some text, long enough to look for a zip directory.')), 'damaged')
    expect((err.cause as Error).message).not.toMatch(/deck package|\.apkg/)
    expect((err.cause as Error).message).toMatch(/\.docx file/)
  })

  it('refuses a part that unpacks to more than it declares, having unpacked no more than that', async () => {
    const liar = withDeclaredSize(docxBytes([{ text: 'y'.repeat(1_000_000) }]), 'word/document.xml', 1000)
    const err = await refusal(extractSource(file('liar.docx', liar)), 'damaged')
    expect(err.message).toMatch(/\.docx file is damaged/)
  })

  it('refuses an archive with more than 10,000 parts', async () => {
    const parts: Record<string, Uint8Array> = {}
    for (let i = 0; i < 10_001; i++) parts[`p/${i}`] = new Uint8Array(0)
    const err = await refusal(extractSource(file('many.docx', zipSync(parts))), 'too_large')
    expect(err.message).toMatch(/more than 10,000 parts/)
  })

  it('ignores parts with unsafe names', async () => {
    const path = file('unsafe.docx', zipSync({ '../word/document.xml': strToU8(documentXml(docxBody([{ text: 'x' }]))) }))
    await refusal(extractSource(path), 'damaged')
  })

  it('refuses a file that is not a zip archive', async () => {
    const err = await refusal(extractSource(file('notes.docx', 'Just some text.')), 'damaged')
    expect(err.message).toMatch(/isn’t a valid \.docx file/)
  })
})

describe('.pptx', () => {
  it('reads three slides in presentation order as Slide 1..3, without speaker notes', async () => {
    const path = file(
      'deck.pptx',
      pptxBytes([['Cells', 'Basic unit of life'], ['Mitochondria'], ['Ribosomes', 'Build proteins']], { partNumbers: [3, 1, 2], notes: { 1: 'SECRET NOTE' } })
    )
    const got = await extractSource(path)
    expect(got.kind).toBe('pptx')
    expect(got.sections).toEqual([
      { label: 'Slide 1', text: 'Cells\nBasic unit of life' },
      { label: 'Slide 2', text: 'Mitochondria' },
      { label: 'Slide 3', text: 'Ribosomes\nBuild proteins' }
    ])
    expect(JSON.stringify(got)).not.toContain('SECRET')
  })

  it('never decodes text outside a:t, however much of it there is', async () => {
    const junk = '<p:junk>' + '&amp;&#x41;'.repeat(2_500_000) + '</p:junk>'
    const deck = pptxBytes([['Title']])
    const { unzipSync, zipSync: zip } = await import('fflate')
    const parts = unzipSync(deck)
    parts['ppt/slides/slide1.xml'] = strToU8(new TextDecoder().decode(parts['ppt/slides/slide1.xml']).replace('<p:cSld>', `<p:cSld>${junk}`))
    const bytes = zip(parts, { level: 9 })
    expect(bytes.length).toBeLessThan(400_000)
    const started = Date.now()
    expect((await extractSource(file('junk.pptx', bytes))).sections).toEqual([{ label: 'Slide 1', text: 'Title' }])
    expect(Date.now() - started).toBeLessThan(3000)
  })

  it('numbers distinct slides one after another when a slide is listed twice', async () => {
    const { unzipSync, zipSync: zip } = await import('fflate')
    const parts = unzipSync(pptxBytes([['One'], ['Two']]))
    const pres = new TextDecoder().decode(parts['ppt/presentation.xml'])
    parts['ppt/presentation.xml'] = strToU8(pres.replace('</p:sldIdLst>', '<p:sldId id="900" r:id="rId10"/></p:sldIdLst>').replace('<p:sldId id="257"', '<p:sldId id="899" r:id="rId10"/><p:sldId id="257"'))
    const got = await extractSource(file('twice.pptx', zip(parts)))
    expect(got.sections).toEqual([
      { label: 'Slide 1', text: 'One' },
      { label: 'Slide 2', text: 'Two' }
    ])
  })

  it('leaves out slides with no text but keeps the numbering', async () => {
    const got = await extractSource(file('gaps.pptx', pptxBytes([['One'], [], ['Three']])))
    expect(got.sections.map((s) => s.label)).toEqual(['Slide 1', 'Slide 3'])
  })

  it('refuses a presentation with no slides as having no text', async () => {
    await refusal(extractSource(file('none.pptx', pptxBytes([]))), 'no_text')
  })
})

describe('any source', () => {
  it('refuses other file types, listing the supported ones', async () => {
    const err = await refusal(extractSource(file('notes.odt', 'x')), 'unsupported_type')
    expect(err.message).toMatch(/\.txt, \.md, \.docx, \.pptx or \.pdf/)
  })

  it('refuses a folder or a missing file as unopenable', async () => {
    const dir = join(work, 'folder.txt')
    mkdirSync(dir)
    await refusal(extractSource(dir), 'io')
    await refusal(extractSource(join(work, 'missing.md')), 'io')
  })

  it('refuses a file over 20 MB before reading it, naming the limit', async () => {
    const over = file('big.txt', '')
    truncateSync(over, MAX_SOURCE_BYTES + 1)
    expect((await refusal(extractSource(over), 'too_large')).message).toMatch(/20 MB per file/)
    const huge = file('huge.docx', '')
    truncateSync(huge, 51 * 1024 * 1024)
    expect((await refusal(extractSource(huge), 'too_large')).message).toMatch(/it is 51 MB and the limit is 20 MB/)
  })
})
