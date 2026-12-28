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
import { HarnessError } from '@deepseek-ai/dsh-llm';
import { DEFAULT_FEATURE_CONFIG } from './features.ts';
import type { SomarkElementFormatKey, SomarkElementFormatOverrides, SomarkElementFormats, SomarkErrorCode, SomarkFeatureConfig, SomarkFeatureConfigOverrides, SomarkOutputCaps, SomarkOutputFormat, SomarkParseOutput, SomarkRequestFeatureConfig, SomarkTaskOutputs, SomarkTier, SomarkToolResult, SomarkUsage, SomarkUsageFilters } from './types.ts';
export { DEFAULT_FEATURE_CONFIG };
/** Public SoMark API base; the parse endpoints append their paths. */
export declare const SOMARK_DEFAULT_BASE_URL: "https://somark.cn/api/v1";
/** Multipart task-submission endpoint. */
export declare const SOMARK_PARSE_PATH = "/parse/async";
/** Task-status polling endpoint. */
export declare const SOMARK_CHECK_PATH = "/parse/async_check";
/** Remaining pages and pages used per project. */
export declare const SOMARK_USAGE_PATH = "/usage";
/** Formats requested per parse when config omits them. */
export declare const DEFAULT_OUTPUT_FORMATS: readonly SomarkOutputFormat[];
/** Default per-element rendering formats (the SoMark workbench defaults). */
export declare const DEFAULT_ELEMENT_FORMATS: SomarkElementFormats;
/** Allowed rendering values per element-format key. */
export declare const SUPPORTED_ELEMENT_FORMAT_VALUES: Record<SomarkElementFormatKey, readonly string[]>;
/** Default delay between status polls (2 seconds). */
export declare const DEFAULT_POLL_INTERVAL_MS = 2000;
/** Default poll attempts at the default interval (≈ 33 minutes). */
export declare const DEFAULT_MAX_POLL_ATTEMPTS = 1000;
/** Default upload cap — SoMark's documented 200 MB file limit. */
export declare const DEFAULT_MAX_FILE_BYTES: number;
/** Default cap on the markdown returned in one tool result. */
export declare const DEFAULT_MARKDOWN_CAP_CHARS = 200000;
/** Default cap on the stringified JSON returned in one tool result. */
export declare const DEFAULT_JSON_CAP_CHARS = 200000;
/** Resends of a submission or a usage query after a temporary failure. */
export declare const DEFAULT_MAX_RETRIES = 2;
/** First wait before a resend; it doubles each time, up to 10 seconds. */
export declare const DEFAULT_RETRY_BASE_MS = 1000;
/** Failed status checks in a row that polling tolerates before it gives up. */
export declare const POLL_MAX_TRANSIENT_FAILURES = 5;
/** The OXR Free API takes files up to 10 MB. */
export declare const OXR_MAX_BYTES: number;
/** The OXR Free API takes PDFs up to 20 pages. */
export declare const OXR_MAX_PAGES = 20;
/** File extensions the OXR Free API takes, lowercased. */
export declare const OXR_DOCUMENT_EXTENSIONS: ReadonlySet<string>;
/** The OXR Free API's limits, as every SoMark connector words them. */
export declare const OXR_LIMITS = "up to 10 MB and 20 pages per file; PDF, PNG, JPG, JPEG, BMP, TIF, TIFF and WebP only";
/** File extensions the SoMark API accepts, lowercased. */
export declare const SUPPORTED_DOCUMENT_EXTENSIONS: ReadonlySet<string>;
/**
 * Typed SoMark failure extending {@link HarnessError}, so the tool registry
 * exposes the stable machine-routable code on `error.info.code`.
 */
export declare class SomarkError extends HarnessError {
    readonly code: SomarkErrorCode;
    constructor(code: SomarkErrorCode, message: string, options?: ErrorOptions);
}
/**
 * The lowercase extension of a path, or `undefined` when it has none.
 * @param path - the path to inspect.
 * @returns the extension without its dot, lowercased, or undefined.
 */
export declare function documentExtension(path: string): string | undefined;
/**
 * Whether an extension (lowercased, no dot) is accepted by the SoMark API.
 * @param extension - the extension to test, as returned by {@link documentExtension}.
 * @returns true when the API accepts the extension.
 */
export declare function isSupportedDocumentExtension(extension: string | undefined): boolean;
/**
 * Merge partial element-format overrides onto the defaults and reject unknown
 * keys or values. Deployment config passes through here at plugin load so a
 * typo fails the load instead of a later parse. A `null` value unsets a key
 * and keeps its default.
 * @param partial - the configured overrides, if any.
 * @returns the complete element formats sent with every request.
 */
