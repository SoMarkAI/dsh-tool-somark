/**
 * Project sign-in for the DSH plugin.
 *
 * The SoMark server identifies this plugin as `somark-dsh` (client type `plugin`,
 * display name 「SoMark 文档解析（DSH）」). Sign-in is the same device flow the CLI,
 * MCP, skills, and JS connectors use: POST /requests, open the returned page,
 * poll /token, then keep the access token and refresh token in a DSH credential
 * grant. `redirect_uri` and `client_secret` are not part of this flow.
 */

import { hostname } from 'node:os'
import { credentialKey, type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials'

/** Registered with the SoMark authorization service. One id for this plugin. */
export const SOMARK_DSH_CLIENT_ID = 'somark-dsh'
/** Workbench label, same shape as the other SoMark connectors. */
export const SOMARK_DSH_DISPLAY_NAME = 'SoMark 文档解析（DSH）'
/** Credential-record scope: this plugin's Cordis name. */
export const SESSION_SCOPE = 'tool-somark'
/** How every message about an ended sign-in tells the user to start a new one. */
export const SIGN_IN_AGAIN = 'Sign in again on the SoMark plugin page or in DSH’s sign-in list.'

const REFRESH_MARGIN_SECONDS = 60
const DEFAULT_EXPIRES_IN = 600
const DEFAULT_INTERVAL = 5
const DEFAULT_TOKEN_TTL = 900
const DEVICE_LABEL_MAX = 64
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** The two SoMark sites, by region: cn is somark.cn (mainland China), global is somark.ai (outside mainland China). */
export type ProjectSite = 'cn' | 'global'
export const PROJECT_SITES = ['cn', 'global'] as const satisfies readonly ProjectSite[]

/**
 * How a site is written in the credential store. Earlier versions wrote `ai` for the global site. Keeping
 * that lets their sign-ins go on working.
 */
function storedSite(site: ProjectSite): string {
  return site === 'global' ? 'ai' : site
}

/** The site a stored or configured value names, `ai` included; undefined for anything else. */
export function projectSiteOf(value: unknown): ProjectSite | undefined {
  if (value === 'global' || value === 'ai') return 'global'
  return value === 'cn' ? 'cn' : undefined
}

/** What one approved project sign-in stores. Tokens stay inside the grant. */
export interface ProjectSession {
  clientId: string
  site: ProjectSite
  authOrigin: string
  sessionId: number
  accountLabel: string
  projectId: string
  projectName: string
  baseUrl: string
  accessToken: string
  refreshToken: string
  /** Epoch seconds. */
  accessExpiresAt: number
  sessionExpiresAt: number
  deviceId: string
  /** Epoch seconds of the sign-in; 0 when unknown. Compared with the time an API key was configured. */
  configuredAt: number
}

/** The slice of `ctx.credentials` this plugin uses. */
export interface GrantStore {
  readRecord(key: CredentialKey): Promise<CredentialRecord | undefined>
  modifyRecord(
    key: CredentialKey,
    mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>,
  ): Promise<CredentialRecord | undefined>
  deleteRecord(key: CredentialKey): Promise<void>
}

export function sessionKey(site: ProjectSite): CredentialKey {
  return credentialKey(SESSION_SCOPE, storedSite(site))
}

/**
 * Why a sign-in did not complete or ended, for the plugin page to explain in the user's language:
 * `refused` the service turned the request down (an application it does not know, say), `unreachable`
 * it could not be reached, `denied` the user refused in the browser, `expired` the approval page timed
 * out, `cancelled` the attempt was withdrawn here, `unsupported` the site has no project sign-in,
 * `config` the sign-in address is set wrong, `ended` the server ended a saved sign-in.
 */
export type SignInFailure = 'refused' | 'unreachable' | 'denied' | 'expired' | 'cancelled' | 'unsupported' | 'config' | 'ended' | 'other'

/**
 * `terminal`: the session cannot be used until the user signs in again (or, for a disabled
 * application, until the server enables it). Not terminal: the sign-in service could not be reached,
 * and the session is kept.
 */
export class ProjectLoginError extends Error {
  /**
   * @param reason - why, for the plugin page.
   * @param detail - the sign-in service's own explanation of a refusal, e.g. `HTTP 400: 客户端不可用`.
   */
  constructor(message: string, readonly terminal = true, readonly reason: SignInFailure = 'other', readonly detail?: string) {
    super(message)
    this.name = 'ProjectLoginError'
  }
}

interface JsonReply {
  status: number
  payload: Record<string, unknown> | undefined
  retryAfter?: number
}

export type PostJson = (url: string, body: Record<string, string>, signal?: AbortSignal) => Promise<JsonReply>

function recordOf(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function positiveInt(value: unknown, fallback: number): number | undefined {
  if (value === undefined || value === null || value === 0) return fallback
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined
}

/** The service's own explanation of a refusal, shortened. */
function messageOf(payload: Record<string, unknown> | undefined): string {
  return text(payload?.message).trim().slice(0, 200)
}

function reasonOf(payload: Record<string, unknown> | undefined): string {
  const reason = recordOf(payload?.data)?.reason
  return typeof reason === 'string' ? reason : ''
}

function dataOf(payload: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (payload?.code !== undefined && payload.code !== 0 && payload.code !== null) return undefined
  return recordOf(payload?.data)
}

function nowSeconds(): number {
  return Date.now() / 1000
}

/**
 * The client id this plugin signs in with. `$SOMARK_CLIENT_ID` replaces it, as in the other
 * connectors, for a deployment that registered the plugin under another id.
 */
export function clientIdOf(override: string | undefined): string {
  return override?.trim() || SOMARK_DSH_CLIENT_ID
}

/** The backend refuses control characters and labels over 64 characters. */
function cleanDeviceLabel(value: string | undefined): string | undefined {
  if (!value) return undefined
  const printable = value.trim().replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
  return Array.from(printable).slice(0, DEVICE_LABEL_MAX).join('').trim() || undefined
}

/**
 * The name of this machine in the user's authorization list: `$SOMARK_DEVICE_LABEL`, else the
 * machine's name, as the other connectors do. The workbench already names the plugin.
 */
export function deviceLabelOf(override: string | undefined): string {
  let machine: string | undefined
  try {
    machine = hostname()
  } catch {
    machine = undefined
  }
  return cleanDeviceLabel(override) ?? cleanDeviceLabel(machine) ?? 'DSH'
}

/** https, or http on a loopback host. Returns the origin with no path. */
export function checkedAuthOrigin(value: string): string {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new ProjectLoginError(`SOMARK_AUTH_ORIGIN is not a valid address: ${value}`, true, 'config')
  }
  const host = url.hostname.toLowerCase()
  const loopback = url.protocol === 'http:' && LOOPBACK.has(host)
  if (url.username || url.password || (url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) {
    throw new ProjectLoginError('SOMARK_AUTH_ORIGIN must be an origin without a path.', true, 'config')
  }
  if (url.protocol !== 'https:' && !loopback) {
    throw new ProjectLoginError('SOMARK_AUTH_ORIGIN must use https:// (http:// only on 127.0.0.1 or localhost).', true, 'config')
  }
  return url.origin
}

export function siteOrigin(site: ProjectSite, override?: string): string {
  if (override?.trim()) return checkedAuthOrigin(override)
  return site === 'global' ? 'https://somark.ai' : 'https://somark.cn'
}

function trustedPage(uri: string, origin: string): boolean {
  let target: URL
  let source: URL
  try {
    target = new URL(uri)
    source = new URL(origin)
  } catch {
    return false
  }
  if (target.hostname.toLowerCase() !== source.hostname.toLowerCase()) return false
  if (target.protocol === 'https:') return true
  return target.protocol === 'http:' && source.protocol === 'http:' && LOOPBACK.has(target.hostname.toLowerCase())
}

/** The same API base, trailing slashes aside. */
export function sameApi(left: string, right: string): boolean {
  return left.replace(/\/+$/, '') === right.replace(/\/+$/, '')
}

export function newDeviceId(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

/** POST JSON and classify transport failures as status 0. Never logs the body. */
export async function postAuthJson(url: string, body: Record<string, string>, signal?: AbortSignal): Promise<JsonReply> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
      redirect: 'manual',
      ...signal !== undefined ? { signal } : {},
    })
    const retry = Number(response.headers.get('retry-after'))
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      payload = undefined
    }
    return {
      status: response.status,
      payload: recordOf(payload),
      ...Number.isInteger(retry) && retry > 0 ? { retryAfter: retry } : {},
    }
  } catch (error) {
    if (signal?.aborted) throw error
    return { status: 0, payload: undefined }
  }
}

