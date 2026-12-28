import { describe, expect, it, vi } from 'vitest'
import {
  SOMARK_DSH_CLIENT_ID,
  accessForAddress,
  clientIdOf,
  deviceIdOf,
  deviceLabelOf,
  ProjectLoginError,
  projectSessionRecord,
  readProjectSession,
  saveProjectSession,
  sessionAccessToken,
  sessionKey,
  signOutProject,
  startProjectAuthorization,
  waitForProjectApproval,
  type GrantStore,
  type ProjectSession,
} from '../src/project-login.ts'
import type { CredentialKey, CredentialRecord } from '@deepseek-ai/dsh-credentials'

function memoryStore(seed: Record<string, CredentialRecord> = {}): GrantStore & { records: Map<string, CredentialRecord> } {
  const records = new Map(Object.entries(seed))
  return {
    records,
    async readRecord(key) { return records.get(String(key)) },
    async modifyRecord(key, mutate) {
      const id = String(key)
      const next = await mutate(records.get(id))
      if (next !== undefined) records.set(id, next)
      return records.get(id)
    },
    async deleteRecord(key) { records.delete(String(key)) },
  }
}

function approved(extra: Record<string, unknown> = {}) {
  return {
    status: 200,
    payload: {
      code: 0,
      data: {
        status: 'approved',
        access_token: 'access-1',
        refresh_token: 'refresh-1',
        expires_in: 900,
        session_expires_at: '2026-12-31T00:00:00Z',
        session_id: 7,
        account_label: 'user@example.com',
        project: { id: 'prj_1', name: '合同解析' },
        base_url: 'https://somark.cn/api/v1',
        ...extra,
      },
    },
  }
}

const session = (accessExpiresAt: number): ProjectSession => ({
  clientId: SOMARK_DSH_CLIENT_ID,
  site: 'cn',
  authOrigin: 'https://somark.cn',
  sessionId: 7,
  accountLabel: 'user@example.com',
  projectId: 'prj_1',
  projectName: '合同解析',
  baseUrl: 'https://somark.cn/api/v1',
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  accessExpiresAt,
  sessionExpiresAt: Date.now() / 1000 + 86400,
  deviceId: 'device-device-device',
  configuredAt: 0,
})

