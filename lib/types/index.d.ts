/**
 * Model-facing SoMark tools over the SoMark document-parsing API.
 * `somark_parse` reads the document through `ctx.fs` (so mounted filesystem
 * policy applies), uploads it to the configured SoMark endpoint, polls the
 * async task to completion, and returns the parsed Markdown plus page/token
 * metadata. `somark_usage` reports the remaining pages and the pages each
 * project used. This package owns schemas, config validation, limits, and
 * presentation; the API mechanics live in `./client.ts`.
 * @module @deepseek-ai/dsh-tool-somark
 */
import type { Context, Volatile } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { type ProjectSite, type SignInFailure } from './project-login.ts';
import { type SomarkService } from './services.ts';
import type { SomarkElementFormatOverrides, SomarkFeatureConfigOverrides, SomarkOutputFormat } from './types.ts';
export { DEFAULT_ELEMENT_FORMATS, DEFAULT_FEATURE_CONFIG, DEFAULT_JSON_CAP_CHARS, DEFAULT_MARKDOWN_CAP_CHARS, DEFAULT_MAX_FILE_BYTES, DEFAULT_MAX_POLL_ATTEMPTS, DEFAULT_MAX_RETRIES, DEFAULT_OUTPUT_FORMATS, DEFAULT_POLL_INTERVAL_MS, DEFAULT_RETRY_BASE_MS, OXR_DOCUMENT_EXTENSIONS, OXR_LIMITS, OXR_MAX_BYTES, OXR_MAX_PAGES, POLL_MAX_TRANSIENT_FAILURES, SOMARK_CHECK_PATH, SOMARK_DEFAULT_BASE_URL, SOMARK_PARSE_PATH, SOMARK_USAGE_PATH, SUPPORTED_DOCUMENT_EXTENSIONS, SUPPORTED_ELEMENT_FORMAT_VALUES, SomarkError, capParseOutputs, documentExtension, extractParseOutputs, fetchUsage, formatParseResult, formatUsage, isSupportedDocumentExtension, normalizeElementFormats, normalizeFeatureConfig, normalizeOutputFormats, oxrRefusal, oxrSizeRefusal, oxrTypeRefusal, parseUsage, pdfPageCount, pollParseTask, submitParseTask, taskStatus, usageFilters, } from './client.ts';
export type { FetchUsageOptions, PollParseTaskOptions, SubmitParseTaskOptions, } from './client.ts';
export type { SomarkCsFormat, SomarkElementFormatKey, SomarkElementFormatOverrides, SomarkElementFormats, SomarkEndpoint, SomarkFeatureConfig, SomarkFeatureConfigOverrides, SomarkFormulaFormat, SomarkImageFormat, SomarkOutputCaps, SomarkOutputFormat, SomarkParseOutput, SomarkRequestFeatureConfig, SomarkTableFormat, SomarkTaskOutputs, SomarkTier, SomarkToolResult, SomarkUsage, SomarkUsageBlock, SomarkUsageFilters, } from './types.ts';
/** Cordis plugin name used by loader diagnostics. */
export declare const name = "tool-somark";
/** Services required by the SoMark tools. */
export declare const inject: string[];
/** Plugin config: credential, endpoint, polling, upload cap, and output caps. */
export interface Config {
    /** SoMark API key. Public SoMark endpoints fall back to `$SOMARK_API_KEY`. */
    apiKey?: string;
    /** API base URL this key belongs to, saved by the Desktop settings form. */
    apiKeyBaseURL?: string;
    /** Service selected in the Desktop setup. */
    service?: SomarkService;
    /** API base URL for private or existing URL-based configurations. */
    baseURL?: string;
    /** Formats requested per parse when a call omits `outputFormats`. */
    outputFormats?: SomarkOutputFormat[];
    /** Partial per-element rendering-format overrides onto the defaults. */
    elementFormats?: SomarkElementFormatOverrides;
    /** Partial feature-switch overrides onto the defaults. Set by the plugin page's feature switches. */
    featureConfig?: SomarkFeatureConfigOverrides;
    /** Delay between status polls, in milliseconds. */
    pollIntervalMs?: number;
    /** Maximum status polls before the tool gives up. */
    maxPollAttempts?: number;
    /** Upload cap in bytes (SoMark documents a 200 MB limit). */
    maxFileBytes?: number;
    /** Inclusive cap on the markdown characters returned in one result. */
    markdownCapChars?: number;
    /** Inclusive cap on the stringified JSON characters returned in one result. */
    jsonCapChars?: number;
    /** Epoch seconds when the plugin page saved `apiKey`; compared with the time of a project sign-in. */
    apiKeySavedAt?: number;
    /** Site the next project sign-in or sign-out should use. Set by the plugin page. Earlier versions wrote `ai` for `global`. */
    loginSite?: '' | ProjectSite | 'ai';
    /** Changes when the plugin page asks for a new project sign-in. */
    loginAttempt?: string;
    /** Changes when the plugin page asks to sign out of `loginSite`. */
    logoutAttempt?: string;
    /** Written by the plugin page up to 0.1.10, and no longer read; kept so that a config with it still fits. */
    cancelAttempt?: string;
    /**
     * Changes when the plugin page switches the parsing service: every site is signed out, then
     * `loginSite` (when not empty) is signed in.
     */
    switchAttempt?: string;
    /** What the plugin page shows for each site's sign-in. Written by the plugin, never by hand. */
    signInStatus?: Partial<Record<ProjectSite, SignInStatus>>;
    /** Whether `$SOMARK_API_KEY` is set, for the plugin page: it needs no sign-in then. Written by the plugin, without the key. */
    environmentKey?: boolean;
}
/**
 * A site's sign-in as the plugin page shows it. The page cannot call the plugin or read DSH's
 * credential store, so the plugin writes this into its own config. It holds no secret: the approval
 * page and its code are what the user is shown anyway, and they expire within minutes.
 */
