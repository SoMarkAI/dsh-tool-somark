/**
 * Tool-level tests for `somark_parse` over a fake `ctx.fs` provider and the
 * real tool registry: schema shape, execution flow, error codes, config
 * validation, and the env-var API key fallback. The external SoMark service
 * boundary (global `fetch`) is the only thing stubbed.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Context, Service } from '@deepseek-ai/cordis'
import { SessionDataService } from '@deepseek-ai/dsh-session-data'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { FileSystem, FsError, FsTargetKey, FsVersion } from '@deepseek-ai/dsh-fs'
import type { FsInfo, FsTarget, FsWriteIntent, FsWriteOutcome } from '@deepseek-ai/dsh-fs'
import * as ToolSomark from '../src/index.ts'
import {
  DEFAULT_ELEMENT_FORMATS,
  presentSomarkCall,
  presentSomarkResult,
} from '../src/index.ts'
import type { SomarkElementFormatOverrides } from '../src/index.ts'
import { executeTool } from './execute-tool.ts'
import { sessionKey } from '../src/project-login.ts'
import type { CredentialRecord } from '@deepseek-ai/dsh-credentials'
import openBrowser from 'open'
import { AsyncLocalStorage } from 'node:async_hooks'
import { tmpdir } from 'node:os'

// A sign-in must never open a browser by itself in these tests.
vi.mock('open', () => ({ default: vi.fn(async () => undefined) }))

/** In-memory stand-in for `ctx.credentials`. */
class MemoryGrants extends Service {
  static inject = []
  records = new Map<string, CredentialRecord>()

  constructor(ctx: Context) {
    super(ctx, 'credentials')
  }

  async readRecord(key: unknown): Promise<CredentialRecord | undefined> {
    return this.records.get(String(key))
  }

  async modifyRecord(key: unknown, mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>): Promise<CredentialRecord | undefined> {
    const id = String(key)
    const next = await mutate(this.records.get(id))
    if (next !== undefined) this.records.set(id, next)
    return this.records.get(id)
  }

  async deleteRecord(key: unknown): Promise<void> {
    this.records.delete(String(key))
  }
}

/** An in-memory fake `ctx.fs` provider for the tool under test. */
class FakeFs extends FileSystem {
  files = new Map<string, string>()
  dirs = new Set<string>()
  readError?: Error
  /** Folders that refuse a write. */
  readOnly: string[] = []

  override async resolve(path: string): Promise<FsTarget> {
    return { targetKey: FsTargetKey(path), displayPath: path }
  }
  override processPath(target: FsTarget): string { return String(target.targetKey) }
  override fileUrl(target: FsTarget): string { return `file://${target.targetKey}` }
  override contains(parent: FsTarget, child: FsTarget): boolean {
    return child.targetKey === parent.targetKey || String(child.targetKey).startsWith(`${parent.targetKey}/`)
  }
  override async stat(target: FsTarget): Promise<FsInfo | undefined> {
    if (this.dirs.has(target.targetKey)) return { version: FsVersion('v1'), type: 'directory' }
    if (!this.files.has(target.targetKey)) return undefined
    return { version: FsVersion('v1'), type: 'file', size: this.files.get(target.targetKey)!.length }
  }
  override async lstat(): Promise<undefined> { return undefined }
  override async readText(target: FsTarget): Promise<string> {
    return this.files.get(target.targetKey) ?? ''
  }
  override async streamText(_target: FsTarget): Promise<AsyncIterable<string>> {
    return (async function* () {})()
  }
  override async readBytes(target: FsTarget, _signal: AbortSignal | undefined, maxBytes: number): Promise<Uint8Array> {
    if (this.readError !== undefined) throw this.readError
    const bytes = new TextEncoder().encode(this.files.get(target.targetKey) ?? '')
    if (bytes.length > maxBytes) {
      throw new FsError(`too large: ${target.displayPath}`, 'FS_TOO_LARGE')
    }
    return bytes
  }
  override async listDir(): Promise<never> { throw new Error('unused') }
  override async writeText(target: FsTarget, content: string, expected?: FsWriteIntent): Promise<FsWriteOutcome> {
    const path = String(target.targetKey)
    if (this.readOnly.some(folder => path.startsWith(folder))) throw new FsError(`denied: ${path}`, 'FS_PERMISSION_DENIED' as never)
    if (expected?.kind === 'createIfAbsent' && this.files.has(path)) throw new FsError(`exists: ${path}`, 'FS_NOT_OBSERVED')
    this.files.set(path, content)
    return { operation: 'create', version: FsVersion('v1') } as FsWriteOutcome
  }
  override async editText(): Promise<never> { throw new Error('unused') }
}

/** A one-page PDF: the OXR Free API counts pages before upload. */
const PDF = '%PDF-1.4\n1 0 obj\n<< /Type /Pages /Kids [] /Count 1 >>\nendobj\n%%EOF\n'

/** A Response whose `json()` resolves to the given body. */
function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return { ok, status, json: async () => body } as unknown as Response
}

/** The two-call happy-path fetch sequence: submit then SUCCESS. */
function happyFetch(): ReturnType<typeof vi.fn> {
  return vi.fn(async (_input: string) => {
    if (_input.endsWith('/parse/async')) return jsonResponse({ data: { task_id: 't-1' } })
    return jsonResponse({
      data: {
        status: 'SUCCESS',
        result: { outputs: { markdown: 'parsed content', json: { metadata: { page_count: 3, token_count: 50 } } } },
      },
    })
  })
}

/** Mount the registry, fake fs, and tool plugin; return an executor helper. */
async function mount(config?: ToolSomark.Config, setup?: (ctx: Context) => Promise<unknown>) {
  const ctx = new Context()
  await ctx.plugin(MemoryGrants)
  await ctx.plugin(SessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolExecutor)
  await ctx.plugin(FakeFs)
  await setup?.(ctx)
  const fiber = await ctx.plugin(ToolSomark, config ?? {})
  const call = (name: string, args: unknown) => executeTool(ctx, name, args)
  return { ctx, fiber, fs: ctx.fs as FakeFs, call, grants: ctx.get('credentials') as MemoryGrants }
}

