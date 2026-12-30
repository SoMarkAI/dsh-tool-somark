/**
 * Unit tests for the SoMark API client: option normalization, multipart
 * submission, status polling, metadata extraction, output capping, and result
 * formatting. The global `fetch` is stubbed per test; nothing here touches a
 * real network or the Cordis context.
 */

import { deflateSync } from 'node:zlib'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  capParseOutputs,
  DEFAULT_ELEMENT_FORMATS,
  DEFAULT_FEATURE_CONFIG,
  documentExtension,
  extractParseOutputs,
  fetchUsage,
  formatParseResult,
  formatUsage,
  isSupportedDocumentExtension,
  normalizeElementFormats,
  normalizeFeatureConfig,
  normalizeOutputFormats,
  OXR_MAX_BYTES,
  oxrRefusal,
  parseUsage,
  pdfPageCount,
  pollParseTask,
  SOMARK_CHECK_PATH,
  SOMARK_PARSE_PATH,
  SOMARK_USAGE_PATH,
  SomarkError,
  submitParseTask,
  taskStatus,
  usageFilters,
} from '../src/index.ts'
import type { SomarkElementFormatOverrides } from '../src/index.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

/** A Response whose `json()` resolves to the given body. */
function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response
}

/** A Response whose `json()` throws (a non-JSON body). */
function brokenJsonResponse(ok = true, status = 200): Response {
  return { ok, status, json: async () => { throw new SyntaxError('not json') } } as unknown as Response
}

/** A fetch stub that serves queued responses (or throwing thunks) in order. */
function queuedFetch(...entries: (Response | (() => never))[]): ReturnType<typeof vi.fn> {
  let index = 0
  return vi.fn(async () => {
    const entry = entries[index++]
    if (typeof entry === 'function') return entry()
    return entry
  })
}

/** The headers of one recorded fetch call. */
function headersOf(fetchMock: ReturnType<typeof vi.fn>, call: number): Record<string, string> {
  return (fetchMock.mock.calls[call]![1] as RequestInit).headers as Record<string, string>
}

/** A PDF whose page tree root counts `pages` pages, written plainly. */
function plainPdf(pages: number): Uint8Array {
  return new TextEncoder().encode([
    '%PDF-1.4',
    '1 0 obj', '<< /Type /Catalog /Pages 2 0 R >>', 'endobj',
    '2 0 obj', `<< /Type /Pages /Kids [] /Count ${pages} >>`, 'endobj',
    'trailer', '<< /Root 1 0 R >>', '%%EOF', '',
  ].join('\n'))
}

