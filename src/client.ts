/**
 * SoMark document-parsing API client: multipart task submission, status
 * polling, usage queries, option normalization, OXR Free API limits, metadata
 * extraction, and output capping. Pure against the network — every HTTP call
 * goes through the global `fetch`, which tests stub; nothing here touches
 * `ctx` or the filesystem.
 *
 * Kept in line with the SoMark CLI, the MCP server, the skills and the Dify
 * plugin: a request carries one credential (the `api_key` field or a Bearer
 * token) and never an empty one; every submission carries an Idempotency-Key
 * that its resends reuse, so a resend never creates a second task or charges
 * twice; rate limits (1101, 1124), HTTP 429/5xx and transport failures are
 * sent again, nothing else is; task statuses are read case-insensitively; and
 * a refusal's `data.reason` becomes a step the user can take.
 * @module @deepseek-ai/dsh-tool-somark/client
 */

import { constants as zlibConstants, inflateSync } from 'node:zlib'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import { DEFAULT_FEATURE_CONFIG } from './features.ts'
import { SERVICE_PRESETS } from './services.ts'
import type {
  SomarkElementFormatKey,
  SomarkElementFormatOverrides,
  SomarkElementFormats,
  SomarkErrorCode,
  SomarkFeatureConfig,
  SomarkFeatureConfigOverrides,
  SomarkOutputCaps,
  SomarkOutputFormat,
  SomarkParseOutput,
  SomarkRequestFeatureConfig,
  SomarkTaskOutputs,
  SomarkTier,
  SomarkToolResult,
  SomarkUsage,
  SomarkUsageBlock,
  SomarkUsageFilters,
} from './types.ts'

export { DEFAULT_FEATURE_CONFIG }

/** Public SoMark API base; the parse endpoints append their paths. */
export const SOMARK_DEFAULT_BASE_URL = SERVICE_PRESETS['somark-cn']
/** Multipart task-submission endpoint. */
export const SOMARK_PARSE_PATH = '/parse/async'
/** Task-status polling endpoint. */
export const SOMARK_CHECK_PATH = '/parse/async_check'
/** Remaining pages and pages used per project. */
export const SOMARK_USAGE_PATH = '/usage'
/** Formats requested per parse when config omits them. */
export const DEFAULT_OUTPUT_FORMATS: readonly SomarkOutputFormat[] = ['markdown', 'json']
/** Default per-element rendering formats (the SoMark workbench defaults). */
export const DEFAULT_ELEMENT_FORMATS: SomarkElementFormats = {
  image: 'url',
  formula: 'latex',
  table: 'html',
  cs: 'image',
}
/** Allowed rendering values per element-format key. */
export const SUPPORTED_ELEMENT_FORMAT_VALUES: Record<SomarkElementFormatKey, readonly string[]> = {
  image: ['url', 'base64', 'none'],
  formula: ['latex', 'mathml', 'ascii'],
  table: ['html', 'image', 'markdown'],
  cs: ['image'],
}
/** Default delay between status polls (2 seconds). */
export const DEFAULT_POLL_INTERVAL_MS = 2_000
/** Default poll attempts at the default interval (≈ 33 minutes). */
export const DEFAULT_MAX_POLL_ATTEMPTS = 1_000
/** Default upload cap — SoMark's documented 200 MB file limit. */
export const DEFAULT_MAX_FILE_BYTES = 200 * 1024 * 1024
/** Default cap on the markdown returned in one tool result. */
export const DEFAULT_MARKDOWN_CAP_CHARS = 200_000
/** Default cap on the stringified JSON returned in one tool result. */
export const DEFAULT_JSON_CAP_CHARS = 200_000
/** Resends of a submission or a usage query after a temporary failure. */
export const DEFAULT_MAX_RETRIES = 2
/** First wait before a resend; it doubles each time, up to 10 seconds. */
export const DEFAULT_RETRY_BASE_MS = 1_000
/** Failed status checks in a row that polling tolerates before it gives up. */
export const POLL_MAX_TRANSIENT_FAILURES = 5
/** The OXR Free API takes files up to 10 MB. */
export const OXR_MAX_BYTES = 10 * 1024 * 1024
/** The OXR Free API takes PDFs up to 20 pages. */
export const OXR_MAX_PAGES = 20
/** File extensions the OXR Free API takes, lowercased. */
export const OXR_DOCUMENT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.pdf', '.png', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff', '.webp',
])
/** The OXR Free API's limits, as every SoMark connector words them. */
export const OXR_LIMITS = 'up to 10 MB and 20 pages per file; PDF, PNG, JPG, JPEG, BMP, TIF, TIFF and WebP only'
/** File extensions the SoMark API accepts, lowercased. */
export const SUPPORTED_DOCUMENT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.bmp',
  '.tif',
  '.tiff',
  '.jp2',
  '.dib',
  '.ppm',
  '.pgm',
  '.pbm',
  '.gif',
  '.heic',
  '.heif',
  '.webp',
  '.xpm',
  '.tga',
  '.dds',
  '.xbm',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
])

/**
 * Typed SoMark failure extending {@link HarnessError}, so the tool registry
 * exposes the stable machine-routable code on `error.info.code`.
 */
export class SomarkError extends HarnessError {
  override readonly code: SomarkErrorCode

