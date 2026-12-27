# markown-figure-num-setting

Insert numbers into caption paragraphs in Markdown source. The editor
preserves existing numbers and the original image syntax. It uses
`p7d-markdown-it-p-captions` for label recognition and the public numbering
API from `@peaceroad/markdown-it-figure-with-p-caption` 0.25.x.

See the [migration guide](docs/migration.md) for fence captions, image
attributes, reference matching and the experimental
[`multipleImageCaptions`](#multipleimagecaptions) option.

## Install

```bash
npm install @peaceroad/markown-figure-num-setting
```

## Basic API

```js
import { setFigureCaptionNumbers } from '@peaceroad/markown-figure-num-setting'

const source = 'Figure. First caption\n\nTable. Measurements'
const output = setFigureCaptionNumbers(source, { marks: ['img', 'table'] })
// 'Figure 1. First caption\n\nTable 1. Measurements'
```

The default export references the same function:

```js
import setFigureCaptionNumbers from '@peaceroad/markown-figure-num-setting'
```

The first argument must be a string. Non-string input throws `TypeError`.
Options must be an object when provided, and unknown properties are rejected.

## Default behavior

The default enabled marks are:

```js
{ marks: ['img'] }
```

Numbering uses automatic Chapter/Appendix scope by default. Parsed frontmatter
titles and top-level H1 headings are scope sources, `.` is the separator, and
repeated scopes continue their existing sequence.

Input:

```md
# Chapter 1: Introduction

Figure. First caption

Figure. Second caption
```

Output:

```md
# Chapter 1: Introduction

Figure 1.1. First caption

Figure 1.2. Second caption
```

Without a recognized scope, captions use document-style decimal numbers:
`Figure 1.`, `Figure 2.`, and so on.

## Options

```js
setFigureCaptionNumbers(source, {
  languages: ['en', 'ja'],
  marks: ['img', 'table', 'code', 'samp', 'video'],
  numbering: {
    separator: '.',
    scope: 'auto',
  },
  frontmatter: {
    parse: parseFrontmatter,
  },
  multipleImageCaptions: false,
  imageAlt: false,
})
```

### `marks`

Supported user-facing values:

- `img`
- `table`
- `code` / `pre-code`
- `samp` / `pre-samp`
- `video`

`code` and `samp` are normalized to the canonical p-captions marks
`pre-code` and `pre-samp`. Duplicates are removed while preserving input
order. That order is also the priority for labels that match multiple enabled
marks.

```js
setFigureCaptionNumbers(source, {
  marks: ['samp', 'img'],
})
```

An empty array explicitly disables numbering:

```js
setFigureCaptionNumbers(source, { marks: [] })
```

An empty marks array returns the source after option validation, without
parsing Markdown or frontmatter. Document settings cannot re-enable it.

### `languages`

`languages` selects p-captions recognition catalogs. Label dictionaries are
owned by p-captions and are not duplicated by this package.

```js
setFigureCaptionNumbers(source, {
  languages: ['ja'],
})
```

### `numbering`

Numbering policy is normalized by the public figure numbering API.

Use document-wide counters regardless of headings or frontmatter:

```js
setFigureCaptionNumbers(source, {
  numbering: { scope: 'document' },
})
```

Explicit `numbering: null` is accepted as a compatibility form of the same
document-wide opt-out. It does not disable numbering; use `marks: []` for that.

Use `-` between a scope and local sequence:

```js
setFigureCaptionNumbers(source, {
  numbering: { separator: '-' },
})
```

`# Chapter 2` then produces `Figure 2-1.`.

Customize automatic heading sources:

```js
setFigureCaptionNumbers(source, {
  numbering: {
    scope: {
      sources: ['heading'],
      headingLevels: [2],
      repeatScope: 'reset',
    },
  },
})
```

Supported `scope` sources are `frontmatter` and `heading`. Heading levels must
be integers from 1 through 6. Repeated semantic scopes may `continue` or
`reset`.

### Frontmatter

Place YAML at the start of the Markdown document. The editor reads it with
`markdown-it-front-matter` and `js-yaml` and preserves the original YAML
in the output. Settings apply to one call.

```yaml
---
title: "Chapter 2: Results"
caption.source: alt
caption.label.number: [img, table]
caption.label.scope: auto
caption.label.separator: "-"
---
```

The equivalent nested form is:

```yaml
---
title: "Chapter 2: Results"
caption:
  source: alt
  label:
    number: [img, table]
    scope: auto
    separator: "-"
---
```

- `caption.source` selects `alt` or `title` as the fallback for
  [automatic image captions](#automatic-image-captions). It does not
  enable image numbering on its own.
- `caption.label.number` replaces the entire non-empty `marks` list.
  Use `img`, `table`, or a list containing either or both, without duplicates.
  An empty list is invalid here. To disable the editor, pass `marks: []`
  in JavaScript.
- `caption.label.scope` accepts `auto` or `document`. With automatic scope,
  the example above starts at `Figure 2-1.` and `Table 2-1.`. Document
  scope starts at `Figure 1.` and `Table 1.`. If the caller sets
  `numbering.scope` to `'document'` or passes `numbering: null`, frontmatter
  cannot turn chapter prefixes back on.
- `caption.label.separator` accepts `.` or `-`. It affects scoped numbers only.

Legacy `figure-caption-numbering.scope` and
`figure-caption-numbering.separator` fields still work as dotted keys or
nested mappings. Use one spelling per field. For example, defining both
`caption.label.scope` and `figure-caption-numbering.scope` under automatic
numbering raises an error before any edits.

Supply a custom synchronous parser when another metadata format or YAML policy
is required:

```js
setFigureCaptionNumbers(source, {
  frontmatter: {
    parse(rawMetadata) {
      return parseMetadata(rawMetadata)
    },
  },
})
```

The callback must be synchronous and should be pure. It must return a plain
object. Thrown errors propagate, and Promise/thenable results are rejected
before source edits are planned.

## Explicit numbers

Existing caption numbers are preserved.

```md
# Chapter 1

Figure 1.5. Explicit

Figure. Generated
```

becomes:

```md
# Chapter 1

Figure 1.5. Explicit

Figure 1.6. Generated
```

Only a positive decimal sequence compatible with the current scope seeds the
counter. Scope-mismatched, compound, and alphanumeric values such as `A.5`,
`1-5` under a `.` policy, or `A-1` are preserved but do not seed an
incompatible sequence. Smaller explicit numbers never roll a counter back.

## Shared counter series

Counter grouping is resolved by the public figure API:

- `img` uses the `figure` series.
- `pre-code` uses the `listing` series.
- `video` uses the `video` series.
- `table` uses the `table` series.
- `pre-samp` may share `figure` or `listing` for overlapping labels such as
  Japanese `図` or `リスト`; otherwise it uses `samp`.

Disabled marks do not advance a shared series.

## Source preservation and safety

The implementation follows:

```text
normalize -> parse -> collect -> plan -> validate -> rebuild once
```

- markdown-it supplies block and inline structure.
- p-captions supplies caption-start and paragraph decisions.
- figure supplies scope, series, and number-codec semantics.
- Every source edit uses offsets in the original string.
- All edits are range-checked and overlap-checked before output is rebuilt.
- Unmappable or ambiguous structures fail closed.
- A no-op returns the original source value.

Untouched slices preserve:

- LF and CRLF, including mixed line endings
- BOM
- final newline presence
- frontmatter bytes
- caption body markup, links, attrs, and whitespace

Fenced code, indented code, HTML blocks, and inline code are not numbered.
The formal p-captions list guards remain authoritative; for example, a guarded
first list-item paragraph is not edited.

The editor numbers eligible paragraphs even when they stand alone. With
`code` or `samp` enabled, the caption label determines the series. The editor
preserves fence attributes and does not run the fence renderer. To match
rendered numbering, [choose labels that agree with the fence settings](docs/migration.md#upgrading-from-071-to-072).

Production modules do not use Node-only APIs, so bundlers can target browser
and VS Code web environments.

## Automatic image captions

When `img` is enabled, an image-only paragraph can advance the figure
counter without inserting a number into the image itself.

For example, `![Figure. Map][map]{#photo} {.wide #gallery}` reserves one
number. The editor preserves both attribute groups and the reference
definition. It recognizes simple groups for counting and leaves attribute
parsing and filtering to the renderer. Use either `markdown-it-attrs` or
`@peaceroad/markdown-it-attrs` there for separate image and figure attributes.
Custom delimiters and ambiguous groups can produce different counts.

```md
---
caption.source: alt
---
![First image](first.png)

![Second image](second.png)

Figure. Second caption
```

Only the last line changes, to `Figure 2. Second caption`. The first image
reserves number 1 from its alt text. The second image uses the adjacent
caption, so it counts once.

The editor looks for a caption in this order:

1. An available caption paragraph immediately before the image, then one
   immediately after it. Two images cannot claim the same paragraph.
2. Alt text with a recognized label, such as `Figure. First image`.
3. Non-empty alt text when `caption.source: alt` is set.
4. A title with a recognized label.
5. A non-empty title when `caption.source: title` is set.

By default, only the first image supplies the automatic caption. Spaces,
soft line breaks and trailing attributes such as `{.wide #sample}` are
supported. Trailing prose, empty attribute blocks such as `{}` and hidden
paragraphs in tight lists do not qualify. A compatible explicit number
in the selected text seeds the counter.

The editor preserves alt text, titles, reference definitions and inline
markup. `imageAlt: true` remains unsupported. The renderer's
`autoCaptionInlineMarkdown` option controls HTML formatting and is not a
source editor option.

### `multipleImageCaptions`

Pass the same value to the source editor and figure renderer. The default
is `false`. With `true`, a group can reserve at most one figure number.

```js
const options = { multipleImageCaptions: true }
const source = '![図1　変更前](before.png) ![図2　変更後](after.png)\n\n本文\n\n図　次の画像'
const output = setFigureCaptionNumbers(source, options)
// The last line becomes 図1　次の画像
```

Here the second image has its own number, so the renderer skips the combined
caption and the editor leaves the counter unchanged. Separate independently
numbered images with a blank line.

- An adjacent caption paragraph counts once, even with nested figures.
  If the following caption belongs to the next image, place `<!---->`
  on its own line between the group and that caption. Enable `html: true`
  in the renderer so it recognizes the comment as a block boundary.
- Otherwise the first image selects alt or title as described above. A
  caption on the first image alone can serve the whole group. If later
  images also supply text in that field, all must do so. Only the first
  image may supply a number. A label without a body prevents combination.
- The object form accepts the boolean flags `combine`, `nested` and `position`.
  Omitted flags default to `true`. Only `combine` affects numbering.
  Use `{ combine: false }` to keep the first-image behavior.

The editor leaves image attributes unchanged. Pass `imageLink` only to the
renderer.

## Responsibility boundaries

`p7d-markdown-it-p-captions` owns:

- caption labels and number grammar
- canonical caption decisions
- paragraph/list guards

`@peaceroad/markdown-it-figure-with-p-caption` owns:

- Chapter/Appendix scope interpretation
- semantic counter series
- scoped number parsing and formatting

This package owns:

- source parsing and frontmatter input
- caption selection
- source offsets and edit validation
- counter planning and one-time source reconstruction

It imports only the public figure subpath:

```js
import {
  normalizeFigureCaptionNumberingPolicy,
  createFigureCaptionScopeTimeline,
  createFigureCaptionCounterKeyResolver,
  createFigureCaptionNumberCodec,
} from '@peaceroad/markdown-it-figure-with-p-caption/caption-numbering.js'
```

Renderer walkers, wrapper generation, and private figure candidate detection
are intentionally not imported.
