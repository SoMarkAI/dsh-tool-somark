/**
 * Project sign-in for the DSH plugin.
 *
 * The SoMark server identifies this plugin as `somark-dsh` (client type `plugin`,
 * display name 「SoMark 文档解析（DSH）」). Sign-in is the same device flow the CLI,
 * MCP, skills, and JS connectors use: POST /requests, open the returned page,
 * poll /token, then keep the access token and refresh token in a DSH credential
 * grant. `redirect_uri` and `client_secret` are not part of this flow.
 */
import { type CredentialKey, type CredentialRecord } from '@deepseek-ai/dsh-credentials';
/** Registered with the SoMark authorization service. One id for this plugin. */
export declare const SOMARK_DSH_CLIENT_ID = "somark-dsh";
/** Workbench label, same shape as the other SoMark connectors. */
export declare const SOMARK_DSH_DISPLAY_NAME = "SoMark \u6587\u6863\u89E3\u6790\uFF08DSH\uFF09";
/** Credential-record scope: this plugin's Cordis name. */
export declare const SESSION_SCOPE = "tool-somark";
/** How every message about an ended sign-in tells the user to start a new one. */
export declare const SIGN_IN_AGAIN = "Sign in again on the SoMark plugin page or in DSH\u2019s sign-in list.";
/** The two SoMark sites, by region: cn is somark.cn (mainland China), global is somark.ai (outside mainland China). */
export type ProjectSite = 'cn' | 'global';
export declare const PROJECT_SITES: readonly ["cn", "global"];
/** The site a stored or configured value names, `ai` included; undefined for anything else. */
export declare function projectSiteOf(value: unknown): ProjectSite | undefined;
/** What one approved project sign-in stores. Tokens stay inside the grant. */
export interface ProjectSession {
    clientId: string;
    site: ProjectSite;
    authOrigin: string;
    sessionId: number;
    accountLabel: string;
    projectId: string;
    projectName: string;
    baseUrl: string;
    accessToken: string;
    refreshToken: string;
    /** Epoch seconds. */
    accessExpiresAt: number;
    sessionExpiresAt: number;
    deviceId: string;
    /** Epoch seconds of the sign-in; 0 when unknown. Compared with the time an API key was configured. */
    configuredAt: number;
}
/** The slice of `ctx.credentials` this plugin uses. */
export interface GrantStore {
    readRecord(key: CredentialKey): Promise<CredentialRecord | undefined>;
    modifyRecord(key: CredentialKey, mutate: (current: CredentialRecord | undefined) => Promise<CredentialRecord | undefined>): Promise<CredentialRecord | undefined>;
    deleteRecord(key: CredentialKey): Promise<void>;
}
export declare function sessionKey(site: ProjectSite): CredentialKey;
/**
 * Why a sign-in did not complete or ended, for the plugin page to explain in the user's language:
 * `refused` the service turned the request down (an application it does not know, say), `unreachable`
 * it could not be reached, `denied` the user refused in the browser, `expired` the approval page timed
 * out, `cancelled` the attempt was withdrawn here, `unsupported` the site has no project sign-in,
 * `config` the sign-in address is set wrong, `ended` the server ended a saved sign-in.
 */
export type SignInFailure = 'refused' | 'unreachable' | 'denied' | 'expired' | 'cancelled' | 'unsupported' | 'config' | 'ended' | 'other';
/**
 * `terminal`: the session cannot be used until the user signs in again (or, for a disabled
 * application, until the server enables it). Not terminal: the sign-in service could not be reached,
 * and the session is kept.
 */
export declare class ProjectLoginError extends Error {
    readonly terminal: boolean;
    readonly reason: SignInFailure;
    readonly detail?: string | undefined;
    /**
     * @param reason - why, for the plugin page.
     * @param detail - the sign-in service's own explanation of a refusal, e.g. `HTTP 400: 客户端不可用`.
     */
    constructor(message: string, terminal?: boolean, reason?: SignInFailure, detail?: string | undefined);
}
interface JsonReply {
    status: number;
    payload: Record<string, unknown> | undefined;
    retryAfter?: number;
}
export type PostJson = (url: string, body: Record<string, string>, signal?: AbortSignal) => Promise<JsonReply>;
/**
 * The client id this plugin signs in with. `$SOMARK_CLIENT_ID` replaces it, as in the other
 * connectors, for a deployment that registered the plugin under another id.
 */