export interface SignInStatus {
    state: 'pending' | 'signed-in' | 'failed' | 'signed-out';
    /** Epoch milliseconds of this report. A report the page asked for always carries a new one. */
    updated: number;
    /** `pending`: the approval page, the code it shows, and when it expires (epoch milliseconds). */
    url?: string;
    code?: string;
    expiresAt?: number;
    /**
     * The project, and the sign-in's epoch seconds, compared with `apiKeySavedAt`. Also with `pending` and
     * `failed` when an earlier sign-in is still saved, and so still used.
     */
    project?: string;
    signedInAt?: number;
    /** `failed`, or `signed-out` because the server ended the sign-in. */
    reason?: SignInFailure | 'busy';
    /** The sign-in service's own words, when it refused. */
    detail?: string;
}
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    apiKey: z<string, string, "volatile">;
    apiKeyBaseURL: z<string, string, "volatile">;
    service: z<"" | "private" | "somark-cn" | "somark-global" | "oxr-free", "" | "private" | "somark-cn" | "somark-global" | "oxr-free", "volatile-defined">;
    baseURL: z<string, string, "volatile">;
    outputFormats: z<("markdown" | "json")[], ("markdown" | "json")[], "defined">;
    elementFormats: z<Schemastery.ObjectS<NoInfer<{
        image: z<"url" | "base64" | "none", "url" | "base64" | "none", "plain">;
        formula: z<"latex" | "mathml" | "ascii", "latex" | "mathml" | "ascii", "plain">;
        table: z<"markdown" | "html" | "image", "markdown" | "html" | "image", "plain">;
        cs: z<"image", "image", "plain">;
    }>>, Schemastery.ObjectT<NoInfer<{
        image: z<"url" | "base64" | "none", "url" | "base64" | "none", "plain">;
        formula: z<"latex" | "mathml" | "ascii", "latex" | "mathml" | "ascii", "plain">;
        table: z<"markdown" | "html" | "image", "markdown" | "html" | "image", "plain">;
        cs: z<"image", "image", "plain">;
    }>>, "plain">;
    featureConfig: z<NoInfer<Schemastery.ObjectS<NoInfer<{
        enable_text_cross_page: z<boolean, boolean, "plain">;
        enable_table_cross_page: z<boolean, boolean, "plain">;
        enable_title_level_recognition: z<boolean, boolean, "plain">;
        enable_inline_image: z<boolean, boolean, "plain">;
        enable_table_image: z<boolean, boolean, "plain">;
        enable_image_understanding: z<boolean, boolean, "plain">;
        enable_chart_to_table: z<boolean, boolean, "plain">;
        enable_image_ocr: z<boolean, boolean, "plain">;
        keep_header_footer: z<boolean, boolean, "plain">;
        enable_page_rotate: z<boolean, boolean, "plain">;
        enable_word_tracing: z<boolean, boolean, "plain">;
    }>>>, NoInfer<Schemastery.ObjectT<NoInfer<{
        enable_text_cross_page: z<boolean, boolean, "plain">;
        enable_table_cross_page: z<boolean, boolean, "plain">;
        enable_title_level_recognition: z<boolean, boolean, "plain">;
        enable_inline_image: z<boolean, boolean, "plain">;
        enable_table_image: z<boolean, boolean, "plain">;
        enable_image_understanding: z<boolean, boolean, "plain">;
        enable_chart_to_table: z<boolean, boolean, "plain">;
        enable_image_ocr: z<boolean, boolean, "plain">;
        keep_header_footer: z<boolean, boolean, "plain">;
        enable_page_rotate: z<boolean, boolean, "plain">;
        enable_word_tracing: z<boolean, boolean, "plain">;
    }>>>, "volatile">;
    pollIntervalMs: z<number, number, "defined">;
    maxPollAttempts: z<number, number, "defined">;
    maxFileBytes: z<number, number, "defined">;
    markdownCapChars: z<number, number, "defined">;
    jsonCapChars: z<number, number, "defined">;
    apiKeySavedAt: z<number, number, "volatile">;
    loginSite: z<"" | "cn" | "global" | "ai", "" | "cn" | "global" | "ai", "volatile-defined">;
    loginAttempt: z<string, string, "volatile-defined">;
    logoutAttempt: z<string, string, "volatile-defined">;
    cancelAttempt: z<string, string, "volatile-defined">;
    switchAttempt: z<string, string, "volatile-defined">;
    signInStatus: z<NoInfer<Schemastery.ObjectS<NoInfer<{
        cn: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
        global: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
    }>>>, NoInfer<Schemastery.ObjectT<NoInfer<{
        cn: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
        global: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
    }>>>, "volatile">;
    environmentKey: z<boolean, boolean, "volatile-defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    apiKey: z<string, string, "volatile">;
    apiKeyBaseURL: z<string, string, "volatile">;
    service: z<"" | "private" | "somark-cn" | "somark-global" | "oxr-free", "" | "private" | "somark-cn" | "somark-global" | "oxr-free", "volatile-defined">;
    baseURL: z<string, string, "volatile">;
    outputFormats: z<("markdown" | "json")[], ("markdown" | "json")[], "defined">;
    elementFormats: z<Schemastery.ObjectS<NoInfer<{
        image: z<"url" | "base64" | "none", "url" | "base64" | "none", "plain">;
        formula: z<"latex" | "mathml" | "ascii", "latex" | "mathml" | "ascii", "plain">;
        table: z<"markdown" | "html" | "image", "markdown" | "html" | "image", "plain">;
        cs: z<"image", "image", "plain">;
    }>>, Schemastery.ObjectT<NoInfer<{
        image: z<"url" | "base64" | "none", "url" | "base64" | "none", "plain">;
        formula: z<"latex" | "mathml" | "ascii", "latex" | "mathml" | "ascii", "plain">;
        table: z<"markdown" | "html" | "image", "markdown" | "html" | "image", "plain">;
        cs: z<"image", "image", "plain">;
    }>>, "plain">;
    featureConfig: z<NoInfer<Schemastery.ObjectS<NoInfer<{
        enable_text_cross_page: z<boolean, boolean, "plain">;
        enable_table_cross_page: z<boolean, boolean, "plain">;
        enable_title_level_recognition: z<boolean, boolean, "plain">;
        enable_inline_image: z<boolean, boolean, "plain">;
        enable_table_image: z<boolean, boolean, "plain">;
        enable_image_understanding: z<boolean, boolean, "plain">;
        enable_chart_to_table: z<boolean, boolean, "plain">;
        enable_image_ocr: z<boolean, boolean, "plain">;
        keep_header_footer: z<boolean, boolean, "plain">;
        enable_page_rotate: z<boolean, boolean, "plain">;
        enable_word_tracing: z<boolean, boolean, "plain">;
    }>>>, NoInfer<Schemastery.ObjectT<NoInfer<{
        enable_text_cross_page: z<boolean, boolean, "plain">;
        enable_table_cross_page: z<boolean, boolean, "plain">;
        enable_title_level_recognition: z<boolean, boolean, "plain">;
        enable_inline_image: z<boolean, boolean, "plain">;
        enable_table_image: z<boolean, boolean, "plain">;
        enable_image_understanding: z<boolean, boolean, "plain">;
        enable_chart_to_table: z<boolean, boolean, "plain">;
        enable_image_ocr: z<boolean, boolean, "plain">;
        keep_header_footer: z<boolean, boolean, "plain">;
        enable_page_rotate: z<boolean, boolean, "plain">;
        enable_word_tracing: z<boolean, boolean, "plain">;
    }>>>, "volatile">;
    pollIntervalMs: z<number, number, "defined">;
    maxPollAttempts: z<number, number, "defined">;
    maxFileBytes: z<number, number, "defined">;
    markdownCapChars: z<number, number, "defined">;
    jsonCapChars: z<number, number, "defined">;
    apiKeySavedAt: z<number, number, "volatile">;
    loginSite: z<"" | "cn" | "global" | "ai", "" | "cn" | "global" | "ai", "volatile-defined">;
    loginAttempt: z<string, string, "volatile-defined">;
    logoutAttempt: z<string, string, "volatile-defined">;
    cancelAttempt: z<string, string, "volatile-defined">;
    switchAttempt: z<string, string, "volatile-defined">;
    signInStatus: z<NoInfer<Schemastery.ObjectS<NoInfer<{
        cn: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
        global: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
    }>>>, NoInfer<Schemastery.ObjectT<NoInfer<{
        cn: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
        global: z<Schemastery.ObjectS<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, Schemastery.ObjectT<NoInfer<{
            state: z<"failed" | "pending" | "signed-in" | "signed-out", "failed" | "pending" | "signed-in" | "signed-out", "plain">;
            updated: z<number, number, "plain">;
            url: z<string, string, "plain">;
            code: z<string, string, "plain">;
            expiresAt: z<number, number, "plain">;
            project: z<string, string, "plain">;
            signedInAt: z<number, number, "plain">;
            reason: z<string, string, "plain">;
            detail: z<string, string, "plain">;
        }>>, "plain">;
    }>>>, "volatile">;
    environmentKey: z<boolean, boolean, "volatile-defined">;
}>>, "plain">;
/** Configuration received by Cordis after schema resolution. */
type RuntimeConfig = Omit<Config, 'featureConfig' | 'service' | 'baseURL' | 'apiKey' | 'apiKeyBaseURL' | 'apiKeySavedAt' | 'loginSite' | 'loginAttempt' | 'logoutAttempt' | 'cancelAttempt' | 'switchAttempt' | 'signInStatus' | 'environmentKey'> & {
    featureConfig: Volatile<SomarkFeatureConfigOverrides | undefined>;
    service: Volatile<SomarkService | ''>;
    baseURL: Volatile<string | undefined>;
    apiKey: Volatile<string | undefined>;
    apiKeyBaseURL: Volatile<string | undefined>;
    apiKeySavedAt: Volatile<number | undefined>;
    loginSite: Volatile<'' | ProjectSite | 'ai'>;
    loginAttempt: Volatile<string>;
    logoutAttempt: Volatile<string>;
    cancelAttempt: Volatile<string>;
    switchAttempt: Volatile<string>;
    signInStatus: Volatile<Partial<Record<ProjectSite, SignInStatus>> | undefined>;
    environmentKey: Volatile<boolean>;
};
/**
 * Pure pending-state presenter: a read-kind card anchored at the document.
 * @param args - the validated tool arguments.
 * @returns the generic read-kind call view.
 */
export declare function presentSomarkCall(args: {
    path: string;
}): {
    card: 'generic';
    title: string;
    kind: 'read';
    rawInput: string;
    locations: {
        path: string;
    }[];
};
/**
 * Pure completed-state presenter: a generic card titled by the parsed file.
 * @param args - the validated tool arguments.
 * @returns the generic completed-card view.
 */
export declare function presentSomarkResult(args: {
    path: string;
}): {
    card: 'generic';
    title: string;
};
/**
 * Register the `somark_parse` and `somark_usage` tools. Load-time validation
 * normalizes the deployment element/feature overrides and output formats so a
 * config typo fails the plugin load, never a later parse.
 * @param ctx - the plugin context; registrations are effect-scoped.
 * @param config - the validated plugin configuration.
 */
export declare function apply(ctx: Context, config: RuntimeConfig): void;
