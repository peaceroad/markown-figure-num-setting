import assert from 'node:assert/strict'
import test from 'node:test'
import MarkdownIt from 'markdown-it'
import upstream from 'markdown-it-attrs'
import fork from '@peaceroad/markdown-it-attrs'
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

test('image and paragraph attributes preserve automatic counts and reference source', () => {
  const marks = ['img', 'table', 'code']
  for (const image of [
    '![Figure. First][img]{#photo .small} {#gallery .wide}',
    '![Figure. First][img]{#photo .small}\n{#gallery .wide}',
    '![Figure. First][img]{#photo .small} ![Other](b){.small} {#gallery .wide}',
  ]) {
    const source = [
      '# Chapter 3', image, 'Text', 'Figure. [Next][ref] {#cap .title}', '![A `B`][img]',
      'Table. Results {#table}', '| A |\n| - |\n| 1 |',
      'Code. Run {#code}', '~~~js {#snippet .demo}\nrun\n~~~',
      '[img]: a.png\n[ref]: /url',
    ].join('\r\n\r\n')
    const numbered = transform(source, { marks })
    assert.equal(numbered, source.replace('Figure. [', 'Figure 3.2. [')
      .replace('Table.', 'Table 3.1.').replace('Code.', 'Code 3.1.'))
    assert.equal(transform(numbered, { marks }), numbered)
    for (const attrs of [upstream, fork]) {
      for (const first of [true, false]) {
        const md = new MarkdownIt()
        const filter = { allowedAttributes: ['id'] }
        if (first) md.use(attrs, filter)
        md.use(figureWithCaption, { autoLabelNumberSets: marks })
        if (!first) md.use(attrs, filter)
        const html = md.render(numbered)
        assert.deepEqual(extractLabels(html), ['Figure 3.1', 'Figure 3.2', 'Table 3.1', 'Code 3.1'])
        assert.equal(md.render(source), html)
        assert.match(html, /<figure class="f-img[^"]*" id="gallery">/)
        assert.match(html, /<img src="a.png" alt="" id="photo">/)
        assert.match(html, /<figcaption id="cap">.*<a href="\/url">Next<\/a>/)
        assert.doesNotMatch(html, /small|wide|demo/)
      }
    }
  }
  for (const suffix of [' {.one} {.two}', '{.one} text {#fig}', '{.one} {}']) {
    const source = '![Figure. First](a)' + suffix + '\n\nBody\n\nFigure. Next'
    assert.equal(transform(source), source.replace('Figure. Next', 'Figure 1. Next'))
  }
})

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