/** A started sign-in, waiting for the user to approve it in the browser. */
export interface PendingLogin {
  origin: string
  site: ProjectSite
  clientId: string
  deviceId: string
  interval: number
  /** Epoch milliseconds. */
  expiresAt: number
  tokenBody(): Record<string, string>
  verificationUri: string
  verificationCode: string
}

/** Ask the server for a project-approval page. Retries once without device_id for an older server. */
export async function startProjectAuthorization(input: {
  site: ProjectSite
  origin: string
  deviceId: string
  /** Defaults to {@link SOMARK_DSH_CLIENT_ID}. */
  clientId?: string
  /** Defaults to `DSH`. */
  deviceLabel?: string
  post?: PostJson
  signal?: AbortSignal
}): Promise<PendingLogin> {
  const post = input.post ?? postAuthJson
  const clientId = input.clientId ?? SOMARK_DSH_CLIENT_ID
  const body: Record<string, string> = {
    client_id: clientId,
    authorization_mode: 'project',
    device_label: cleanDeviceLabel(input.deviceLabel) ?? 'DSH',
    device_id: input.deviceId,
  }
  const url = `${input.origin}/api/v2/integration_auth/requests`
  let reply = await post(url, body, input.signal)
  if (reply.status === 400) {
    const { device_id: _dropped, ...withoutDevice } = body
    reply = await post(url, withoutDevice, input.signal)
  }
  if (reply.status === 0) throw new ProjectLoginError(`Could not reach the SoMark sign-in service at ${input.origin}`, false, 'unreachable')
  const created = reply.status === 200 ? dataOf(reply.payload) : undefined
  if (!created) {
    // The service says why in its own words, e.g. 客户端不可用 when it does not know this client_id.
    const said = messageOf(reply.payload)
    if (reply.status !== 200 || said) {
      const detail = [reply.status !== 200 ? `HTTP ${reply.status}` : '', said].filter(Boolean).join(': ')
      throw new ProjectLoginError(`The SoMark sign-in service refused the request (${detail}).`, true, 'refused', detail)
    }
    throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
  }
  const verificationUri = text(created.verification_uri)
  const verificationCode = text(created.verification_code)
  const deviceCode = text(created.device_code)
  const expiresIn = positiveInt(created.expires_in, DEFAULT_EXPIRES_IN)
  const interval = positiveInt(created.interval, DEFAULT_INTERVAL)
  if (!created.request_id || !verificationUri || !verificationCode || !deviceCode || !expiresIn || !interval) {
    throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
  }
  if (!trustedPage(verificationUri, input.origin)) {
    throw new ProjectLoginError('The SoMark sign-in page is not on the site this login started from.')
  }
  return {
    origin: input.origin,
    site: input.site,
    clientId,
    deviceId: input.deviceId,
    interval,
    expiresAt: Date.now() + expiresIn * 1000,
    verificationUri,
    verificationCode,
    tokenBody: () => ({ client_id: clientId, device_code: deviceCode }),
  }
}

