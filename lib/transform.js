import MarkdownIt from 'markdown-it'
import frontMatter from 'markdown-it-front-matter'
import {
  analyzeCaptionParagraph,
  analyzeCaptionStart,
  getGeneratedLabelDefaults,
} from 'p7d-markdown-it-p-captions'
import {
  createFigureCaptionNumberCodec,
  createFigureCaptionScopeTimeline,
} from '@peaceroad/markdown-it-figure-with-p-caption/caption-numbering.js'
import {
  applyDocumentOptions,
  isPlainFrontmatterObject,
  normalizeTransformOptions,
} from './options.js'
import {
  extendLineStartOffsets,
  getSourceLineEnd,
  locateCaptionLabelInsertion,
  rebuildSource,
} from './source-edits.js'

const invocationKey = Symbol('markownFigureNumberingInvocation')
const collectorRuleName = 'markown_collect_figure_caption_edits'
const numberCodec = createFigureCaptionNumberCodec()
const parser = new MarkdownIt({ html: true })
  .use(frontMatter, () => {})
// The editor consumes the post-inline state and never renders the tokens.
parser.core.ruler.disable('text_join')

const isThenable = (value) => (
  value &&
  (
    typeof value === 'object' ||
    typeof value === 'function'
  ) &&
  typeof value.then === 'function'
)

const assertMatchingAnalysis = (leadingAnalysis, decision) => (
  decision &&
  decision.mark === leadingAnalysis.mark &&
  decision.labelText === leadingAnalysis.labelText &&
  decision.matchedText === leadingAnalysis.matchedText
)

const ensureLineOffsetsThrough = (invocation, line) => {
  if (!Number.isSafeInteger(line) || line < 0) return false
  if (!invocation.lineStarts) invocation.lineStarts = [0]
  extendLineStartOffsets(invocation.source, invocation.lineStarts, line)
  return invocation.lineStarts.length > line
}

const getHyphenDelimiterLength = (source, start, end) => {
  while (
    start < end &&
    (
      source.charCodeAt(start) === 0x20 ||
      source.charCodeAt(start) === 0x09
    )
  ) {
    start++
  }
  while (
    end > start &&
    (
      source.charCodeAt(end - 1) === 0x20 ||
      source.charCodeAt(end - 1) === 0x09
    )
  ) {
    end--
  }
  const markerStart = start
  while (start < end && source.charCodeAt(start) === 0x2d) start++
  return start === end ? end - markerStart : 0
}

const hasClosingFrontmatterDelimiter = (source, lineStarts, sourceMap) => {
  if (
    !Array.isArray(sourceMap) ||
    sourceMap.length !== 2 ||
    !Number.isSafeInteger(sourceMap[1]) ||
    sourceMap[1] < 2
  ) {
    return false
  }
  const openingStart = source.charCodeAt(0) === 0xfeff ? 1 : 0
  const openingEnd = getSourceLineEnd(source, openingStart)
  const openingLength = getHyphenDelimiterLength(
    source,
    openingStart,
    openingEnd,
  )
  if (openingLength < 3) return false

  const closingLine = sourceMap[1] - 1
  if (closingLine >= lineStarts.length) return false
  const start = lineStarts[closingLine]
  const end = getSourceLineEnd(source, start)
  return getHyphenDelimiterLength(source, start, end) >= openingLength
}

const parseFrontmatter = (state, invocation) => {
  const token = state.tokens[0]
  if (!token || token.type !== 'front_matter') return
  if (
    !Array.isArray(token.map) ||
    !ensureLineOffsetsThrough(invocation, token.map[1] - 1) ||
    !hasClosingFrontmatterDelimiter(
      invocation.source,
      invocation.lineStarts,
      token.map,
    )
  ) {
    throw new SyntaxError('Frontmatter must have a closing delimiter.')
  }
  const raw = typeof token.meta === 'string' ? token.meta : ''
  const parsed = invocation.options.frontmatterParser(raw)
  if (isThenable(parsed)) {
    throw new TypeError('options.frontmatter.parse must return synchronously, not a Promise or thenable.')
  }
  if (!isPlainFrontmatterObject(parsed)) {
    throw new TypeError('options.frontmatter.parse must return a plain object.')
  }
  invocation.options = applyDocumentOptions(invocation.options, parsed)
  state.env.frontmatter = parsed
}

const getMarkAnalysisState = (invocation, mark) => {
  const states = invocation.analysisStateByMark ||= Object.create(null)
  const { analysisOptions } = invocation.options
  return states[mark] ||= {
    generatedOptions:
      analysisOptions.preferredMark === mark
        ? analysisOptions
        : {
            markRegState: analysisOptions.markRegState,
            preferredMark: mark,
          },
    paragraphContext: { captionName: mark },
  }
}