beforeEach(() => {
  // A shell set up for a SoMark test deployment must not move these requests.
  vi.stubEnv('SOMARK_API_BASE_URL', '')
  vi.stubEnv('SOMARK_AUTH_ORIGIN', '')
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('somark_parse registration', () => {
  it('registers the tool with a required path and optional outputFormats', async () => {
    const { ctx, fiber } = await mount()
    const schema = ctx.tools.getAll().find(s => s.name === 'somark_parse')
    expect(schema).toBeDefined()
    const parameters = schema!.parameters as { properties: Record<string, unknown>; required?: string[] }
    expect(Object.keys(parameters.properties)).toEqual(['path', 'outputFormats', 'enablePageRotate', 'enableWordTracing'])
    expect(parameters.required).toContain('path')
    await fiber.dispose()
  })

  it('presents the call as a read-kind card with the file location', () => {
    expect(presentSomarkCall({ path: '/tmp/doc.pdf' })).toEqual({
      card: 'generic',
      title: 'Parse /tmp/doc.pdf',
      kind: 'read',
      rawInput: '/tmp/doc.pdf',
      locations: [{ path: '/tmp/doc.pdf' }],
    })
    expect(presentSomarkResult({ path: '/tmp/doc.pdf' })).toEqual({ card: 'generic', title: 'Parsed doc.pdf' })
  })
})

describe('somark_parse execution', () => {
  it.each([
    ['somark-cn', 'https://somark.cn/api/v1', 'configured-key'],
    ['somark-global', 'https://somark.ai/api/v1', 'configured-key'],
    ['oxr-free', 'https://free-oxr.somark.cn/api/v1', null],
    ['private', 'http://localhost:8080/api/v1', 'configured-key'],
  ] as const)('uses the selected %s service for submission and polling', async (service, baseURL, expectedKey) => {
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      const body = init.body as FormData | URLSearchParams
      expect(body.get('api_key')).toBe(expectedKey)
      return input.endsWith('/parse/async')
        ? jsonResponse({ data: { task_id: 't-1' } })
        : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({
      service,
      baseURL: service === 'private' ? `${baseURL}/` : 'https://old.example/api/v1',
      apiKey: 'configured-key',
      apiKeyBaseURL: baseURL,
      pollIntervalMs: 1,
    })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      `${baseURL}/parse/async`, `${baseURL}/parse/async_check`,
    ])
    await fiber.dispose()
  })

  it('sends the project sign-in instead of the API key', async () => {
    const fetchMock = vi.fn(async (_input: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>
      expect(headers.authorization).toBe('Bearer access-1')
      expect((init.body as FormData).has('api_key')).toBe(false)
      return _input.endsWith('/parse/async')
        ? jsonResponse({ data: { task_id: 't-1' } })
        : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call, grants } = await mount({
      service: 'somark-cn', apiKey: 'configured-key', apiKeyBaseURL: 'https://somark.cn/api/v1', pollIntervalMs: 1,
    })
    grants.records.set(String(sessionKey('cn')), {
      kind: 'grant',
      payload: {
        client_id: 'somark-dsh',
        site: 'cn',
        auth_origin: 'https://somark.cn',
        session_id: 7,
        account_label: 'user@example.com',
        project_id: 'prj_1',
        project_name: '合同解析',
        base_url: 'https://somark.cn/api/v1',
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        access_expires_at: Date.now() / 1000 + 600,
        session_expires_at: Date.now() / 1000 + 86400,
        device_id: 'device-device-device',
      },
    })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    await fiber.dispose()
  })

  it('does not use a saved China key on the global endpoint', async () => {
    vi.stubEnv('SOMARK_API_KEY', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({
      service: 'somark-global', apiKey: 'china-key', apiKeyBaseURL: 'https://somark.cn/api/v1',
    })
    fs.files.set('/tmp/doc.pdf', PDF)
    const result = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(result.isError && result.error?.info?.code).toBe('NO_API_KEY')
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })

  it('omits the key when a private deployment address changes', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      expect((init.body as FormData | URLSearchParams).has('api_key')).toBe(false)
      return input.endsWith('/parse/async')
        ? jsonResponse({ data: { task_id: 't-1' } })
        : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    }))
    const { fiber, fs, call } = await mount({
      service: 'private', baseURL: 'http://localhost:8081/api/v1',
      apiKey: 'private-key', apiKeyBaseURL: 'http://localhost:8080/api/v1', pollIntervalMs: 1,
    })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    await fiber.dispose()
  })

  it('rejects a missing private URL before submitting a request', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ service: 'private' })
    fs.files.set('/tmp/doc.pdf', PDF)
    const result = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(result.isError && result.error?.info?.code).toBe('CONFIG_INVALID')
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })

  it('parses a document end-to-end and renders the summary', async () => {
    const fetchMock = happyFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ apiKey: 'k', baseURL: 'https://somark.test/v1' })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(false)
    const text = out.content.map(b => b.type === 'text' ? b.text : '').join('')
    expect(text).toContain('Parsed 3 page(s), 50 token(s).')
    expect(text).toContain('parsed content')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const submitInit = fetchMock.mock.calls[0]![1] as RequestInit
    const form = submitInit.body as FormData
    expect(form.get('api_key')).toBe('k')
    expect((form.get('file') as File).name).toBe('doc.pdf')
    expect(form.get('element_formats')).toBe(JSON.stringify(DEFAULT_ELEMENT_FORMATS))
    // A private deployment only gets the later switches when they are on.
    expect(JSON.parse(String(form.get('feature_config')))).toEqual({
      enable_text_cross_page: false,
      enable_table_cross_page: false,
      enable_title_level_recognition: false,
      enable_inline_image: true,
      enable_table_image: true,
      enable_image_understanding: true,
      keep_header_footer: false,
    })
    await fiber.dispose()
  })

  it('honors a per-call outputFormats override', async () => {
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      if (input.endsWith('/parse/async')) {
        const form = init.body as FormData
        expect(form.getAll('output_formats')).toEqual(['markdown'])
        return jsonResponse({ data: { task_id: 't-1' } })
      }
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf', outputFormats: ['markdown'] })
    expect(out.isError).toBe(false)
    await fiber.dispose()
  })

  it('reads the API key from the environment when config omits it', async () => {
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      if (input.endsWith('/parse/async')) {
        const form = init.body as FormData
        expect(form.get('api_key')).toBe('env-key')
        return jsonResponse({ data: { task_id: 't-1' } })
      }
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    })
    vi.stubGlobal('fetch', fetchMock)
    vi.stubEnv('SOMARK_API_KEY', 'env-key')
    const { fiber, fs, call } = await mount()
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(false)
    await fiber.dispose()
  })

  it('fails with NO_API_KEY when neither config nor env provides one', async () => {
    vi.stubEnv('SOMARK_API_KEY', '')
    const { fiber, fs, call } = await mount()
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('NO_API_KEY')
    await fiber.dispose()
  })

  it('fails with NO_API_KEY when the variable is absent from the environment', async () => {
    const hadKey = Object.hasOwn(process.env, 'SOMARK_API_KEY')
    const saved = process.env.SOMARK_API_KEY
    delete process.env.SOMARK_API_KEY
    try {
      const { fiber, fs, call } = await mount()
      fs.files.set('/tmp/doc.pdf', PDF)
      const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
      expect(out.isError).toBe(true)
      expect(out.error?.info?.code).toBe('NO_API_KEY')
      await fiber.dispose()
    } finally {
      if (hadKey) process.env.SOMARK_API_KEY = saved
    }
  })

  it('fails with DOCUMENT_NOT_FOUND for a missing path', async () => {
    const { fiber, call } = await mount({ apiKey: 'k' })
    const out = await call('somark_parse', { path: '/tmp/missing.pdf' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('DOCUMENT_NOT_FOUND')
    await fiber.dispose()
  })

  it('fails with DOCUMENT_NOT_A_FILE for a directory', async () => {
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.dirs.add('/tmp/folder')
    const out = await call('somark_parse', { path: '/tmp/folder' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('DOCUMENT_NOT_A_FILE')
    await fiber.dispose()
  })

  it('fails with UNSUPPORTED_EXTENSION for an unknown extension', async () => {
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/notes.txt', 'text')
    const out = await call('somark_parse', { path: '/tmp/notes.txt' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('UNSUPPORTED_EXTENSION')
    await fiber.dispose()
  })

  it('fails with UNSUPPORTED_EXTENSION for a path without an extension', async () => {
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/notes', 'text')
    const out = await call('somark_parse', { path: '/tmp/notes' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('UNSUPPORTED_EXTENSION')
    expect(out.content.map(b => b.type === 'text' ? b.text : '').join('')).toContain('(none)')
    await fiber.dispose()
  })

  it('passes through a non-size filesystem read failure', async () => {
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/doc.pdf', PDF)
    fs.readError = new Error('backend exploded')
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(true)
    expect(out.content.map(b => b.type === 'text' ? b.text : '').join('')).toContain('backend exploded')
    await fiber.dispose()
  })

  it('fails with FILE_TOO_LARGE when the read exceeds the upload cap', async () => {
    const { fiber, fs, call } = await mount({ apiKey: 'k', maxFileBytes: 5 })
    fs.files.set('/tmp/big.pdf', 'way more than five bytes')
    const out = await call('somark_parse', { path: '/tmp/big.pdf' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('FILE_TOO_LARGE')
    await fiber.dispose()
  })

  it('surfaces a rejected submission as SUBMIT_FAILED', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({}, false, 400)))
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('SUBMIT_FAILED')
    await fiber.dispose()
  })

  it('surfaces a SoMark FAILED status as TASK_FAILED', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.endsWith('/parse/async')) return jsonResponse({ data: { task_id: 't-1' } })
      return jsonResponse({ data: { status: 'FAILED', reason: 'corrupt' } })
    }))
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('TASK_FAILED')
    await fiber.dispose()
  })

  it('fails with POLL_TIMEOUT when the task never completes', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.endsWith('/parse/async')) return jsonResponse({ data: { task_id: 't-1' } })
      return jsonResponse({ data: { status: 'PENDING' } })
    }))
    const { fiber, fs, call } = await mount({ apiKey: 'k', maxPollAttempts: 2, pollIntervalMs: 1 })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('POLL_TIMEOUT')
    await fiber.dispose()
  })

  it('caps the returned markdown and flags truncation', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.endsWith('/parse/async')) return jsonResponse({ data: { task_id: 't-1' } })
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'long markdown body', json: { metadata: { page_count: 1, token_count: 2 } } } } } })
    }))
    const { fiber, fs, call } = await mount({ apiKey: 'k', markdownCapChars: 5, jsonCapChars: 4 })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(out.isError).toBe(false)
    const text = out.content.map(b => b.type === 'text' ? b.text : '').join('')
    expect(text).toContain('long ')
    expect(text).toContain('[Markdown truncated at the configured output cap; the parse itself is complete.]')
    expect(text).toContain('[JSON omitted: larger than the configured output cap.]')
    await fiber.dispose()
  })
})