export declare function clientIdOf(override: string | undefined): string;
/**
 * The name of this machine in the user's authorization list: `$SOMARK_DEVICE_LABEL`, else the
 * machine's name, as the other connectors do. The workbench already names the plugin.
 */
export declare function deviceLabelOf(override: string | undefined): string;
/** https, or http on a loopback host. Returns the origin with no path. */
export declare function checkedAuthOrigin(value: string): string;
export declare function siteOrigin(site: ProjectSite, override?: string): string;
/** The same API base, trailing slashes aside. */
export declare function sameApi(left: string, right: string): boolean;
export declare function newDeviceId(): string;
/** POST JSON and classify transport failures as status 0. Never logs the body. */
export declare function postAuthJson(url: string, body: Record<string, string>, signal?: AbortSignal): Promise<JsonReply>;
/** A started sign-in, waiting for the user to approve it in the browser. */
export interface PendingLogin {
    origin: string;
    site: ProjectSite;
    clientId: string;
    deviceId: string;
    interval: number;
    /** Epoch milliseconds. */
    expiresAt: number;
    tokenBody(): Record<string, string>;
    verificationUri: string;
    verificationCode: string;
}
/** Ask the server for a project-approval page. Retries once without device_id for an older server. */
export declare function startProjectAuthorization(input: {
    site: ProjectSite;
    origin: string;
    deviceId: string;
    /** Defaults to {@link SOMARK_DSH_CLIENT_ID}. */
    clientId?: string;
    /** Defaults to `DSH`. */
    deviceLabel?: string;
    post?: PostJson;
    signal?: AbortSignal;
}): Promise<PendingLogin>;
/** Poll until the user approves, cancels, or the request expires. */
export declare function waitForProjectApproval(pending: PendingLogin, input?: {
    post?: PostJson;
    sleep?: (seconds: number, signal?: AbortSignal) => Promise<void>;
    signal?: AbortSignal;
}): Promise<ProjectSession>;
/** The credential-store record for one project session. */
export declare function projectSessionRecord(session: ProjectSession): CredentialRecord;
/**
 * The device id of this machine for a new sign-in: the one a saved session of either site carries, so
 * that signing in again replaces that authorization instead of adding one; else a new id. It lives in
 * the session records only: DSH lists every credential record as an authorization the user holds.
 */
export declare function deviceIdOf(store: GrantStore): Promise<string>;
/** The saved session of a site while it is within its 30 days, else undefined. */
export declare function readProjectSession(store: GrantStore, site: ProjectSite): Promise<ProjectSession | undefined>;
/**
 * Save an approved session, then revoke the one it replaces on the server. The same session id
 * means the server replaced that authorization in place (same device), and its old token is
 * already void: revoking it would end the new one.
 * @param input.commit - writes the record instead of the store, for DSH's sign-in list.
 * @returns whether the server confirmed the revocation of a replaced session (true when none).
 */
export declare function saveProjectSession(store: GrantStore, session: ProjectSession, input?: {
    post?: PostJson;
    commit?: (record: CredentialRecord) => Promise<void>;
}): Promise<{
    previousRevoked: boolean;
}>;
/** Ask the server to end a session. True when it confirmed. Never throws for a server answer. */
export declare function revokeProjectSession(session: ProjectSession, post?: PostJson): Promise<boolean>;
/**
 * Revoke the site's session on the server and remove it from this machine. The record is removed
 * even when the server cannot be reached: the user can still revoke it in the workbench.
 */
export declare function signOutProject(store: GrantStore, site: ProjectSite, post?: PostJson): Promise<{
    hadSession: boolean;
    revoked: boolean;
}>;
/**
 * An access token of this session good for at least a minute, renewed first when needed.
 * @param input.rejected - the token the API just refused (401 `invalid_token`): renew it even if it looks fresh.
 * @throws {ProjectLoginError} terminal when the session ended (the reason says why), not terminal when
 *   the sign-in service could not be reached.
 */
export declare function sessionAccessToken(store: GrantStore, session: ProjectSession, input?: {
    post?: PostJson;
    signal?: AbortSignal;
    rejected?: string;
}): Promise<ProjectSession>;
/**
 * The access token for this site when its saved session's API address is the one about to be called.
 * Renews the token when it has less than a minute left. Returns undefined when there is no usable session.
 */
export declare function accessForAddress(store: GrantStore, site: ProjectSite, baseURL: string, input?: {
    post?: PostJson;
    signal?: AbortSignal;
}): Promise<string | undefined>;
export {};