/** A PDF whose page tree root sits compressed in an object stream. */
function objectStreamPdf(pages: number): Uint8Array {
  const header = '2 0 '
  const packed = deflateSync(Buffer.from(`${header}<< /Type /Pages /Kids [] /Count ${pages} >>`, 'latin1'))
  return new Uint8Array(Buffer.concat([
    Buffer.from(`%PDF-1.5\n5 0 obj\n<< /Type /ObjStm /N 1 /First ${header.length} /Length ${packed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
    packed,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ]))
}

describe('documentExtension', () => {
  it('returns the lowercased extension of a path', () => {
    expect(documentExtension('/tmp/Report.PDF')).toBe('pdf')
    expect(documentExtension('notes.docx')).toBe('docx')
  })

  it('returns undefined for a path without an extension', () => {
    expect(documentExtension('notes')).toBeUndefined()
  })

  it('returns undefined for a trailing dot', () => {
    expect(documentExtension('notes.')).toBeUndefined()
  })
})

describe('isSupportedDocumentExtension', () => {
  it('accepts the documented formats', () => {
    expect(isSupportedDocumentExtension('pdf')).toBe(true)
    expect(isSupportedDocumentExtension('png')).toBe(true)
    expect(isSupportedDocumentExtension('pptx')).toBe(true)
  })

  it('rejects undefined and unknown extensions', () => {
    expect(isSupportedDocumentExtension(undefined)).toBe(false)
    expect(isSupportedDocumentExtension('exe')).toBe(false)
  })
})

describe('normalizeElementFormats', () => {
  it('returns the defaults when nothing is configured', () => {
    expect(normalizeElementFormats()).toEqual(DEFAULT_ELEMENT_FORMATS)
  })

  it('merges partial overrides onto the defaults', () => {
    expect(normalizeElementFormats({ table: 'markdown' })).toEqual({
      ...DEFAULT_ELEMENT_FORMATS,
      table: 'markdown',
    })
  })

  it('rejects an unsupported value for a known key', () => {
    expect(() => normalizeElementFormats({ image: 'bogus' } as unknown as SomarkElementFormatOverrides))
      .toThrow(/Unsupported element format/)
  })

  it('rejects a non-string value for a known key', () => {
    expect(() => normalizeElementFormats({ image: 42 } as unknown as SomarkElementFormatOverrides))
      .toThrow(/Unsupported element format/)
  })

  it('rejects an unknown key', () => {
    expect(() => normalizeElementFormats({ bogus: 'x' } as never)).toThrow(/Unsupported element format/)
  })

  it('keeps the default for a null override', () => {
    expect(normalizeElementFormats({ image: null })).toEqual(DEFAULT_ELEMENT_FORMATS)
  })
})

describe('normalizeFeatureConfig', () => {
  it('returns the defaults when nothing is configured', () => {
    expect(normalizeFeatureConfig()).toEqual(DEFAULT_FEATURE_CONFIG)
  })

  it('merges partial overrides onto the defaults', () => {
    expect(normalizeFeatureConfig({ enable_inline_image: false })).toEqual({
      ...DEFAULT_FEATURE_CONFIG,
      enable_inline_image: false,
    })
  })

  it('rejects an unknown key', () => {
    expect(() => normalizeFeatureConfig({ bogus: true } as never)).toThrow(/Unknown feature config/)
  })

  it('rejects a non-boolean value', () => {
    expect(() => normalizeFeatureConfig({ keep_header_footer: 'yes' as unknown as boolean }))
      .toThrow(/must be a boolean/)
  })

  it('keeps the default for a null override', () => {
    expect(normalizeFeatureConfig({ enable_inline_image: null })).toEqual(DEFAULT_FEATURE_CONFIG)
  })
})

describe('normalizeOutputFormats', () => {
  it('validates and preserves a supported list', () => {
    expect(normalizeOutputFormats(['json', 'markdown'])).toEqual(['json', 'markdown'])
  })

  it('rejects an empty list', () => {
    expect(() => normalizeOutputFormats([])).toThrow(/At least one output format/)
  })

  it('rejects an unsupported format', () => {
    expect(() => normalizeOutputFormats(['html'])).toThrow(/Unsupported output format/)
  })
})

describe('submitParseTask', () => {
  const options = {
    baseURL: 'https://somark.test/v1',
    apiKey: 'k',
    file: new Uint8Array([1, 2, 3]),
    fileName: 'doc.pdf',
    outputFormats: ['markdown', 'json'] as const,
    elementFormats: DEFAULT_ELEMENT_FORMATS,
    featureConfig: DEFAULT_FEATURE_CONFIG,
    retryBaseMs: 1,
  }

  it('uploads a multipart form and returns the task id', async () => {
    const fetchMock = vi.fn(async (_input: string, init: RequestInit) => {
      const form = init.body as FormData
      expect(init.method).toBe('POST')
      expect(_input).toBe(`https://somark.test/v1${SOMARK_PARSE_PATH}`)
      expect(form.get('api_key')).toBe('k')
      const file = form.get('file') as File
      expect(file.name).toBe('doc.pdf')
      expect(form.getAll('output_formats')).toEqual(['markdown', 'json'])
      expect(form.get('element_formats')).toBe(JSON.stringify(DEFAULT_ELEMENT_FORMATS))
      expect(form.get('feature_config')).toBe(JSON.stringify(DEFAULT_FEATURE_CONFIG))
      return jsonResponse({ data: { task_id: 't-1' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(submitParseTask(options)).resolves.toBe('t-1')
  })

  it('fails with SUBMIT_FAILED on a non-2xx status once the resends run out', async () => {
    const fetchMock = queuedFetch(
      jsonResponse({}, false, 500), jsonResponse({}, false, 500), jsonResponse({}, false, 500),
    )
    vi.stubGlobal('fetch', fetchMock)
    const promise = submitParseTask(options)
    await expect(promise).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    await expect(promise).rejects.toThrow(/HTTP 500/)
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('fails with INVALID_RESPONSE on a non-JSON body', async () => {
    vi.stubGlobal('fetch', queuedFetch(brokenJsonResponse()))
    await expect(submitParseTask(options)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('fails with INVALID_RESPONSE when the body carries no task_id', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({ data: {} })))
    await expect(submitParseTask(options)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })

  it('surfaces an abort as ABORTED', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new DOMException('aborted', 'AbortError') }))
    await expect(submitParseTask(options)).rejects.toMatchObject({ code: 'ABORTED' })
  })

  it('surfaces a network failure as REQUEST_FAILED', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('connection refused') }))
    await expect(submitParseTask(options)).rejects.toMatchObject({ code: 'REQUEST_FAILED' })
  })

  it('resends a temporary failure with the same Idempotency-Key', async () => {
    const fetchMock = queuedFetch(
      jsonResponse({}, false, 429),
      () => { throw new Error('reset') },
      jsonResponse({ data: { task_id: 't-1' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(submitParseTask(options)).resolves.toBe('t-1')
    const keys = [0, 1, 2].map(call => headersOf(fetchMock, call)['idempotency-key'])
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/)
    expect(new Set(keys).size).toBe(1)
  })

  it('sends a given Idempotency-Key', async () => {
    const fetchMock = queuedFetch(jsonResponse({ data: { task_id: 't-1' } }))
    vi.stubGlobal('fetch', fetchMock)
    await submitParseTask({ ...options, idempotencyKey: 'key-1' })
    expect(headersOf(fetchMock, 0)['idempotency-key']).toBe('key-1')
  })

  it.each([1101, 1124])('resends after rate-limit code %i', async code => {
    const fetchMock = queuedFetch(
      jsonResponse({ code, message: 'busy' }),
      jsonResponse({ code: 0, data: { task_id: 't-1' } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(submitParseTask(options)).resolves.toBe('t-1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not resend a refused credential and names the step to take', async () => {
    const fetchMock = queuedFetch(
      jsonResponse({ message: 'unauthorized', data: { reason: 'key_without_project' } }, false, 401),
    )
    vi.stubGlobal('fetch', fetchMock)
    const promise = submitParseTask(options)
    await expect(promise).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    await expect(promise).rejects.toThrow(/HTTP 401: unauthorized — This API key is not bound to a project/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('treats a non-zero code on HTTP 200 as a refusal', async () => {
    const fetchMock = queuedFetch(jsonResponse({ code: 1107, message: '无效的API密钥' }))
    vi.stubGlobal('fetch', fetchMock)
    const promise = submitParseTask(options)
    await expect(promise).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    await expect(promise).rejects.toThrow(/code 1107: 无效的API密钥 — Invalid or missing API key/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sends a Bearer token in place of the API key, without following redirects', async () => {
    const fetchMock = vi.fn(async (_input: string, init: RequestInit) => {
      expect((init.body as FormData).has('api_key')).toBe(false)
      expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
      expect(init.redirect).toBe('manual')
      return jsonResponse({ data: { task_id: 't-1' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(submitParseTask({ ...options, bearer: 'tok' })).resolves.toBe('t-1')
  })

  it('sends no api_key field for a blank key', async () => {
    const fetchMock = vi.fn(async (_input: string, init: RequestInit) => {
      expect((init.body as FormData).has('api_key')).toBe(false)
      expect((init.headers as Record<string, string>).authorization).toBeUndefined()
      return jsonResponse({ data: { task_id: 't-1' } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(submitParseTask({ ...options, apiKey: '  ' })).resolves.toBe('t-1')
  })
})

describe('pollParseTask', () => {
  const options = {
    baseURL: 'https://somark.test/v1',
    apiKey: 'k',
    taskId: 't-1',
    maxAttempts: 5,
    intervalMs: 1,
  }

  it('returns the outputs on SUCCESS', async () => {
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      expect(input).toBe(`https://somark.test/v1${SOMARK_CHECK_PATH}`)
      const body = init.body as URLSearchParams
      expect(body.get('api_key')).toBe('k')
      expect(body.get('task_id')).toBe('t-1')
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md', json: { a: 1 } } } } })
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(pollParseTask(options)).resolves.toEqual({ markdown: 'md', json: { a: 1 } })
  })

  it('falls back to the result object when it has no outputs key', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({ data: { status: 'SUCCESS', result: { markdown: 'md' } } })))
    await expect(pollParseTask(options)).resolves.toEqual({ markdown: 'md' })
  })

  it('throws TASK_FAILED when SoMark reports FAILED', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({ data: { status: 'FAILED', reason: 'bad file' } })))
    await expect(pollParseTask(options)).rejects.toMatchObject({ code: 'TASK_FAILED' })
  })

  it('keeps polling across PENDING and transient check failures', async () => {
    const fetchMock = queuedFetch(
      jsonResponse({ data: { status: 'PENDING' } }),
      jsonResponse({}, false, 502),
      brokenJsonResponse(),
      jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(pollParseTask(options)).resolves.toEqual({ markdown: 'md' })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('retries a transient network failure', async () => {
    vi.stubGlobal('fetch', queuedFetch(
      () => { throw new Error('blip') },
      jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } }),
    ))
    await expect(pollParseTask(options)).resolves.toEqual({ markdown: 'md' })
  })

  it('throws POLL_TIMEOUT when the task never finishes', async () => {
    vi.stubGlobal('fetch', queuedFetch(
      jsonResponse({ data: { status: 'PENDING' } }),
      jsonResponse({ data: { status: 'PENDING' } }),
    ))
    const promise = pollParseTask({ ...options, maxAttempts: 2 })
    await expect(promise).rejects.toMatchObject({ code: 'POLL_TIMEOUT' })
    await expect(promise).rejects.toThrow(/t-1/)
  })

  it('surfaces an abort during the check request as ABORTED', async () => {
    vi.stubGlobal('fetch', queuedFetch(
      () => { throw new DOMException('aborted', 'AbortError') },
    ))
    await expect(pollParseTask({ ...options, maxAttempts: 2 })).rejects.toMatchObject({ code: 'ABORTED' })
  })

  it('surfaces an abort during the wait as ABORTED', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ data: { status: 'PENDING' } })))
    const controller = new AbortController()
    const promise = pollParseTask({ ...options, maxAttempts: 5, intervalMs: 50, signal: controller.signal })
    setTimeout(() => { controller.abort() }, 5)
    await expect(promise).rejects.toMatchObject({ code: 'ABORTED' })
  })

  it('rejects immediately for an already-aborted signal', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(pollParseTask({ ...options, maxAttempts: 1, intervalMs: 1000, signal: controller.signal }))
      .rejects.toMatchObject({ code: 'ABORTED' })
  })

  it('reads statuses in any case', async () => {
    vi.stubGlobal('fetch', queuedFetch(
      jsonResponse({ data: { status: 'processing' } }),
      jsonResponse({ data: { status: 'success', result: { outputs: { markdown: 'md' } } } }),
    ))
    await expect(pollParseTask(options)).resolves.toEqual({ markdown: 'md' })
  })

  it('keeps polling a success that has no result yet', async () => {
    const fetchMock = queuedFetch(
      jsonResponse({ data: { status: 'SUCCESS' } }),
      jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(pollParseTask(options)).resolves.toEqual({ markdown: 'md' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('names why a task failed', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({ data: { status: 'failed', error: 'corrupt pdf' } })))
    await expect(pollParseTask(options)).rejects.toThrow('SoMark parsing task failed: corrupt pdf')
  })

  it('stops at a refused check with CHECK_FAILED', async () => {
    const fetchMock = queuedFetch(jsonResponse({ message: 'denied' }, false, 401))
    vi.stubGlobal('fetch', fetchMock)
    const promise = pollParseTask(options)
    await expect(promise).rejects.toMatchObject({ code: 'CHECK_FAILED' })
    await expect(promise).rejects.toThrow(/HTTP 401: denied — The credential was rejected/)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('gives up with CHECK_FAILED after more than five temporary failures in a row', async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, false, 503))
    vi.stubGlobal('fetch', fetchMock)
    const promise = pollParseTask({ ...options, maxAttempts: 20 })
    await expect(promise).rejects.toMatchObject({ code: 'CHECK_FAILED' })
    await expect(promise).rejects.toThrow(/6 times in a row/)
    expect(fetchMock).toHaveBeenCalledTimes(6)
  })

  it('sends a Bearer token in an urlencoded check', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_input: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>
      expect(headers.authorization).toBe('Bearer tok')
      expect(headers['content-type']).toBe('application/x-www-form-urlencoded')
      expect((init.body as URLSearchParams).has('api_key')).toBe(false)
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    }))
    await expect(pollParseTask({ ...options, bearer: 'tok' })).resolves.toEqual({ markdown: 'md' })
  })
})

describe('taskStatus', () => {
  it('trims and lowercases the status', () => {
    expect(taskStatus({ status: ' Success ' })).toBe('success')
    expect(taskStatus({})).toBe('')
    expect(taskStatus(undefined)).toBe('')
  })
})

describe('usageFilters', () => {
  it('keeps only the filters given, trimmed', () => {
    expect(usageFilters({})).toEqual({})
    expect(usageFilters({ projectId: ' p-1 ', startDate: '2026-01-01', endDate: ' ' }))
      .toEqual({ project_id: 'p-1', start_date: '2026-01-01' })
  })

  it.each([
    ['a date in another format', { startDate: '2026/01/01' }],
    ['a date that does not exist', { endDate: '2026-02-30' }],
    ['a start after the end', { startDate: '2026-03-01', endDate: '2026-02-01' }],
  ])('rejects %s with INVALID_ARGUMENT', (_label, input) => {
    let error: unknown
    try {
      usageFilters(input)
    } catch (caught) {
      error = caught
    }
    expect(error).toMatchObject({ code: 'INVALID_ARGUMENT' })
  })
})

describe('fetchUsage', () => {
  const answer = {
    code: 0,
    data: {
      remaining_paid_pages: 1200,
      remaining_free_pages_today: '30',
      remaining_free_pages_this_month: 400,
      daily_free_limit: 50,
      usage: {
        range: { start_date: '2026-01-01', end_date: null },
        total_pages: 12,
        projects: [{ project_id: 7, project_name: 'Docs', total_pages: 12 }],
      },
    },
  }

  it('posts the filters with the key and reads the answer', async () => {
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      expect(input).toBe(`https://somark.cn/api/v1${SOMARK_USAGE_PATH}`)
      const body = init.body as URLSearchParams
      expect(body.get('api_key')).toBe('k')
      expect(body.get('project_id')).toBe('7')
      expect(body.get('start_date')).toBe('2026-01-01')
      return jsonResponse(answer)
    })
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchUsage({
      baseURL: 'https://somark.cn/api/v1', apiKey: 'k', official: true,
      filters: { project_id: '7', start_date: '2026-01-01' },
    })).resolves.toEqual({
      remaining_paid_pages: 1200,
      remaining_free_pages_today: 30,
      remaining_free_pages_this_month: 400,
      daily_free_limit: 50,
      monthly_free_limit: null,
      dashboard_url: 'https://somark.cn/workbench',
      usage: {
        range: { start_date: '2026-01-01', end_date: null },
        total_pages: 12,
        projects: [{ project_id: '7', project_name: 'Docs', total_pages: 12 }],
      },
    })
  })

  it('still reads total_pages from an older server, and prefers the documented names', async () => {
    const legacy = { code: 0, data: { usage: { total_pages: 9, projects: [{ project_id: null, total_pages: 9 }] } } }
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(legacy)))
    const old = await fetchUsage({ baseURL: 'https://somark.cn/api/v1', apiKey: 'k', official: true })
    expect(old.usage).toEqual({
      range: { start_date: null, end_date: null }, total_pages: 9, projects: [{ project_id: null, project_name: '', total_pages: 9 }],
    })
    const both = { code: 0, data: { usage: { consumed_total_pages: 3, total_pages: 99, projects: [{ project_id: 'p', consumed_pages: 0, total_pages: 99 }] } } }
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse(both)))
    const fresh = await fetchUsage({ baseURL: 'https://somark.cn/api/v1', apiKey: 'k', official: true })
    expect(fresh.usage?.total_pages).toBe(3)
    expect(fresh.usage?.projects[0]?.total_pages).toBe(0)
  })

  it('declares an empty urlencoded body for a Bearer query without filters', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_input: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>
      expect(headers.authorization).toBe('Bearer tok')
      expect(headers['content-type']).toBe('application/x-www-form-urlencoded')
      expect(String(init.body)).toBe('')
      return jsonResponse(answer)
    }))
    await expect(fetchUsage({ baseURL: 'https://somark.cn/api/v1', bearer: 'tok' })).resolves.toMatchObject({
      remaining_paid_pages: 1200,
    })
  })

  it('surfaces a refused query as USAGE_FAILED with the step to take', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({ code: 1206, message: 'bad date' })))
    const promise = fetchUsage({ baseURL: 'https://somark.cn/api/v1', apiKey: 'k' })
    await expect(promise).rejects.toMatchObject({ code: 'USAGE_FAILED' })
    await expect(promise).rejects.toThrow(/code 1206: bad date — Invalid parameter/)
  })
})

