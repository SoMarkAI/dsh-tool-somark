import type { SomarkTier } from './types.ts'

/** Services offered by the SoMark setup screen and profile configuration. */
export const SERVICE_PRESETS = {
  'somark-cn': 'https://somark.cn/api/v1',
  'somark-global': 'https://somark.ai/api/v1',
  'oxr-free': 'https://free-oxr.somark.cn/api/v1',
} as const

export const SERVICES = ['somark-cn', 'somark-global', 'oxr-free', 'private'] as const
export type SomarkService = typeof SERVICES[number]

/** Hosts of the official SoMark API, as in the SoMark CLI. */
export const OFFICIAL_HOSTS: ReadonlySet<string> = new Set([
  'somark.cn', 'www.somark.cn', 'somark.ai', 'www.somark.ai', 'somark.tech', 'www.somark.tech',
])
/** The OXR Free API: no credential, at most 10 MB and 20 pages per file, eight file types. */
export const OXR_BASE_URL = SERVICE_PRESETS['oxr-free']
const OXR_HOST = 'free-oxr.somark.cn'
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** Resolve a service selection or an existing profile's explicit baseURL. */
export function serviceBaseURL(service?: SomarkService, baseURL?: string): string {
  if (service !== undefined && service !== 'private') return SERVICE_PRESETS[service]
  if (service === undefined && !baseURL?.trim()) return SERVICE_PRESETS['somark-cn']

  const url = URL.parse(baseURL?.trim() ?? '')
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Enter an absolute HTTP or HTTPS API base URL without credentials, a query, or a fragment.')
  }
  return url.href.replace(/\/+$/, '')
}

/**
 * The tier of an address. The address decides, whichever service named it, as in the SoMark CLI: an
 * official address entered as a private deployment is still the official API, and the OXR Free API's
 * address is the OXR Free API.
 * @param baseURL - an address returned by {@link serviceBaseURL}.
 * @returns the tier requests to that address belong to.
 */
export function tierOf(baseURL: string): SomarkTier {
  const host = URL.parse(baseURL)?.hostname.toLowerCase() ?? ''
  if (host === OXR_HOST) return 'oxr'
  if (OFFICIAL_HOSTS.has(host)) return 'official'
  return 'private'
}

/**
 * The workbench of an official site, where its users manage projects and API keys. The paths of the two
 * sites differ. The global site's needs its capital S: it asks a signed-out user to sign in only then.
 * @param baseURL - an address of the official tier.
 * @returns the workbench's address, or undefined when the given one is not a URL.
 */
export function workbenchURL(baseURL: string): string | undefined {
  const host = URL.parse(baseURL)?.host
  if (!host) return undefined
  return `https://${host}/${/(^|\.)somark\.ai$/.test(host) ? 'Studio' : 'workbench'}`
}

/**
 * Why an official address cannot be used, or undefined when it can: the official API takes https on the
 * default port only, so a key never travels in clear text.
 * @param baseURL - an address of the official tier.
 */
export function officialAddressProblem(baseURL: string): string | undefined {
  const url = URL.parse(baseURL)
  if (url?.protocol === 'https:' && url.port === '') return undefined
  return `SoMark official addresses must use https:// on the default port: ${baseURL}`
}

/**
 * Testing only: the address of a SoMark test deployment that takes the place of the official API, or
 * undefined. It comes from the environment DSH was launched with, and only when SOMARK_API_BASE_URL and
 * SOMARK_AUTH_ORIGIN are both set to the same origin, as in the SoMark CLI and MCP configurations of a test
 * environment. An official or OXR Free API address there changes nothing: the service chosen in DSH wins.
 * @param apiBaseURL - SOMARK_API_BASE_URL.
 * @param authOrigin - SOMARK_AUTH_ORIGIN.
 * @returns the test deployment's API base, without a trailing slash.
 */
export function testDeploymentBaseURL(apiBaseURL?: string, authOrigin?: string): string | undefined {
  const api = URL.parse(apiBaseURL?.trim() ?? '')
  const auth = URL.parse(authOrigin?.trim() ?? '')
  if (!api || !auth || api.origin !== auth.origin || api.username || api.password) return undefined
  if (tierOf(api.href) !== 'private') return undefined
  const secure = api.protocol === 'https:' || (api.protocol === 'http:' && LOOPBACK_HOSTS.has(api.hostname))
  if (!secure) {
    throw new Error(`SOMARK_API_BASE_URL must use https:// (http:// only on 127.0.0.1 or localhost): ${apiBaseURL}`)
  }
  return api.href.replace(/\/+$/, '')
}