describe('project sign-in', () => {
  it('asks for a project with the DSH client id and opens no redirect fields', async () => {
    const bodies: Record<string, string>[] = []
    const post = vi.fn(async (_url: string, body: Record<string, string>) => {
      bodies.push(body)
      if (bodies.length === 1) {
        return {
          status: 200,
          payload: {
            code: 0,
            data: {
              request_id: 'req',
              verification_uri: 'https://somark.cn/authorize?request_id=req',
              verification_code: 'ABCD-EFGH',
              device_code: 'device-secret',
              expires_in: 600,
              interval: 5,
            },
          },
        }
      }
      return approved()
    })
    const pending = await startProjectAuthorization({
      site: 'cn', origin: 'https://somark.cn', deviceId: 'device-device-device', post,
    })
    expect(bodies[0]).toEqual({
      client_id: SOMARK_DSH_CLIENT_ID,
      authorization_mode: 'project',
      device_label: 'DSH',
      device_id: 'device-device-device',
    })
    expect(bodies[0]).not.toHaveProperty('redirect_uri')
    expect(bodies[0]).not.toHaveProperty('client_secret')
    const saved = await waitForProjectApproval(pending, { post, sleep: async () => {} })
    expect(saved.projectName).toBe('合同解析')
    expect(saved.accessToken).toBe('access-1')
    expect(post.mock.calls[1]?.[1]).toEqual({ client_id: SOMARK_DSH_CLIENT_ID, device_code: 'device-secret' })
  })

  it('drops device_id and retries when an older server rejects the extra field', async () => {
    const bodies: Record<string, string>[] = []
    const post = vi.fn(async (_url: string, body: Record<string, string>) => {
      bodies.push(body)
      if ('device_id' in body) return { status: 400, payload: { code: 400, message: 'bad' } }
      return {
        status: 200,
        payload: {
          code: 0,
          data: {
            request_id: 'req',
            verification_uri: 'https://somark.cn/authorize?request_id=req',
            verification_code: 'ABCD-EFGH',
            device_code: 'device-secret',
            expires_in: 600,
            interval: 5,
          },
        },
      }
    })
    await startProjectAuthorization({ site: 'cn', origin: 'https://somark.cn', deviceId: 'device-device-device', post })
    expect(Object.keys(bodies[1] ?? {}).sort()).toEqual(['authorization_mode', 'client_id', 'device_label'])
  })

  it('refuses an approval page on another host', async () => {
    const post = vi.fn(async () => ({
      status: 200,
      payload: {
        code: 0,
        data: {
          request_id: 'req',
          verification_uri: 'https://evil.example/authorize?request_id=req',
          verification_code: 'ABCD-EFGH',
          device_code: 'device-secret',
          expires_in: 600,
          interval: 5,
        },
      },
    }))
    await expect(startProjectAuthorization({
      site: 'cn', origin: 'https://somark.cn', deviceId: 'device-device-device', post,
    })).rejects.toThrow(/not on the site/)
  })

  it('uses a saved access token and renews it when it is about to expire', async () => {
    const fresh = session(Date.now() / 1000 + 600)
    const store = memoryStore({
      [String(sessionKey('cn'))]: {
        kind: 'grant',
        payload: {
          client_id: fresh.clientId,
          site: fresh.site,
          auth_origin: fresh.authOrigin,
          session_id: fresh.sessionId,
          account_label: fresh.accountLabel,
          project_id: fresh.projectId,
          project_name: fresh.projectName,
          base_url: fresh.baseUrl,
          access_token: fresh.accessToken,
          refresh_token: fresh.refreshToken,
          access_expires_at: fresh.accessExpiresAt,
          session_expires_at: fresh.sessionExpiresAt,
          device_id: fresh.deviceId,
        },
      },
    })
    const post = vi.fn(async () => approved({ access_token: 'access-2', refresh_token: 'refresh-2' }))
    await expect(accessForAddress(store, 'cn', 'https://somark.cn/api/v1', { post })).resolves.toBe('access-1')
    expect(post).not.toHaveBeenCalled()

    const expiring = session(Date.now() / 1000 + 10)
    store.records.set(String(sessionKey('cn') as CredentialKey), {
      kind: 'grant',
      payload: { ...store.records.get(String(sessionKey('cn')))!.payload as object, access_expires_at: expiring.accessExpiresAt },
    })
    await expect(accessForAddress(store, 'cn', 'https://somark.cn/api/v1', { post })).resolves.toBe('access-2')
    expect(post.mock.calls[0]?.[1]).toEqual({ client_id: SOMARK_DSH_CLIENT_ID, refresh_token: 'refresh-1' })
    expect(post.mock.calls[0]?.[1]).not.toHaveProperty('client_secret')
  })
})

function storeWith(saved: ProjectSession) {
  return memoryStore({ [String(sessionKey(saved.site))]: projectSessionRecord(saved) })
}