describe('parseUsage', () => {
  it('fills what the answer leaves out', () => {
    expect(parseUsage({}, 'https://somark.ai/api/v1', true)).toEqual({
      remaining_paid_pages: 0,
      remaining_free_pages_today: 0,
      remaining_free_pages_this_month: 0,
      daily_free_limit: null,
      monthly_free_limit: null,
      dashboard_url: 'https://somark.ai/Studio',
      usage: null,
    })
    expect(parseUsage({}, 'https://somark.cn/api/v1', true).dashboard_url).toBe('https://somark.cn/workbench')
  })

  it('names no dashboard for a private deployment unless the answer does', () => {
    expect(parseUsage({}, 'http://localhost:8080/api/v1', false).dashboard_url).toBeNull()
    expect(parseUsage({ data: { dashboard_url: 'https://x.test/d' } }, 'http://localhost:8080/api/v1', false).dashboard_url)
      .toBe('https://x.test/d')
  })
})

describe('formatUsage', () => {
  it('renders the remaining pages, the limits, the dashboard and each project', () => {
    expect(formatUsage({
      remaining_paid_pages: 1200,
      remaining_free_pages_today: 30,
      remaining_free_pages_this_month: 400,
      daily_free_limit: 50,
      monthly_free_limit: null,
      dashboard_url: 'https://somark.cn/workbench',
      usage: { range: { start_date: null, end_date: null }, total_pages: 12, projects: [{ project_id: '7', project_name: '', total_pages: 12 }] },
    })).toBe([
      'Remaining pages are for the whole account. Used pages count successful parses, by submission date.',
      'Paid pages remaining: 1,200',
      'Free pages remaining today: 30',
      'Free pages remaining this month: 400',
      'Daily free limit: 50',
      'Dashboard: https://somark.cn/workbench',
      'Pages used from the beginning to today: 12',
      '  - (unnamed) [7]: 12',
    ].join('\n'))
  })
})