describe('feature switches of the plugin page', () => {
  it('apply to the next parse without a reload, and send the later ones only when on', async () => {
    const sent: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      if (input.endsWith('/parse/async')) {
        sent.push(JSON.parse(String((init.body as FormData).get('feature_config'))))
        return jsonResponse({ data: { task_id: 't-1' } })
      }
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md', json: { pages: [] } } } } })
    }))
    const { fiber, fs, call, ctx } = await mount({ service: 'somark-cn', apiKey: 'k', apiKeyBaseURL: 'https://somark.cn/api/v1', pollIntervalMs: 1 })
    fs.files.set('/tmp/doc.pdf', PDF)
    await call('somark_parse', { path: '/tmp/doc.pdf' })
    pageWrites(ctx, fiber, { featureConfig: { enable_chart_to_table: true, enable_image_ocr: true, enable_inline_image: false } })
    await call('somark_parse', { path: '/tmp/doc.pdf' })
    pageWrites(ctx, fiber, { featureConfig: undefined })
    await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(sent[0]).not.toHaveProperty('enable_chart_to_table')
    expect(sent[0]).not.toHaveProperty('enable_image_ocr')
    expect(sent[1]).toEqual({ ...sent[0], enable_chart_to_table: true, enable_image_ocr: true, enable_inline_image: false })
    expect(sent[2]).toEqual(sent[0])
    await fiber.dispose()
  })
})

describe('page rotation and word tracing', () => {
  const TRACED = { pages: [{ page_num: 1, blocks: [{ content: 'hi', chars: [[0, 1, 1, 2, 3, 4]] }, { content: '' }] }] }

  /** Answer one parse with this JSON output, and record the submitted form. */
  function answer(json: unknown): { form: () => FormData } {
    let form: FormData | undefined
    vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit) => {
      if (input.endsWith('/parse/async')) {
        form = init.body as FormData
        return jsonResponse({ data: { task_id: 't-1' } })
      }
      return jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md', json } } } })
    }))
    return { form: () => form! }
  }
  const textOf = (out: { content: { type: string; text?: string }[] }) => out.content.map(b => b.text ?? '').join('')
  const OFFICIAL = { service: 'somark-cn', apiKey: 'k', apiKeyBaseURL: 'https://somark.cn/api/v1', pollIntervalMs: 1 } as const
  const PRIVATE = { service: 'private', baseURL: 'http://localhost:8080/api/v1', pollIntervalMs: 1 } as const

  it.each([
    ['official, both omitted', OFFICIAL, {}, { enable_page_rotate: false }],
    ['official, both on', OFFICIAL, { enablePageRotate: true, enableWordTracing: true }, { enable_page_rotate: true, enable_word_tracing: true }],
    ['private, both omitted', PRIVATE, {}, {}],
    ['private, rotation on', PRIVATE, { enablePageRotate: true }, { enable_page_rotate: true }],
    ['rotation on by config', { ...OFFICIAL, featureConfig: { enable_page_rotate: true } }, {}, { enable_page_rotate: true }],
    ['word tracing on by config', { ...OFFICIAL, featureConfig: { enable_word_tracing: true } }, {}, { enable_page_rotate: false, enable_word_tracing: true }],
    ['word tracing on by config, off by the call', { ...OFFICIAL, featureConfig: { enable_word_tracing: true } }, { enableWordTracing: false }, { enable_page_rotate: false }],
    ['rotation on by config, off by the call', { ...OFFICIAL, featureConfig: { enable_page_rotate: true } }, { enablePageRotate: false }, { enable_page_rotate: false }],
  ])('sends the switches: %s', async (_label, config, args, expected) => {
    const sent = answer({ pages: [] })
    const { fiber, fs, call } = await mount(config as ToolSomark.Config)
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf', ...args })).isError).toBe(false)
    const { enable_page_rotate, enable_word_tracing } = JSON.parse(String(sent.form().get('feature_config')))
    expect(JSON.parse(JSON.stringify({ enable_page_rotate, enable_word_tracing }))).toEqual(expected)
    await fiber.dispose()
  })

  it('saves a traced JSON beside the document and never replaces a file', async () => {
    const sent = answer(TRACED)
    const { fiber, fs, call } = await mount(OFFICIAL)
    fs.files.set('/docs/doc.pdf', PDF)
    fs.files.set('/docs/doc.pdf.somark.json', 'mine')
    const out = await call('somark_parse', { path: '/docs/doc.pdf', outputFormats: ['markdown'], enableWordTracing: true })
    expect(out.isError).toBe(false)
    expect(sent.form().getAll('output_formats')).toEqual(['markdown', 'json'])
    expect(fs.files.get('/docs/doc.pdf.somark.json')).toBe('mine')
    expect(JSON.parse(fs.files.get('/docs/doc.pdf.somark-2.json')!)).toEqual(TRACED)
    expect(textOf(out)).toContain('saved to /docs/doc.pdf.somark-2.json]')
    expect(textOf(out)).toContain('md')
    await fiber.dispose()
  })

  it('falls back to the temporary folder, and keeps the parse when nothing can be written', async () => {
    answer(TRACED)
    const { fiber, fs, call } = await mount(OFFICIAL)
    fs.files.set('/docs/doc.pdf', PDF)
    fs.readOnly = ['/docs']
    const saved = await call('somark_parse', { path: '/docs/doc.pdf', enableWordTracing: true })
    const file = [...fs.files.keys()].find(path => path.endsWith('doc.pdf.somark.json'))!
    expect(file.startsWith(tmpdir())).toBe(true)
    expect(textOf(saved)).toContain(file)

    fs.readOnly = ['/docs', tmpdir()]
    const unsaved = await call('somark_parse', { path: '/docs/doc.pdf', enableWordTracing: true })
    expect(unsaved.isError).toBe(false)
    expect(textOf(unsaved)).toContain('md')
    expect(textOf(unsaved)).toContain('could not be saved: denied')
    await fiber.dispose()
  })

  it('says when the result has no character coordinates, and writes no file', async () => {
    answer({ pages: [{ blocks: [{ content: 'hi' }] }] })
    const { fiber, fs, call } = await mount(OFFICIAL)
    fs.files.set('/docs/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/docs/doc.pdf', enableWordTracing: true })
    expect(textOf(out)).toContain('no character coordinates')
    expect([...fs.files.keys()]).toEqual(['/docs/doc.pdf'])
    await fiber.dispose()
  })

  it('says that the OXR Free API ignores the switches', async () => {
    answer({ pages: [] })
    const { fiber, fs, call } = await mount({ service: 'oxr-free', pollIntervalMs: 1 })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect(textOf(await call('somark_parse', { path: '/tmp/doc.pdf', enablePageRotate: true }))).toContain('ignores page rotation')
    await fiber.dispose()
  })

  it('does not trace or complain on the OXR Free API when only the plugin page has the switches on', async () => {
    const sent = answer({ pages: [] })
    const { fiber, fs, call } = await mount({ service: 'oxr-free', pollIntervalMs: 1, featureConfig: { enable_page_rotate: true, enable_word_tracing: true } })
    fs.files.set('/tmp/doc.pdf', PDF)
    const out = await call('somark_parse', { path: '/tmp/doc.pdf', outputFormats: ['markdown'] })
    expect(textOf(out)).not.toContain('ignores')
    expect(sent.form().getAll('output_formats')).toEqual(['markdown'])
    expect(JSON.parse(String(sent.form().get('feature_config')))).not.toHaveProperty('enable_word_tracing')
    await fiber.dispose()
  })
})