export declare function normalizeElementFormats(partial?: SomarkElementFormatOverrides): SomarkElementFormats;
/**
 * Merge partial feature-config overrides onto the defaults and reject unknown
 * keys or non-boolean values. Deployment config passes through here at plugin
 * load so a typo fails the load instead of a later parse, and again on every
 * parse, as the plugin page changes the switches without a reload. A `null`
 * value unsets a key and keeps its default.
 * @param partial - the configured overrides, if any.
 * @returns the complete feature config.
 */
export declare function normalizeFeatureConfig(partial?: SomarkFeatureConfigOverrides): SomarkFeatureConfig;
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
export declare function requestFeatureConfig(config: SomarkFeatureConfig, tier: SomarkTier, call?: {
    pageRotate?: boolean;
    wordTracing?: boolean;
}): SomarkRequestFeatureConfig;
/**
 * Whether a JSON output has the box of any character. Word tracing leaves
 * `chars` out of every block it could not trace, and of all of them when the
 * service does not support it.
 * @param json - the `json` output of a task.
 * @returns true when some block has `chars`.
 */
export declare function hasCharacterBoxes(json: unknown): boolean;
/**
 * Validate a requested output-format list (at least one, all supported).
 * @param values - the formats to request.
 * @returns the same formats in order.
 */
export declare function normalizeOutputFormats(values: readonly string[]): SomarkOutputFormat[];
/** Options for {@link submitParseTask}. */
export interface SubmitParseTaskOptions {
    /** Endpoint base; the parse path appends. */
    baseURL: string;
    /** API key, sent as the multipart `api_key` field when the service uses one. Never sent with `bearer`. */
    apiKey?: string;
    /** Access token, sent as `Authorization: Bearer`. Takes the place of `apiKey`. */
    bearer?: string;
    /** Renews an access token the API refused (401 `invalid_token`); the request is sent once more with the new one. */
    renewBearer?: (rejected: string) => Promise<string>;
    /** The document bytes to upload. */
    file: Uint8Array;
    /** The document file name, sent as the multipart `file` filename. */
    fileName: string;
    /** Formats to request. */
    outputFormats: readonly SomarkOutputFormat[];
    /** Complete per-element rendering formats. */
    elementFormats: SomarkElementFormats;
    /** The feature switches of this request, see {@link requestFeatureConfig}. */
    featureConfig: SomarkRequestFeatureConfig;
    /** Cancels the submission request. */
    signal?: AbortSignal;
    /** The Idempotency-Key of this submission; generated when omitted. Every resend reuses it. */
    idempotencyKey?: string;
    /** Resends after a temporary failure. Defaults to {@link DEFAULT_MAX_RETRIES}. */
    maxRetries?: number;
    /** First wait before a resend, in milliseconds. Defaults to {@link DEFAULT_RETRY_BASE_MS}. */
    retryBaseMs?: number;
}
/**
 * Submit one document to the SoMark async parse API and return the task id.
 * Rate limits, HTTP 429/5xx and transport failures are sent again with the
 * same Idempotency-Key, so SoMark never creates a second task for them.
 * @param options - submission parameters.
 * @returns the `task_id` SoMark assigned.
 */