describe('oxrRefusal', () => {
  it('takes a small image and a PDF of up to 20 pages', () => {
    expect(oxrRefusal('scan.PNG', new Uint8Array(10))).toBeUndefined()
    expect(oxrRefusal('doc.pdf', plainPdf(20))).toBeUndefined()
  })

  it('refuses a type the OXR Free API does not take', () => {
    expect(oxrRefusal('doc.docx', new Uint8Array(10))).toMatchObject({ code: 'UNSUPPORTED_EXTENSION' })
    expect(oxrRefusal('notes', new Uint8Array(10))?.message).toContain('files without an extension')
  })

  it('refuses a file over 10 MB', () => {
    const refusal = oxrRefusal('scan.png', new Uint8Array(OXR_MAX_BYTES + 1))
    expect(refusal).toMatchObject({ code: 'FILE_TOO_LARGE' })
    expect(refusal?.message).toContain('this one is 10.00 MB')
  })

  it('refuses a PDF over 20 pages, or one whose pages cannot be counted', () => {
    expect(oxrRefusal('doc.pdf', plainPdf(21))?.message).toContain('this PDF has 21')
    expect(oxrRefusal('doc.pdf', new TextEncoder().encode('not a pdf'))?.message).toContain('could not be read')
  })
})

describe('pdfPageCount', () => {
  it('reads the page tree root, plain or in an object stream', () => {
    expect(pdfPageCount(plainPdf(3))).toBe(3)
    expect(pdfPageCount(objectStreamPdf(42))).toBe(42)
  })

  it('takes the largest count when page trees nest', () => {
    const text = '1 0 obj\n<< /Type /Pages /Count 2 /Parent 3 0 R >>\nendobj\n3 0 obj\n<< /Type /Pages /Count 9 >>\nendobj\n'
    expect(pdfPageCount(new TextEncoder().encode(text))).toBe(9)
  })

  it('tells nothing for bytes without a page tree', () => {
    expect(pdfPageCount(new TextEncoder().encode('%PDF-1.4\n%%EOF'))).toBeUndefined()
  })
})

