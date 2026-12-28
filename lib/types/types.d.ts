/**
 * Type vocabulary for `@deepseek-ai/dsh-tool-somark`: the SoMark request
 * options, parse outputs, canonical tool result, and error codes.
 * @module @deepseek-ai/dsh-tool-somark/types
 */
type JsonValue = null | boolean | number | string | JsonValue[] | {
    [key: string]: JsonValue;
};
/** One format the SoMark parser can produce per document. */
export type SomarkOutputFormat = 'markdown' | 'json';
/** Allowed rendering value for the `image` element key. */
export type SomarkImageFormat = 'url' | 'base64' | 'none';
/** Allowed rendering value for the `formula` element key. */
export type SomarkFormulaFormat = 'latex' | 'mathml' | 'ascii';
/** Allowed rendering value for the `table` element key. */
export type SomarkTableFormat = 'html' | 'image' | 'markdown';
/** Allowed rendering value for the `cs` element key. */
export type SomarkCsFormat = 'image';
/** Keys of the per-element rendering-format option. */
export type SomarkElementFormatKey = 'image' | 'formula' | 'table' | 'cs';
/** Per-element rendering formats sent with every parse request. */
export interface SomarkElementFormats {
    /** Rendering format for images: `url` (SoMark-hosted), `base64`, or `none`. */
    image: SomarkImageFormat;
    /** Rendering format for formulas: `latex`, `mathml`, or `ascii`. */
    formula: SomarkFormulaFormat;
    /** Rendering format for tables: `html`, `image`, or `markdown`. */
    table: SomarkTableFormat;
    /** Rendering format for chemical expressions; SoMark supports `image`. */
    cs: SomarkCsFormat;
}
/** Feature switches sent with every parse request. */
export interface SomarkFeatureConfig {
    /** Merge text content across page boundaries. */
    enable_text_cross_page: boolean;
    /** Merge tables across page boundaries. */
    enable_table_cross_page: boolean;
    /** Recognize heading and title levels. */
    enable_title_level_recognition: boolean;
    /** Include inline image output. */
    enable_inline_image: boolean;
    /** Include table image output. */
    enable_table_image: boolean;
    /** Enable image understanding features. */
    enable_image_understanding: boolean;
    /** Turn data charts into tables. */
    enable_chart_to_table: boolean;
    /** Recognize the text inside images. */
    enable_image_ocr: boolean;
    /** Preserve header and footer content. */
    keep_header_footer: boolean;
    /** Turn sideways or upside-down pages upright before parsing. */
    enable_page_rotate: boolean;
    /** Return the box of every character (`chars`) in the JSON output. */
    enable_word_tracing: boolean;
}
/** The switches added to the SoMark API later: a server that does not know one refuses the request. */
type LaterSwitch = 'enable_chart_to_table' | 'enable_image_ocr' | 'enable_page_rotate' | 'enable_word_tracing';
/** The switches one request carries, after the tier and the call have had their say. */
export type SomarkRequestFeatureConfig = Omit<SomarkFeatureConfig, LaterSwitch> & Partial<Pick<SomarkFeatureConfig, LaterSwitch>>;
/**
 * Config-facing element-format overrides: each key accepts its allowed value,
 * or `null` to unset it (schemastery's object-field vocabulary) and fall back
 * to the default.
 */
export type SomarkElementFormatOverrides = Partial<{
    /** Override for `image`; `null` keeps the default. */
    image: SomarkImageFormat | null;
    /** Override for `formula`; `null` keeps the default. */
    formula: SomarkFormulaFormat | null;
    /** Override for `table`; `null` keeps the default. */
    table: SomarkTableFormat | null;
    /** Override for `cs`; `null` keeps the default. */
    cs: SomarkCsFormat | null;
}>;
/** Config-facing feature-switch overrides: booleans, or `null` to unset. */
export type SomarkFeatureConfigOverrides = Partial<{
    /** Override for `enable_text_cross_page`; `null` keeps the default. */
    enable_text_cross_page: boolean | null;
    /** Override for `enable_table_cross_page`; `null` keeps the default. */
    enable_table_cross_page: boolean | null;
    /** Override for `enable_title_level_recognition`; `null` keeps the default. */
    enable_title_level_recognition: boolean | null;
    /** Override for `enable_inline_image`; `null` keeps the default. */
    enable_inline_image: boolean | null;
    /** Override for `enable_table_image`; `null` keeps the default. */
    enable_table_image: boolean | null;
    /** Override for `enable_image_understanding`; `null` keeps the default. */
    enable_image_understanding: boolean | null;
    /** Override for `enable_chart_to_table`; `null` keeps the default. */
    enable_chart_to_table: boolean | null;
    /** Override for `enable_image_ocr`; `null` keeps the default. */
    enable_image_ocr: boolean | null;
    /** Override for `keep_header_footer`; `null` keeps the default. */
    keep_header_footer: boolean | null;
    /** Override for `enable_page_rotate`; `null` keeps the default. A call can still choose. */
    enable_page_rotate: boolean | null;
    /** Override for `enable_word_tracing`; `null` keeps the default. A call can still choose. */
    enable_word_tracing: boolean | null;
}>;
/** The `outputs` object a successful SoMark task returns. */
export interface SomarkParseOutput {
    /** Parsed Markdown, present when `markdown` was requested. */
    markdown?: string;
    /** Parsed structured JSON, present when `json` was requested. */
    json?: JsonValue;
    /** Page count supplied in the OXR Free API task response. */
    pageCount?: number;
}
/** Normalized parse output plus the metadata extracted from the JSON payload. */
export interface SomarkTaskOutputs {
    /** Parsed Markdown (empty string when SoMark returned none). */
    markdown: string;
    /** Parsed structured JSON, when requested and returned. */
    json?: JsonValue;
    /** Page count reported in the JSON metadata, or 0 when absent. */
    pageCount: number;
    /** Token count reported in the JSON metadata, or 0 when absent. */
    tokenCount: number;
}
/** The canonical value `somark_parse` returns after output caps apply. */
export interface SomarkToolResult {
    /** Parsed Markdown, capped at the configured markdown cap. */
    markdown: string;
    /** True when the markdown cap cut the returned content. */
    truncated: boolean;
    /** Page count reported in the JSON metadata, or 0 when absent. */
    pageCount: number;
    /** Token count reported in the JSON metadata, or 0 when absent. */
    tokenCount: number;
    /** Parsed structured JSON, when requested and within the JSON cap. */
    json?: JsonValue;
    /** True when JSON was requested but omitted because it exceeded the cap. */
    jsonOmitted?: boolean;
    /** The file that holds the JSON with the character boxes, when word tracing was on. Takes the place of `json`. */
    jsonFile?: string;
    /** What the caller asked for and did not get, in sentences for the model. */
    notes?: string[];
}
/** Output caps applied to one canonical tool result. */
export interface SomarkOutputCaps {
    /** Inclusive cap on the returned markdown characters. */
    markdownCapChars: number;
    /** Inclusive cap on the stringified returned JSON characters. */
    jsonCapChars: number;
}
/**
 * Where requests go, as in the SoMark CLI: `official` (somark.cn / somark.ai, a credential required),
 * `oxr` (the OXR Free API: no credential, small files only) or `private` (a private deployment, its own
 * key or none). The address decides the tier, whichever service named it.
 */