test('only visible captions after list fences advance the next number', () => {
  for (const [mark, info, label] of [['code', 'js', 'Code'], ['samp', 'console', 'Terminal']]) {
    const marks = [mark]
    const block = '~~~' + info + '\n  run()\n  ~~~'
    for (const loose of [false, true]) {
      const item = '- ' + block + (loose ? '\n\n' : '\n') + '  ' + label + '. Example'
      const source = [item, '---', label + '. Next', '~~~' + info + '\nx\n~~~'].join('\n\n')
      const numbered = transform(source, { marks })
      const expected = loose ? [label + ' 1', label + ' 2'] : [label + ' 1']
      assert.equal(transform(numbered, { marks }), numbered)
      const runtime = render(source, { autoLabelNumberSets: marks })
      assert.deepEqual(extractLabels(runtime), expected)
      assert.equal(render(numbered, {}), runtime)
    }
  }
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

test('image groups reserve at most one number under the same renderer options', () => {
  const explicit = '![図1　前](a.png) ![図2　後](b.png)'
  const partial = '![図　前](a.png) ![](b.png) ![後](c.png)'
  const noPosition = Object.freeze({ position: false, nested: false })
  for (const [multipleImageCaptions, group, next, field] of [
    [false, explicit, 2],
    [{}, explicit, 1],
    [{ combine: false }, partial, 2],
    [true, explicit, 1],
    [true, partial, 1],
    [noPosition, '![図6　前](a.png) ![中](b.png) ![](c.png)', 1],
    [true, '![図6　前](a.png) ![後](b.png){.wide}', 7],
    [true, '![図　前](a.png)\n![図　後](b.png)', 2],
    [true, '![図　全体](a.png) ![](b.png) ![](c.png)', 2],
    [true, '![Figure.](a.png) ![After](b.png)', 1],
    [true, '![Figure. Before](a.png) ![Figure.](b.png)', 1],
    [true, '![Figure.](a.png){.wide}', 2],
    [true, '![前](a.png) ![図8　後](b.png)', 1, 'alt'],
    [true, '![前](a.png "Figure 4. A") ![図8　後](b.png "B")', 5],
    [true, '![前](a.png "Figure 4. A") ![図8　後](b.png "B")', 1, 'alt'],
    [true, '![前][a] ![後][b]\n\n[a]: a.png "A"\n[b]: b.png "Figure 4. B"', 1, 'title'],
    [true, '![図　前][図　A] ![後][b]\n\n[図 A]: a.png\n[b]: b.png', 1],
    [true, '![図　前][図　A] ![後][b]\n\n[図　A]: a.png\n[b]: b.png', 2],
  ]) {
    const header = field ? '---\ncaption.source: ' + field + '\n---\n' : ''
    const body = group + '\n\nText.\n\nFigure. Next\n\n![](next.png)'
    const options = { multipleImageCaptions }
    const output = transform(header + body, options)
    assert.equal(output, header + body.replace('Figure. Next', 'Figure ' + next + '. Next'), group)
    assert.equal(transform(output, options), output)
    const md = new MarkdownIt().use(figureWithCaption, { ...options, autoLabelNumber: true })
    const env = { frontmatter: field ? { 'caption.source': field } : {} }
    const html = md.render(body, env)
    assert.equal(extractLabels(html).at(-1), 'Figure ' + next, group)
    assert.equal(md.render(output.slice(header.length), env), html, group)
  }
})

test('a standalone HTML comment keeps the next caption with its own image', () => {
  const options = { multipleImageCaptions: true }
  const md = new MarkdownIt({ html: true }).use(figureWithCaption, {
    ...options, autoLabelNumber: true,
  })
  for (const gap of ['\n', '\n\n']) {
    const group = '![図　前](a.png) ![後](b.png)'
    const source = group + gap + '<!---->' + gap + '図　次\n\n![](c.png)'
    const output = transform(source, options)
    assert.equal(output, source.replace('図　次', '図2　次'))
    const html = md.render(source)
    assert.deepEqual(extractLabels(html), ['図1', '図2'])
    assert.equal(md.render(output), html)
  }
})

test('frontmatter can enable group checks for this invocation only', () => {
  const options = { marks: ['table'], multipleImageCaptions: true }
  const body = '# Chapter 2\n\n![A](a.png) ![Figure 3. B](b.png)\n\nText.\n\nFigure. Next\n\n![](c.png)'
  const header = '---\ncaption.label.number: img\ncaption.source: alt\n---\n'
  const output = transform(header + body, options)
  assert.equal(output, header + body.replace('Figure. Next', 'Figure 2.1. Next'))
  assert.equal(transform(body, options), body)
  const md = new MarkdownIt().use(figureWithCaption, {
    multipleImageCaptions: true, autoLabelNumberSets: options.marks,
  })
  const meta = { 'caption.label.number': 'img', 'caption.source': 'alt' }
  assert.equal(extractLabels(md.render(body, { frontmatter: meta })).at(-1), 'Figure 2.1')
})

test('only the group paragraph counts with nested figures and image links', () => {
  const images = '![A](a.png "Figure. Before") ![B](b.png "Figure. After")'
  const options = { multipleImageCaptions: true }
  const md = new MarkdownIt().use(figureWithCaption, {
    ...options, autoLabelNumber: true, imageLink: true,
  })
  for (const group of ['Figure. Pair\n\n' + images, images + '\n\nFigure. Pair']) {
    const source = '# Chapter 2\r\n\r\n' + group + '\n\nText.\n\nFigure. Next\n\n![](next.png)'
    const output = transform(source, options)
    assert.equal(output, source.replace('Figure. Pair', 'Figure 2.1. Pair')
      .replace('Figure. Next', 'Figure 2.2. Next'))
    assert.equal(transform(output, options), output)
    const html = md.render(source)
    assert.equal(md.render(output), html)
    assert.equal(html.match(/<figure /g).length, 4)
  }
})

test('scoped automatic captions and frontmatter targets match the figure renderer', () => {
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
