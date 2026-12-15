# Migration guide

[Back to the README](../README.md)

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
