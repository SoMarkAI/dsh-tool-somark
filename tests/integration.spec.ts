/**
 * Real-composition integration: the local filesystem backend (`dsh-fs-local`)
 * + the real tool registry (`dsh-tools`) + the SoMark tool plugin, exercised
 * through `ctx.tools.execute()` with only the external SoMark HTTP service
 * replaced by a loopback server. Nothing bypasses the tool registry; the
 * multipart upload and the poll round-trip run against real fetch and real
 * FormData, and the file read runs against the real filesystem.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AddressInfo } from 'node:net'
import { Context } from '@deepseek-ai/cordis'
import { SessionDataService } from '@deepseek-ai/dsh-session-data'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolExecutor from '@deepseek-ai/dsh-tool-registry-native'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import * as ToolSomark from '../src/index.ts'
import { executeTool } from './execute-tool.ts'

let server: Server
let base: string
let uploadBody: Buffer | undefined
let uploadHeaders: IncomingHttpHeaders | undefined
let usageRequest: { headers: IncomingHttpHeaders; body: string } | undefined
let uploadCount: number
let checkCount: number
let checkStatus: 'SUCCESS' | 'FAILED' | 'PENDING'
let ctx: Context
let fiber: Awaited<ReturnType<Context['plugin']>>
let tmpDir: string

function sendJson(res: ServerResponse, body: unknown): void {
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(body))
}

beforeEach(async () => {
  uploadBody = undefined
  uploadHeaders = undefined
  usageRequest = undefined
  uploadCount = 0
  checkCount = 0
  checkStatus = 'SUCCESS'
  server = createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', chunk => chunks.push(chunk as Buffer))
    req.on('end', () => {
      const body = Buffer.concat(chunks)
      if (req.url === '/parse/async') {
        uploadCount += 1
        uploadBody = body
        uploadHeaders = req.headers
        sendJson(res, { data: { task_id: 't-1' } })
      } else if (req.url === '/parse/async_check') {
        checkCount += 1
        if (checkStatus === 'SUCCESS') {
          sendJson(res, {
            data: {
              status: 'SUCCESS',
              result: {
                outputs: {
                  markdown: 'parsed markdown',
                  json: { metadata: { page_count: 2, token_count: 7 } },
                },
              },
            },
          })
        } else {
          sendJson(res, { data: { status: checkStatus, reason: 'boom' } })
        }
      } else if (req.url === '/usage') {
        usageRequest = { headers: req.headers, body: body.toString('utf8') }
        sendJson(res, { code: 0, data: { remaining_paid_pages: 5, remaining_free_pages_today: 1, remaining_free_pages_this_month: 2 } })
      } else {
        res.writeHead(404)
        res.end()
      }
    })
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  tmpDir = mkdtempSync(join(tmpdir(), 'dsh-somark-'))
  writeFileSync(join(tmpDir, 'sample.pdf'), 'hello from somark')

  ctx = new Context()
  await ctx.plugin(SessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolExecutor)
  await ctx.plugin(LocalFileSystem)
  fiber = await ctx.plugin(ToolSomark, { apiKey: 'k', baseURL: base, pollIntervalMs: 1 })
})

afterEach(async () => {
  await fiber.dispose()
  rmSync(tmpDir, { recursive: true, force: true })
  await new Promise<void>(resolve => server.close(() => { resolve() }))
})

describe('somark_parse integration over the real stack', () => {
  it('uploads the document, polls to completion, and renders the parse result', async () => {
    const out = await executeTool(ctx, 'somark_parse', { path: join(tmpDir, 'sample.pdf') })
    expect(out.isError).toBe(false)
    const text = out.content.map(b => b.type === 'text' ? b.text : '').join('')
    expect(text).toContain('Parsed 2 page(s), 7 token(s).')
    expect(text).toContain('parsed markdown')

    // The real multipart upload reached the server with the file and the key.
    expect(uploadCount).toBe(1)
    expect(checkCount).toBe(1)
    expect(uploadBody!.includes(Buffer.from('name="api_key"'))).toBe(true)
    expect(uploadBody!.includes(Buffer.from('name="file"'))).toBe(true)
    expect(uploadBody!.includes(Buffer.from('hello from somark'))).toBe(true)
    expect(uploadBody!.includes(Buffer.from('sample.pdf'))).toBe(true)
    expect(uploadHeaders!['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('surfaces a SoMark task failure through the real stack', async () => {
    checkStatus = 'FAILED'
    const out = await executeTool(ctx, 'somark_parse', { path: join(tmpDir, 'sample.pdf') })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('TASK_FAILED')
  })

  it('surfaces a missing file through the real filesystem backend', async () => {
    const out = await executeTool(ctx, 'somark_parse', { path: join(tmpDir, 'missing.pdf') })
    expect(out.isError).toBe(true)
    expect(out.error?.info?.code).toBe('DOCUMENT_NOT_FOUND')
  })

  it('queries the usage of a deployment over real fetch', async () => {
    const out = await executeTool(ctx, 'somark_usage', { startDate: '2026-01-01' })
    expect(out.isError).toBe(false)
    expect(out.content.map(b => b.type === 'text' ? b.text : '').join('')).toContain('Paid pages remaining: 5')
    expect(usageRequest!.headers['content-type']).toBe('application/x-www-form-urlencoded')
    expect(new URLSearchParams(usageRequest!.body).get('start_date')).toBe('2026-01-01')
    expect(new URLSearchParams(usageRequest!.body).get('api_key')).toBe('k')
  })
})