export declare function submitParseTask(options: SubmitParseTaskOptions): Promise<string>;
/** Options for {@link pollParseTask}. */
export interface PollParseTaskOptions {
    /** Endpoint base; the check path appends. */
    baseURL: string;
    /** API key, if the service uses one. Never sent with `bearer`. */
    apiKey?: string;
    /** Access token, sent as `Authorization: Bearer`. Takes the place of `apiKey`. */
    bearer?: string;
    /** Renews an access token the API refused (401 `invalid_token`); the check is sent once more with the new one. */
    renewBearer?: (rejected: string) => Promise<string>;
    /** The task id returned by {@link submitParseTask}. */
    taskId: string;
    /** Maximum number of polls before giving up. */
    maxAttempts: number;
    /** Delay between polls, in milliseconds. */
    intervalMs: number;
    /** Cancels the wait between polls and the in-flight check. */
    signal?: AbortSignal;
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
export declare function pollParseTask(options: PollParseTaskOptions): Promise<SomarkParseOutput>;
/**
 * The task status in lower case: the API has answered both `SUCCESS` and `success`.
 * @param data - the `data` block of a status check.
 * @returns the status, lowercased, or an empty string.
 */
export declare function taskStatus(data: Record<string, unknown> | undefined): string;
/**
 * Extract the markdown, JSON payload, and metadata page/token counts from a
 * successful task's outputs. Counts default to 0 when the JSON metadata is
 * missing or malformed, so the result stays a typed value.
 * @param outputs - the outputs returned by the API.
 * @returns normalized task outputs.
 */
export declare function extractParseOutputs(outputs: SomarkParseOutput): SomarkTaskOutputs;
/**
 * Apply the configured output caps to a parsed task's outputs. Markdown is
 * sliced with a `truncated` flag; JSON is dropped with a `jsonOmitted` flag
 * when its stringified form exceeds the JSON cap.
 * @param outputs - the parsed task outputs.
 * @param caps - the configured caps.
 * @returns the canonical tool result.
 */
export declare function capParseOutputs(outputs: SomarkTaskOutputs, caps: SomarkOutputCaps): SomarkToolResult;
/**
 * Render the model-facing text for a completed parse result.
 * @param value - the canonical tool result.
 * @returns the text the model sees.
 */
export declare function formatParseResult(value: SomarkToolResult): string;
/** Options for {@link fetchUsage}. */
export interface FetchUsageOptions {
    /** Endpoint base; the usage path appends. */
    baseURL: string;
    /** API key. Never sent with `bearer`. */
    apiKey?: string;
    /** Access token, sent as `Authorization: Bearer`. Takes the place of `apiKey`. */
    bearer?: string;
    /** Renews an access token the API refused (401 `invalid_token`); the query is sent once more with the new one. */
    renewBearer?: (rejected: string) => Promise<string>;
    /** True for the official API: without a dashboard link from the API, its workbench is named. */
    official?: boolean;
    /** Filters of the used pages, as returned by {@link usageFilters}. */
    filters?: SomarkUsageFilters;
    /** Cancels the query. */
    signal?: AbortSignal;
    /** Resends after a temporary failure. Defaults to {@link DEFAULT_MAX_RETRIES}. */
    maxRetries?: number;
    /** First wait before a resend, in milliseconds. Defaults to {@link DEFAULT_RETRY_BASE_MS}. */
    retryBaseMs?: number;
}
/**
 * Remaining pages of the whole account, and the pages each project used.
 * Consumes no quota. The filters narrow the used pages only.
 * @param options - query parameters.
 * @returns the usage, in the shape every SoMark connector gives it.
 */
export declare function fetchUsage(options: FetchUsageOptions): Promise<SomarkUsage>;
/**
 * The filters of a usage query, checked before anything is sent: dates must
 * be real YYYY-MM-DD dates and the start cannot be after the end (the API
 * would answer code 1206). Blank values are left out.
 * @param input - the filters as given.
 * @returns only the filters given, trimmed.
 */
export declare function usageFilters(input: {
    projectId?: string;
    startDate?: string;
    endDate?: string;
}): SomarkUsageFilters;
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
export declare function parseUsage(payload: Record<string, unknown>, baseURL: string, official: boolean): SomarkUsage;
/**
 * Render the model-facing text of a usage answer.
 * @param usage - the usage returned by {@link fetchUsage}.
 * @returns the text the model sees.
 */
export declare function formatUsage(usage: SomarkUsage): string;
/**
 * Why the OXR Free API does not take this document, or undefined when it
 * does. A document over the limits is refused before upload, never truncated:
 * that API would not parse all of it.
 * @param fileName - the document's file name.
 * @param bytes - the document bytes.
 * @returns the refusal, or undefined.
 */
export declare function oxrRefusal(fileName: string, bytes: Uint8Array): SomarkError | undefined;
/**
 * Why the OXR Free API does not take this kind of file, or undefined when it does. Checked before the
 * file is read.
 * @param fileName - the document's file name.
 * @returns the refusal, or undefined.
 */
export declare function oxrTypeRefusal(fileName: string): SomarkError | undefined;
/**
 * The OXR Free API's refusal of a file over 10 MB.
 * @param size - what is known of the file's size, such as "this one is 12.50 MB".
 * @returns the refusal.
 */
export declare function oxrSizeRefusal(size: string): SomarkError;
/**
 * Pages of a PDF, read without a PDF library, as the SoMark MCP server does.
 * The root of the page tree, an object of /Type /Pages, holds the total in
 * /Count; it is a plain object or one compressed into an object stream.
 * @param bytes - the PDF bytes.
 * @returns the page count, or undefined when it cannot be told.
 */
export declare function pdfPageCount(bytes: Uint8Array): number | undefined;