describe('extractParseOutputs', () => {
  it('uses the OXR task page count when only markdown is requested', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({
      data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } }, metadata: { page_num: 2 } },
    })))
    const outputs = await pollParseTask({
      baseURL: 'https://free-oxr.somark.cn/api/v1', taskId: 'test', maxAttempts: 1, intervalMs: 1,
    })
    expect(extractParseOutputs(outputs)).toEqual({ markdown: 'md', pageCount: 2, tokenCount: 0 })
  })

  it('extracts markdown, json, and numeric metadata', () => {
    expect(extractParseOutputs({
      markdown: 'md',
      json: { metadata: { page_count: 3, token_count: 100 } },
    })).toEqual({ markdown: 'md', json: { metadata: { page_count: 3, token_count: 100 } }, pageCount: 3, tokenCount: 100 })
  })

  it('defaults markdown to an empty string when it is not a string', () => {
    expect(extractParseOutputs({ markdown: 42 as never })).toEqual({ markdown: '', pageCount: 0, tokenCount: 0 })
  })

  it('omits json when the payload carries none', () => {
    expect(extractParseOutputs({ markdown: 'md' })).toEqual({ markdown: 'md', pageCount: 0, tokenCount: 0 })
  })

  it('treats a json payload without metadata as zero counts', () => {
    expect(extractParseOutputs({ markdown: 'md', json: { text: 'x' } }))
      .toEqual({ markdown: 'md', json: { text: 'x' }, pageCount: 0, tokenCount: 0 })
  })

  it('treats non-numeric metadata as zero counts', () => {
    expect(extractParseOutputs({ markdown: 'md', json: { metadata: { page_count: 'x', token_count: null } } }))
      .toEqual({ markdown: 'md', json: { metadata: { page_count: 'x', token_count: null } }, pageCount: 0, tokenCount: 0 })
  })

  it('keeps a null json payload', () => {
    expect(extractParseOutputs({ markdown: 'md', json: null }))
      .toEqual({ markdown: 'md', json: null, pageCount: 0, tokenCount: 0 })
  })
})

