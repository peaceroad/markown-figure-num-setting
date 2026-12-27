# AGENTS Notes

## Scope

This package inserts numbers into Markdown caption paragraphs. Image
attributes can affect counters but are never edit targets.

## Responsibility boundaries

- Use p-captions for label grammar, canonical marks, `analyzeCaptionStart()`,
  and frozen `analyzeCaptionParagraph()` decisions.
- Use only
  `@peaceroad/markdown-it-figure-with-p-caption/caption-numbering.js` for
  Chapter/Appendix scope, semantic counter keys, and scoped number codecs.
- Do not import figure renderer walkers, wrapper logic, private candidate
  detectors, or private caption-numbering modules.
- Keep Markdown parsing, source offsets, edit validation, frontmatter input,
  counter planning, and source reconstruction in this package.
- Declare every package imported by production code as a direct dependency.

## Processing workflow

1. Normalize and validate the source and all options before parsing.
2. Use the stable markdown-it instance and its one-shot post-inline core
   collector.
3. Store invocation-local data in the private `env` entry; never use
   module-global mutable parse or render state. Keep normalized options as the
   invocation's single source of truth instead of copying immutable analyzer
   options or resolvers into per-call state.
4. Parse document-leading raw frontmatter with a safe parser and place the
   plain-object result in `state.env.frontmatter` before creating the figure
   scope timeline. Keep the js-yaml schema and alias/depth limits explicit.
   Resolve `caption.source` and `caption.label.number` per invocation.
   Leave scope, separator and legacy field handling to the figure timeline.
5. Use `analyzeCaptionStart()` with `preferredMark` for one mark or
   `allowedMarks` in configured order for several marks.
6. Confirm editable paragraphs with `analyzeCaptionParagraph()`. Require
   both analyses to agree on mark, label and matched text.
7. Collect source-relative candidates without mutating tokens, inline
   children, decisions, contexts, or user env data.
8. Plan counters by `counterKey` and branded `sequenceKey`. Preserve explicit
   numbers and seed only compatible positive decimal sequences with max
   semantics.
9. Validate every generated number and edit range, reject duplicates and
   overlaps, then rebuild the original source once.
10. Return the original source on a no-op or structurally unsafe mapping.

## Automatic image captions

- In `lib/transform.js`, collect automatic captions only for enabled `img`.
  Use `insertion: null` for counter-only candidates. They advance or seed
  the same scoped counter as editable captions. Alone they require no rebuild.
- Use the first image of a visible image-only paragraph to choose the
  caption source. With `multipleImageCaptions` enabled, validate the rest
  against that field only. Accept a shared first caption or a complete
  group. Reject label-only captions, later numbers and partial groups.
  The renderer's `nested` and `position` flags never affect the counter.
  Count an adjacent group paragraph once and skip child captions.
- Allow spaces, soft breaks, image-attached attributes and a final paragraph
  attribute group. Preserve their original spelling. Reject empty or malformed
  groups and trailing prose. Keep tight-list guards separate from loose images.
- Prefer an unclaimed preceding caption, then a following one. Reuse the
  paragraph decision only for the same token index and mark. Keep this
  state local to the scan. Preserve configured priority for shared labels.
- Try labelled alt, alt fallback, labelled title, then title fallback.
  Use p-captions for generated labels. Keep markup and reference definitions
  intact. HTML formatting belongs to the renderer.

## Source safety

- Preserve BOM, LF, CRLF, mixed line endings, final newline state,
  frontmatter, inline markup, attrs, and untouched whitespace.
- Treat `token.map` as 0-based and end-exclusive.
- Check the container prefix and exact leading label on the mapped line.
  Stop at the label, keep the body untouched and never cross a line ending.
- Advance the scope timeline at visible paragraphs. Consume all preceding
  heading boundaries before counting an image, even if it has no edit.
- Fail closed for hidden paragraphs, tight-list guards, invalid maps,
  ambiguous prefixes, or unmappable scope boundaries.
- Do not reconstruct Markdown from renderer output.
- Do not restore the 0.3 nearest-line image-alt heuristic.
- Keep production modules free of Node-only APIs for browser and VS Code web
  compatibility.

## Options and API

- Keep the named `setFigureCaptionNumbers` export and the same-function default
  export.
- Reject non-string source, legacy options, and unknown properties.
- Delegate `marks` alias normalization to p-captions.
- In `lib/options.js`, accept dotted and nested forms and reject duplicate
  definitions. `caption.source` selects `alt` or `title`. `caption.label.number`
  replaces non-empty marks with `img`, `table` or both, each at most once.
  Never mutate caller arrays or cached defaults.
- Delegate scope and separator semantics to the public figure API.
- Keep `marks: []` as the only numbering-disable switch.
- Require custom frontmatter parsers to be synchronous, pure, and
  plain-object-returning.

## Tests and performance

- Keep responsibility-focused tests for numbering, source edits, frontmatter,
  options, dependency contracts, and figure-runtime differentials.
- Keep every ordinary suite in the default `npm test` aggregate.
- Keep dependency-contract and differential scripts directly runnable.
- Keep the markdown-it 15 contract test for the post-inline `StateCore`,
  stripped reference definitions, and reference-label metadata; keep linkify
  disabled unless source-mapping behavior is re-audited.
- Cover document overrides and disabled parsing in `test/test-frontmatter.js`
  and `test/test-options.js`. In `test/test-differential.js` compare with the
  installed figure renderer using equivalent parsed metadata. Check exact
  source preservation and repeat transforms for adjacent captions, grouped
  images, references, attributes, list boundaries and explicit numbers.
  Render preserved attribute groups with each supported attrs plugin separately.
  Check the next number as well as the source after a second pass.
- Keep the mixed CRLF/LF regression as an inline string assertion.
- Benchmark caption-free input, dense captions, many scopes, shared samp
  series, mixed line endings, document scope, automatic scope, and disabled
  marks. Report median and p95.
- Verify that disabled marks skip parsing, no-op output is not rebuilt, source
  is reconstructed once, regexes are not compiled per caption, and dependency
  caches are reused.

## Documentation

- Keep current usage and a short compatibility summary in README.md. Keep
  version-specific migration steps in docs/migration.md and ship the guide
  in the npm package. Check both links and package contents after moving it.

## Final validation

- Run `npm test`.
- Run `npm run test:dependency-contract`.
- Run `npm run test:differential`.
- Run `npm run benchmark`.
- Run a direct ESM import and transform.
- Run `npm pack --dry-run`.
- Run `git diff --check`.
- Confirm the figure repository Git state did not change.
- Run the required LF checker for every text file changed in the task.
