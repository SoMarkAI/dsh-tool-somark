# dsh-tool-somark

Parse PDFs, images, Word, and PowerPoint into Markdown or structured JSON with `somark_parse` in [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Supports cross-page merging, image understanding, page rotation, word tracing and more.

The document read goes through `ctx.fs`, so any mounted filesystem policy applies to the read. Parsed content is returned as data and must never be executed.

## Install

In DeepSeek Harness Desktop, open **Plugins**, add a plugin, and enter the repository URL `https://github.com/SoMarkAI/dsh-tool-somark` or the absolute path to a prebuilt `.tgz` file.

With the DSH CLI, install into the profile you use:

```sh
# From GitHub
dsh plugin --profile web add github:SoMarkAI/dsh-tool-somark

# From a prebuilt tarball
dsh plugin --profile web add ./dsh-tool-somark-0.1.14.tgz
```

The package ships compiled JavaScript and needs no installation script approval. Then boot the profile to register `somark_parse`. The package also exports the API client for programmatic use.

## Requirements

- DeepSeek Harness from `0.2.2-rc.5` up to, but not including, `0.5.0` (tested with `0.2.2-rc.5`, `0.2.3-alpha.2`, `0.3.0-rc.4`, `0.4.0-rc.1` and `0.4.0-rc.2`), with the base bundle (`@deepseek-ai/dsh-base`), which provides `ctx.tools` and `ctx.fs`.
- SoMark API requires signing in or an API key. Sign in and choose a project on the plugin page, enter an API key there, or set `SOMARK_API_KEY` in the environment. OXR Free API requires neither.

## Config

Choose a service when you first enable the plugin in Desktop. For the SoMark API, sign in or enter an API key; a private deployment may need its own key. The plugin detail page shows whether a key is configured and lets you replace it. There, the outline shows the service you are looking at, and **Current** the one in use. Another service is put in use once you are signed in to it or have saved a key for it, a private deployment once you save its address, and the OXR Free API at once; until then, documents go to the service used before. When you are signed in or have a saved key, the page asks before switching: it then signs you out and removes the saved key. A key saved here belongs to the address selected when saving, and replaces the one saved before.

| Service | `service` | `baseURL` |
| --- | --- | --- |
| SoMark API (China) | `somark-cn` | `https://somark.cn/api/v1` |
| SoMark API (Global) | `somark-global` | `https://somark.ai/api/v1` |
| OXR Free API | `oxr-free` | `https://free-oxr.somark.cn/api/v1` |
| Private deployment | `private` | Enter your deployment's API base URL. |

The public presets fill `baseURL` automatically. Existing profiles with only `baseURL` still use that address. When both fields are absent, the plugin uses SoMark API (China). An explicitly selected private deployment uses its configured `apiKey` if supplied.

| Field | Default | Meaning |
| --- | --- | --- |
| `apiKey` | unset | SoMark API key. Public SoMark presets fall back to `SOMARK_API_KEY`. |
| `apiKeyBaseURL` | unset | Address the configured `apiKey` belongs to. The plugin form fills this when saving a key. |
| `service` | unset | Service preset from the table above. |
| `baseURL` | resolved from `service` | API base for private or existing URL-based configurations. `/parse/async` and `/parse/async_check` append. |
| `outputFormats` | `['markdown', 'json']` | Formats requested when a call omits `outputFormats`. |
| `elementFormats` | `{ image: 'url', formula: 'latex', table: 'html', cs: 'image' }` | Partial per-element rendering-format overrides. |
| `featureConfig` | see [Features](#features) | Partial feature-switch overrides, set by the switches on the plugin page. |
| `pollIntervalMs` | `2000` | Delay between status polls. |
| `maxPollAttempts` | `1000` | Maximum polls (≈ 33 minutes at the default interval). |
| `maxFileBytes` | `209715200` | Upload cap; SoMark documents a 200 MB limit. |
| `markdownCapChars` | `200000` | Inclusive cap on the markdown characters returned in one result. |
| `jsonCapChars` | `200000` | Inclusive cap on the stringified JSON characters returned in one result. |

Example profile patch (`cordis.patch.yml` in the profile, or a `--patch` overlay):

```yaml
- id: tool-somark
  config:
    service: oxr-free
```

Invalid element/feature/output-format values fail the plugin load with a `CONFIG_INVALID` error rather than being silently accepted.

## Features

The plugin detail page has a switch for each SoMark feature. A change is saved at once and applies to the next parse, without reloading the plugin.

| Feature | `featureConfig` key | Default |
| --- | --- | --- |
| Cross-Page Text | `enable_text_cross_page` | off |
| Cross-Page Tables | `enable_table_cross_page` | off |
| Heading Levels (can make a parse take much longer) | `enable_title_level_recognition` | off |
| Headers & Footers | `keep_header_footer` | off |
| Image Description | `enable_image_understanding` | on |
| Chart to Table | `enable_chart_to_table` | off |
| Image OCR | `enable_image_ocr` | off |
| Inline Images | `enable_inline_image` | on |
| Table Images | `enable_table_image` | on |
| Page Rotate | `enable_page_rotate` | off |
| Word Tracing | `enable_word_tracing` | off |

The OXR Free API supports Headers & Footers only, so the page disables the other switches while it is selected and keeps their saved values. A private deployment must be a version that supports the features you turn on. Chart to Table, Image OCR, Page Rotate and Word Tracing are sent to it only when on, as a server refuses a switch it does not know.

## The tool

`somark_parse` takes a required `path` (absolute path to the document) and an optional `outputFormats` array. It returns the parsed Markdown (capped by `markdownCapChars`, flagged `truncated`), the page/token counts, and the structured JSON when requested and within `jsonCapChars` (otherwise flagged `jsonOmitted`).

Two optional switches, which the model sets when the user asks. When omitted, the plugin page's setting applies:

- `enablePageRotate` turns sideways or upside-down pages upright before parsing. Coordinates still refer to the original page.
- `enableWordTracing` gets the coordinates of every character (`chars`). The JSON is then several times larger, so it is saved as `<document>.somark.json` beside the document, or in the temporary folder when that is not writable, and the result gives its path as `jsonFile`. An existing file is never replaced.

`notes` says when a switch had no effect: the OXR Free API ignores both, and a private deployment must support them itself.

Failures carry machine-routable codes on the tool result: `NO_API_KEY`, `DOCUMENT_NOT_FOUND`, `DOCUMENT_NOT_A_FILE`, `UNSUPPORTED_EXTENSION`, `FILE_TOO_LARGE`, `CONFIG_INVALID`, `SUBMIT_FAILED`, `TASK_FAILED`, `POLL_TIMEOUT`, `ABORTED`, `REQUEST_FAILED`, `INVALID_RESPONSE`.

## The skill

DSH has the model load a matching skill before it uses any other tool. SoMark's `somark-document-parser` skill in the user's skill folder (`~/.agents/skills`) would therefore be chosen over `somark_parse`, and it asks for a sign-in of its own. The plugin adds a skill of the same name to every session, which leads to `somark_parse`. It takes the place of the user's skill, or a copy in the project, while the plugin is on; no skill files are changed.

- A session that has already loaded the other skill keeps its text. Start a new session after installing the plugin.
- SoMark's other skills, such as image parsing and contract review, keep their own scripts and sign-in.

## Development

```sh
pnpm install
pnpm test        # vitest
pnpm run build   # compile the host plugin and Desktop client into lib/
pnpm run pack    # rebuild and generate a tarball for dsh plugin add
```

Commit the regenerated `lib/` files with source changes. A Git install uses the compiled host plugin, Desktop client, and TypeScript declarations directly.

## Known Limitations and Deferred Work

- No batch/directory parsing — one `path` per call; callers loop the tool.
- Element formats are deployment config, and the features other than page rotation and word tracing are set on the plugin page, not per call.
- No artifact persistence — the result returns content; consumers can persist via `tool/result`.
- Oversized JSON is omitted (`jsonOmitted`), not spilled.

## License

MIT