describe('capParseOutputs', () => {
  it('passes outputs through when both are within their caps', () => {
    expect(capParseOutputs({ markdown: 'md', json: { a: 1 }, pageCount: 1, tokenCount: 2 }, {
      markdownCapChars: 100,
      jsonCapChars: 100,
    })).toEqual({ markdown: 'md', truncated: false, pageCount: 1, tokenCount: 2, json: { a: 1 } })
  })

  it('truncates markdown over the cap and flags it', () => {
    expect(capParseOutputs({ markdown: 'abcdef', pageCount: 0, tokenCount: 0 }, {
      markdownCapChars: 3,
      jsonCapChars: 100,
    })).toEqual({ markdown: 'abc', truncated: true, pageCount: 0, tokenCount: 0 })
  })

  it('drops json over the cap and flags it', () => {
    expect(capParseOutputs({ markdown: 'md', json: { a: 1 }, pageCount: 0, tokenCount: 0 }, {
      markdownCapChars: 100,
      jsonCapChars: 1,
    })).toEqual({ markdown: 'md', truncated: false, pageCount: 0, tokenCount: 0, jsonOmitted: true })
  })

  it('omits json entirely when the payload carried none', () => {
    expect(capParseOutputs({ markdown: 'md', pageCount: 0, tokenCount: 0 }, {
      markdownCapChars: 100,
      jsonCapChars: 100,
    })).toEqual({ markdown: 'md', truncated: false, pageCount: 0, tokenCount: 0 })
  })
})