describe('somark_parse tiers', () => {
  it.each([
    ['a type it does not take', '/tmp/doc.docx', 'docx bytes', 'UNSUPPORTED_EXTENSION', /does not take \.docx/],
    ['a PDF over 20 pages', '/tmp/doc.pdf', PDF.replace('/Count 1', '/Count 21'), 'FILE_TOO_LARGE', /this PDF has 21/],
    ['a file over 10 MB', '/tmp/scan.png', 'x'.repeat(10 * 1024 * 1024 + 1), 'FILE_TOO_LARGE', /this one is 10\.00 MB/],
  ])('refuses %s for the OXR Free API before upload', async (_label, path, content, code, message) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ service: 'oxr-free' })
    fs.files.set(path, content)
    const out = await call('somark_parse', { path })
    expect(out.isError && out.error?.info?.code).toBe(code)
    expect(out.content.map(b => b.type === 'text' ? b.text : '').join('')).toMatch(message)
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })

  it('treats an official address entered as a private deployment as the official API', async () => {
    vi.stubEnv('SOMARK_API_KEY', 'env-key')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ service: 'private', baseURL: 'https://somark.cn/api/v1' })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).error?.info?.code).toBe('NO_API_KEY')
    await fiber.dispose()

    const plain = await mount({ service: 'private', baseURL: 'http://somark.cn/api/v1', apiKey: 'k' })
    plain.fs.files.set('/tmp/doc.pdf', PDF)
    expect((await plain.call('somark_parse', { path: '/tmp/doc.pdf' })).error?.info?.code).toBe('CONFIG_INVALID')
    expect(fetchMock).not.toHaveBeenCalled()
    await plain.fiber.dispose()
  })

  it('still needs a key for an address saved without a service, as in 0.1.2', async () => {
    vi.stubEnv('SOMARK_API_KEY', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ baseURL: 'http://localhost:8080/api/v1' })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).error?.info?.code).toBe('NO_API_KEY')
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })
})

describe('test deployment', () => {
  const TEST_API = 'https://somark-test.example/api/v1'
  const TEST_ORIGIN = 'https://somark-test.example'

  /** A fetch stub that records the address and key of every request. */
  function recordingFetch(): ReturnType<typeof vi.fn> {
    return vi.fn(async (input: string, init: RequestInit) => {
      void init
      return input.endsWith('/parse/async')
        ? jsonResponse({ data: { task_id: 't-1' } })
        : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    })
  }
  const keysOf = (fetchMock: ReturnType<typeof vi.fn>) => fetchMock.mock.calls
    .map(([, init]) => (init as RequestInit).body as FormData | URLSearchParams)
    .map(body => body.get('api_key'))

  it('takes the official API’s place when both variables name its origin, with the environment key', async () => {
    vi.stubEnv('SOMARK_API_BASE_URL', `${TEST_API}/`)
    vi.stubEnv('SOMARK_AUTH_ORIGIN', TEST_ORIGIN)
    vi.stubEnv('SOMARK_API_KEY', 'test-key')
    const fetchMock = recordingFetch()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({
      service: 'somark-cn', apiKey: 'saved-key', apiKeyBaseURL: 'https://somark.cn/api/v1', pollIntervalMs: 1,
    })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([`${TEST_API}/parse/async`, `${TEST_API}/parse/async_check`])
    expect(keysOf(fetchMock)).toEqual(['test-key', 'test-key'])
    await fiber.dispose()
  })

  it('never sends a key saved without its address to the test deployment', async () => {
    vi.stubEnv('SOMARK_API_BASE_URL', TEST_API)
    vi.stubEnv('SOMARK_AUTH_ORIGIN', TEST_ORIGIN)
    vi.stubEnv('SOMARK_API_KEY', '')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ apiKey: 'saved-key' })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).error?.info?.code).toBe('NO_API_KEY')
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })

  it.each([
    ['only the API address is set', TEST_API, ''],
    ['the two origins differ', TEST_API, 'https://other.example'],
    ['the OXR Free API is chosen', TEST_API, TEST_ORIGIN],
  ])('changes nothing when %s', async (label, api, origin) => {
    vi.stubEnv('SOMARK_API_BASE_URL', api)
    vi.stubEnv('SOMARK_AUTH_ORIGIN', origin)
    const fetchMock = recordingFetch()
    vi.stubGlobal('fetch', fetchMock)
    const free = label === 'the OXR Free API is chosen'
    const { fiber, fs, call } = await mount({
      service: free ? 'oxr-free' : 'somark-cn', apiKey: 'saved-key', apiKeyBaseURL: 'https://somark.cn/api/v1', pollIntervalMs: 1,
    })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    expect(fetchMock.mock.calls[0]![0]).toBe(free ? 'https://free-oxr.somark.cn/api/v1/parse/async' : 'https://somark.cn/api/v1/parse/async')
    await fiber.dispose()
  })

  it('refuses a test deployment reached over plain http', async () => {
    vi.stubEnv('SOMARK_API_BASE_URL', 'http://somark-test.example/api/v1')
    vi.stubEnv('SOMARK_AUTH_ORIGIN', 'http://somark-test.example')
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call } = await mount({ apiKey: 'k' })
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).error?.info?.code).toBe('CONFIG_INVALID')
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })
})

describe('somark_usage', () => {
  const answer = {
    code: 0,
    data: {
      remaining_paid_pages: 1200,
      remaining_free_pages_today: 30,
      remaining_free_pages_this_month: 400,
      usage: { range: { start_date: '2026-01-01', end_date: null }, total_pages: 12, projects: [] },
    },
  }

  it('registers the tool with optional filters', async () => {
    const { ctx, fiber } = await mount()
    const schema = ctx.tools.getAll().find(s => s.name === 'somark_usage')
    expect(schema).toBeDefined()
    const parameters = schema!.parameters as { properties: Record<string, unknown>; required?: string[] }
    expect(Object.keys(parameters.properties)).toEqual(['projectId', 'startDate', 'endDate'])
    expect(parameters.required ?? []).toEqual([])
    await fiber.dispose()
  })

  it('reports the remaining pages and sends the filters with the key', async () => {
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      expect(input).toBe('https://somark.cn/api/v1/usage')
      const body = init.body as URLSearchParams
      expect(body.get('api_key')).toBe('k')
      expect(body.get('project_id')).toBe('p-1')
      expect(body.get('start_date')).toBe('2026-01-01')
      expect(body.has('end_date')).toBe(false)
      return jsonResponse(answer)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, call } = await mount({ apiKey: 'k' })
    const out = await call('somark_usage', { projectId: 'p-1', startDate: '2026-01-01' })
    expect(out.isError).toBe(false)
    const text = out.content.map(b => b.type === 'text' ? b.text : '').join('')
    expect(text).toContain('Paid pages remaining: 1,200')
    expect(text).toContain('Dashboard: https://somark.cn/workbench')
    expect(text).toContain('Pages used from 2026-01-01 to today: 12')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await fiber.dispose()
  })

  it.each([
    ['on the OXR Free API', { service: 'oxr-free' }, {}, 'USAGE_UNAVAILABLE'],
    ['for a deployment without a key', { service: 'private', baseURL: 'http://localhost:8080/api/v1' }, {}, 'NO_API_KEY'],
    ['for a date that does not exist', { apiKey: 'k' }, { endDate: '2026-02-30' }, 'INVALID_ARGUMENT'],
  ] as const)('sends nothing %s', async (_label, config, args, code) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, call } = await mount(config as ToolSomark.Config)
    const out = await call('somark_usage', args)
    expect(out.isError && out.error?.info?.code).toBe(code)
    expect(fetchMock).not.toHaveBeenCalled()
    await fiber.dispose()
  })
})

