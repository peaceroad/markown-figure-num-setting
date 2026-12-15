import assert from 'node:assert/strict'
import test from 'node:test'
import { setFigureCaptionNumbers as transform } from '../index.js'

test('default YAML parser supplies a frontmatter title to figure scope', () => {
  const source = [
    '---',
    'title: "Chapter 2: Intro"',
    '---',
    'Figure. Caption',
  ].join('\n')
  assert.equal(
    transform(source),
    source.replace('Figure. Caption', 'Figure 2.1. Caption'),
  )
})

test('empty and comment-only YAML frontmatter parse as empty objects', () => {
  for (const metadata of ['', '# comment only']) {
    const source = `---\n${metadata}\n---\nFigure. Caption`
    assert.equal(
      transform(source),
      source.replace('Figure. Caption', 'Figure 1. Caption'),
    )
  }
})

test('default YAML parser uses the YAML 1.2 core schema without merge keys', () => {
  const source = [
    '---',
    'defaults: &defaults',
    '  title: "Chapter 9"',
    '<<: *defaults',
    '---',
    'Figure. Caption',
  ].join('\n')
  assert.equal(
    transform(source),
    source.replace('Figure. Caption', 'Figure 1. Caption'),
  )
})

test('default YAML parser bounds aliases and collection depth', () => {
  const aliases = [
    'base: &base { value: 1 }',
    'aliases:',
    ...Array.from({ length: 101 }, () => '  - *base'),
  ].join('\n')
  assert.throws(
    () => transform(`---\n${aliases}\n---\nFigure. Caption`),
    /maxAliases \(100\)/,
  )

  const nested = [
    ...Array.from(
      { length: 101 },
      (_, index) => `${' '.repeat(index)}level${index}:`,
    ),
    `${' '.repeat(101)}value`,
  ].join('\n')
  assert.throws(
    () => transform(`---\n${nested}\n---\nFigure. Caption`),
    /maxDepth \(100\)/,
  )
})

test('BOM, frontmatter bytes, and mixed line endings remain untouched', () => {
  const source = (
    '\uFEFF---\r\n' +
    'title: "Appendix A: Data"\n' +
    '---\r\n' +
    'Figure. Caption'
  )
  const expected = source.replace('Figure. Caption', 'Figure A.1. Caption')
  assert.equal(transform(source), expected)
})

test('nested and dotted frontmatter fields may configure different values', () => {
  const source = [
    '---',
    'title: "Chapter 3: Intro"',
    'figure-caption-numbering:',
    '  scope: auto',
    'figure-caption-numbering.separator: "-"',
    '---',
    'Figure. Caption',
  ].join('\n')
  assert.equal(
    transform(source),
    source.replace('Figure. Caption', 'Figure 3-1. Caption'),
  )
})

test('frontmatter may opt out to document scope', () => {
  const source = [
    '---',
    'title: "Chapter 3: Intro"',
    'figure-caption-numbering.scope: document',
    '---',
    'Figure. Caption',
  ].join('\n')
  assert.equal(
    transform(source),
    source.replace('Figure. Caption', 'Figure 1. Caption'),
  )
})

test('duplicate and unknown numbering fields fail before editing', () => {
  assert.throws(
    () => transform([
      '---',
      'figure-caption-numbering:',
      '  scope: auto',
      'figure-caption-numbering.scope: document',
      '---',
      'Figure. Caption',
    ].join('\n')),
    /defined more than once/,
  )
  assert.throws(
    () => transform([
      '---',
      'figure-caption-numbering:',
      '  typo: auto',
      '---',
      'Figure. Caption',
    ].join('\n')),
    /\.typo is not supported/,
  )
})

test('invalid YAML and non-object parser results fail before editing', () => {
  assert.throws(
    () => transform('---\ninvalid: [\n---\nFigure. Caption'),
  )
  assert.throws(
    () => transform('---\ntitle: x\n---\nFigure. Caption', {
      frontmatter: { parse: () => 'not an object' },
    }),
    /must return a plain object/,
  )
  assert.throws(
    () => transform('---\ntitle: one\ntitle: two\n---\nFigure. Caption'),
  )
  assert.throws(
    () => transform([
      '---',
      'title: one',
      '--- # second document',
      'title: two',
      '---',
      'Figure. Caption',
    ].join('\n')),
    /must contain a single document/,
  )
  assert.throws(
    () => transform('---\ntitle: "Chapter 1"'),
    /must have a closing delimiter/,
  )
  assert.throws(
    () => transform('----\ntitle: "Chapter 1"\n---'),
    /must have a closing delimiter/,
  )
  assert.equal(
    transform('----\ntitle: "Chapter 1"\n----\nFigure. Caption'),
    '----\ntitle: "Chapter 1"\n----\nFigure 1.1. Caption',
  )
})

test('custom parser errors and async results propagate before editing', () => {
  const source = '---\ntitle: x\n---\nFigure. Caption'
  assert.throws(
    () => transform(source, {
      frontmatter: {
        parse() {
          throw new Error('custom failure')
        },
      },
    }),
    /custom failure/,
  )
  assert.throws(
    () => transform(source, {
      frontmatter: { parse: () => Promise.resolve({ title: 'Chapter 1' }) },
    }),
    /must return synchronously/,
  )
})

test('custom parser receives raw metadata and may provide a title', () => {
  let received = null
  const source = '---\ncustom title\n---\nFigure. Caption'
  const result = transform(source, {
    frontmatter: {
      parse(raw) {
        received = raw
        return { title: 'Chapter 7' }
      },
    },
  })
  assert.equal(received, 'custom title')
  assert.equal(result, source.replace('Figure. Caption', 'Figure 7.1. Caption'))
})

test('custom parser is not invoked when the document has no frontmatter', () => {
  let calls = 0
  assert.equal(
    transform('Figure. Caption', {
      frontmatter: {
        parse() {
          calls++
          return {}
        },
      },
      numbering: { scope: 'document' },
    }),
    'Figure 1. Caption',
  )
  assert.equal(calls, 0)
})

test('caption.label.number replaces configured marks for one transform only', () => {
  const body = 'Figure. Image\n\nTable. Data\n\nCode. Example'
  const options = { marks: ['img', 'code'] }
  for (const field of ['caption.label.number: table', 'caption: { label: { number: [table] } }']) {
    const header = '---\ntitle: Chapter 3\n' + field + '\ncaption.label.separator: "-"\n---\n'
    assert.equal(transform(header + body, options), header + body.replace('Table.', 'Table 3-1.'))
    assert.equal(transform(header + body, { marks: [] }), header + body)
  }
  assert.equal(transform(body, options), 'Figure 1. Image\n\nTable. Data\n\nCode 1. Example')
  const header = '---\ncaption.label.number: [img, table]\ncaption.label.scope: document\ntitle: Chapter 4\n---\n'
  assert.equal(transform(header + body), header + 'Figure 1. Image\n\nTable 1. Data\n\nCode. Example')
})

test('rejects invalid caption fields and duplicate settings before editing', () => {
  for (const field of [
    'caption.label.number: []', 'caption.label.number: [img, img]',
    'caption.label.number: code', 'caption.label.number: null', 'caption.source: body',
    'caption.source: alt\ncaption: { source: title }',
    'caption.label.number: img\ncaption: { label: { number: table } }',
    'caption.label.scope: auto\nfigure-caption-numbering.scope: document',
  ]) {
    assert.throws(() => transform('---\n' + field + '\n---\nFigure. Caption'), /caption|defined more than once/)
  }
})