describe('sign-in lifecycle', () => {
  it('sends the given client id and device label', async () => {
    const post = vi.fn(async () => ({ status: 500, payload: undefined }))
    await startProjectAuthorization({
      site: 'cn', origin: 'https://somark.cn', deviceId: 'device-device-device', clientId: 'somark-dsh-test', deviceLabel: ' my\u0007laptop ', post,
    }).catch(() => undefined)
    expect(post.mock.calls[0]?.[1]).toMatchObject({ client_id: 'somark-dsh-test', device_label: 'mylaptop' })
  })

  it('takes the client id and device label from the environment, else the defaults', () => {
    expect(clientIdOf(' somark-dsh-sit ')).toBe('somark-dsh-sit')
    expect(clientIdOf(undefined)).toBe(SOMARK_DSH_CLIENT_ID)
    expect(deviceLabelOf('x'.repeat(80))).toHaveLength(64)
    expect(deviceLabelOf(undefined).length).toBeGreaterThan(0)
  })

  it('keeps the device id inside the session records, never in a record of its own', async () => {
    const store = storeWith(session(Date.now() / 1000 + 600))
    await expect(deviceIdOf(store)).resolves.toBe('device-device-device')
    const fresh = await deviceIdOf(memoryStore())
    expect(fresh).toMatch(/^[0-9a-f]{32}$/)
  })

  it('reads back when a sign-in was configured', async () => {
    const saved = { ...session(Date.now() / 1000 + 600), configuredAt: 1_700_000_000 }
    await expect(readProjectSession(storeWith(saved), 'cn')).resolves.toMatchObject({ configuredAt: 1_700_000_000 })
  })

  it.each([
    ['session_revoked', 401],
    ['refresh_token_reused', 400],
    ['session_expired', 400],
    ['project_unavailable', 403],
  ])('forgets a sign-in the server ended (%s)', async (reason, status) => {
    const store = storeWith(session(Date.now() / 1000 + 10))
    const post = vi.fn(async () => ({ status, payload: { code: status, data: { reason } } }))
    const error = await sessionAccessToken(store, session(Date.now() / 1000 + 10), { post }).catch(e => e)
    expect(error).toBeInstanceOf(ProjectLoginError)
    expect(error.terminal).toBe(true)
    expect(error.message).toMatch(/Sign in again/)
    expect(store.records.size).toBe(0)
  })

  it('keeps the sign-in when the sign-in service cannot be reached', async () => {
    const store = storeWith(session(Date.now() / 1000 + 10))
    const post = vi.fn(async () => ({ status: 503, payload: undefined }))
    const error = await sessionAccessToken(store, session(Date.now() / 1000 + 10), { post }).catch(e => e)
    expect(error.terminal).toBe(false)
    expect(store.records.size).toBe(1)
  })

  it('keeps the sign-in of a disabled application, and says so', async () => {
    const store = storeWith(session(Date.now() / 1000 + 10))
    const post = vi.fn(async () => ({ status: 403, payload: { code: 403, data: { reason: 'client_disabled' } } }))
    const error = await sessionAccessToken(store, session(Date.now() / 1000 + 10), { post }).catch(e => e)
    expect(error.message).toMatch(/disabled/)
    expect(store.records.size).toBe(1)
  })

  it('renews a token the API refused even before it expires, once', async () => {
    const fresh = session(Date.now() / 1000 + 600)
    const store = storeWith(fresh)
    const post = vi.fn(async () => approved({ access_token: 'access-2', refresh_token: 'refresh-2' }))
    const renewed = await sessionAccessToken(store, fresh, { post, rejected: 'access-1' })
    expect(renewed.accessToken).toBe('access-2')
    // Another request already renewed it: the stored token is used, nothing is sent.
    const again = await sessionAccessToken(store, fresh, { post, rejected: 'access-1' })
    expect(again.accessToken).toBe('access-2')
    expect(post).toHaveBeenCalledTimes(1)
  })

  it('revokes the sign-in a new one replaces, but not the same session renewed in place', async () => {
    const old = session(Date.now() / 1000 + 600)
    const post = vi.fn(async () => ({ status: 200, payload: { code: 0 } }))
    const replaced = storeWith(old)
    await expect(saveProjectSession(replaced, { ...old, sessionId: 8, refreshToken: 'refresh-9' }, { post }))
      .resolves.toEqual({ previousRevoked: true })
    expect(post).toHaveBeenCalledWith('https://somark.cn/api/v2/integration_auth/revoke', {
      client_id: SOMARK_DSH_CLIENT_ID, refresh_token: 'refresh-1',
    })
    post.mockClear()
    await saveProjectSession(storeWith(old), { ...old, refreshToken: 'refresh-9' }, { post })
    expect(post).not.toHaveBeenCalled()
  })

  it('commits through the given surface', async () => {
    const store = memoryStore()
    const commit = vi.fn(async () => {})
    await saveProjectSession(store, session(Date.now() / 1000 + 600), { commit })
    expect(commit).toHaveBeenCalledWith(expect.objectContaining({ kind: 'grant' }))
    expect(store.records.size).toBe(0)
  })

  it('signs out: revokes on the server, then removes the record even when the server is unreachable', async () => {
    const store = storeWith(session(Date.now() / 1000 + 600))
    const post = vi.fn(async () => ({ status: 0, payload: undefined }))
    await expect(signOutProject(store, 'cn', post)).resolves.toEqual({ hadSession: true, revoked: false })
    expect(store.records.size).toBe(0)
    await expect(signOutProject(store, 'cn', post)).resolves.toEqual({ hadSession: false, revoked: false })
    expect(post).toHaveBeenCalledTimes(1)
  })
})
