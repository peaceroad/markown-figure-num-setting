import assert from 'node:assert/strict'
import test from 'node:test'
import MarkdownIt from 'markdown-it'
import figureWithCaption from '@peaceroad/markdown-it-figure-with-p-caption'
import { setFigureCaptionNumbers as transform } from '../index.js'

const labelReg = /<span class="f-[^"]+-label">([^<]+)<span class="f-[^"]+-label-joint">/g

const extractLabels = (html) => (
  Array.from(html.matchAll(labelReg), (match) => match[1])
)

const render = (source, options) => (
  new MarkdownIt({ html: true })
    .use(figureWithCaption, options)
    .render(source)
)

test('source numbering matches figure runtime scope and counter series', () => {
  const source = [
    '# Chapter 1: Intro',
    '',
    'Figure. Image',
    '',
    '![](image.png)',
    '',
    'Table. Data',
    '',
    '| A |',
    '| - |',
    '| 1 |',
    '',
    'Code. Example',
    '',
    '```js',
    'const value = 1',
    '```',
  ].join('\n')
  const marks = ['img', 'table', 'code']
  const transformed = transform(source, { marks })
  const sourceLabels = extractLabels(render(transformed, {}))
  const runtimeLabels = extractLabels(render(source, {
    autoLabelNumberSets: marks,
  }))
  assert.deepEqual(sourceLabels, runtimeLabels)
  assert.deepEqual(runtimeLabels, ['Figure 1.1', 'Table 1.1', 'Code 1.1'])
})

test('document scope and custom separator match figure runtime', () => {
  const source = [
    '# Chapter 2',
    '',
    'Figure. First',
    '',
    '![](first.png)',
    '',
    'Figure. Second',
    '',
    '![](second.png)',
  ].join('\n')
  const numbering = { scope: 'document', separator: '-' }
  const transformed = transform(source, { numbering })
  assert.deepEqual(
    extractLabels(render(transformed, {})),
    extractLabels(render(source, {
      autoLabelNumberSets: ['img'],
      autoLabelNumberPolicy: numbering,
    })),
  )
})

test('automatic captions reserve numbers without changing image syntax', () => {
  const md = new MarkdownIt({ html: true }).use(figureWithCaption, { autoLabelNumber: true })
  for (const [field, images, next] of [
    ['alt', '![First](a.png) ![Second](b.png)', 2],
    ['title', '![Dummy](a.png "First")', 2],
    ['alt', '![Dummy](a.png){.wide #dummy}', 2],
    ['alt', '![Dummy](a.png){}', 1],
    ['alt', '![Dummy](a.png){  }', 1],
    ['alt', '![Dummy](a.png){title="two words"}', 2],
    ['alt', '![Dummy](a.png) trailing text', 1],
    ['alt', '![Dummy](a.png)\n\nFigure. First\n\n![Second](b.png)', 3],
    ['alt', 'Figure. First\n\n![Dummy](a.png)\n\nFigure. Second\n\n![Dummy](b.png)', 3],
    ['title', '![Figure 6. First](a.png "Other")', 7],
    ['title', '![Dummy][ref]\n\n[ref]: a.png "Figure 4. First"', 5],
    ['title', '- ![Dummy](a.png "First")', 1],
    ['alt', '- ![Dummy](a.png)\n\n  Body', 2],
  ]) {
    const header = '---\ncaption:\n  source: ' + field + '\n---\n'
    const body = images + '\n\nDummy paragraph.\n\nFigure. Next\n\n![](next.png)'
    const source = header + body
    const output = transform(source)
    const expected = body
      .replace('Figure. First', 'Figure 1. First')
      .replace('Figure. Second', 'Figure 2. Second')
      .replace('Figure. Next', 'Figure ' + next + '. Next')
    assert.equal(output, header + expected)
    assert.equal(transform(output), output)
    const env = { frontmatter: { caption: { source: field } } }
    assert.equal(extractLabels(md.render(body, env)).at(-1), 'Figure ' + next, images)
  }
})

test('labelled images seed the figure counter without a fallback setting', () => {
  const source = '![Figure 3. First](a.png)\n\nText.\n\nFigure. Next'
  assert.equal(transform(source), source.replace('Figure. Next', 'Figure 4. Next'))
})

test('scoped automatic captions and frontmatter targets match figure 0.23', () => {
  const meta = {
    title: 'Chapter 2',
    'caption.source': 'alt',
    'caption.label.number': ['img', 'table'],
    'caption.label.separator': '-',
  }
  const header = '---\ntitle: Chapter 2\ncaption.source: alt\ncaption.label.number: [img, table]\ncaption.label.separator: "-"\n---\n'
  const body = '![First](a.png)\n\n![Second](b.png)\n\nFigure. Next\n\nTable. Data\n\n| A |\n| - |\n| 1 |'
  const edited = transform(header + body, { marks: ['code'] })
  assert.equal(edited, header + body.replace('Figure.', 'Figure 2-2.').replace('Table.', 'Table 2-1.'))
  const md = new MarkdownIt().use(figureWithCaption, { autoLabelNumberSets: ['code'] })
  const expected = md.render(body, { frontmatter: meta })
  assert.deepEqual(extractLabels(expected), ['Figure 2-1', 'Figure 2-2', 'Table 2-1'])
  assert.equal(md.render(edited.slice(header.length), { frontmatter: meta }), expected)
})