  constructor(code: SomarkErrorCode, message: string, options?: ErrorOptions) {
    super(message, code, options)
    this.code = code
  }
}

/**
 * The lowercase extension of a path, or `undefined` when it has none.
 * @param path - the path to inspect.
 * @returns the extension without its dot, lowercased, or undefined.
 */
export function documentExtension(path: string): string | undefined {
  const lastDot = path.lastIndexOf('.')
  if (lastDot < 0 || lastDot === path.length - 1) return undefined
  return path.slice(lastDot + 1).toLowerCase()
}

/**
 * Whether an extension (lowercased, no dot) is accepted by the SoMark API.
 * @param extension - the extension to test, as returned by {@link documentExtension}.
 * @returns true when the API accepts the extension.
 */
export function isSupportedDocumentExtension(extension: string | undefined): boolean {
  return extension !== undefined && SUPPORTED_DOCUMENT_EXTENSIONS.has(`.${extension}`)
}

/**
 * Merge partial element-format overrides onto the defaults and reject unknown
 * keys or values. Deployment config passes through here at plugin load so a
 * typo fails the load instead of a later parse. A `null` value unsets a key
 * and keeps its default.
 * @param partial - the configured overrides, if any.
 * @returns the complete element formats sent with every request.
 */
export function normalizeElementFormats(partial?: SomarkElementFormatOverrides): SomarkElementFormats {
  const normalized: Record<string, unknown> = { ...DEFAULT_ELEMENT_FORMATS }
  const allowedByKey = SUPPORTED_ELEMENT_FORMAT_VALUES as Record<string, readonly string[]>
  for (const [key, value] of Object.entries(partial ?? {}) as [string, unknown][]) {
    const allowed = allowedByKey[key]
    if (allowed === undefined) {
      throw new SomarkError(
        'CONFIG_INVALID',
        `Unsupported element format key "${key}". Allowed keys: ${Object.keys(SUPPORTED_ELEMENT_FORMAT_VALUES).join(', ')}`,
      )
    }
    if (value === null) continue
    if (typeof value !== 'string' || !allowed.includes(value)) {
      throw new SomarkError(
        'CONFIG_INVALID',
        `Unsupported element format "${key}: ${JSON.stringify(value)}". Allowed values: ${JSON.stringify(allowed)}`,
      )
    }
    normalized[key] = value
  }
  return normalized as unknown as SomarkElementFormats
}

/**
 * Merge partial feature-config overrides onto the defaults and reject unknown
 * keys or non-boolean values. Deployment config passes through here at plugin
 * load so a typo fails the load instead of a later parse, and again on every
 * parse, as the plugin page changes the switches without a reload. A `null`
 * value unsets a key and keeps its default.
 * @param partial - the configured overrides, if any.
 * @returns the complete feature config.
 */
export function normalizeFeatureConfig(partial?: SomarkFeatureConfigOverrides): SomarkFeatureConfig {
  const normalized: SomarkFeatureConfig = { ...DEFAULT_FEATURE_CONFIG }
  if (partial !== undefined) {
    for (const [key, value] of Object.entries(partial) as [string, unknown][]) {
      if (!(key in DEFAULT_FEATURE_CONFIG)) {
        throw new SomarkError('CONFIG_INVALID', `Unknown feature config "${key}"`)
      }
      if (value === null) continue
      if (typeof value !== 'boolean') {
        throw new SomarkError('CONFIG_INVALID', `Feature config "${key}" must be a boolean, got ${typeof value}`)
      }
      normalized[key as keyof SomarkFeatureConfig] = value
    }
  }
  return normalized
}

/**
 * The switches to send with one request. A server refuses a switch it does not
 * know, and a private deployment may be an old version, so the later switches
 * are sent only when on. Page rotation is the exception: other tiers get it
 * even when off, as the server may rotate by default.
 * @param config - the switches set on the plugin page or in the profile.
 * @param tier - where the request goes.
 * @param call - what the call asked for; an omitted switch keeps the configured choice.
 * @returns the `feature_config` of the request.
 */
export function requestFeatureConfig(
  config: SomarkFeatureConfig,
  tier: SomarkTier,
  call: { pageRotate?: boolean; wordTracing?: boolean } = {},
): SomarkRequestFeatureConfig {
  const { enable_chart_to_table, enable_image_ocr, enable_page_rotate, enable_word_tracing, ...rest } = config
  const rotate = call.pageRotate ?? enable_page_rotate
  return {
    ...rest,
    ...enable_chart_to_table ? { enable_chart_to_table } : {},
    ...enable_image_ocr ? { enable_image_ocr } : {},
    ...rotate || tier !== 'private' ? { enable_page_rotate: rotate } : {},
    ...call.wordTracing ?? enable_word_tracing ? { enable_word_tracing: true } : {},
  }
}

/**
 * Whether a JSON output has the box of any character. Word tracing leaves
 * `chars` out of every block it could not trace, and of all of them when the
 * service does not support it.
 * @param json - the `json` output of a task.
 * @returns true when some block has `chars`.
 */
export function hasCharacterBoxes(json: unknown): boolean {
  const pages = recordOf(json)?.pages
  return Array.isArray(pages) && pages.some((page) => {
    const blocks = recordOf(page)?.blocks
    return Array.isArray(blocks) && blocks.some(block => recordOf(block)?.chars !== undefined)
  })
}