describe('somark_parse config validation', () => {
  it.each([
    ['an empty outputFormats list', { outputFormats: [] }, /At least one output format/],
    ['an unsupported element format', { elementFormats: { image: 'bogus' } as unknown as SomarkElementFormatOverrides }, /invalid config/],
    ['an unknown feature key', { featureConfig: { bogus: true } as never }, /Unknown feature config/],
    ['a non-integer pollIntervalMs', { pollIntervalMs: 1.5 }, /pollIntervalMs must be a positive integer/],
    ['a zero maxPollAttempts', { maxPollAttempts: 0 }, /maxPollAttempts must be a positive integer/],
    ['a zero maxFileBytes', { maxFileBytes: 0 }, /maxFileBytes must be a positive integer/],
    ['a zero markdownCapChars', { markdownCapChars: 0 }, /markdownCapChars must be a positive integer/],
    ['a zero jsonCapChars', { jsonCapChars: 0 }, /jsonCapChars must be a positive integer/],
  ])('rejects %s at load', async (_label, config, message) => {
    await expect(mount(config)).rejects.toThrow(message)
  })
})

/** The grant a project sign-in of the China site leaves in the credential store. */
function sessionGrant(payload: Record<string, unknown> = {}): CredentialRecord {
  return {
    kind: 'grant',
    payload: {
      client_id: 'somark-dsh',
      site: 'cn',
      auth_origin: 'https://somark.cn',
      session_id: 7,
      account_label: 'user@example.com',
      project_id: 'prj_1',
      project_name: '合同解析',
      base_url: 'https://somark.cn/api/v1',
      access_token: 'access-1',
      refresh_token: 'refresh-1',
      access_expires_at: Date.now() / 1000 + 600,
      session_expires_at: Date.now() / 1000 + 86400,
      device_id: 'device-device-device',
      configured_at: Date.now() / 1000 - 60,
      ...payload,
    },
  }
}

/** An answer of the sign-in service, which reads the Retry-After header. */
function authResponse(body: unknown, status = 200): Response {
  return { ok: status < 300, status, headers: new Headers(), json: async () => body } as unknown as Response
}

/** A parse whose submission and check carry the given credential. */
function parseFetch(expectCredential: (init: RequestInit) => void) {
  return vi.fn(async (input: string, init: RequestInit) => {
    if (input.includes('/integration_auth/')) throw new Error(`unexpected sign-in call ${input}`)
    expectCredential(init)
    return input.endsWith('/parse/async')
      ? jsonResponse({ data: { task_id: 't-1' } })
      : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
  })
}

const bearerOf = (init: RequestInit): string | undefined => (init.headers as Record<string, string>).authorization
const keyOf = (init: RequestInit): unknown => (init.body as FormData | URLSearchParams).get('api_key')

