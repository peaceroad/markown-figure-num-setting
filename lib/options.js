import { CORE_SCHEMA, loadAll as parseYamlDocuments } from 'js-yaml'
import {
  getMarkRegStateForLanguages,
  normalizeAutoLabelNumberSets,
} from 'p7d-markdown-it-p-captions'
import {
  createFigureCaptionCounterKeyResolver,
  normalizeFigureCaptionNumberingPolicy,
} from '@peaceroad/markdown-it-figure-with-p-caption/caption-numbering.js'

const hasOwn = (value, key) => Object.prototype.hasOwnProperty.call(value, key)
const defaultMarks = Object.freeze(['img'])
const topLevelOptionNames = new Set([
  'frontmatter',
  'imageAlt',
  'languages',
  'marks',
  'multipleImageCaptions',
  'numbering',
])
const imageCaptionOptionNames = new Set(['combine', 'nested', 'position'])
const numberingOptionNames = new Set(['scope', 'separator'])
const numberingScopeOptionNames = new Set([
  'headingLevels',
  'repeatScope',
  'sources',
])
const frontmatterOptionNames = new Set(['parse'])
const yamlParseOptions = Object.freeze({
  maxAliases: 100,
  maxDepth: 100,
  schema: CORE_SCHEMA,
})
const legacyOptionMigrations = Object.freeze({
  img: 'Use marks: ["img"].',
  video: 'Use marks: ["video"].',
  table: 'Use marks: ["table"].',
  'pre-code': 'Use marks: ["code"] or marks: ["pre-code"].',
  'pre-samp': 'Use marks: ["samp"] or marks: ["pre-samp"].',
  blockquote: 'The blockquote mark is not supported by the source editor.',
  slide: 'The slide mark is not supported by the source editor.',
  audio: 'The audio mark is not supported by the source editor.',
  labelMarkMap: 'Order marks to define ambiguous-label priority.',
  noSetAlt: 'Image alt rewriting is not supported.',
  setNumberAlt: 'Image alt rewriting is not supported.',
  setImgAlt: 'Image alt rewriting is not supported.',
})
let defaultTransformOptions = null

const isPlainObject = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null
}

const assertKnownProperties = (value, allowed, optionName) => {
  const keys = Object.keys(value)
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index]
    if (!allowed.has(key)) {
      throw new TypeError(`${optionName} property "${key}" is not supported.`)
    }
  }
}

// Accept the renderer's full option so callers can share a frozen settings object.
const normalizeImageCaptionCombination = (value) => {
  if (typeof value === 'boolean') return value
  if (!isPlainObject(value)) {
    throw new TypeError('options.multipleImageCaptions must be a boolean or an options object.')
  }
  let combine = true
  for (const [key, flag] of Object.entries(value)) {
    if (!imageCaptionOptionNames.has(key) || typeof flag !== 'boolean') {
      throw new TypeError('Invalid options.multipleImageCaptions.' + key)
    }
    if (key === 'combine') combine = flag
  }
  return combine
}

const validateNumberingInput = (value) => {
  if (value === undefined || value === null) return
  if (!isPlainObject(value)) {
    throw new TypeError('options.numbering must be an object, null, or undefined.')
  }
  assertKnownProperties(value, numberingOptionNames, 'options.numbering')
  if (!hasOwn(value, 'scope')) return
  const scope = value.scope
  if (
    scope === undefined ||
    scope === null ||
    scope === 'auto' ||
    scope === 'document'
  ) {
    return
  }
  if (!isPlainObject(scope)) {
    throw new TypeError(
      'options.numbering.scope must be "auto", "document", a plain object, null, or undefined.',
    )
  }
  assertKnownProperties(
    scope,
    numberingScopeOptionNames,
    'options.numbering.scope',
  )
}

const defaultFrontmatterParser = (raw) => {
  const documents = parseYamlDocuments(raw, yamlParseOptions)
  if (documents.length > 1) {
    throw new TypeError('frontmatter YAML must contain a single document.')
  }
  return documents[0] ?? {}
}

const normalizeFrontmatterParser = (value) => {
  if (value === undefined) return defaultFrontmatterParser
  if (!isPlainObject(value)) {
    throw new TypeError('options.frontmatter must be an object.')
  }
  assertKnownProperties(value, frontmatterOptionNames, 'options.frontmatter')
  if (!hasOwn(value, 'parse') || typeof value.parse !== 'function') {
    throw new TypeError('options.frontmatter.parse must be a synchronous function.')
  }
  return value.parse
}