/**
 * Validate a requested output-format list (at least one, all supported).
 * @param values - the formats to request.
 * @returns the same formats in order.
 */
export function normalizeOutputFormats(values: readonly string[]): SomarkOutputFormat[] {
  if (values.length === 0) {
    throw new SomarkError('CONFIG_INVALID', 'At least one output format is required')
  }
  const normalized: SomarkOutputFormat[] = []
  for (const format of values) {
    if (format !== 'markdown' && format !== 'json') {
      throw new SomarkError('CONFIG_INVALID', `Unsupported output format "${format}"; supported: markdown, json`)
    }
    normalized.push(format)
  }
  return normalized
}

/** Options for {@link submitParseTask}. */
export interface SubmitParseTaskOptions {
  /** Endpoint base; the parse path appends. */
  baseURL: string
  /** API key, sent as the multipart `api_key` field when the service uses one. Never sent with `bearer`. */
  apiKey?: string
  /** Access token, sent as `Authorization: Bearer`. Takes the place of `apiKey`. */
  bearer?: string
  /** Renews an access token the API refused (401 `invalid_token`); the request is sent once more with the new one. */
  renewBearer?: (rejected: string) => Promise<string>
  /** The document bytes to upload. */
  file: Uint8Array
  /** The document file name, sent as the multipart `file` filename. */
  fileName: string
  /** Formats to request. */
  outputFormats: readonly SomarkOutputFormat[]
  /** Complete per-element rendering formats. */
  elementFormats: SomarkElementFormats
  /** The feature switches of this request, see {@link requestFeatureConfig}. */
  featureConfig: SomarkRequestFeatureConfig
  /** Cancels the submission request. */
  signal?: AbortSignal
  /** The Idempotency-Key of this submission; generated when omitted. Every resend reuses it. */
  idempotencyKey?: string
  /** Resends after a temporary failure. Defaults to {@link DEFAULT_MAX_RETRIES}. */
  maxRetries?: number
  /** First wait before a resend, in milliseconds. Defaults to {@link DEFAULT_RETRY_BASE_MS}. */
  retryBaseMs?: number
}

/**
 * Submit one document to the SoMark async parse API and return the task id.
 * Rate limits, HTTP 429/5xx and transport failures are sent again with the
 * same Idempotency-Key, so SoMark never creates a second task for them.
 * @param options - submission parameters.
 * @returns the `task_id` SoMark assigned.
 */
export async function submitParseTask(options: SubmitParseTaskOptions): Promise<string> {
  const idempotencyKey = options.idempotencyKey ?? globalThis.crypto.randomUUID()
  const fields: [string, string][] = options.outputFormats.map(format => ['output_formats', format])
  fields.push(['element_formats', JSON.stringify(options.elementFormats)])
  fields.push(['feature_config', JSON.stringify(options.featureConfig)])
  const { credential, renew } = tokenRenewal(options)
  const payload = await withRetries(options, async () => postForm({
    baseURL: options.baseURL,
    path: SOMARK_PARSE_PATH,
    credential,
    fields,
    file: { bytes: options.file, name: options.fileName },
    idempotencyKey,
    signal: options.signal,
  }), { failure: 'SUBMIT_FAILED', what: 'SoMark task submission failed' }, renew)
  const taskId = recordOf(payload.data)?.task_id
  if (typeof taskId !== 'string' || taskId.length === 0) {
    throw new SomarkError('INVALID_RESPONSE', 'SoMark task submission response carried no task_id')
  }
  return taskId
}

/** Options for {@link pollParseTask}. */
export interface PollParseTaskOptions {
  /** Endpoint base; the check path appends. */
  baseURL: string
  /** API key, if the service uses one. Never sent with `bearer`. */
  apiKey?: string
  /** Access token, sent as `Authorization: Bearer`. Takes the place of `apiKey`. */
  bearer?: string
  /** Renews an access token the API refused (401 `invalid_token`); the check is sent once more with the new one. */
  renewBearer?: (rejected: string) => Promise<string>
  /** The task id returned by {@link submitParseTask}. */
  taskId: string
  /** Maximum number of polls before giving up. */
  maxAttempts: number
  /** Delay between polls, in milliseconds. */
  intervalMs: number
  /** Cancels the wait between polls and the in-flight check. */
  signal?: AbortSignal
}

/**
 * Poll a SoMark parse task until it succeeds or fails. A temporary failure of
 * a status check (network, HTTP 429/5xx, rate limit, an unreadable body)
 * counts as one attempt and is retried, up to {@link POLL_MAX_TRANSIENT_FAILURES}
 * in a row; a refused check (a rejected credential, an unknown task) stops the
 * loop at once. Statuses are read case-insensitively: `success` with its
 * result returns, `failed` throws, anything else (waiting, queuing,
 * processing, converting, or success before its result) is polled again.
 * @param options - polling parameters.
 * @returns the task `outputs` on success.
 */