function sessionFromApproval(pending: PendingLogin, data: Record<string, unknown>, now = nowSeconds()): ProjectSession {
  const accessToken = text(data.access_token)
  const refreshToken = text(data.refresh_token)
  const baseUrl = text(data.base_url).replace(/\/+$/, '')
  if (data.api_key && !accessToken) {
    throw new ProjectLoginError('Project sign-in is not available on this SoMark site yet. Use an API key instead.', true, 'unsupported')
  }
  const loopback = LOOPBACK.has(new URL(pending.origin).hostname.toLowerCase())
  const approved = 'status' in data ? data.status === 'approved' : loopback
  const sessionId = positiveInt(data.session_id, 0)
  const expiresIn = positiveInt(data.expires_in, DEFAULT_TOKEN_TTL)
  if (!approved || !accessToken || !refreshToken || !baseUrl || !sessionId || !expiresIn) {
    throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
  }
  let base: URL
  try {
    base = new URL(baseUrl)
  } catch {
    throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
  }
  const origin = new URL(pending.origin)
  const official = base.protocol === 'https:' && ['somark.cn', 'www.somark.cn', 'somark.ai', 'www.somark.ai', 'somark.tech', 'www.somark.tech'].includes(base.hostname)
  const sameHost = base.origin === origin.origin
  const loopbackApi = loopback && LOOPBACK.has(base.hostname.toLowerCase())
  if (!official && !sameHost && !loopbackApi) {
    throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
  }
  const project = recordOf(data.project) ?? { id: data.project_id, name: data.project_name }
  const sessionExpiry = Date.parse(text(data.session_expires_at).endsWith('Z') || /[+-]\d{2}:?\d{2}$/.test(text(data.session_expires_at))
    ? text(data.session_expires_at)
    : `${text(data.session_expires_at)}Z`)
  return {
    clientId: pending.clientId,
    site: pending.site,
    authOrigin: pending.origin,
    sessionId,
    accountLabel: text(data.account_label),
    projectId: project.id === undefined || project.id === null ? '' : String(project.id),
    projectName: text(project.name),
    baseUrl,
    accessToken,
    refreshToken,
    accessExpiresAt: now + expiresIn,
    sessionExpiresAt: Number.isFinite(sessionExpiry) ? sessionExpiry / 1000 : now + 30 * 24 * 3600,
    deviceId: pending.deviceId,
    configuredAt: now,
  }
}

