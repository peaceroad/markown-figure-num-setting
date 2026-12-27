# Migration guide

[Back to the README](../README.md)

## Upgrading from 0.7.1 to 0.7.2

The editor now uses the public numbering API from
`@peaceroad/markdown-it-figure-with-p-caption` 0.25.0 or later in the
0.25 series. Source numbering and the default `marks: ['img']` are unchanged.

If you also render the Markdown with figure 0.25 and renderer-fence 0.12.0
or later, check [fence labels and overrides](https://github.com/peaceroad/p7d-markdown-it-figure-with-p-caption/blob/0.25.0/docs/reference.md#code-block).
Use `Terminal.` for `bash {samp}` and `Code.` for `shell {code}`. A mismatched
`Code.` paragraph can consume a source number even when the renderer skips it.

In a list item, leave a blank line between a closing fence and its caption.
Both the editor and figure 0.25 skip hidden paragraphs in tight lists.

## Upgrading from 0.7.0 to 0.7.1

An image such as `![Figure. Map](map.png){#photo} {.wide #gallery}` now
reserves a figure number when image numbering is enabled. The next
unnumbered caption can therefore receive a higher number. Review any
numbers already inserted after these images. The editor preserves explicit
numbers and both attribute groups.

The minimum versions are figure 0.24.1, p-captions 0.26.1, markdown-it
15.2.2 and js-yaml 5.6.1.

## Upgrading from 0.6.0 to 0.7.0

- The editor now uses figure 0.24.x. If the renderer enables
  `multipleImageCaptions`, pass the same setting to the editor. The default
  still counts the first image. With combination enabled, a later explicit
  number or a partially populated group can leave the next figure number
  lower than in 0.6.0. Review numbers already inserted into the source,
  since existing numbers are preserved.
- The minimum markdown-it version is 15.1.0. When moving from 15.0.x,
  check references that mix ASCII and ideographic spaces. For example,
  `![Figure. Sample][図　A]` no longer matches `[図 A]: image.png`. Use
  matching spaces on both sides so the image can participate in numbering.

## Upgrading from 0.5.0 to 0.6.0

Two changes can affect previously unnumbered paragraphs:

- With `marks: ['img', 'code']` and `caption.label.number: table`, the
  editor now numbers only table captions. Omit `caption.label.number`
  to keep the caller's selection, including code, sample or video captions.
- Labelled image alt text and titles can advance the counter even without
  `caption.source`. For example, an automatic `Figure 6.` caption makes the
  next unnumbered figure in the same scope start at 7 if no higher number
  has been seen.

Review existing numbers before reapplying the editor. It preserves manual
and previously inserted numbers, so running it again will not renumber
old captions. To compare output with the figure renderer, pass the same
parsed frontmatter to the renderer in `env.frontmatter`. Renderer-only
plugins and custom image syntax can change which images qualify.

## Migration from 0.3

| 0.3 option/behavior | 0.4 replacement |
| --- | --- |
| `img: true` | `marks: ['img']` |
| `table: true` | Include `table` in `marks` |
| `'pre-code': true` | Include `code` or `pre-code` in `marks` |
| `'pre-samp': true` | Include `samp` or `pre-samp` in `marks` |
| `video: true` | Include `video` in `marks` |
| `labelMarkMap` | Put the preferred mark earlier in `marks` |
| `setNumberAlt`, `setImgAlt`, `noSetAlt` | Removed; alt text is not rewritten |
| `blockquote`, `slide`, `audio` marks | Not supported by the initial 0.4 source editor |
| Non-string input returned unchanged | Non-string input throws `TypeError` |
| Existing numbers were renumbered | Existing numbers are preserved and may seed counters |
| Document-wide default | Automatic frontmatter/H1 scope by default |

Legacy and unknown options throw with migration guidance rather than being
silently ignored.