export async function pollParseTask(options: PollParseTaskOptions): Promise<SomarkParseOutput> {
  let failuresInARow = 0
  const { credential, renew } = tokenRenewal(options)
  for (let attempt = 0; attempt < options.maxAttempts; attempt++) {
    await sleep(options.intervalMs, options.signal)
    const outcome = await postForm({
      baseURL: options.baseURL,
      path: SOMARK_CHECK_PATH,
      credential,
      fields: [['task_id', options.taskId]],
      signal: options.signal,
    })
    // Checking again with a renewed token is not a poll of its own.
    if (await renew(outcome)) {
      attempt--
      continue
    }
    if (outcome.kind === 'refused') {
      throw new SomarkError('CHECK_FAILED', `SoMark status check failed (${outcome.detail})`)
    }
    if (outcome.kind !== 'ok') {
      failuresInARow++
      if (failuresInARow > POLL_MAX_TRANSIENT_FAILURES) {
        throw new SomarkError(
          'CHECK_FAILED',
          `SoMark status check failed ${failuresInARow} times in a row (${outcome.detail}); task ${options.taskId} may still finish.`,
        )
      }
      continue
    }
    failuresInARow = 0
    const data = recordOf(outcome.payload.data)
    const status = taskStatus(data)
    if (status === 'failed') {
      const detail = taskErrorOf(data) || JSON.stringify(data)
      throw new SomarkError('TASK_FAILED', `SoMark parsing task failed: ${detail}`)
    }
    const result = recordOf(data?.result)
    if (status === 'success' && result !== undefined) {
      const outputs = (result.outputs ?? result) as SomarkParseOutput
      const pageCount = recordOf(data?.metadata)?.page_num
      return typeof pageCount === 'number' ? { ...outputs, pageCount } : outputs
    }
  }
  throw new SomarkError(
    'POLL_TIMEOUT',
    `SoMark task ${options.taskId} did not finish within ${options.maxAttempts} polls`,
  )
}

/**
 * The task status in lower case: the API has answered both `SUCCESS` and `success`.
 * @param data - the `data` block of a status check.
 * @returns the status, lowercased, or an empty string.
 */
export function taskStatus(data: Record<string, unknown> | undefined): string {
  const status = data?.status
  return typeof status === 'string' ? status.trim().toLowerCase() : ''
}