/** Poll until the user approves, cancels, or the request expires. */
export async function waitForProjectApproval(pending: PendingLogin, input: {
  post?: PostJson
  sleep?: (seconds: number, signal?: AbortSignal) => Promise<void>
  signal?: AbortSignal
} = {}): Promise<ProjectSession> {
  const post = input.post ?? postAuthJson
  const pause = input.sleep ?? ((seconds, signal) => new Promise<void>((resolve) => {
    let timer: ReturnType<typeof setTimeout>
    const done = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    timer = setTimeout(done, seconds * 1000)
    signal?.addEventListener('abort', done, { once: true })
    if (signal?.aborted) done()
  }))
  while (Date.now() < pending.expiresAt) {
    if (input.signal?.aborted) break
    const reply = await post(`${pending.origin}/api/v2/integration_auth/token`, pending.tokenBody(), input.signal)
    if (input.signal?.aborted) break
    if (reply.status === 429) {
      await pause(Math.max(1, reply.retryAfter || pending.interval), input.signal)
      continue
    }
    const reason = reasonOf(reply.payload)
    if (reply.status === 403 || reason === 'access_denied') throw new ProjectLoginError(`Sign-in was cancelled. ${SIGN_IN_AGAIN}`, true, 'denied')
    if (reply.status === 410 || reason === 'expired_token') throw new ProjectLoginError(`Sign-in expired. ${SIGN_IN_AGAIN}`, true, 'expired')
    if (reply.status === 409 || reply.status === 404) throw new ProjectLoginError(`Sign-in is no longer valid. ${SIGN_IN_AGAIN}`, true, 'expired')
    if (reply.status === 0 || reply.status >= 500) {
      await pause(pending.interval, input.signal)
      continue
    }
    if (reply.status !== 200) throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
    const data = dataOf(reply.payload)
    if (!data) throw new ProjectLoginError('The SoMark sign-in service returned an unexpected answer.')
    if (data.status === 'pending') {
      await pause(pending.interval, input.signal)
      continue
    }
    return sessionFromApproval(pending, data)
  }
  throw input.signal?.aborted
    ? new ProjectLoginError(`Sign-in was cancelled. ${SIGN_IN_AGAIN}`, true, 'cancelled')
    : new ProjectLoginError(`Sign-in expired. ${SIGN_IN_AGAIN}`, true, 'expired')
}

function parseSession(record: CredentialRecord | undefined): ProjectSession | undefined {
  if (record?.kind !== 'grant') return undefined
  const payload = recordOf(record.payload)
  if (!payload) return undefined
  const site = projectSiteOf(payload.site)
  if (!site) return undefined
  const accessToken = text(payload.access_token)
  const refreshToken = text(payload.refresh_token)
  const baseUrl = text(payload.base_url)
  const authOrigin = text(payload.auth_origin)
  const deviceId = text(payload.device_id)
  const sessionId = positiveInt(payload.session_id, 0)
  const accessExpiresAt = Number(payload.access_expires_at)
  const sessionExpiresAt = Number(payload.session_expires_at)
  const configuredAt = Number(payload.configured_at)
  if (!accessToken || !refreshToken || !baseUrl || !authOrigin || !deviceId || !sessionId) return undefined
  if (!Number.isFinite(accessExpiresAt) || !Number.isFinite(sessionExpiresAt)) return undefined
  return {
    clientId: text(payload.client_id) || SOMARK_DSH_CLIENT_ID,
    site,
    authOrigin,
    sessionId,
    accountLabel: text(payload.account_label),
    projectId: text(payload.project_id),
    projectName: text(payload.project_name),
    baseUrl,
    accessToken,
    refreshToken,
    accessExpiresAt,
    sessionExpiresAt,
    deviceId,
    configuredAt: Number.isFinite(configuredAt) && configuredAt > 0 ? configuredAt : 0,
  }
}