describe('formatParseResult', () => {
  it('renders the summary and markdown', () => {
    expect(formatParseResult({ markdown: 'md', truncated: false, pageCount: 3, tokenCount: 40 }))
      .toBe('Parsed 3 page(s), 40 token(s).\n\nmd')
  })

  it('notes markdown truncation', () => {
    expect(formatParseResult({ markdown: 'md', truncated: true, pageCount: 0, tokenCount: 0 }))
      .toContain('[Markdown truncated at the configured output cap; the parse itself is complete.]')
  })

  it('notes json omission', () => {
    expect(formatParseResult({ markdown: 'md', truncated: false, pageCount: 0, tokenCount: 0, jsonOmitted: true }))
      .toContain('[JSON omitted: larger than the configured output cap.]')
  })

  it('notes both truncation and json omission', () => {
    const out = formatParseResult({ markdown: 'md', truncated: true, pageCount: 0, tokenCount: 0, jsonOmitted: true })
    expect(out).toContain('[Markdown truncated at the configured output cap; the parse itself is complete.]')
    expect(out).toContain('[JSON omitted: larger than the configured output cap.]')
  })
})

describe('SomarkError', () => {
  it('carries the code and a HarnessError name', () => {
    const error = new SomarkError('NO_API_KEY', 'set a key')
    expect(error.code).toBe('NO_API_KEY')
    expect(error.name).toBe('SomarkError')
    expect(error).toBeInstanceOf(Error)
  })
})