/** Why a task failed, from its `data` block. */
function taskErrorOf(data: Record<string, unknown> | undefined): string {
  for (const key of ['error_message', 'error', 'message', 'msg', 'detail']) {
    const value = data?.[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

/**
 * Extract the markdown, JSON payload, and metadata page/token counts from a
 * successful task's outputs. Counts default to 0 when the JSON metadata is
 * missing or malformed, so the result stays a typed value.
 * @param outputs - the outputs returned by the API.
 * @returns normalized task outputs.
 */
export function extractParseOutputs(outputs: SomarkParseOutput): SomarkTaskOutputs {
  const markdown = typeof outputs.markdown === 'string' ? outputs.markdown : ''
  const json = outputs.json
  let pageCount = outputs.pageCount ?? 0
  let tokenCount = 0
  if (json !== null && typeof json === 'object') {
    const metadata = (json as { metadata?: unknown }).metadata
    if (metadata !== null && typeof metadata === 'object') {
      const page = (metadata as { page_count?: unknown }).page_count
      const tokens = (metadata as { token_count?: unknown }).token_count
      if (typeof page === 'number') pageCount = page
      if (typeof tokens === 'number') tokenCount = tokens
    }
  }
  return { markdown, ...json !== undefined ? { json } : {}, pageCount, tokenCount }
}

/**
 * Apply the configured output caps to a parsed task's outputs. Markdown is
 * sliced with a `truncated` flag; JSON is dropped with a `jsonOmitted` flag
 * when its stringified form exceeds the JSON cap.
 * @param outputs - the parsed task outputs.
 * @param caps - the configured caps.
 * @returns the canonical tool result.
 */
export function capParseOutputs(outputs: SomarkTaskOutputs, caps: SomarkOutputCaps): SomarkToolResult {
  const truncated = outputs.markdown.length > caps.markdownCapChars
  const markdown = truncated ? outputs.markdown.slice(0, caps.markdownCapChars) : outputs.markdown
  const base: SomarkToolResult = {
    markdown,
    truncated,
    pageCount: outputs.pageCount,
    tokenCount: outputs.tokenCount,
  }
  if (outputs.json === undefined) return base
  if (JSON.stringify(outputs.json).length <= caps.jsonCapChars) return { ...base, json: outputs.json }
  return { ...base, jsonOmitted: true }
}

/**
 * Render the model-facing text for a completed parse result.
 * @param value - the canonical tool result.
 * @returns the text the model sees.
 */
export function formatParseResult(value: SomarkToolResult): string {
  const lines = [
    `Parsed ${value.pageCount} page(s), ${value.tokenCount} token(s).`,
    '',
    value.markdown,
  ]
  if (value.truncated) lines.push('', '[Markdown truncated at the configured output cap; the parse itself is complete.]')
  if (value.jsonOmitted) lines.push('', '[JSON omitted: larger than the configured output cap.]')
  if (value.jsonFile) lines.push('', `[JSON with character coordinates saved to ${value.jsonFile}]`)
  for (const note of value.notes ?? []) lines.push('', `[${note}]`)
  return lines.join('\n')
}

// ---------------------------------------------------------------- usage

/** Options for {@link fetchUsage}. */
export interface FetchUsageOptions {
  /** Endpoint base; the usage path appends. */
  baseURL: string
  /** API key. Never sent with `bearer`. */
  apiKey?: string
  /** Access token, sent as `Authorization: Bearer`. Takes the place of `apiKey`. */
  bearer?: string
  /** Renews an access token the API refused (401 `invalid_token`); the query is sent once more with the new one. */
  renewBearer?: (rejected: string) => Promise<string>
  /** True for the official API: without a dashboard link from the API, its workbench is named. */
  official?: boolean
  /** Filters of the used pages, as returned by {@link usageFilters}. */
  filters?: SomarkUsageFilters
  /** Cancels the query. */
  signal?: AbortSignal
  /** Resends after a temporary failure. Defaults to {@link DEFAULT_MAX_RETRIES}. */
  maxRetries?: number
  /** First wait before a resend, in milliseconds. Defaults to {@link DEFAULT_RETRY_BASE_MS}. */
  retryBaseMs?: number
}

/**
 * Remaining pages of the whole account, and the pages each project used.
 * Consumes no quota. The filters narrow the used pages only.
 * @param options - query parameters.
 * @returns the usage, in the shape every SoMark connector gives it.
 */
export async function fetchUsage(options: FetchUsageOptions): Promise<SomarkUsage> {
  const fields = Object.entries(options.filters ?? {})
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1] !== '')
  const { credential, renew } = tokenRenewal(options)
  const payload = await withRetries(options, async () => postForm({
    baseURL: options.baseURL,
    path: SOMARK_USAGE_PATH,
    credential,
    fields,
    signal: options.signal,
  }), { failure: 'USAGE_FAILED', what: 'SoMark usage query failed' }, renew)
  return parseUsage(payload, options.baseURL, options.official === true)
}

const DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/

/** A real calendar date written YYYY-MM-DD. */
function isDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`)
  return DATE_TEXT.test(value) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

/**
 * The filters of a usage query, checked before anything is sent: dates must
 * be real YYYY-MM-DD dates and the start cannot be after the end (the API
 * would answer code 1206). Blank values are left out.
 * @param input - the filters as given.
 * @returns only the filters given, trimmed.
 */
export function usageFilters(input: { projectId?: string; startDate?: string; endDate?: string }): SomarkUsageFilters {
  const filters: SomarkUsageFilters = {}
  const projectId = input.projectId?.trim()
  if (projectId) filters.project_id = projectId
  for (const [key, value] of [['start_date', input.startDate?.trim()], ['end_date', input.endDate?.trim()]] as const) {
    if (!value) continue
    if (!isDate(value)) {
      throw new SomarkError('INVALID_ARGUMENT', `${key} must be a real date in YYYY-MM-DD: ${value}`)
    }
    filters[key] = value
  }
  if (filters.start_date && filters.end_date && filters.start_date > filters.end_date) {
    throw new SomarkError(
      'INVALID_ARGUMENT',
      `start_date (${filters.start_date}) cannot be after end_date (${filters.end_date})`,
    )
  }
  return filters
}

function count(value: unknown): number {
  return integerOrNull(value) ?? 0
}

function integerOrNull(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return Math.trunc(value)
  if (typeof value === 'string' && /^\s*-?\d+\s*$/.test(value)) return Number.parseInt(value, 10)
  return null
}

/** Pages under the documented name (`consumed_*`), else under the name an older server used (`total_pages`). */
function pages(block: Record<string, unknown>, name: string, legacy: string): number {
  const value = block[name]
  return count(value === undefined || value === null ? block[legacy] : value)
}

/**
 * The API sends `usage.consumed_total_pages` and `projects[].consumed_pages`; older servers sent
 * `total_pages`. Both are read, as the SoMark CLI does, and given back as `total_pages`.
 */
function usageBlock(raw: unknown): SomarkUsageBlock | null {
  const block = recordOf(raw)
  if (!block) return null
  const window = recordOf(block.range) ?? {}
  const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)
  const projects = (Array.isArray(block.projects) ? block.projects : [])
    .map(recordOf)
    .filter((item): item is Record<string, unknown> => item !== undefined)
    .map(item => ({
      project_id: item.project_id === undefined || item.project_id === null ? null : String(item.project_id),
      project_name: item.project_name === undefined || item.project_name === null ? '' : String(item.project_name),
      total_pages: pages(item, 'consumed_pages', 'total_pages'),
    }))
  return {
    range: { start_date: text(window.start_date), end_date: text(window.end_date) },
    total_pages: pages(block, 'consumed_total_pages', 'total_pages'),
    projects,
  }
}

/**
 * The `/usage` answer in the shape the SoMark CLI gives it. Remaining pages
 * are for the whole account; the free limits are `null` when the API does not
 * send them. Without a dashboard link from the API, an official address gets
 * its workbench.
 * @param payload - the answer body.
 * @param baseURL - the address that answered.
 * @param official - whether that address is the official API.
 * @returns the usage.
 */
export function parseUsage(payload: Record<string, unknown>, baseURL: string, official: boolean): SomarkUsage {
  const data = recordOf(payload.data) ?? {}
  let dashboard = typeof data.dashboard_url === 'string' ? data.dashboard_url.trim() : ''
  if (!dashboard && official) {
    const host = URL.parse(baseURL)?.host
    if (host) dashboard = `https://${host}/workbench`
  }
  return {
    remaining_paid_pages: count(data.remaining_paid_pages),
    remaining_free_pages_today: count(data.remaining_free_pages_today),
    remaining_free_pages_this_month: count(data.remaining_free_pages_this_month),
    daily_free_limit: integerOrNull(data.daily_free_limit),
    monthly_free_limit: integerOrNull(data.monthly_free_limit),
    dashboard_url: dashboard || null,
    usage: usageBlock(data.usage),
  }
}