/** The credential-store record for one project session. */
export function projectSessionRecord(session: ProjectSession): CredentialRecord {
  return grantOf(session)
}

function grantOf(session: ProjectSession): CredentialRecord {
  return {
    kind: 'grant',
    payload: {
      client_id: session.clientId,
      site: storedSite(session.site),
      auth_origin: session.authOrigin,
      session_id: session.sessionId,
      account_label: session.accountLabel,
      project_id: session.projectId,
      project_name: session.projectName,
      base_url: session.baseUrl,
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
      access_expires_at: session.accessExpiresAt,
      session_expires_at: session.sessionExpiresAt,
      device_id: session.deviceId,
      configured_at: session.configuredAt,
    },
  }
}

/**
 * The device id of this machine for a new sign-in: the one a saved session of either site carries, so
 * that signing in again replaces that authorization instead of adding one; else a new id. It lives in
 * the session records only: DSH lists every credential record as an authorization the user holds.
 */
export async function deviceIdOf(store: GrantStore): Promise<string> {
  for (const site of PROJECT_SITES) {
    const id = parseSession(await store.readRecord(sessionKey(site)))?.deviceId
    if (id !== undefined && /^[A-Za-z0-9_-]{16,64}$/.test(id)) return id
  }
  return newDeviceId()
}

/** The saved session of a site while it is within its 30 days, else undefined. */
export async function readProjectSession(store: GrantStore, site: ProjectSite): Promise<ProjectSession | undefined> {
  const session = parseSession(await store.readRecord(sessionKey(site)))
  return session && session.sessionExpiresAt > nowSeconds() ? session : undefined
}

/**
 * Save an approved session, then revoke the one it replaces on the server. The same session id
 * means the server replaced that authorization in place (same device), and its old token is
 * already void: revoking it would end the new one.
 * @param input.commit - writes the record instead of the store, for DSH's sign-in list.
 * @returns whether the server confirmed the revocation of a replaced session (true when none).
 */
export async function saveProjectSession(store: GrantStore, session: ProjectSession, input: {
  post?: PostJson
  commit?: (record: CredentialRecord) => Promise<void>
} = {}): Promise<{ previousRevoked: boolean }> {
  const previous = parseSession(await store.readRecord(sessionKey(session.site)))
  if (input.commit) await input.commit(grantOf(session))
  else await store.modifyRecord(sessionKey(session.site), async () => grantOf(session))
  const replaced = previous !== undefined
    && previous.refreshToken !== session.refreshToken
    && previous.sessionId !== session.sessionId
  return { previousRevoked: replaced ? await revokeProjectSession(previous, input.post) : true }
}

/** Ask the server to end a session. True when it confirmed. Never throws for a server answer. */
export async function revokeProjectSession(session: ProjectSession, post: PostJson = postAuthJson): Promise<boolean> {
  try {
    const reply = await post(`${session.authOrigin}/api/v2/integration_auth/revoke`, {
      client_id: session.clientId,
      refresh_token: session.refreshToken,
    })
    const code = reply.payload?.code
    return reply.status === 200 && (code === 0 || code === undefined || code === null)
  } catch {
    return false
  }
}

/**
 * Revoke the site's session on the server and remove it from this machine. The record is removed
 * even when the server cannot be reached: the user can still revoke it in the workbench.
 */
export async function signOutProject(store: GrantStore, site: ProjectSite, post?: PostJson): Promise<{ hadSession: boolean; revoked: boolean }> {
  const record = await store.readRecord(sessionKey(site))
  if (record === undefined) return { hadSession: false, revoked: false }
  const session = parseSession(record)
  const revoked = session ? await revokeProjectSession(session, post) : false
  await store.deleteRecord(sessionKey(site))
  return { hadSession: true, revoked }
}

/** Reasons after which the server never renews this session again. */
const ENDED_REASONS: Readonly<Record<string, string>> = {
  refresh_token_reused: 'The SoMark sign-in was revoked by the server (its refresh token was used twice).',
  session_revoked: 'The SoMark sign-in was revoked (in the workbench, or by a password change).',
  session_expired: 'The SoMark sign-in has reached its 30-day limit.',
  project_unavailable: 'The project of this SoMark sign-in is no longer available (it may have been deleted). Choose another project when you sign in.',
}