export type SomarkTier = 'official' | 'oxr' | 'private';
/**
 * Where one request goes and the single credential it carries: the API key (`api_key` form field) or an
 * access token (`Authorization: Bearer`), never both. The OXR Free API gets neither.
 */
export interface SomarkEndpoint {
    /** The tier the address belongs to. */
    tier: SomarkTier;
    /** API base; the endpoint paths append. */
    baseURL: string;
    /** API key, sent as the `api_key` form field. */
    apiKey?: string;
    /** Access token, sent as `Authorization: Bearer`. Takes the place of the API key. */
    bearer?: string;
}
/** Pages used in the queried window, in total and per project. */
export type SomarkUsageBlock = {
    /** The window the API counted; `null` ends mean open. */
    range: {
        start_date: string | null;
        end_date: string | null;
    };
    /** Pages of successful parses in the window. */
    total_pages: number;
    /** The same pages, per project. */
    projects: {
        project_id: string | null;
        project_name: string;
        total_pages: number;
    }[];
};
/** The `/usage` answer, in the shape every SoMark connector gives it (the SoMark CLI's `Usage`). */
export interface SomarkUsage {
    /** Paid pages left on the whole account. */
    remaining_paid_pages: number;
    /** Free pages left today on the whole account. */
    remaining_free_pages_today: number;
    /** Free pages left this month on the whole account. */
    remaining_free_pages_this_month: number;
    /** Free pages per day, or `null` when the API does not say. */
    daily_free_limit: number | null;
    /** Free pages per month, or `null` when the API does not say. */
    monthly_free_limit: number | null;
    /** The workbench page for this account, or `null` when unknown. */
    dashboard_url: string | null;
    /** Pages used in the window, or `null` when the API sends no usage block. */
    usage: SomarkUsageBlock | null;
}
/** Filters of a usage query. They narrow the used pages, never the remaining pages. */
export interface SomarkUsageFilters {
    /** Only this project's used pages. */
    project_id?: string;
    /** First day counted, `YYYY-MM-DD`. */
    start_date?: string;
    /** Last day counted, `YYYY-MM-DD`. */
    end_date?: string;
}
/** Stable, machine-routable failure codes for the SoMark tools. */
export type SomarkErrorCode = 'NO_API_KEY' | 'DOCUMENT_NOT_FOUND' | 'DOCUMENT_NOT_A_FILE' | 'UNSUPPORTED_EXTENSION' | 'FILE_TOO_LARGE' | 'CONFIG_INVALID' | 'SUBMIT_FAILED' | 'TASK_FAILED' | 'POLL_TIMEOUT' | 'ABORTED' | 'REQUEST_FAILED' | 'INVALID_RESPONSE'
/** A status check was refused, or failed too many times in a row. */
 | 'CHECK_FAILED'
/** A usage query was refused or failed. */
 | 'USAGE_FAILED'
/** The OXR Free API has no usage query. */
 | 'USAGE_UNAVAILABLE'
/** A tool argument is not valid, such as a date that is not a real YYYY-MM-DD date. */
 | 'INVALID_ARGUMENT'
/** The project sign-in ended (revoked, expired, project gone) and the user has to sign in again. */
 | 'SIGN_IN_ENDED'
/** The SoMark sign-in service could not complete a sign-in step. */
 | 'SIGN_IN_FAILED';
export {};