export const isPlainFrontmatterObject = isPlainObject

export const normalizeTransformOptions = (value) => {
  if (value === undefined && defaultTransformOptions) {
    return defaultTransformOptions
  }
  const options = value === undefined ? {} : value
  if (!isPlainObject(options)) {
    throw new TypeError('options must be an object or undefined.')
  }

  const keys = Object.keys(options)
  for (let index = 0; index < keys.length; index++) {
    const key = keys[index]
    if (hasOwn(legacyOptionMigrations, key)) {
      throw new TypeError(
        `Legacy option "${key}" is not supported. ${legacyOptionMigrations[key]}`,
      )
    }
    if (!topLevelOptionNames.has(key)) {
      throw new TypeError(`options property "${key}" is not supported.`)
    }
  }

  const marks = hasOwn(options, 'marks')
    ? normalizeAutoLabelNumberSets(options.marks)
    : defaultMarks
  const hasMarks = marks.length > 0

  const languagesProvided = hasOwn(options, 'languages')
  if (languagesProvided && !Array.isArray(options.languages)) {
    throw new TypeError('options.languages must be an array when provided.')
  }
  const markRegState = hasMarks || languagesProvided
    ? getMarkRegStateForLanguages(
        languagesProvided ? options.languages : undefined,
      )
    : null
  const languages = markRegState?.languages

  const numberingProvided = hasOwn(options, 'numbering')
  const numberingInput = numberingProvided ? options.numbering : undefined
  validateNumberingInput(numberingInput)
  let numberingPolicy = null
  if (hasMarks || numberingProvided) {
    numberingPolicy = normalizeFigureCaptionNumberingPolicy(numberingInput)
  }
  const timelinePolicy = hasMarks
    ? numberingPolicy || normalizeFigureCaptionNumberingPolicy({ scope: 'document' })
    : null
  if (hasOwn(options, 'imageAlt')) {
    if (options.imageAlt !== false) {
      throw new TypeError(
        'options.imageAlt currently accepts only false; structural image-alt rewriting is not implemented.',
      )
    }
  }

  const normalized = Object.freeze({
    analysisOptions: hasMarks ? createAnalysisOptions(marks, markRegState) : null,
    combineImageCaptions: hasOwn(options, 'multipleImageCaptions') &&
      normalizeImageCaptionCombination(options.multipleImageCaptions),
    frontmatterParser: normalizeFrontmatterParser(options.frontmatter),
    marks,
    paragraphAnalysisOptions: hasMarks
      ? Object.freeze({ markRegState })
      : null,
    resolveCounterKey: hasMarks
      ? createFigureCaptionCounterKeyResolver({ languages })
      : null,
    timelinePolicy,
  })
  if (value === undefined) defaultTransformOptions = normalized
  return normalized
}

const createAnalysisOptions = (marks, markRegState) => Object.freeze(
  marks.length === 1
    ? { markRegState, preferredMark: marks[0] }
    : { markRegState, allowedMarks: marks },
)

// The public figure timeline resolves scope and separator. Source selection
// and the enabled marks must be known before scanning caption paragraphs.
const readField = (meta, key, parent, field) => {
  if (!parent || !hasOwn(parent, field)) return hasOwn(meta, key) ? meta[key] : undefined
  if (hasOwn(meta, key)) throw new TypeError(key + ' is defined more than once.')
  return parent[field]
}

export const applyDocumentOptions = (options, meta) => {
  const source = readField(meta, 'caption.source', meta.caption, 'source')
  if (source !== undefined && source !== 'alt' && source !== 'title') {
    throw new TypeError('caption.source must be alt or title.')
  }
  const number = readField(meta, 'caption.label.number', meta.caption?.label, 'number')
  if (number === undefined) {
    return source === undefined ? options : { ...options, captionSource: source }
  }
  const marks = Array.isArray(number) ? number : [number]
  if (!marks.length || marks.length > 2 ||
      marks.some(mark => mark !== 'img' && mark !== 'table') ||
      (marks.length === 2 && marks[0] === marks[1])) {
    throw new TypeError('caption.label.number must specify img, table, or both once.')
  }
  const targets = Object.freeze([...marks])
  return {
    ...options,
    captionSource: source,
    marks: targets,
    analysisOptions: createAnalysisOptions(targets, options.analysisOptions.markRegState),
  }
}