/**
 * Renew the session's access token. Without `rejected`, only when it has less than a minute left;
 * with it, when the stored token is still the one the API refused (another request may have
 * renewed it already). Login, renewal and sign-out write one record through the store's
 * serialized read-modify-write, so two renewals never rotate one refresh token twice.
 */
async function refreshSession(store: GrantStore, session: ProjectSession, post: PostJson, signal?: AbortSignal, rejected?: string): Promise<ProjectSession> {
  const key = sessionKey(session.site)
  let failure: ProjectLoginError | undefined
  let forget = false
  const renewed = await store.modifyRecord(key, async (current) => {
    const latest = parseSession(current)
    if (!latest) return undefined
    const fresh = rejected === undefined
      ? latest.accessExpiresAt - nowSeconds() >= REFRESH_MARGIN_SECONDS
      : latest.accessToken !== rejected
    if (fresh) return undefined
    const url = `${latest.authOrigin}/api/v2/integration_auth/refresh`
    const body = { client_id: latest.clientId, refresh_token: latest.refreshToken }
    let reply = await post(url, body, signal)
    if (reply.status === 409 && reasonOf(reply.payload) === 'refresh_conflict') reply = await post(url, body, signal)
    if (reply.status === 0 || reply.status === 429 || reply.status >= 500) {
      failure = new ProjectLoginError('Could not reach the SoMark sign-in service to renew the sign-in. Try again later.', false)
      return undefined
    }
    if (reply.status !== 200) {
      const reason = reasonOf(reply.payload)
      if (reason === 'client_disabled') {
        failure = new ProjectLoginError(`The SoMark application ${latest.clientId} is disabled and cannot renew the sign-in right now. Try again later, or use an API key.`)
        return undefined
      }
      const ended = ENDED_REASONS[reason]
      forget = reply.status === 401 || reply.status === 404 || ended !== undefined
      failure = new ProjectLoginError(`${ended ?? 'The SoMark sign-in is no longer valid.'} ${SIGN_IN_AGAIN}`, true, forget ? 'ended' : 'other')
      return undefined
    }
    const data = dataOf(reply.payload)
    const accessToken = text(data?.access_token)
    const refreshToken = text(data?.refresh_token)
    if (!accessToken || !refreshToken) {
      failure = new ProjectLoginError(`The SoMark sign-in service returned an unexpected answer. ${SIGN_IN_AGAIN}`)
      return undefined
    }
    const expiresIn = positiveInt(data?.expires_in, DEFAULT_TOKEN_TTL) ?? DEFAULT_TOKEN_TTL
    return grantOf({ ...latest, accessToken, refreshToken, accessExpiresAt: nowSeconds() + expiresIn })
  })
  if (forget) await store.deleteRecord(key)
  if (failure) throw failure
  const saved = parseSession(renewed)
  if (!saved) throw new ProjectLoginError(`The SoMark sign-in expired or was revoked. ${SIGN_IN_AGAIN}`, true, 'ended')
  return saved
}

/**
 * An access token of this session good for at least a minute, renewed first when needed.
 * @param input.rejected - the token the API just refused (401 `invalid_token`): renew it even if it looks fresh.
 * @throws {ProjectLoginError} terminal when the session ended (the reason says why), not terminal when
 *   the sign-in service could not be reached.
 */
export async function sessionAccessToken(store: GrantStore, session: ProjectSession, input: {
  post?: PostJson
  signal?: AbortSignal
  rejected?: string
} = {}): Promise<ProjectSession> {
  const post = input.post ?? postAuthJson
  if (input.rejected === undefined && session.accessExpiresAt - nowSeconds() >= REFRESH_MARGIN_SECONDS) return session
  return refreshSession(store, session, post, input.signal, input.rejected)
}

/**
 * The access token for this site when its saved session's API address is the one about to be called.
 * Renews the token when it has less than a minute left. Returns undefined when there is no usable session.
 */
export async function accessForAddress(store: GrantStore, site: ProjectSite, baseURL: string, input: {
  post?: PostJson
  signal?: AbortSignal
} = {}): Promise<string | undefined> {
  const current = await readProjectSession(store, site)
  if (!current || !sameApi(current.baseUrl, baseURL)) return undefined
  try {
    const renewed = await sessionAccessToken(store, current, input)
    return sameApi(renewed.baseUrl, baseURL) ? renewed.accessToken : undefined
  } catch (error) {
    if (error instanceof ProjectLoginError && !error.terminal) throw error
    return undefined
  }
}