describe('access token renewal', () => {
  const rejected = (): Response => jsonResponse({ code: 401, message: 'unauthorized', data: { reason: 'invalid_token' } }, false, 401)
  const submit = {
    baseURL: 'https://somark.test/v1',
    bearer: 'old',
    file: new Uint8Array([1, 2, 3]),
    fileName: 'doc.pdf',
    outputFormats: ['markdown'] as const,
    elementFormats: DEFAULT_ELEMENT_FORMATS,
    featureConfig: DEFAULT_FEATURE_CONFIG,
    retryBaseMs: 1,
  }

  it('renews a refused token once and resends the submission with the same Idempotency-Key', async () => {
    const fetchMock = queuedFetch(rejected(), jsonResponse({ data: { task_id: 't-1' } }))
    vi.stubGlobal('fetch', fetchMock)
    const renewBearer = vi.fn(async () => 'new')
    await expect(submitParseTask({ ...submit, renewBearer, maxRetries: 0 })).resolves.toBe('t-1')
    expect(renewBearer).toHaveBeenCalledWith('old')
    expect(headersOf(fetchMock, 0).authorization).toBe('Bearer old')
    expect(headersOf(fetchMock, 1).authorization).toBe('Bearer new')
    expect(headersOf(fetchMock, 1)['idempotency-key']).toBe(headersOf(fetchMock, 0)['idempotency-key'])
  })

  it('lets a second refusal stand', async () => {
    const fetchMock = queuedFetch(rejected(), rejected())
    vi.stubGlobal('fetch', fetchMock)
    const renewBearer = vi.fn(async () => 'new')
    await expect(submitParseTask({ ...submit, renewBearer })).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    expect(renewBearer).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not renew without a renewal, nor for an API key', async () => {
    vi.stubGlobal('fetch', queuedFetch(rejected()))
    await expect(submitParseTask(submit)).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    const fetchMock = queuedFetch(rejected())
    vi.stubGlobal('fetch', fetchMock)
    const renewBearer = vi.fn(async () => 'new')
    const { bearer: _token, ...withKey } = submit
    await expect(submitParseTask({ ...withKey, apiKey: 'k', renewBearer })).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    expect(renewBearer).not.toHaveBeenCalled()
  })

  it('does not renew a refusal for another reason', async () => {
    vi.stubGlobal('fetch', queuedFetch(jsonResponse({ code: 401, data: { reason: 'session_revoked' } }, false, 401)))
    const renewBearer = vi.fn(async () => 'new')
    await expect(submitParseTask({ ...submit, renewBearer })).rejects.toMatchObject({ code: 'SUBMIT_FAILED' })
    expect(renewBearer).not.toHaveBeenCalled()
  })

  it('renews during polling without spending a poll', async () => {
    const fetchMock = queuedFetch(
      rejected(),
      jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } }),
    )
    vi.stubGlobal('fetch', fetchMock)
    const renewBearer = vi.fn(async () => 'new')
    await expect(pollParseTask({
      baseURL: 'https://somark.test/v1', bearer: 'old', renewBearer, taskId: 't-1', maxAttempts: 1, intervalMs: 1,
    })).resolves.toEqual({ markdown: 'md' })
    expect(headersOf(fetchMock, 1).authorization).toBe('Bearer new')
  })

  it('renews a usage query', async () => {
    const fetchMock = queuedFetch(rejected(), jsonResponse({ code: 0, data: { remaining_paid_pages: 3 } }))
    vi.stubGlobal('fetch', fetchMock)
    const renewBearer = vi.fn(async () => 'new')
    await expect(fetchUsage({ baseURL: 'https://somark.cn/api/v1', bearer: 'old', renewBearer, maxRetries: 0 }))
      .resolves.toMatchObject({ remaining_paid_pages: 3 })
    expect(headersOf(fetchMock, 1).authorization).toBe('Bearer new')
  })

  it('passes on a renewal that fails', async () => {
    vi.stubGlobal('fetch', queuedFetch(rejected()))
    const ended = new SomarkError('SIGN_IN_ENDED', 'ended')
    await expect(submitParseTask({ ...submit, renewBearer: async () => { throw ended } })).rejects.toBe(ended)
  })
})