// Match one attribute group with its surrounding ASCII spaces. A second
// group is possible only after an attached group on the last image.
const imageAttrs = /^ *\{ *(?:[^\s="'{}]+(?:=(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s"'{}]*))?(?: +|(?=\})))+\} */
const isImageParagraph = (children) => {
  for (let i = 1; i < children.length; i++) {
    const child = children[i]
    if (child.type === 'image' || child.type === 'softbreak') continue
    if (child.type !== 'text') return false
    const text = child.content
    if (/^ *$/.test(text)) continue
    const attached = children[i - 1].type === 'image' && text.startsWith('{')
    const last = i === children.length - 1
    if (!attached && !last) return false
    const group = imageAttrs.exec(text)
    if (!group) return false
    if (group[0].length === text.length) continue
    if (!attached || !last) return false
    const rest = text.slice(group[0].length)
    return imageAttrs.exec(rest)?.[0].length === rest.length
  }
  return true
}

const imageText = (image, field) => (
  field === 'alt' ? image.content : image.attrGet('title')
)?.trim()

// All later images must provide text from the chosen field, or all omit it
// for a shared caption. Only the first image can supply a number.
const canCombineCaptions = (children, field, first, options) => {
  let hasText
  for (let i = 1; i < children.length; i++) {
    const image = children[i]
    if (image.type !== 'image') continue
    if (first.kind === 'label-only') return false
    const text = imageText(image, field)
    if (hasText === undefined) hasText = Boolean(text)
    else if (hasText !== Boolean(text)) return false
    if (!text) continue
    const label = analyzeCaptionStart(text, options)
    if (label?.kind === 'label-only' || label?.hasExplicitNumber) return false
  }
  return true
}

const analyzeImageCaption = (children, invocation) => {
  const { captionSource, combineImageCaptions } = invocation.options
  const options = getMarkAnalysisState(invocation, 'img').generatedOptions
  for (const field of ['alt', 'title']) {
    const text = imageText(children[0], field)
    if (!text) continue
    let decision = analyzeCaptionStart(text, options)
    if (!decision && captionSource === field) {
      const defaults = getGeneratedLabelDefaults('img', text, options.markRegState)
      if (defaults?.label) {
        decision = analyzeCaptionStart(
          defaults.label + (defaults.joint || '') + (defaults.space || '') + text,
          options,
        )
      }
    }
    if (!decision) continue
    if (combineImageCaptions && children.length > 1 &&
        !canCombineCaptions(children, field, decision, options)) return null
    return decision
  }
  return null
}

const imageCaptionAt = (state, index, invocation) => {
  if (state.tokens[index]?.type !== 'paragraph_open' ||
      state.tokens[index + 1]?.children?.[0]?.type === 'image') return null
  return analyzeCaptionParagraph(
    index, state, getMarkAnalysisState(invocation, 'img').paragraphContext,
    invocation.options.paragraphAnalysisOptions,
  )
}

const collectCaptionCandidates = (state, invocation, timeline) => {
  let candidates = null
  let needsCounterPlan = false
  const { analysisOptions, marks, paragraphAnalysisOptions } = invocation.options
  const countImages = marks.includes('img')
  let precedingCaption = null
  let followingCaption = null
  const boundaries = timeline.boundaries
  let boundaryIndex = 0
  let context = timeline.initialContext

  for (let tokenIndex = 0; tokenIndex < state.tokens.length; tokenIndex++) {
    const paragraph = state.tokens[tokenIndex]
    if (
      !paragraph ||
      paragraph.type !== 'paragraph_open' ||
      paragraph.hidden
    ) {
      continue
    }
    const inline = state.tokens[tokenIndex + 1]
    if (
      !inline ||
      inline.type !== 'inline' ||
      inline.hidden ||
      typeof inline.content !== 'string'
    ) {
      continue
    }

    // Only visible paragraphs can consume a scope. Catch up across any
    // intervening headings, tables or fences before counting images too.
    while (boundaryIndex < boundaries.length && boundaries[boundaryIndex].tokenIndex < tokenIndex) {
      context = boundaries[boundaryIndex++].context
    }

    if (inline.children?.[0]?.type === 'image') {
      if (!countImages) continue
      // A caption between two images belongs to the first one unless
      // that image already consumed a preceding caption.
      if (precedingCaption?.paragraphIndex === tokenIndex - 3) continue
      if (!isImageParagraph(inline.children)) continue
      followingCaption = imageCaptionAt(state, tokenIndex + 3, invocation)
      if (followingCaption) continue
      const decision = analyzeImageCaption(inline.children, invocation)
      if (decision) {
        if (!candidates) candidates = []
        candidates.push({ context, decision, insertion: null })
      }
      continue
    }

    const leadingAnalysis = analyzeCaptionStart(inline.content, analysisOptions)
    if (!leadingAnalysis) continue

    const analysisState = getMarkAnalysisState(invocation, leadingAnalysis.mark)
    const claimed = followingCaption?.paragraphIndex === tokenIndex
    const decision = claimed && leadingAnalysis.mark === 'img'
      ? followingCaption
      : analyzeCaptionParagraph(
          tokenIndex,
          state,
          analysisState.paragraphContext,
          paragraphAnalysisOptions,
        )
    if (countImages && !claimed) {
      if (leadingAnalysis.mark === 'img') precedingCaption = decision
      // A shared label may have been classified as samp by the caller.
      else if (state.tokens[tokenIndex + 4]?.children?.[0]?.type === 'image') {
        precedingCaption = imageCaptionAt(state, tokenIndex, invocation)
      }
    }
    if (!assertMatchingAnalysis(leadingAnalysis, decision)) continue

    if (
      !Array.isArray(paragraph.map) ||
      !ensureLineOffsetsThrough(invocation, paragraph.map[1] - 1)
    ) {
      continue
    }
    const insertion = locateCaptionLabelInsertion(
      invocation.source,
      invocation.lineStarts,
      paragraph.map,
      decision,
    )
    if (insertion === null) continue

    if (!candidates) candidates = []
    candidates.push({
      context,
      decision,
      generatedAnalysisOptions: analysisState.generatedOptions,
      inlineContent: inline.content,
      insertion,
    })
    if (!decision.hasExplicitNumber) needsCounterPlan = true
  }
  return needsCounterPlan ? candidates : null
}

const collectFromState = (state) => {
  const invocation = state.env && state.env[invocationKey]
  if (!invocation) return
  parseFrontmatter(state, invocation)
  const timeline = createFigureCaptionScopeTimeline(
    state,
    invocation.options.timelinePolicy,
  )
  invocation.candidates = timeline && !timeline.hasUnmappableBoundaries
    ? collectCaptionCandidates(state, invocation, timeline)
    : null
}

parser.core.ruler.after('inline', collectorRuleName, collectFromState)

const getCounterPartition = (counters, counterKey) => {
  let partition = counters.get(counterKey)
  if (!partition) {
    partition = new Map()
    counters.set(counterKey, partition)
  }
  return partition
}

const buildGeneratedNumberInsertion = (candidate, number) => {
  const label = candidate.decision.labelText
  const code = label.charCodeAt(0)
  const asciiAlphabetic = (
    (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a)
  )
  const replacement = (asciiAlphabetic ? ' ' : '') + number
  const content = label + replacement + candidate.inlineContent.slice(label.length)
  const analysis = analyzeCaptionStart(
    content,
    candidate.generatedAnalysisOptions,
  )
  if (
    !analysis ||
    analysis.mark !== candidate.decision.mark ||
    analysis.labelText !== label ||
    !analysis.hasExplicitNumber ||
    analysis.number !== number
  ) {
    throw new RangeError('The generated caption replacement is not valid p-captions syntax.')
  }
  return {
    end: candidate.insertion,
    expected: '',
    replacement,
    start: candidate.insertion,
  }
}

const planEdits = (source, candidates, resolveCounterKey) => {
  const counters = new Map()
  const edits = []

  for (let index = 0; index < candidates.length; index++) {
    const candidate = candidates[index]
    const partition = getCounterPartition(
      counters,
      resolveCounterKey(candidate.decision),
    )
    const sequenceKey = candidate.context.sequenceKey
    const current = partition.get(sequenceKey) || 0

    if (candidate.decision.hasExplicitNumber) {
      const explicit = numberCodec.parseExplicit(
        candidate.decision.number,
        candidate.context,
      )
      if (explicit !== null && explicit > current) {
        partition.set(sequenceKey, explicit)
      }
      continue
    }

    const next = current + 1
    if (!Number.isSafeInteger(next)) {
      throw new RangeError('The next caption counter is not a safe integer.')
    }
    if (candidate.insertion !== null) {
      const number = numberCodec.format(next, candidate.context)
      edits.push(buildGeneratedNumberInsertion(candidate, number))
    }
    partition.set(sequenceKey, next)
  }

  return rebuildSource(source, edits)
}

export const setFigureCaptionNumbers = (source, options) => {
  if (typeof source !== 'string') {
    throw new TypeError('source must be a string.')
  }
  const normalized = normalizeTransformOptions(options)
  if (normalized.marks.length === 0 || source.length === 0) return source

  const invocation = {
    analysisStateByMark: null,
    lineStarts: null,
    options: normalized,
    candidates: undefined,
    source,
  }
  const env = { [invocationKey]: invocation }
  const parseSource = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  parser.parse(parseSource, env)

  if (invocation.candidates === undefined) {
    throw new Error('The markdown-it collector did not produce a result.')
  }
  if (!invocation.candidates) return source
  return planEdits(source, invocation.candidates, invocation.options.resolveCounterKey)
}