/**
 * Render the model-facing text of a usage answer.
 * @param usage - the usage returned by {@link fetchUsage}.
 * @returns the text the model sees.
 */
export function formatUsage(usage: SomarkUsage): string {
  const number = (value: number): string => value.toLocaleString('en-US')
  const lines = [
    'Remaining pages are for the whole account. Used pages count successful parses, by submission date.',
    `Paid pages remaining: ${number(usage.remaining_paid_pages)}`,
    `Free pages remaining today: ${number(usage.remaining_free_pages_today)}`,
    `Free pages remaining this month: ${number(usage.remaining_free_pages_this_month)}`,
  ]
  if (usage.daily_free_limit !== null) lines.push(`Daily free limit: ${number(usage.daily_free_limit)}`)
  if (usage.monthly_free_limit !== null) lines.push(`Monthly free limit: ${number(usage.monthly_free_limit)}`)
  if (usage.dashboard_url) lines.push(`Dashboard: ${usage.dashboard_url}`)
  if (usage.usage) {
    const start = usage.usage.range.start_date ?? 'the beginning'
    const end = usage.usage.range.end_date ?? 'today'
    lines.push(`Pages used from ${start} to ${end}: ${number(usage.usage.total_pages)}`)
    for (const project of usage.usage.projects) {
      lines.push(`  - ${project.project_name || '(unnamed)'} [${project.project_id}]: ${number(project.total_pages)}`)
    }
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- OXR Free API

/**
 * Why the OXR Free API does not take this document, or undefined when it
 * does. A document over the limits is refused before upload, never truncated:
 * that API would not parse all of it.
 * @param fileName - the document's file name.
 * @param bytes - the document bytes.
 * @returns the refusal, or undefined.
 */
export function oxrRefusal(fileName: string, bytes: Uint8Array): SomarkError | undefined {
  const byType = oxrTypeRefusal(fileName)
  if (byType) return byType
  if (bytes.length > OXR_MAX_BYTES) return oxrSizeRefusal(`this one is ${(bytes.length / 1024 / 1024).toFixed(2)} MB`)
  if (documentExtension(fileName) !== 'pdf') return undefined
  const pages = pdfPageCount(bytes)
  if (pages === undefined) {
    return new SomarkError(
      'FILE_TOO_LARGE',
      `The OXR Free API takes up to 20 pages per file, and the page count of this PDF could not be read. It was not uploaded. ${OXR_ADVICE}`,
    )
  }
  if (pages > OXR_MAX_PAGES) {
    return new SomarkError(
      'FILE_TOO_LARGE',
      `The OXR Free API takes up to 20 pages per file; this PDF has ${pages}. It was not uploaded. ${OXR_ADVICE}`,
    )
  }
  return undefined
}

const OXR_ADVICE = 'To parse it, choose the SoMark API (China or Global) on the SoMark plugin page.'

/**
 * Why the OXR Free API does not take this kind of file, or undefined when it does. Checked before the
 * file is read.
 * @param fileName - the document's file name.
 * @returns the refusal, or undefined.
 */
export function oxrTypeRefusal(fileName: string): SomarkError | undefined {
  const extension = documentExtension(fileName)
  if (extension !== undefined && OXR_DOCUMENT_EXTENSIONS.has(`.${extension}`)) return undefined
  const kind = extension === undefined ? 'files without an extension' : `.${extension}`
  return new SomarkError(
    'UNSUPPORTED_EXTENSION',
    `The OXR Free API does not take ${kind}; only PDF, PNG, JPG, JPEG, BMP, TIF, TIFF and WebP. ${OXR_ADVICE}`,
  )
}

/**
 * The OXR Free API's refusal of a file over 10 MB.
 * @param size - what is known of the file's size, such as "this one is 12.50 MB".
 * @returns the refusal.
 */
export function oxrSizeRefusal(size: string): SomarkError {
  return new SomarkError(
    'FILE_TOO_LARGE',
    `The OXR Free API takes files up to 10 MB; ${size} and was not uploaded. ${OXR_ADVICE}`,
  )
}

/**
 * Pages of a PDF, read without a PDF library, as the SoMark MCP server does.
 * The root of the page tree, an object of /Type /Pages, holds the total in
 * /Count; it is a plain object or one compressed into an object stream.
 * @param bytes - the PDF bytes.
 * @returns the page count, or undefined when it cannot be told.
 */
export function pdfPageCount(bytes: Uint8Array): number | undefined {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1')
  const totals: number[] = []
  const countIn = (chunk: string): void => {
    if (!/\/Type\s*\/Pages\b/.test(chunk)) return
    const found = /\/Count\s+(\d+)/.exec(chunk)
    if (found) totals.push(Number(found[1]))
  }
  for (const [, body = ''] of text.matchAll(/\d+\s+\d+\s+obj\b([\s\S]*?)\bendobj/g)) {
    const at = body.indexOf('stream')
    const head = at < 0 ? body : body.slice(0, at)
    if (at < 0 || !/\/Type\s*\/ObjStm\b/.test(head)) {
      countIn(body)
      continue
    }
    const first = /\/First\s+(\d+)/.exec(head)
    if (!first) continue
    let plain: string
    try {
      const packed = Buffer.from(body.slice(at + 'stream'.length).replace(/^[\r\n]+/, ''), 'latin1')
      plain = inflateSync(packed, { finishFlush: zlibConstants.Z_SYNC_FLUSH }).toString('latin1')
    } catch {
      continue
    }
    const start = Number(first[1])
    const offsets = plain.slice(0, start).trim().split(/\s+/).filter((_, index) => index % 2 === 1).map(Number)
    if (offsets.some(offset => !Number.isInteger(offset))) continue
    offsets.forEach((offset, index) => {
      const end = index + 1 < offsets.length ? offsets[index + 1]! : plain.length - start
      countIn(plain.slice(start + offset, start + end))
    })
  }
  return totals.length > 0 ? Math.max(...totals) : undefined
}

// ---------------------------------------------------------------- requests

/** What the user can do about a refusal, by the stable reason in `data.reason`. */
const REASON_HINTS: Readonly<Record<string, string>> = {
  key_without_project: 'This API key is not bound to a project. Choose a project for it in the SoMark workbench, then retry.',
  project_unavailable: "The credential's project is no longer available (it may have been deleted). Use another API key.",
  multiple_credentials: 'A request can carry only one credential (API key or application authorization).',
  invalid_token: 'The credential was rejected. Check the API key on the SoMark plugin page.',
}

/** The same refusals after a project sign-in: the fix is to sign in again, not to edit an API key. */
const SESSION_HINTS: Readonly<Record<string, string>> = {
  invalid_token: 'The SoMark sign-in expired or was revoked. Sign in again on the SoMark plugin page.',
  session_revoked: 'The SoMark sign-in was revoked. Sign in again on the SoMark plugin page.',
  session_expired: 'The SoMark sign-in has reached its 30-day limit. Sign in again on the SoMark plugin page.',
  project_unavailable: 'The project for this sign-in is no longer available. Sign in again and choose a project.',
  multiple_credentials: REASON_HINTS.multiple_credentials,
}

/** What an API error code means, for the codes a user can act on. */
const CODE_HINTS: Readonly<Record<number, string>> = {
  1101: 'SoMark is busy (rate limit). Retry later.',
  1124: 'SoMark is busy (concurrency limit). Retry later.',
  1102: 'Parsing timed out on the server.',
  1104: 'Unsupported file type.',
  1105: 'Invalid parameter.',
  1106: 'Invalid parameter or unknown task.',
  1107: 'Invalid or missing API key. Check the API key on the SoMark plugin page.',
  1108: 'Insufficient page balance. Top up in the SoMark workbench.',
  1118: 'File too large.',
  1123: 'Insufficient page balance. Top up in the SoMark workbench.',
  1132: 'File too large.',
  1133: 'Invalid parameter.',
  1137: 'Parsing failed.',
  1206: 'Invalid parameter, for example a date that is not a real YYYY-MM-DD date.',
}
const RETRY_CODES: ReadonlySet<number> = new Set([1101, 1124])
const RETRY_HTTP_STATUSES: ReadonlySet<number> = new Set([429, 500, 502, 503, 504])

/** The single credential of a request. A Bearer token takes the place of the API key. */
interface Credential {
  apiKey?: string
  bearer?: string
}

/**
 * One request's outcome. `ok`: a JSON answer with code 0 (or none).
 * `retry`: a temporary failure worth sending again. `network`: no answer.
 * `invalid`: an answer that is not JSON. `refused`: an answer that sending
 * again would not change.
 */
type Outcome =
  | { kind: 'ok'; payload: Record<string, unknown> }
  | { kind: 'retry' | 'network' | 'invalid'; detail: string }
  /** `tokenRejected`: HTTP 401 `invalid_token` to a Bearer token, which a renewed token may pass. */
  | { kind: 'refused'; detail: string; tokenRejected?: boolean }

/**
 * The credential of one call, and the one renewal of its access token that a 401 `invalid_token`
 * allows. A second refusal stands: the sign-in is not working, and resending would not change that.
 */
function tokenRenewal(options: Credential & { renewBearer?: ((rejected: string) => Promise<string>) | undefined }): {
  credential: Credential
  renew: (outcome: Outcome) => Promise<boolean>
} {
  const credential: Credential = {
    ...options.apiKey !== undefined ? { apiKey: options.apiKey } : {},
    ...options.bearer !== undefined ? { bearer: options.bearer } : {},
  }
  let renewed = false
  return {
    credential,
    async renew(outcome) {
      if (renewed || outcome.kind !== 'refused' || !outcome.tokenRejected) return false
      if (credential.bearer === undefined || options.renewBearer === undefined) return false
      renewed = true
      credential.bearer = await options.renewBearer(credential.bearer)
      return true
    },
  }
}

/** POST one form and classify the answer. Throws only `ABORTED`. */
async function postForm(request: {
  baseURL: string
  path: string
  credential: Credential
  fields: [string, string][]
  file?: { bytes: Uint8Array; name: string }
  idempotencyKey?: string
  signal?: AbortSignal | undefined
}): Promise<Outcome> {
  const bearer = request.credential.bearer?.trim() || undefined
  const apiKey = bearer ? undefined : request.credential.apiKey?.trim() || undefined
  const headers: Record<string, string> = { accept: 'application/json' }
  if (bearer) headers.authorization = `Bearer ${bearer}`
  if (request.idempotencyKey) headers['idempotency-key'] = request.idempotencyKey
  let body: FormData | URLSearchParams
  if (request.file) {
    const form = new FormData()
    if (apiKey) form.append('api_key', apiKey)
    form.append('file', new Blob([request.file.bytes as unknown as BlobPart]), request.file.name)
    for (const [name, value] of request.fields) form.append(name, value)
    body = form
  } else {
    // An urlencoded body says what it is even when it is empty (a usage query with no filter).
    body = new URLSearchParams(request.fields)
    if (apiKey) body.set('api_key', apiKey)
    headers['content-type'] = 'application/x-www-form-urlencoded'
  }

  let response: Response
  try {
    response = await fetch(`${request.baseURL}${request.path}`, {
      method: 'POST',
      headers,
      body,
      // An access token goes only to the address it was issued for.
      redirect: bearer ? 'manual' : 'follow',
      ...request.signal !== undefined ? { signal: request.signal } : {},
    })
  } catch (error) {
    if (isAbortError(error)) throw new SomarkError('ABORTED', 'SoMark request aborted', { cause: error })
    return { kind: 'network', detail: String(error) }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch (error) {
    if (isAbortError(error)) throw new SomarkError('ABORTED', 'SoMark request aborted', { cause: error })
    payload = undefined
  }
  const record = recordOf(payload)
  if (!response.ok) {
    const detail = [`HTTP ${response.status}`, refusalDetail(record, response.status, undefined, bearer !== undefined)].filter(Boolean).join(': ')
    if (RETRY_HTTP_STATUSES.has(response.status)) return { kind: 'retry', detail }
    const tokenRejected = bearer !== undefined && response.status === 401 && recordOf(record?.data)?.reason === 'invalid_token'
    return { kind: 'refused', detail, ...tokenRejected ? { tokenRejected } : {} }
  }
  if (record === undefined) return { kind: 'invalid', detail: 'SoMark returned a non-JSON response body' }
  const code = integerOrNull(record.code)
  if (code !== null && code !== 0) {
    const detail = [`code ${code}`, refusalDetail(record, response.status, code, bearer !== undefined)].filter(Boolean).join(': ')
    return { kind: RETRY_CODES.has(code) ? 'retry' : 'refused', detail }
  }
  return { kind: 'ok', payload: record }
}

/** The API's own message, then the step a user can take about the refusal. */
function refusalDetail(payload: Record<string, unknown> | undefined, status: number, code?: number, session = false): string {
  const reason = recordOf(payload?.data)?.reason
  const apiCode = code ?? integerOrNull(payload?.code) ?? undefined
  const message = [payload?.message, payload?.msg]
    .find((value): value is string => typeof value === 'string' && value.trim() !== '')
  const hints = session ? SESSION_HINTS : REASON_HINTS
  const hint = (typeof reason === 'string' ? hints[reason] : undefined)
    ?? (apiCode !== undefined ? CODE_HINTS[apiCode] : undefined)
    ?? (status === 401 || status === 403 ? hints.invalid_token : undefined)
  return [message?.trim(), hint].filter(Boolean).join(' — ')
}

/**
 * Send a request until it succeeds, is refused, or the resends run out. A
 * temporary failure waits 1 s, 2 s, 4 s… (at most 10 s) before the next send.
 */
async function withRetries(
  options: { signal?: AbortSignal | undefined; maxRetries?: number | undefined; retryBaseMs?: number | undefined },
  send: () => Promise<Outcome>,
  label: { failure: SomarkErrorCode; what: string },
  renew?: (outcome: Outcome) => Promise<boolean>,
): Promise<Record<string, unknown>> {
  const retries = options.maxRetries ?? DEFAULT_MAX_RETRIES
  const base = options.retryBaseMs ?? DEFAULT_RETRY_BASE_MS
  for (let attempt = 0; ; attempt++) {
    const outcome = await send()
    if (outcome.kind === 'ok') return outcome.payload
    // Sending again with a renewed token is not a retry.
    if (renew !== undefined && await renew(outcome)) {
      attempt--
      continue
    }
    const temporary = outcome.kind === 'retry' || outcome.kind === 'network'
    if (!temporary || attempt >= retries) {
      if (outcome.kind === 'network') throw new SomarkError('REQUEST_FAILED', `${label.what}: ${outcome.detail}`)
      if (outcome.kind === 'invalid') throw new SomarkError('INVALID_RESPONSE', outcome.detail)
      throw new SomarkError(label.failure, `${label.what} (${outcome.detail})`)
    }
    await sleep(Math.min(base * 2 ** attempt, 10_000), options.signal)
  }
}

/** The value as a plain object, or undefined. */
function recordOf(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined
}

/** True for a fetch/`AbortSignal` abort, surfaced as `ABORTED`. */
function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/** Wait `ms` milliseconds, rejecting with `ABORTED` when `signal` fires. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new SomarkError('ABORTED', 'SoMark request aborted'))
      return
    }
    const onAbort = (): void => {
      clearTimeout(timer)
      reject(new SomarkError('ABORTED', 'SoMark request aborted'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
