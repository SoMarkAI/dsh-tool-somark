import type { SomarkTier } from './types.ts';
/** Services offered by the SoMark setup screen and profile configuration. */
export declare const SERVICE_PRESETS: {
    readonly 'somark-cn': "https://somark.cn/api/v1";
    readonly 'somark-global': "https://somark.ai/api/v1";
    readonly 'oxr-free': "https://free-oxr.somark.cn/api/v1";
};
export declare const SERVICES: readonly ["somark-cn", "somark-global", "oxr-free", "private"];
export type SomarkService = typeof SERVICES[number];
/** Hosts of the official SoMark API, as in the SoMark CLI. */
export declare const OFFICIAL_HOSTS: ReadonlySet<string>;
/** The OXR Free API: no credential, at most 10 MB and 20 pages per file, eight file types. */
export declare const OXR_BASE_URL: "https://free-oxr.somark.cn/api/v1";
/** Resolve a service selection or an existing profile's explicit baseURL. */
export declare function serviceBaseURL(service?: SomarkService, baseURL?: string): string;
/**
 * The tier of an address. The address decides, whichever service named it, as in the SoMark CLI: an
 * official address entered as a private deployment is still the official API, and the OXR Free API's
 * address is the OXR Free API.
 * @param baseURL - an address returned by {@link serviceBaseURL}.
 * @returns the tier requests to that address belong to.
 */
export declare function tierOf(baseURL: string): SomarkTier;
/**
 * The workbench of an official site, where its users manage projects and API keys. The paths of the two
 * sites differ. The global site's needs its capital S: it asks a signed-out user to sign in only then.
 * @param baseURL - an address of the official tier.
 * @returns the workbench's address, or undefined when the given one is not a URL.
 */
export declare function workbenchURL(baseURL: string): string | undefined;
/**
 * Why an official address cannot be used, or undefined when it can: the official API takes https on the
 * default port only, so a key never travels in clear text.
 * @param baseURL - an address of the official tier.
 */
export declare function officialAddressProblem(baseURL: string): string | undefined;
/**
 * Testing only: the address of a SoMark test deployment that takes the place of the official API, or
 * undefined. It comes from the environment DSH was launched with, and only when SOMARK_API_BASE_URL and
 * SOMARK_AUTH_ORIGIN are both set to the same origin, as in the SoMark CLI and MCP configurations of a test
 * environment. An official or OXR Free API address there changes nothing: the service chosen in DSH wins.
 * @param apiBaseURL - SOMARK_API_BASE_URL.
 * @param authOrigin - SOMARK_AUTH_ORIGIN.
 * @returns the test deployment's API base, without a trailing slash.
 */
export declare function testDeploymentBaseURL(apiBaseURL?: string, authOrigin?: string): string | undefined;