describe('project sign-in in the plugin', () => {
  it('offers no sign-in tools to the model', async () => {
    const { ctx, fiber } = await mount()
    expect(ctx.tools.getAll().map(schema => schema.name).sort()).toEqual(['somark_parse', 'somark_usage'])
    await fiber.dispose()
  })

  it('uses an API key saved after the sign-in', async () => {
    const fetchMock = parseFetch((init) => {
      expect(bearerOf(init)).toBeUndefined()
      expect(keyOf(init)).toBe('configured-key')
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call, grants } = await mount({
      service: 'somark-cn', apiKey: 'configured-key', apiKeyBaseURL: 'https://somark.cn/api/v1',
      apiKeySavedAt: Math.floor(Date.now() / 1000), pollIntervalMs: 1,
    })
    grants.records.set(String(sessionKey('cn')), sessionGrant({ configured_at: Date.now() / 1000 - 3600 }))
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    await fiber.dispose()
  })

  it('uses a sign-in made after the API key was saved', async () => {
    const fetchMock = parseFetch((init) => {
      expect(bearerOf(init)).toBe('Bearer access-1')
      expect(keyOf(init)).toBeNull()
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call, grants } = await mount({
      service: 'somark-cn', apiKey: 'configured-key', apiKeyBaseURL: 'https://somark.cn/api/v1',
      apiKeySavedAt: Math.floor(Date.now() / 1000) - 3600, pollIntervalMs: 1,
    })
    grants.records.set(String(sessionKey('cn')), sessionGrant())
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    await fiber.dispose()
  })

  it('prefers a sign-in to a key from the environment', async () => {
    vi.stubEnv('SOMARK_API_KEY', 'env-key')
    const fetchMock = parseFetch(init => expect(bearerOf(init)).toBe('Bearer access-1'))
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call, grants } = await mount({ service: 'somark-cn', pollIntervalMs: 1 })
    grants.records.set(String(sessionKey('cn')), sessionGrant())
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    await fiber.dispose()
  })

  it('renews a refused token and sends the document again', async () => {
    const seen: string[] = []
    const fetchMock = vi.fn(async (input: string, init: RequestInit) => {
      if (input === 'https://somark.cn/api/v2/integration_auth/refresh') {
        expect(JSON.parse(String(init.body))).toEqual({ client_id: 'somark-dsh', refresh_token: 'refresh-1' })
        return authResponse({ code: 0, data: { access_token: 'access-2', refresh_token: 'refresh-2', expires_in: 900 } })
      }
      seen.push(`${input.slice(input.lastIndexOf('/'))} ${bearerOf(init)}`)
      if (bearerOf(init) === 'Bearer access-1') {
        return jsonResponse({ code: 401, data: { reason: 'invalid_token' } }, false, 401)
      }
      return input.endsWith('/parse/async')
        ? jsonResponse({ data: { task_id: 't-1' } })
        : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call, grants } = await mount({ service: 'somark-cn', pollIntervalMs: 1 })
    grants.records.set(String(sessionKey('cn')), sessionGrant())
    fs.files.set('/tmp/doc.pdf', PDF)
    expect((await call('somark_parse', { path: '/tmp/doc.pdf' })).isError).toBe(false)
    expect(seen).toEqual(['/async Bearer access-1', '/async Bearer access-2', '/async_check Bearer access-2'])
    const saved = grants.records.get(String(sessionKey('cn'))) as { payload: Record<string, unknown> }
    expect(saved.payload.refresh_token).toBe('refresh-2')
    await fiber.dispose()
  })

  it('says why a sign-in ended, and forgets it', async () => {
    const fetchMock = vi.fn(async (input: string) => {
      if (input.endsWith('/integration_auth/refresh')) return authResponse({ code: 401, data: { reason: 'session_revoked' } }, 401)
      throw new Error(`unexpected ${input}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { fiber, fs, call, grants } = await mount({ service: 'somark-cn', pollIntervalMs: 1 })
    grants.records.set(String(sessionKey('cn')), sessionGrant({ access_expires_at: Date.now() / 1000 + 10 }))
    fs.files.set('/tmp/doc.pdf', PDF)
    const result = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(result.isError && result.error?.info?.code).toBe('SIGN_IN_ENDED')
    expect(grants.records.has(String(sessionKey('cn')))).toBe(false)
    await fiber.dispose()
  })

  it('tells the model to send the user to the plugin page, never to ask for a key', async () => {
    vi.stubEnv('SOMARK_API_KEY', '')
    vi.stubGlobal('fetch', vi.fn())
    const { fiber, fs, call } = await mount({ service: 'somark-cn' })
    fs.files.set('/tmp/doc.pdf', PDF)
    const result = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(result.isError && result.error?.info?.code).toBe('NO_API_KEY')
    const text = JSON.stringify(result)
    expect(text).toContain('SoMark plugin page')
    expect(text).toContain('Never ask the user to paste a key')
    await fiber.dispose()
  })

  it('registers one sign-in flow per site, which notifies and commits without opening a browser', async () => {
    const flows: { key: unknown; label: string; run: (session: unknown) => Promise<void> }[] = []
    class MemoryAuthorization extends Service {
      static inject = []
      constructor(ctx: Context) {
        super(ctx, 'authorization')
      }
      registerFlow(flow: typeof flows[number]): () => void {
        flows.push(flow)
        return () => flows.splice(flows.indexOf(flow), 1)
      }
      async begin(): Promise<{ status: string }> { return { status: 'authorized' } }
      cancel(): void {}
    }
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.endsWith('/integration_auth/requests')) {
        return authResponse({
          code: 0,
          data: {
            request_id: 'req', verification_uri: `${new URL(input).origin}/authorize?request_id=req`, verification_code: 'ABCD-EFGH',
            device_code: 'device-secret', expires_in: 600, interval: 1,
          },
        })
      }
      if (input.endsWith('/integration_auth/token')) {
        return authResponse({
          code: 0,
          data: {
            status: 'approved', access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 900,
            session_expires_at: '2099-01-01T00:00:00Z', session_id: 7, account_label: 'user@example.com',
            project: { id: 'prj_1', name: '合同解析' }, base_url: 'https://somark.cn/api/v1',
          },
        })
      }
      throw new Error(`unexpected ${input}`)
    }))
    const { fiber } = await mount({ service: 'somark-cn' }, async ctx => ctx.plugin(MemoryAuthorization))
    expect(flows.map(flow => [String(flow.key), flow.label])).toEqual([
      [String(sessionKey('cn')), 'SoMark（国内站）'],
      [String(sessionKey('global')), 'SoMark (Global)'],
    ])
    const notify = vi.fn()
    const commit = vi.fn(async () => {})
    await flows[0]!.run({ method: 'browser', signal: new AbortController().signal, notify, commit, prompt: vi.fn() })
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://somark.cn/authorize?request_id=req', code: 'ABCD-EFGH' }))
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'grant' }))
    expect(openBrowser).not.toHaveBeenCalled()
    await fiber.dispose()
  })
})

/** In-memory stand-in for `ctx.settings`: keeps the plugin's writes of its page-facing config. */
class MemorySettings extends Service {
  static inject = []
  writes: { ns: string; path: readonly string[]; value: unknown }[] = []
  /** The same writes, one entry per call: the page sees the writes of a call together. */
  calls: Record<string, unknown>[] = []

  constructor(ctx: Context) {
    super(ctx, 'settings')
  }

  async mutate(ns: string, ops: readonly { op: string; path: readonly string[]; value?: unknown }[]): Promise<void> {
    for (const op of ops) this.writes.push({ ns, path: op.path, value: op.value })
    this.calls.push(Object.fromEntries(ops.map(op => [op.path.join('.'), op.value])))
  }

  /** The sign-in statuses the page was shown for a site, oldest first. */
  statuses(site: 'cn' | 'global'): Record<string, unknown>[] {
    return this.writes
      .filter(write => write.path[0] === 'signInStatus' && write.path[1] === site)
      .map(write => write.value as Record<string, unknown>)
  }
}

type Flow = { key: unknown; run: (session: Record<string, unknown>) => Promise<void> }

/** In-memory stand-in for `ctx.authorization`: one attempt per key, withdrawn by `cancel`. */
class MemoryAuthorization extends Service {
  static inject = []
  flows = new Map<string, Flow>()
  running = new Map<string, AbortController>()

  constructor(ctx: Context) {
    super(ctx, 'authorization')
  }

  registerFlow(flow: Flow): () => void {
    this.flows.set(String(flow.key), flow)
    return () => this.flows.delete(String(flow.key))
  }

  async begin(request: { key: unknown; interaction: { notify: (notice: unknown) => void; prompt: () => Promise<string> } }): Promise<{ status: string }> {
    const id = String(request.key)
    if (this.running.has(id)) throw Object.assign(new Error('busy'), { code: 'ALREADY_IN_FLIGHT' })
    const controller = new AbortController()
    this.running.set(id, controller)
    const grants = this.ctx.get('credentials') as MemoryGrants
    const withdrawn = new Promise<{ status: string }>((resolve) => {
      controller.signal.addEventListener('abort', () => resolve({ status: 'cancelled' }))
    })
    const run = this.flows.get(id)!.run({
      method: 'browser',
      signal: controller.signal,
      notify: request.interaction.notify,
      prompt: request.interaction.prompt,
      commit: async (record: CredentialRecord) => {
        if (controller.signal.aborted) throw new Error('withdrawn')
        await grants.modifyRecord(id, async () => record)
      },
    }).then(() => ({ status: 'authorized' }))
    try {
      return await Promise.race([run, withdrawn])
    } finally {
      this.running.delete(id)
    }
  }

  cancel(key: unknown): void {
    this.running.get(String(key))?.abort()
  }
}

const WRITE_VOLATILE = Symbol.for('cosmokit.volatile.write')

/** What DSH does when the plugin page writes volatile config: update the values, then tell the plugin. */
function pageWrites(ctx: Context, fiber: unknown, values: Record<string, unknown>): void {
  const config = (fiber as { effectiveConfig: Record<string, Record<symbol, (value: unknown) => void>> }).effectiveConfig
  for (const [field, value] of Object.entries(values)) config[field]![WRITE_VOLATILE]!(value)
  ;(ctx.emit as unknown as (name: string, paths: string[][]) => void)('loader/volatile-update', Object.keys(values).map(field => [field]))
}

/** The sign-in service: an approval page, then `token` answers until the user approves. */
function signInService(token: () => Response) {
  return vi.fn(async (input: string) => {
    if (input.endsWith('/integration_auth/requests')) {
      return authResponse({
        code: 0,
        data: {
          request_id: 'req', verification_uri: `${new URL(input).origin}/authorize?request_id=req`, verification_code: 'ABCD-EFGH',
          device_code: 'device-secret', expires_in: 600, interval: 1,
        },
      })
    }
    if (input.endsWith('/integration_auth/token')) return token()
    throw new Error(`unexpected ${input}`)
  })
}

const approved = () => authResponse({
  code: 0,
  data: {
    status: 'approved', access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 900,
    session_expires_at: '2099-01-01T00:00:00Z', session_id: 7, account_label: 'user@example.com',
    project: { id: 'prj_1', name: '合同解析' }, base_url: 'https://somark.cn/api/v1',
  },
})

describe('sign-in status on the plugin page', () => {
  async function mountWithPage(config: ToolSomark.Config = { service: 'somark-cn' }, before?: (grants: MemoryGrants) => void) {
    const mounted = await mount(config, async (ctx) => {
      await ctx.plugin(MemorySettings)
      await ctx.plugin(MemoryAuthorization)
      before?.(ctx.get('credentials') as MemoryGrants)
    })
    return {
      ...mounted,
      settings: mounted.ctx.get('settings') as MemorySettings,
      authorization: mounted.ctx.get('authorization') as MemoryAuthorization,
    }
  }

  it('shows the approval page while waiting, then the project once signed in', async () => {
    vi.stubGlobal('fetch', signInService(approved))
    const { ctx, fiber, settings, grants } = await mountWithPage()
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-in'))
    const [pending, signedIn] = settings.statuses('cn')
    expect(pending).toMatchObject({ state: 'pending', url: 'https://somark.cn/authorize?request_id=req', code: 'ABCD-EFGH' })
    expect(signedIn).toMatchObject({ state: 'signed-in', project: '合同解析' })
    expect(signedIn!.signedInAt).toBeGreaterThan(0)
    expect(JSON.stringify(settings.writes)).not.toMatch(/access-1|refresh-1|device-secret/)
    expect(settings.writes.every(write => write.ns === 'tool-somark')).toBe(true)
    expect(openBrowser).toHaveBeenCalledWith('https://somark.cn/authorize?request_id=req')
    expect(grants.records.has(String(sessionKey('cn')))).toBe(true)
    vi.mocked(openBrowser).mockClear()
    await fiber.dispose()
  })

  it('shows a refused request in the sign-in service’s own words', async () => {
    const fetchMock = vi.fn(async () => authResponse({ code: 400, message: '客户端不可用', data: '' }, 400))
    vi.stubGlobal('fetch', fetchMock)
    const { ctx, fiber, settings } = await mountWithPage()
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('failed'))
    expect(settings.statuses('cn').at(-1)).toMatchObject({ reason: 'refused', detail: 'HTTP 400: 客户端不可用' })
    expect(openBrowser).not.toHaveBeenCalled()
    await fiber.dispose()
  })

  it('shows the site as before when DSH withdraws a waiting sign-in', async () => {
    vi.stubGlobal('fetch', signInService(() => authResponse({ code: 0, data: { status: 'pending' } })))
    const { ctx, fiber, settings, authorization } = await mountWithPage()
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('pending'))
    authorization.cancel(sessionKey('cn'))
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-out'))
    expect(authorization.running.size).toBe(0)
    vi.mocked(openBrowser).mockClear()
    await fiber.dispose()
  })

  it('replaces a waiting sign-in when the page asks again', async () => {
    vi.stubGlobal('fetch', signInService(() => authResponse({ code: 0, data: { status: 'pending' } })))
    const { ctx, fiber, settings, authorization } = await mountWithPage()
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn')).toHaveLength(1))
    pageWrites(ctx, fiber, { loginAttempt: '2' })
    await vi.waitFor(() => expect(settings.statuses('cn')).toHaveLength(2))
    // The first attempt, withdrawn, does not show the site as signed out in between.
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(settings.statuses('cn').map(status => status.state)).toEqual(['pending', 'pending'])
    vi.mocked(openBrowser).mockClear()
    authorization.cancel(sessionKey('cn'))
    await fiber.dispose()
  })

  it('puts a site in use when the sign-in the page asked for completes, not before', async () => {
    let answer = () => authResponse({ code: 0, data: { status: 'pending' } })
    vi.stubGlobal('fetch', signInService(() => answer()))
    const { ctx, fiber, settings } = await mountWithPage({ service: 'oxr-free', baseURL: 'https://free-oxr.somark.cn/api/v1' })
    pageWrites(ctx, fiber, { loginSite: 'global', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('global').at(-1)?.state).toBe('pending'))
    expect(settings.writes.some(write => write.path[0] === 'service')).toBe(false)
    answer = approved
    await vi.waitFor(() => expect(settings.statuses('global').at(-1)?.state).toBe('signed-in'), { timeout: 3000 })
    // In one write, so that the page never shows the sign-in without the switch.
    expect(settings.calls.at(-1)).toEqual({
      'signInStatus.global': expect.objectContaining({ state: 'signed-in' }),
      service: 'somark-global',
      baseURL: 'https://somark.ai/api/v1',
    })
    vi.mocked(openBrowser).mockClear()
    await fiber.dispose()
  })

  it('keeps the address of a private deployment when a sign-in puts a site in use', async () => {
    vi.stubGlobal('fetch', signInService(approved))
    const { ctx, fiber, settings } = await mountWithPage({ service: 'private', baseURL: 'http://localhost:8080/api/v1' })
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-in'))
    expect(settings.calls.at(-1)).toEqual({ 'signInStatus.cn': expect.anything(), service: 'somark-cn' })
    vi.mocked(openBrowser).mockClear()
    await fiber.dispose()
  })

  it('leaves the service as it is after a sign-in from DSH’s sign-in list', async () => {
    vi.stubGlobal('fetch', signInService(approved))
    const { fiber, settings, authorization } = await mountWithPage({ service: 'oxr-free' })
    await authorization.begin({ key: sessionKey('cn'), interaction: { notify: () => {}, prompt: async () => '' } })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-in'))
    expect(settings.writes.some(write => write.path[0] === 'service')).toBe(false)
    await fiber.dispose()
  })

  it('withdraws a waiting sign-in when the page asks for the other site', async () => {
    vi.stubGlobal('fetch', signInService(() => authResponse({ code: 0, data: { status: 'pending' } })))
    const { ctx, fiber, settings, authorization } = await mountWithPage({ service: 'oxr-free' })
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('pending'))
    pageWrites(ctx, fiber, { loginSite: 'global', loginAttempt: '2' })
    await vi.waitFor(() => expect(settings.statuses('global').at(-1)?.state).toBe('pending'))
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-out'))
    expect([...authorization.running.keys()]).toEqual([String(sessionKey('global'))])
    authorization.cancel(sessionKey('global'))
    vi.mocked(openBrowser).mockClear()
    await fiber.dispose()
  })

  it('shows the saved sign-in as still there while the project is being switched', async () => {
    vi.stubGlobal('fetch', signInService(() => authResponse({ code: 0, data: { status: 'pending' } })))
    const { ctx, fiber, settings, authorization } = await mountWithPage(undefined, grants => {
      grants.records.set(String(sessionKey('cn')), sessionGrant())
    })
    pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('pending'))
    expect(settings.statuses('cn').at(-1)).toMatchObject({ project: '合同解析', signedInAt: expect.any(Number) })
    authorization.cancel(sessionKey('cn'))
    vi.mocked(openBrowser).mockClear()
    await fiber.dispose()
  })

  it('tells the page that SOMARK_API_KEY is set, without the key', async () => {
    vi.stubEnv('SOMARK_API_KEY', 'sk-from-environment')
    const { fiber, settings } = await mountWithPage()
    await vi.waitFor(() => expect(settings.writes).toContainEqual({ ns: 'tool-somark', path: ['environmentKey'], value: true }))
    expect(JSON.stringify(settings.writes)).not.toContain('sk-from-environment')
    await fiber.dispose()

    const again = await mountWithPage({ service: 'somark-cn', environmentKey: true })
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(again.settings.writes.some(write => write.path[0] === 'environmentKey')).toBe(false)
    await again.fiber.dispose()

    vi.stubEnv('SOMARK_API_KEY', '')
    const removed = await mountWithPage({ service: 'somark-cn', environmentKey: true })
    await vi.waitFor(() => expect(removed.settings.writes).toContainEqual({ ns: 'tool-somark', path: ['environmentKey'], value: false }))
    await removed.fiber.dispose()
  })

  it('signs out when the page asks', async () => {
    const { ctx, fiber, settings, grants } = await mountWithPage(undefined, grants => {
      grants.records.set(String(sessionKey('cn')), sessionGrant())
    })
    vi.stubGlobal('fetch', vi.fn(async () => authResponse({ code: 0, data: {} })))
    pageWrites(ctx, fiber, { loginSite: 'cn', logoutAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-out'))
    expect(grants.records.has(String(sessionKey('cn')))).toBe(false)
    await fiber.dispose()
  })

  it('shows a saved sign-in once running, and drops a wait that did not survive a restart', async () => {
    const { fiber, settings } = await mountWithPage({
      service: 'somark-cn',
      signInStatus: {
        cn: { state: 'pending', updated: 1, url: 'https://somark.cn/authorize?request_id=old', code: 'OLD', expiresAt: Date.now() + 600_000 },
        global: { state: 'pending', updated: 1, url: 'https://somark.ai/authorize?request_id=old', code: 'OLD', expiresAt: Date.now() + 600_000 },
      },
    }, grants => grants.records.set(String(sessionKey('cn')), sessionGrant()))
    await vi.waitFor(() => expect(settings.statuses('global')).toHaveLength(1))
    expect(settings.statuses('cn')).toEqual([expect.objectContaining({ state: 'signed-in', project: '合同解析' })])
    expect(settings.statuses('global')).toEqual([expect.objectContaining({ state: 'signed-out' })])
    await fiber.dispose()
  })

  it('goes on with the config and the sign-in an earlier version saved for the global site as `ai`', async () => {
    const grant = sessionGrant()
    const old = { ...grant, payload: { ...(grant as { payload: Record<string, unknown> }).payload, site: 'ai', base_url: 'https://somark.ai/api/v1', auth_origin: 'https://somark.ai' } }
    const { fiber, settings } = await mountWithPage({
      service: 'somark-global',
      loginSite: 'ai',
      signInStatus: { ai: { state: 'signed-in', updated: 1, project: '合同解析' } },
    } as never, grants => grants.records.set('tool-somark/ai', old as never))
    await vi.waitFor(() => expect(settings.statuses('global')).toHaveLength(1))
    expect(settings.statuses('global')).toEqual([expect.objectContaining({ state: 'signed-in', project: '合同解析' })])
    await fiber.dispose()
  })

  it('shows a sign-in the server ended as signed out, and why', async () => {
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      if (input.endsWith('/integration_auth/refresh')) return authResponse({ code: 401, data: { reason: 'session_revoked' } }, 401)
      throw new Error(`unexpected ${input}`)
    }))
    const { fiber, fs, call, settings, grants } = await mountWithPage({ service: 'somark-cn', pollIntervalMs: 1 })
    grants.records.set(String(sessionKey('cn')), sessionGrant({ access_expires_at: Date.now() / 1000 + 10 }))
    fs.files.set('/tmp/doc.pdf', PDF)
    const result = await call('somark_parse', { path: '/tmp/doc.pdf' })
    expect(result.isError && result.error?.info?.code).toBe('SIGN_IN_ENDED')
    expect(settings.statuses('cn').at(-1)).toMatchObject({ state: 'signed-out', reason: 'ended' })
    await fiber.dispose()
  })
})

describe('sign-in status under DSH’s reload transaction', () => {
  /** DSH's HMR service: a config write refuses to start from inside a transaction. */
  class MemoryHmr extends Service {
    static inject = []
    executing = new AsyncLocalStorage<boolean>()

    constructor(ctx: Context) {
      super(ctx, 'hmr')
    }
  }

  it('writes the status although the page’s request arrived inside a transaction', async () => {
    class TransactionalSettings extends MemorySettings {
      override async mutate(ns: string, ops: readonly { op: string; path: readonly string[]; value?: unknown }[]): Promise<void> {
        if ((this.ctx.get('hmr') as MemoryHmr).executing.getStore()) throw new Error('HMR transactions cannot be nested')
        return super.mutate(ns, ops)
      }
    }
    vi.stubGlobal('fetch', signInService(approved))
    const { ctx, fiber } = await mount({ service: 'somark-cn' }, async (inner) => {
      await inner.plugin(MemoryHmr)
      await inner.plugin(TransactionalSettings)
      await inner.plugin(MemoryAuthorization)
    })
    const settings = ctx.get('settings') as MemorySettings
    ;(ctx.get('hmr') as MemoryHmr).executing.run(true, () => pageWrites(ctx, fiber, { loginSite: 'cn', loginAttempt: '1' }))
    await vi.waitFor(() => expect(settings.statuses('cn').at(-1)?.state).toBe('signed-in'))
    expect(settings.statuses('cn').map(status => status.state)).toEqual(['pending', 'signed-in'])
    await fiber.dispose()
  })
})

describe('switching the parsing service', () => {
  it('sends the sign-in and the key of a service to it only', async () => {
    vi.stubEnv('SOMARK_API_KEY', '')
    const sent: { url: string; bearer: string | undefined; key: unknown }[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      sent.push({ url, bearer: bearerOf(init), key: keyOf(init) })
      return url.endsWith('/parse/async')
        ? jsonResponse({ data: { task_id: 't-1' } })
        : jsonResponse({ data: { status: 'SUCCESS', result: { outputs: { markdown: 'md' } } } })
    }))
    const { ctx, fiber, fs, call, grants } = await mount({
      service: 'somark-global', baseURL: 'https://somark.ai/api/v1',
      apiKey: 'private-key', apiKeyBaseURL: 'http://localhost:8080/api/v1', pollIntervalMs: 1,
    }, async (inner) => {
      await inner.plugin(MemorySettings)
      await inner.plugin(MemoryAuthorization)
    })
    grants.records.set(String(sessionKey('cn')), sessionGrant())
    fs.files.set('/tmp/doc.pdf', PDF)
    const parse = async () => { sent.length = 0; return call('somark_parse', { path: '/tmp/doc.pdf' }) }

    // Neither the sign-in of the China site nor the private deployment's key is for the global site.
    const refused = await parse()
    expect(refused.isError && refused.error?.info?.code).toBe('NO_API_KEY')
    expect(sent).toEqual([])

    pageWrites(ctx, fiber, { service: 'private', baseURL: 'http://localhost:8080/api/v1' })
    expect((await parse()).isError).toBe(false)
    expect(sent[0]).toEqual({ url: 'http://localhost:8080/api/v1/parse/async', bearer: undefined, key: 'private-key' })

    // The page leaves the private address in the config: the China site is called all the same.
    pageWrites(ctx, fiber, { service: 'somark-cn' })
    expect((await parse()).isError).toBe(false)
    expect(sent[0]).toEqual({ url: 'https://somark.cn/api/v1/parse/async', bearer: 'Bearer access-1', key: null })

    pageWrites(ctx, fiber, { service: 'private' })
    expect((await parse()).isError).toBe(false)
    expect(sent[0]).toEqual({ url: 'http://localhost:8080/api/v1/parse/async', bearer: undefined, key: 'private-key' })
    expect(grants.records.has(String(sessionKey('cn')))).toBe(true)
    await fiber.dispose()
  })

  it('signs out of every site before signing in to the chosen one', async () => {
    const calls: string[] = []
    const service = signInService(() => authResponse({ code: 0, data: { status: 'pending' } }))
    vi.stubGlobal('fetch', vi.fn(async (input: string) => {
      calls.push(input)
      if (input.endsWith('/integration_auth/revoke')) return authResponse({ code: 0, data: {} })
      return service(input)
    }))
    const { ctx, fiber } = await mount({ service: 'somark-cn' }, async (inner) => {
      await inner.plugin(MemorySettings)
      await inner.plugin(MemoryAuthorization)
      ;(inner.get('credentials') as MemoryGrants).records.set(String(sessionKey('cn')), sessionGrant())
    })
    const settings = ctx.get('settings') as MemorySettings
    const grants = ctx.get('credentials') as MemoryGrants
    pageWrites(ctx, fiber, { loginSite: 'global', switchAttempt: '1' })
    await vi.waitFor(() => expect(settings.statuses('global').at(-1)?.state).toBe('pending'))
    expect(grants.records.has(String(sessionKey('cn')))).toBe(false)
    expect(settings.statuses('cn').at(-1)?.state).toBe('signed-out')
    expect(calls.findIndex(url => url.endsWith('/revoke'))).toBeLessThan(calls.findIndex(url => url.endsWith('/requests')))
    ;(ctx.get('authorization') as MemoryAuthorization).cancel(sessionKey('global'))
    await fiber.dispose()
  })

  it('only signs out when the chosen service has no account sign-in', async () => {
    const fetchMock = vi.fn(async () => authResponse({ code: 0, data: {} }))
    vi.stubGlobal('fetch', fetchMock)
    const { ctx, fiber } = await mount({ service: 'somark-cn' }, async (inner) => {
      await inner.plugin(MemorySettings)
      await inner.plugin(MemoryAuthorization)
      ;(inner.get('credentials') as MemoryGrants).records.set(String(sessionKey('cn')), sessionGrant())
    })
    const grants = ctx.get('credentials') as MemoryGrants
    pageWrites(ctx, fiber, { loginSite: '', switchAttempt: '1' })
    await vi.waitFor(() => expect(grants.records.size).toBe(0))
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await fiber.dispose()
  })
})
