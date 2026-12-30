window.__ModuleLoader__.load({ id: "dsh-tool-somark", factory(require) {
const module = { exports: {} };
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client/setup.jsx
var setup_exports = {};
__export(setup_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(setup_exports);
var import_react3 = __toESM(require("react"), 1);
var import_dsh_client_ui_primitives2 = require("@deepseek-ai/dsh-client-ui-primitives");

// src/services.ts
var SERVICE_PRESETS = {
  "somark-cn": "https://somark.cn/api/v1",
  "somark-global": "https://somark.ai/api/v1",
  "oxr-free": "https://free-oxr.somark.cn/api/v1"
};
var SERVICES = ["somark-cn", "somark-global", "oxr-free", "private"];
var OFFICIAL_HOSTS = /* @__PURE__ */ new Set([
  "somark.cn",
  "www.somark.cn",
  "somark.ai",
  "www.somark.ai",
  "somark.tech",
  "www.somark.tech"
]);
var OXR_BASE_URL = SERVICE_PRESETS["oxr-free"];
var OXR_HOST = "free-oxr.somark.cn";
function serviceBaseURL(service, baseURL) {
  if (service !== void 0 && service !== "private") return SERVICE_PRESETS[service];
  if (service === void 0 && !baseURL?.trim()) return SERVICE_PRESETS["somark-cn"];
  const url = URL.parse(baseURL?.trim() ?? "");
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Enter an absolute HTTP or HTTPS API base URL without credentials, a query, or a fragment.");
  }
  return url.href.replace(/\/+$/, "");
}
function tierOf(baseURL) {
  const host = URL.parse(baseURL)?.hostname.toLowerCase() ?? "";
  if (host === OXR_HOST) return "oxr";
  if (OFFICIAL_HOSTS.has(host)) return "official";
  return "private";
}
function workbenchURL(baseURL) {
  const host = URL.parse(baseURL)?.host;
  if (!host) return void 0;
  return `https://${host}/${/(^|\.)somark\.ai$/.test(host) ? "Studio" : "workbench"}`;
}

// client/features.jsx
var import_react2 = __toESM(require("react"), 1);
var import_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");

// src/features.ts
var DEFAULT_FEATURE_CONFIG = {
  enable_text_cross_page: false,
  enable_table_cross_page: false,
  enable_title_level_recognition: false,
  enable_inline_image: true,
  enable_table_image: true,
  enable_image_understanding: true,
  enable_chart_to_table: false,
  enable_image_ocr: false,
  keep_header_footer: false,
  enable_page_rotate: false,
  enable_word_tracing: false
};
var OXR_FEATURES = /* @__PURE__ */ new Set(["keep_header_footer"]);

// client/icons.jsx
var import_react = __toESM(require("react"), 1);
var PATHS = {
  "somark-cn": "M12 21s-7-6-7-11.5a7 7 0 0 1 14 0C19 15 12 21 12 21ZM14.5 9.5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  "somark-global": "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM3 12h18M12 3c2.6 2.5 4 5.6 4 9s-1.4 6.5-4 9c-2.6-2.5-4-5.6-4-9s1.4-6.5 4-9Z",
  "oxr-free": "M13 3 5 14h6l-1 7 9-11.5h-6.5L13 3Z",
  private: "M4 4h16v6.5H4zM4 13.5h16V20H4zM7.5 7.25h.01M7.5 16.75h.01M11 7.25h5.5M11 16.75h5.5",
  account: "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4.5 20.5c.8-3.7 3.8-5.5 7.5-5.5s6.7 1.8 7.5 5.5",
  key: "M9.3 11.7 3.5 17.5v3H7l1-1v-2h2v-2h2l.8-.8A5.7 5.7 0 1 0 9.3 11.7ZM16 8h.01",
  open: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  swap: "M4 8h15l-4-4M20 16H5l4 4",
  signOut: "M10 4H4v16h6M15 8l4 4-4 4M19 12H9",
  check: "m5 12.5 4.5 4.5L19 7.5",
  close: "m6 6 12 12M18 6 6 18",
  edit: "M4 20h4L19 9l-4-4L4 16v4ZM12.5 7.5l4 4",
  reset: "M4 4v5h5M4.5 9A8 8 0 1 1 4 13",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 11v5.5M12 7.5h.01",
  alert: "M12 4 2.8 20h18.4L12 4ZM12 10v4.5M12 17.2h.01",
  enable_text_cross_page: "M3 4h18M3 9h12M3 15h18M3 20h12",
  enable_table_cross_page: "M3 3h18v18H3zM3 9h18M3 15h18M9 3v18M15 3v18",
  enable_title_level_recognition: "M3 5h1M3 12h1M3 19h1M8 5h13M8 12h9M8 19h6",
  keep_header_footer: "M5 2h10l4 4v16H5zM15 2v5h4M8 9h8M8 17h8",
  enable_image_understanding: "M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M17 8a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0Z",
  enable_chart_to_table: "M3 13h3v8H3zM10.5 8h3v13h-3zM18 3h3v18h-3z",
  enable_image_ocr: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 9V7h8v2m-4-2v10m-2 0h4",
  enable_inline_image: "M3 4h18M3 20h18M3 9h5m-5 5h5m3-6h10v8H11zM11 15l4-4 3 3 1-1 2 2",
  enable_table_image: "M8 21H2V3h19v5M2 8h19M8 3v18M2 14h6m3-3h11v10H11zM11 19l4-4 3 3 1-1 3 3",
  enable_word_tracing: "M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5M8 17l4-10 4 10m-6.6-3.5h5.2",
  enable_page_rotate: "M3 11a9 9 0 1 1 2 7M3 6v5h5M9 8h6v8H9z"
};
function Icon({ name, size = 18 }) {
  return /* @__PURE__ */ import_react.default.createElement(
    "svg",
    {
      className: "somark-icon",
      viewBox: "0 0 24 24",
      width: size,
      height: size,
      "aria-hidden": "true",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.6",
      strokeLinecap: "round",
      strokeLinejoin: "round"
    },
    /* @__PURE__ */ import_react.default.createElement("path", { d: PATHS[name] })
  );
}

// client/features.jsx
var GROUPS = [
  ["layout", ["enable_text_cross_page", "enable_table_cross_page", "enable_title_level_recognition", "keep_header_footer"]],
  ["images", ["enable_image_understanding", "enable_chart_to_table", "enable_image_ocr", "enable_inline_image", "enable_table_image"]],
  ["other", ["enable_page_rotate", "enable_word_tracing"]]
];
var SLOW = /* @__PURE__ */ new Set(["enable_title_level_recognition"]);
function switchesOf(layer, fallback) {
  return Object.fromEntries(Object.entries(fallback).map(([key, value]) => [key, layer?.featureConfig?.[key] ?? value]));
}
function FeatureSettings({ form, copy, tier }) {
  const text = copy.features;
  const subscribe = (0, import_react2.useCallback)((listener) => form.subscribe(listener), [form]);
  const snapshot = (0, import_react2.useSyncExternalStore)(subscribe, (0, import_react2.useCallback)(() => form.getSnapshot(), [form]));
  const [pending, setPending] = (0, import_react2.useState)({});
  const [failed, setFailed] = (0, import_react2.useState)(false);
  const writes = (0, import_react2.useRef)(0);
  const headingId = (0, import_react2.useId)();
  const canEdit = snapshot.status === "ready" && snapshot.writable;
  const defaults = switchesOf(snapshot.base, DEFAULT_FEATURE_CONFIG);
  const values = { ...switchesOf(snapshot.value, DEFAULT_FEATURE_CONFIG), ...pending };
  const changed = Object.keys(defaults).some((key) => values[key] !== defaults[key]);
  async function write(op, shown) {
    writes.current += 1;
    setPending((previous) => ({ ...previous, ...shown }));
    setFailed(false);
    let accepted = false;
    try {
      accepted = await form.mutate([op]);
    } catch {
    }
    writes.current -= 1;
    if (!accepted) setFailed(true);
    if (writes.current === 0) setPending({});
  }
  return /* @__PURE__ */ import_react2.default.createElement("section", { className: "somark-section", "aria-labelledby": headingId }, /* @__PURE__ */ import_react2.default.createElement("div", { className: "somark-head" }, /* @__PURE__ */ import_react2.default.createElement("div", null, /* @__PURE__ */ import_react2.default.createElement("h4", { id: headingId, className: "somark-title" }, text.title), /* @__PURE__ */ import_react2.default.createElement("span", { className: "somark-hint" }, text.hint)), changed && /* @__PURE__ */ import_react2.default.createElement(
    import_dsh_client_ui_primitives.Button,
    {
      type: "button",
      variant: "ghost",
      size: "sm",
      icon: /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "reset", size: 14 }),
      disabled: !canEdit,
      onClick: () => write({ op: "unset", path: ["featureConfig"] }, defaults)
    },
    text.reset
  )), tier !== "official" && /* @__PURE__ */ import_react2.default.createElement("div", { className: "somark-notice" }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "info", size: 16 }), /* @__PURE__ */ import_react2.default.createElement("span", null, tier === "oxr" ? text.oxr : text.private)), failed && /* @__PURE__ */ import_react2.default.createElement("div", { role: "alert", className: "somark-notice", "data-tone": "error" }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: "alert", size: 16 }), /* @__PURE__ */ import_react2.default.createElement("span", null, copy.failed)), /* @__PURE__ */ import_react2.default.createElement("div", { className: "somark-groups" }, GROUPS.map(([group, keys]) => /* @__PURE__ */ import_react2.default.createElement("div", { key: group, role: "group", "aria-labelledby": `${headingId}-${group}`, className: "somark-group", "data-group": group }, /* @__PURE__ */ import_react2.default.createElement("h5", { id: `${headingId}-${group}` }, text[group]), /* @__PURE__ */ import_react2.default.createElement("div", { className: "somark-panel" }, keys.map((key) => {
    const [name, description] = text[key];
    const ignored = tier === "oxr" && !OXR_FEATURES.has(key);
    const on = values[key] && !ignored;
    return /* @__PURE__ */ import_react2.default.createElement("label", { key, className: "somark-feature", "data-on": on || void 0, "data-off-limits": ignored || !canEdit || void 0 }, /* @__PURE__ */ import_react2.default.createElement(Icon, { name: key, size: 20 }), /* @__PURE__ */ import_react2.default.createElement("span", { className: "somark-text" }, /* @__PURE__ */ import_react2.default.createElement("span", { className: "somark-name" }, name, SLOW.has(key) && /* @__PURE__ */ import_react2.default.createElement(import_dsh_client_ui_primitives.Tag, { tone: "warning" }, text.slow)), /* @__PURE__ */ import_react2.default.createElement("span", { id: `${headingId}-${key}`, className: "somark-hint" }, description)), /* @__PURE__ */ import_react2.default.createElement(
      import_dsh_client_ui_primitives.Switch,
      {
        checked: on,
        disabled: ignored || !canEdit,
        label: name,
        describedBy: `${headingId}-${key}`,
        onChange: (next) => write({ op: "set", path: ["featureConfig", key], value: next }, { [key]: next })
      }
    ));
  }))))));
}

// client/labels.js
var labels = {
  zh: {
    title: "\u9009\u62E9\u6587\u6863\u89E3\u6790\u670D\u52A1",
    field: "\u89E3\u6790\u670D\u52A1",
    fieldHint: "\u6587\u6863\u5C06\u53D1\u9001\u81F3\u6240\u9009\u670D\u52A1\u8FDB\u884C\u89E3\u6790\u3002",
    close: "\u5173\u95ED",
    cancel: "\u53D6\u6D88",
    save: "\u4FDD\u5B58",
    start: "\u5F00\u59CB\u4F7F\u7528",
    saving: "\u4FDD\u5B58\u4E2D",
    saved: "\u5DF2\u4FDD\u5B58",
    current: "\u5F53\u524D",
    notInUse: "\u672A\u542F\u7528",
    address: (url) => `\u63A5\u53E3\u5730\u5740\uFF1A${url}`,
    privateAddress: "\u63A5\u53E3\u5730\u5740\uFF08baseURL\uFF09",
    free: "\u65E0\u9700\u767B\u5F55\u6216 API Key\uFF0C\u53EF\u76F4\u63A5\u4F7F\u7528\u3002\u652F\u6301 PDF \u548C\u56FE\u7247\uFF0C\u5355\u4E2A\u6587\u4EF6\u4E0D\u8D85\u8FC7 10 MB\u300120 \u9875\u3002",
    connection: "\u8FDE\u63A5\u65B9\u5F0F",
    connectionLabel: "\u9009\u62E9\u8FDE\u63A5 SoMark \u7684\u65B9\u5F0F",
    viaLogin: "\u8D26\u53F7\u767B\u5F55",
    viaKey: "API Key",
    inUse: "\u4F7F\u7528\u4E2D",
    signedOut: "\u672A\u767B\u5F55",
    loginIntro: "\u5728\u6D4F\u89C8\u5668\u4E2D\u767B\u5F55\u5E76\u9009\u62E9\u9879\u76EE\uFF0C\u89E3\u6790\u7528\u91CF\u8BA1\u5165\u8BE5\u9879\u76EE\uFF0C\u65E0\u9700\u590D\u5236 API Key\u3002",
    signIn: "\u767B\u5F55\u5E76\u9009\u62E9\u9879\u76EE",
    starting: "\u6B63\u5728\u6253\u5F00\u767B\u5F55\u9875\u2026",
    waiting: "\u8BF7\u5728\u6D4F\u89C8\u5668\u4E2D\u767B\u5F55\u5E76\u9009\u62E9\u9879\u76EE",
    code: "\u8BF7\u6838\u5BF9\u767B\u5F55\u9875\u663E\u793A\u7684\u8BF7\u6C42\u7801\uFF1A",
    openPage: "\u6253\u5F00\u767B\u5F55\u9875",
    openPageHint: "\u82E5\u6D4F\u89C8\u5668\u672A\u81EA\u52A8\u6253\u5F00\uFF0C\u8BF7\u70B9\u51FB\u300C\u6253\u5F00\u767B\u5F55\u9875\u300D\u3002",
    signedIn: "\u5DF2\u767B\u5F55",
    project: (name) => `\u9879\u76EE\uFF1A${name}`,
    switchProject: "\u5207\u6362\u9879\u76EE",
    signOut: "\u9000\u51FA\u767B\u5F55",
    keyNewer: "API Key \u7684\u914D\u7F6E\u65F6\u95F4\u8F83\u665A\uFF0C\u5F53\u524D\u4F7F\u7528 API Key\u3002\u91CD\u65B0\u767B\u5F55\u540E\u5C06\u4F7F\u7528\u8D26\u53F7\u767B\u5F55\u3002",
    loginNewer: "\u8D26\u53F7\u767B\u5F55\u7684\u914D\u7F6E\u65F6\u95F4\u8F83\u665A\uFF0C\u5F53\u524D\u4F7F\u7528\u8D26\u53F7\u767B\u5F55\u3002\u4FDD\u5B58\u65B0\u7684 API Key \u540E\u5C06\u4F7F\u7528 API Key\u3002",
    keyConfigured: "API Key \u5DF2\u914D\u7F6E",
    keyStored: "\u4FDD\u5B58\u5728\u672C\u673A\uFF0C\u4EC5\u7528\u4E8E\u6240\u9009\u670D\u52A1\u3002",
    replaceKey: "\u66F4\u6362",
    keyPlaceholder: "\u8F93\u5165\u6240\u9009\u7AD9\u70B9\u7684 API Key",
    newKey: "\u8F93\u5165\u65B0\u7684 API Key",
    getKey: "\u83B7\u53D6 API Key",
    keyEnvironment: "\u4E5F\u53EF\u901A\u8FC7\u73AF\u5883\u53D8\u91CF SOMARK_API_KEY \u914D\u7F6E\u3002",
    optionalKey: "API Key\uFF08\u9009\u586B\uFF09",
    switchTitle: (name) => `\u5207\u6362\u5230 ${name}\uFF1F`,
    switchIntro: (name) => `\u5F53\u524D\u670D\u52A1\u4E3A ${name}\u3002\u5207\u6362\u524D\u5C06\u6267\u884C\u4EE5\u4E0B\u64CD\u4F5C\uFF1A`,
    switchSignOut: "\u9000\u51FA\u5F53\u524D\u8D26\u53F7\u767B\u5F55\uFF0C\u5E76\u64A4\u9500\u670D\u52A1\u7AEF\u6388\u6743",
    switchKey: "\u5220\u9664\u672C\u673A\u4FDD\u5B58\u7684 API Key\uFF08SoMark \u5E73\u53F0\u4E0A\u7684 API Key \u4E0D\u53D7\u5F71\u54CD\uFF09",
    switchThenLogin: "\u7136\u540E\u6253\u5F00\u6D4F\u89C8\u5668\uFF0C\u767B\u5F55\u65B0\u7684\u670D\u52A1\u3002",
    switchEnv: "\u73AF\u5883\u53D8\u91CF SOMARK_API_KEY \u4E0D\u53D7\u5F71\u54CD\u3002",
    switchConfirm: "\u9000\u51FA\u5E76\u5207\u6362",
    switchConfirmLogin: "\u9000\u51FA\u5E76\u767B\u5F55",
    invalidURL: "\u8BF7\u8F93\u5165\u6709\u6548\u7684 HTTP \u6216 HTTPS \u63A5\u53E3\u670D\u52A1\u5730\u5740\u3002",
    failed: "\u4FDD\u5B58\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002",
    unavailable: "\u5F53\u524D\u914D\u7F6E\u4E0D\u53EF\u7F16\u8F91\u3002",
    requestFailed: "\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8BF7\u91CD\u8BD5\u3002",
    noAnswer: "\u672A\u6536\u5230\u767B\u5F55\u7ED3\u679C\uFF0C\u8BF7\u91CD\u8BD5\u3002",
    why: {
      refused: "SoMark \u672A\u63A5\u53D7\u672C\u6B21\u767B\u5F55\u8BF7\u6C42\uFF0C\u8BE5\u7AD9\u70B9\u53EF\u80FD\u5C1A\u672A\u5F00\u901A DSH \u8D26\u53F7\u767B\u5F55\u3002\u8BF7\u6539\u7528 API Key\u3002",
      unreachable: "\u65E0\u6CD5\u8FDE\u63A5 SoMark \u767B\u5F55\u670D\u52A1\uFF0C\u8BF7\u68C0\u67E5\u7F51\u7EDC\u540E\u91CD\u8BD5\u3002",
      denied: "\u6388\u6743\u8BF7\u6C42\u5DF2\u5728\u6D4F\u89C8\u5668\u4E2D\u88AB\u62D2\u7EDD\u3002",
      expired: "\u767B\u5F55\u9875\u5DF2\u8FC7\u671F\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u3002",
      unsupported: "\u8BE5\u7AD9\u70B9\u6682\u4E0D\u652F\u6301\u8D26\u53F7\u767B\u5F55\uFF0C\u8BF7\u6539\u7528 API Key\u3002",
      config: "\u767B\u5F55\u5730\u5740\u914D\u7F6E\u65E0\u6548\uFF0C\u8BF7\u68C0\u67E5 SOMARK_AUTH_ORIGIN\u3002",
      busy: "\u5DF2\u6709\u767B\u5F55\u6B63\u5728\u8FDB\u884C\uFF0C\u8BF7\u5148\u5B8C\u6210\u8BE5\u767B\u5F55\u3002",
      ended: "\u767B\u5F55\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u767B\u5F55\u3002",
      other: "\u767B\u5F55\u672A\u5B8C\u6210\uFF0C\u8BF7\u91CD\u8BD5\u3002"
    },
    "somark-cn": "SoMark API \u56FD\u5185\u7AD9",
    "somark-global": "SoMark API \u6D77\u5916\u7AD9",
    "oxr-free": "OXR Free API",
    private: "\u79C1\u6709\u5316\u90E8\u7F72",
    about: {
      "somark-cn": "\u9002\u7528\u4E8E\u4E2D\u56FD\u5927\u9646",
      "somark-global": "\u9002\u7528\u4E8E\u4E2D\u56FD\u5927\u9646\u4EE5\u5916",
      "oxr-free": "\u65E0\u9700\u767B\u5F55\uFF0C\u9002\u7528\u4E8E\u5C0F\u6587\u4EF6",
      private: "\u8FDE\u63A5\u81EA\u884C\u90E8\u7F72\u7684 SoMark \u670D\u52A1"
    },
    features: {
      title: "\u7279\u8272\u529F\u80FD",
      hint: "\u81EA\u52A8\u4FDD\u5B58\uFF0C\u4E0B\u6B21\u89E3\u6790\u65F6\u751F\u6548\u3002",
      reset: "\u6062\u590D\u9ED8\u8BA4",
      oxr: "OXR Free API \u4EC5\u652F\u6301\u300C\u4FDD\u7559\u9875\u7709\u9875\u811A\u300D\u3002\u5176\u4ED6\u529F\u80FD\u7684\u8BBE\u7F6E\u4F1A\u4FDD\u7559\uFF0C\u4F7F\u7528 SoMark API \u65F6\u751F\u6548\u3002",
      private: "\u79C1\u6709\u5316\u90E8\u7F72\u7684\u7248\u672C\u9700\u652F\u6301\u6240\u5F00\u542F\u7684\u529F\u80FD\uFF0C\u5426\u5219\u89E3\u6790\u53EF\u80FD\u5931\u8D25\u3002",
      layout: "\u7248\u9762\u8FD8\u539F",
      images: "\u56FE\u50CF\u89E3\u6790",
      other: "\u5176\u4ED6\u8BBE\u7F6E",
      slow: "\u8017\u65F6\u8F83\u957F",
      enable_text_cross_page: ["\u6587\u5B57\u8DE8\u9875\u62FC\u63A5", "\u8DE8\u9875\u3001\u8DE8\u680F\u6587\u672C\u5408\u4E8C\u4E3A\u4E00"],
      enable_table_cross_page: ["\u8868\u683C\u8DE8\u9875\u62FC\u63A5", "\u8DE8\u9875\u8868\u683C\u5408\u4E8C\u4E3A\u4E00"],
      enable_title_level_recognition: ["\u6807\u9898\u5C42\u7EA7\u8BC6\u522B", "\u667A\u80FD\u8BC6\u522B\u6807\u9898\u7B49\u7EA7\uFF0C\u8FD8\u539F\u6587\u6863\u7ED3\u6784"],
      keep_header_footer: ["\u4FDD\u7559\u9875\u7709\u9875\u811A", "\u5728\u89E3\u6790\u7ED3\u679C\u4E2D\u4FDD\u7559\u9875\u7709\u548C\u9875\u811A"],
      enable_image_understanding: ["\u56FE\u7247\u7406\u89E3", "\u5C06\u56FE\u7247\u5185\u5BB9\u8F6C\u5316\u4E3A\u6587\u5B57\u63CF\u8FF0"],
      enable_chart_to_table: ["\u6570\u636E\u56FE\u8F6C\u8868", "\u5C06\u6570\u636E\u56FE\u8F6C\u4E3A\u8868\u683C"],
      enable_image_ocr: ["\u56FE\u5185\u6587\u5B57\u8BC6\u522B", "\u8BC6\u522B\u5E76\u63D0\u53D6\u56FE\u7247\u4E2D\u7684\u6587\u5B57"],
      enable_inline_image: ["\u884C\u5185\u56FE\u7247\u8FD8\u539F", "\u8FD4\u56DE\u6587\u5B57\u6BB5\u843D\u4E2D\u7684\u5D4C\u5165\u5F0F\u56FE\u7247"],
      enable_table_image: ["\u8868\u4E2D\u56FE\u7247\u8FD8\u539F", "\u8FD4\u56DE\u8868\u683C\u5355\u5143\u683C\u4E2D\u7684\u5D4C\u5165\u5F0F\u56FE\u7247"],
      enable_page_rotate: ["\u9875\u9762\u65B9\u5411\u77EB\u6B63", "\u89E3\u6790\u524D\u81EA\u52A8\u77EB\u6B63\u6A2A\u7F6E\u6216\u5012\u7F6E\u7684\u9875\u9762"],
      enable_word_tracing: ["\u5B57\u7B26\u7EA7\u56DE\u6EAF", "\u8FD4\u56DE\u6BCF\u4E2A\u5B57\u7B26\u7684\u5750\u6807\uFF0CJSON \u53E6\u5B58\u4E3A\u6587\u4EF6"]
    }
  },
  en: {
    title: "Choose a document parsing service",
    field: "Parsing service",
    fieldHint: "Documents are sent to the selected service for parsing.",
    close: "Close",
    cancel: "Cancel",
    save: "Save",
    start: "Start using it",
    saving: "Saving",
    saved: "Saved",
    current: "Current",
    notInUse: "Not in use yet",
    address: (url) => `API address: ${url}`,
    privateAddress: "API address (baseURL)",
    free: "Ready to use, with no sign-in or API key. PDF and images only, up to 10 MB and 20 pages per file.",
    connection: "Connection",
    connectionLabel: "How to connect to SoMark",
    viaLogin: "Account sign-in",
    viaKey: "API key",
    inUse: "In use",
    signedOut: "Not signed in",
    loginIntro: "Sign in in the browser and choose a project. Parsing counts against that project; no key to copy.",
    signIn: "Sign in and choose a project",
    starting: "Opening the sign-in page\u2026",
    waiting: "Sign in in the browser and choose a project",
    code: "Check that the sign-in page shows this code:",
    openPage: "Open the sign-in page",
    openPageHint: "If the browser did not open, use \u201COpen the sign-in page\u201D.",
    signedIn: "Signed in",
    project: (name) => `Project: ${name}`,
    switchProject: "Switch project",
    signOut: "Sign out",
    keyNewer: "The API key was saved later, so it is in use. Sign in again to use the account instead.",
    loginNewer: "The account was signed in later, so it is in use. Save a new API key to use the key instead.",
    keyConfigured: "API key configured",
    keyStored: "Saved on this machine and used for the selected service only.",
    replaceKey: "Replace",
    keyPlaceholder: "Enter the API key for this site",
    newKey: "Enter a new API key",
    getKey: "Get an API key",
    keyEnvironment: "You can also set SOMARK_API_KEY.",
    optionalKey: "API key (optional)",
    switchTitle: (name) => `Switch to ${name}?`,
    switchIntro: (name) => `You are using ${name}. Before switching:`,
    switchSignOut: "You are signed out (the authorization is revoked on the server too)",
    switchKey: "The API key saved on this machine is removed (it is not revoked on SoMark)",
    switchThenLogin: "Then the browser opens to sign in to the new service.",
    switchEnv: "The SOMARK_API_KEY environment variable is not affected.",
    switchConfirm: "Sign out and switch",
    switchConfirmLogin: "Sign out and sign in",
    invalidURL: "Enter a valid HTTP or HTTPS API address.",
    failed: "Could not save. Please try again.",
    unavailable: "This configuration is read-only.",
    requestFailed: "The operation did not complete. Please try again.",
    noAnswer: "No sign-in result arrived. Please try again.",
    why: {
      refused: "SoMark did not accept this sign-in request; account sign-in for DSH may not be open on this site yet. Use an API key for now.",
      unreachable: "Could not reach the SoMark sign-in service. Check the network and try again.",
      denied: "You declined the authorization in the browser.",
      expired: "The sign-in page expired. Please sign in again.",
      unsupported: "This site does not support account sign-in yet. Use an API key.",
      config: "The sign-in address is not valid. Check SOMARK_AUTH_ORIGIN.",
      busy: "Another sign-in is in progress. Finish it first.",
      ended: "The sign-in has ended. Please sign in again.",
      other: "The sign-in did not complete. Please try again."
    },
    "somark-cn": "SoMark API (China)",
    "somark-global": "SoMark API (Global)",
    "oxr-free": "OXR Free API",
    private: "Private deployment",
    about: {
      "somark-cn": "For mainland China",
      "somark-global": "For regions outside mainland China",
      "oxr-free": "No sign-in, for small files",
      private: "Connect to your own SoMark deployment"
    },
    features: {
      title: "Features",
      hint: "Saved automatically and used from the next parse.",
      reset: "Restore defaults",
      oxr: "The OXR Free API supports \u201CHeaders & Footers\u201D only. Your other choices are kept and apply when you use the SoMark API.",
      private: "The private deployment must be a version that supports the features you turn on; otherwise parsing may fail.",
      layout: "Structure",
      images: "Images & Charts",
      other: "Advanced",
      slow: "Slower",
      enable_text_cross_page: ["Cross-Page Text", "Join text split across pages or columns"],
      enable_table_cross_page: ["Cross-Page Tables", "Combine tables that continue onto the next page"],
      enable_title_level_recognition: ["Heading Levels", "Detect heading levels to restore the outline"],
      keep_header_footer: ["Headers & Footers", "Keep page headers and footers in the result"],
      enable_image_understanding: ["Image Description", "Describe what each image shows"],
      enable_chart_to_table: ["Chart to Table", "Extract chart values into a table"],
      enable_image_ocr: ["Image OCR", "Extract the text inside images"],
      enable_inline_image: ["Inline Images", "Return images embedded in paragraphs"],
      enable_table_image: ["Table Images", "Return images embedded in table cells"],
      enable_page_rotate: ["Page Rotate", "Turn sideways or upside-down pages upright"],
      enable_word_tracing: ["Word Tracing", "Locate every character; the JSON is saved as a file"]
    }
  }
};

// client/setup.css
var setup_default = "/* The plugin page follows DSH's own settings: gray panels, hairline rows, theme variables only. */\n.somark-form { display: grid; gap: 20px; min-width: 0; }\n.somark-page { display: grid; gap: 28px; container: somark / inline-size; color: var(--dsw-alias-label-primary); }\n.somark-section { display: grid; gap: 12px; min-width: 0; margin: 0; padding: 0; border: 0; }\n.somark-head { display: flex; align-items: center; justify-content: space-between; gap: 8px 16px; flex-wrap: wrap; min-height: 28px; }\n.somark-head > div { display: grid; gap: 2px; min-width: 0; }\n.somark-title { margin: 0; font-size: 14px; line-height: 20px; font-weight: 500; }\n.somark-hint { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }\n.somark-error { font-size: 12px; line-height: 18px; color: var(--dsw-alias-state-error-primary); }\n.somark-icon { flex: none; display: block; }\n.somark-panel { min-width: 0; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-module-platform); }\n\n/* Service cards */\n.somark-services { display: grid; gap: 8px; }\n@container somark (min-width: 480px) { .somark-services { grid-template-columns: 1fr 1fr; } }\n@container somark (min-width: 860px) { .somark-services { grid-template-columns: repeat(4, 1fr); } }\n.somark-service {\n  position: relative; display: grid; grid-template-columns: auto 1fr 16px; gap: 2px 10px; align-items: center; align-content: start;\n  padding: 12px; border-radius: var(--dsw-radius-md); cursor: pointer;\n  background: var(--dsw-alias-bg-module-platform); box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l2); transition: box-shadow 120ms ease;\n}\n.somark-service input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: inherit; }\n.somark-service > .somark-icon { color: var(--dsw-alias-label-secondary); }\n.somark-service .somark-hint { grid-column: 2 / -1; }\n.somark-service:has(input:disabled) { cursor: default; opacity: 0.6; }\n.somark-service:has(input:checked) { box-shadow: inset 0 0 0 1.5px var(--dsw-alias-state-business-primary); }\n.somark-service:has(input:checked) > .somark-icon { color: var(--dsw-alias-state-business-primary); }\n.somark-service:has(input:focus-visible) { outline: 2px solid var(--dsw-alias-state-business-primary); outline-offset: 2px; }\n@media (hover: hover) { .somark-service:not(:has(input:checked), :has(input:disabled)):hover { box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l4); } }\n\n/* One state or setting: icon, text, and what can be done about it */\n.somark-row { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 16px; }\n.somark-row > .somark-icon { color: var(--dsw-alias-label-secondary); }\n.somark-text { flex: 1 1 200px; display: grid; gap: 2px; min-width: 0; }\n.somark-name { display: flex; align-items: center; gap: 4px 8px; flex-wrap: wrap; font-size: 13px; line-height: 20px; font-weight: 500; }\n.somark-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }\n.somark-actions-end { justify-content: flex-end; }\n.somark-code { font-size: 18px; line-height: 24px; font-weight: 600; letter-spacing: 2px; user-select: all; }\n.somark-link { display: inline-flex; align-items: center; gap: 4px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-state-business-primary); text-decoration: none; }\n.somark-link:hover { text-decoration: underline; }\n.somark-field { display: grid; gap: 6px; padding: 14px 16px; }\n.somark-field > label { font-size: 13px; line-height: 20px; font-weight: 500; }\n.somark-panel > * + * { border-top: 0.5px solid var(--dsw-alias-border-l2); }\n.somark-notice { display: flex; gap: 8px; align-items: flex-start; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }\n.somark-notice > .somark-icon { margin-top: 1px; }\n.somark-panel > .somark-notice { padding: 10px 16px; }\n.somark-notice[data-tone='error'] { color: var(--dsw-alias-state-error-primary); }\n\n/* Feature switches */\n.somark-groups { display: grid; gap: 16px; align-items: start; }\n@container somark (min-width: 680px) {\n  .somark-groups { grid-template-columns: 1fr 1fr; }\n  .somark-group[data-group='images'] { grid-area: 1 / 2 / span 2; }\n}\n.somark-group { display: grid; gap: 6px; min-width: 0; }\n.somark-group > h5 { margin: 0; font-size: 12px; line-height: 18px; font-weight: 500; color: var(--dsw-alias-label-secondary); }\n.somark-feature { display: flex; align-items: center; gap: 12px; padding: 10px 16px; cursor: pointer; }\n.somark-feature > .somark-icon { color: var(--dsw-alias-label-tertiary); transition: color 120ms ease; }\n.somark-feature[data-on] > .somark-icon { color: var(--dsw-alias-state-business-primary); }\n.somark-feature .somark-text { flex: 1; }\n.somark-feature[data-off-limits] { cursor: default; }\n.somark-feature[data-off-limits] > :not(button) { opacity: 0.5; }\n\n.somark-only-spoken { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }\n.somark-confirm { display: grid; gap: 8px; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }\n.somark-confirm ul { display: grid; gap: 4px; margin: 0; padding-inline-start: 18px; }\n.somark-confirm .somark-actions { margin-top: 8px; }\n";

// client/setup.jsx
var packageName = "dsh-tool-somark";
var entryId = "tool-somark";
var ANSWER_TIMEOUT_MS = 2e4;
function validAddress(service, baseURL) {
  try {
    return serviceBaseURL(service || void 0, baseURL);
  } catch {
    return void 0;
  }
}
function signInOf(config, site) {
  const status = config.signInStatus?.[site];
  return status?.state ? status : void 0;
}
function ExternalLink({ href, children }) {
  return /* @__PURE__ */ import_react3.default.createElement("a", { className: "somark-link", href, target: "_blank", rel: "noopener noreferrer" }, children, /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "open", size: 13 }));
}
function Notice({ tone, children }) {
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-notice", "data-tone": tone, role: tone === "error" ? "alert" : void 0 }, /* @__PURE__ */ import_react3.default.createElement(Icon, { name: tone === "error" ? "alert" : "info", size: 16 }), /* @__PURE__ */ import_react3.default.createElement("span", null, children));
}
function StateRow({ icon, name, hint, children }) {
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-row" }, icon, /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-text" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-name" }, name), hint && /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, hint)), children && /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-actions" }, children));
}
var REQUEST_FIELDS = { signIn: "loginAttempt", signOut: "logoutAttempt" };
function ServiceSettings({ form, settings, onDismiss, onSaved }) {
  const copy = document.documentElement.lang.toLowerCase().startsWith("zh") ? labels.zh : labels.en;
  const subscribe = (0, import_react3.useCallback)((listener) => form.subscribe(listener), [form]);
  const read = (0, import_react3.useCallback)(() => form.getSnapshot(), [form]);
  const snapshot = (0, import_react3.useSyncExternalStore)(subscribe, read);
  const subscribeSettings = (0, import_react3.useCallback)((listener) => settings.subscribe(listener), [settings]);
  const readSettings = (0, import_react3.useCallback)(() => settings.getSnapshot(), [settings]);
  const view = (0, import_react3.useSyncExternalStore)(subscribeSettings, readSettings).view;
  const [draft, setDraft] = (0, import_react3.useState)();
  const [status, setStatus] = (0, import_react3.useState)("");
  const [keyDraft, setKeyDraft] = (0, import_react3.useState)("");
  const [replacingKey, setReplacingKey] = (0, import_react3.useState)(false);
  const [method, setMethod] = (0, import_react3.useState)();
  const [request, setRequest] = (0, import_react3.useState)();
  const [engaged, setEngaged] = (0, import_react3.useState)(false);
  const [switching, setSwitching] = (0, import_react3.useState)();
  const [choice, setChoice] = (0, import_react3.useState)();
  const applyCount = (0, import_react3.useRef)(0);
  const serviceId = (0, import_react3.useId)();
  const urlId = (0, import_react3.useId)();
  const keyId = (0, import_react3.useId)();
  const methodId = (0, import_react3.useId)();
  const current = snapshot.value ?? {};
  const activation = onDismiss !== void 0;
  const defaultService = activation || snapshot.value === void 0 ? "" : "somark-cn";
  const currentService = current.service || (current.baseURL ? Object.keys(SERVICE_PRESETS).find((service2) => SERVICE_PRESETS[service2] === current.baseURL) ?? "private" : defaultService);
  const currentAddress = validAddress(currentService, current.baseURL);
  const settled = choice?.storedAt !== void 0 && (choice.storedAt !== snapshot.revision || choice.service === currentService);
  const applying = settled ? void 0 : choice?.service;
  const inEffect = applying ?? currentService;
  const service = draft?.service ?? inEffect;
  const isPreset = Object.values(SERVICE_PRESETS).includes(current.baseURL);
  const storedURL = current.baseURL && (currentService === "private" || !isPreset) ? current.baseURL : "";
  const privateURL = draft?.privateURL ?? storedURL;
  const baseURL = service === "private" ? privateURL : SERVICE_PRESETS[service] ?? "";
  const address = validAddress(service, baseURL);
  const free = address === SERVICE_PRESETS["oxr-free"];
  const official = service === "somark-cn" || service === "somark-global";
  const site = service === "somark-global" ? "global" : "cn";
  const storedKey = view?.namespaces.find((row) => row.ns === entryId)?.secrets?.some((secret) => secret.path.length === 1 && secret.path[0] === "apiKey" && secret.set);
  const keyAddress = storedKey ? current.apiKeyBaseURL || currentAddress : void 0;
  const keyConfigured = keyAddress !== void 0 && keyAddress === address;
  const tier = service === "private" ? address ? tierOf(address) : "private" : free ? "oxr" : "official";
  const saving = status === "saving";
  const editable = snapshot.status === "ready" && snapshot.writable && !saving;
  const signIn = official ? signInOf(current, site) : void 0;
  const signedIn = signIn?.state === "signed-in" || signIn?.state === "failed" && signIn.signedInAt > 0;
  const loginInUse = signedIn && (!keyConfigured || (signIn.signedInAt ?? 0) >= (current.apiKeySavedAt ?? 0));
  const inUse = loginInUse ? "login" : keyConfigured ? "key" : void 0;
  const shownMethod = method ?? inUse ?? "login";
  const reported = signIn?.updated ?? 0;
  const waitingForPlugin = request !== void 0 && !request.timedOut;
  const keyShown = service === "private" || official && shownMethod === "key";
  const nextKey = keyShown && !free ? keyDraft.trim() : "";
  const typedURL = privateURL.trim();
  const savedURL = inEffect === "private" ? validAddress("private", storedURL) ?? storedURL.trim() : "";
  const urlChanged = service === "private" && (address ?? typedURL) !== savedURL;
  const entered = nextKey !== "" || urlChanged && typedURL !== "";
  const startsFree = activation && service === "oxr-free";
  const canSave = editable && applying === void 0 && (entered || startsFree) && (service !== "private" || typedURL !== "");
  const canCancel = entered || urlChanged || keyShown && replacingKey;
  const currentSite = currentService === "somark-global" ? "global" : "cn";
  const currentSignIn = currentService === "somark-cn" || currentService === "somark-global" ? signInOf(current, currentSite) : void 0;
  const currentLogin = applying === void 0 && (currentSignIn?.state === "signed-in" || currentSignIn?.state === "pending" || currentSignIn?.state === "failed" && currentSignIn.signedInAt > 0) || waitingForPlugin && request.kind === "signIn";
  const currentKey = storedKey && applying === void 0;
  (0, import_react3.useEffect)(() => {
    if (!settled) return;
    setChoice(void 0);
    const { revision, value } = form.getSnapshot();
    setDraft((previous) => previous && { ...previous, revision, base: { service: value?.service, baseURL: value?.baseURL } });
  }, [settled]);
  (0, import_react3.useEffect)(() => {
    const late = signIn?.state === "signed-out";
    setRequest((previous) => previous === void 0 || previous.seen === reported || late && previous.kind === "signIn" ? previous : void 0);
  }, [reported]);
  (0, import_react3.useEffect)(() => {
    if (request === void 0 || request.timedOut) return void 0;
    const timer = setTimeout(() => {
      setRequest((previous) => previous === request ? { ...previous, timedOut: true } : previous);
    }, ANSWER_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [request]);
  (0, import_react3.useEffect)(() => {
    if (engaged && signIn?.state === "signed-in") {
      setEngaged(false);
      onSaved?.();
    }
  }, [engaged, signIn?.state]);
  if (activation && (current.service || current.baseURL) && !engaged) return null;
  function resetDraft() {
    setDraft(void 0);
    setKeyDraft("");
    setReplacingKey(false);
  }
  function startDraft(next) {
    return {
      revision: snapshot.revision,
      base: { service: current.service, baseURL: current.baseURL },
      ...draft,
      ...next
    };
  }
  function expectedRevision() {
    const latest = form.getSnapshot();
    if (draft === void 0) return latest.revision;
    const untouched = latest.value?.service === draft.base.service && latest.value?.baseURL === draft.base.baseURL;
    return untouched ? latest.revision : draft.revision;
  }
  function cancel() {
    if (activation) setDraft((previous) => previous && { ...previous, privateURL: "" });
    else setDraft(void 0);
    setKeyDraft("");
    setReplacingKey(false);
    setStatus("");
  }
  function serviceOps(next, url) {
    const ops = [{ op: "set", path: ["service"], value: next }];
    if (next === "private") ops.push({ op: "set", path: ["baseURL"], value: url });
    else if (!storedURL) ops.push({ op: "set", path: ["baseURL"], value: SERVICE_PRESETS[next] });
    return ops;
  }
  async function write(opsNow, revisionNow) {
    for (let tries = 0; tries < 3; tries += 1) {
      const ops = opsNow();
      if (ops.length === 0) return false;
      if (await form.mutate(ops, revisionNow?.())) return true;
    }
    return false;
  }
  function selectService(next) {
    if (next !== inEffect && (currentLogin || currentKey)) {
      setSwitching(next);
      return;
    }
    choose(next);
  }
  function choose(next) {
    resetDraft();
    setMethod(void 0);
    setRequest(void 0);
    setStatus("");
    if (activation || next === "private" && !storedURL) setDraft(startDraft({ service: next, privateURL }));
    else if (next !== inEffect) void applyService(next);
  }
  async function applyService(next, ending = []) {
    applyCount.current += 1;
    const count = applyCount.current;
    setChoice({ service: next });
    let accepted = false;
    try {
      accepted = await write(() => count === applyCount.current ? [...ending, ...serviceOps(next, storedURL)] : ending);
    } catch {
    }
    if (count !== applyCount.current) return void 0;
    setChoice(accepted ? { service: next, storedAt: form.getSnapshot().revision } : void 0);
    setStatus(accepted ? "saved" : "failed");
    return accepted;
  }
  async function confirmSwitch() {
    const next = switching;
    setSwitching(void 0);
    if (!editable || next === void 0) return;
    const nextSite = next === "somark-global" ? "global" : next === "somark-cn" ? "cn" : "";
    const ending = [
      { op: "unset", path: ["apiKey"] },
      { op: "unset", path: ["apiKeyBaseURL"] },
      { op: "unset", path: ["apiKeySavedAt"] },
      { op: "set", path: ["loginSite"], value: nextSite },
      { op: "set", path: ["switchAttempt"], value: String(Date.now()) }
    ];
    resetDraft();
    setMethod(void 0);
    setStatus("");
    setRequest(nextSite ? { kind: "signIn", seen: signInOf(current, nextSite)?.updated ?? 0 } : void 0);
    if (next !== "private" || storedURL) {
      if (await applyService(next, ending) === false) setRequest(void 0);
      return;
    }
    setDraft(startDraft({ service: next, privateURL }));
    if (await write(() => ending).catch(() => false)) return;
    setDraft(void 0);
    setStatus("failed");
  }
  async function ask(kind) {
    if (!editable || !official) return;
    const ops = [
      { op: "set", path: ["loginSite"], value: site },
      { op: "set", path: [REQUEST_FIELDS[kind]], value: String(Date.now()) }
    ];
    if (kind === "signIn") ops.unshift(...serviceOps(service, address));
    setStatus("");
    setRequest({ kind, seen: reported });
    try {
      const revision = kind === "signIn" && applying === void 0 ? expectedRevision : void 0;
      if (!await write(() => ops, revision)) throw new Error("Configuration write rejected");
      if (kind === "signIn") {
        resetDraft();
        if (activation) setEngaged(true);
      }
    } catch {
      setDraft((previous) => previous && { ...previous, revision: form.getSnapshot().revision });
      setRequest(void 0);
      setStatus("requestFailed");
    }
  }
  async function save(event) {
    event.preventDefault();
    if (!canSave) return;
    if (address === void 0) {
      setStatus("invalidURL");
      return;
    }
    setStatus("saving");
    try {
      const ops = serviceOps(service, address);
      if (nextKey) {
        ops.push({ op: "set", path: ["apiKey"], value: nextKey });
        ops.push({ op: "set", path: ["apiKeyBaseURL"], value: address });
        ops.push({ op: "set", path: ["apiKeySavedAt"], value: Math.floor(Date.now() / 1e3) });
      } else if (keyAddress && !current.apiKeyBaseURL) {
        ops.push({ op: "set", path: ["apiKeyBaseURL"], value: keyAddress });
      }
      if (!await write(() => ops, expectedRevision)) throw new Error("Configuration write rejected");
      resetDraft();
      setMethod(void 0);
      setEngaged(false);
      setStatus("saved");
      onSaved?.();
    } catch {
      setDraft((previous) => previous && { ...previous, revision: form.getSnapshot().revision });
      setStatus("failed");
    }
  }
  const inUseTag = /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Tag, { tone: "success" }, copy.inUse);
  let loginProblem;
  if (request?.timedOut) loginProblem = copy.noAnswer;
  else if (status === "requestFailed") loginProblem = copy.requestFailed;
  else if (!waitingForPlugin && signIn?.state === "failed") loginProblem = copy.why[signIn.reason] ?? copy.why.other;
  else if (!waitingForPlugin && signIn?.state === "signed-out" && signIn.reason === "ended") loginProblem = copy.why.ended;
  const problemDetail = loginProblem && signIn?.state === "failed" && signIn.reason === "refused" ? signIn.detail : void 0;
  const accountIcon = /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "account", size: 20 });
  const keyIcon = /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "key", size: 20 });
  const small = { type: "button", variant: "ghost", size: "sm" };
  let loginState;
  if (waitingForPlugin && request.kind === "signIn") {
    loginState = /* @__PURE__ */ import_react3.default.createElement(StateRow, { icon: /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.StateDot, { state: "ongoing" }), name: copy.starting });
  } else if (signIn?.state === "pending") {
    loginState = /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement(StateRow, { icon: /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.StateDot, { state: "ongoing" }), name: copy.waiting, hint: signIn.url && copy.openPageHint }, signIn.url && /* @__PURE__ */ import_react3.default.createElement(ExternalLink, { href: signIn.url }, copy.openPage)), signIn.code && /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-row" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, copy.code), /* @__PURE__ */ import_react3.default.createElement("strong", { className: "somark-code" }, signIn.code)));
  } else if (signedIn) {
    loginState = /* @__PURE__ */ import_react3.default.createElement(
      StateRow,
      {
        icon: accountIcon,
        name: /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, copy.signedIn, loginInUse && inUseTag),
        hint: signIn.project && copy.project(signIn.project)
      },
      /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { ...small, icon: /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "swap", size: 14 }), onClick: () => ask("signIn"), disabled: !editable || waitingForPlugin }, copy.switchProject),
      /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { ...small, icon: /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "signOut", size: 14 }), onClick: () => ask("signOut"), disabled: !editable || waitingForPlugin }, copy.signOut)
    );
  } else {
    loginState = /* @__PURE__ */ import_react3.default.createElement(StateRow, { icon: accountIcon, name: copy.signedOut, hint: copy.loginIntro }, /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { type: "button", variant: "primary", size: "sm", icon: /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "open", size: 14 }), onClick: () => ask("signIn"), disabled: !editable || waitingForPlugin }, copy.signIn));
  }
  const loginPanel = /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, loginProblem && /* @__PURE__ */ import_react3.default.createElement(Notice, { tone: "error" }, loginProblem, problemDetail && /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, /* @__PURE__ */ import_react3.default.createElement("br", null), problemDetail)), loginState, signedIn && !loginInUse && signIn.state !== "pending" && /* @__PURE__ */ import_react3.default.createElement(Notice, null, copy.keyNewer));
  const keyName = service === "private" ? copy.optionalKey : copy.viaKey;
  const keyPanel = /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, keyConfigured && !replacingKey ? /* @__PURE__ */ import_react3.default.createElement(StateRow, { icon: keyIcon, name: /* @__PURE__ */ import_react3.default.createElement(import_react3.default.Fragment, null, copy.keyConfigured, official && inUse === "key" && inUseTag), hint: copy.keyStored }, /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { ...small, icon: /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "edit", size: 14 }), onClick: () => setReplacingKey(true), disabled: !editable }, copy.replaceKey)) : /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-field" }, /* @__PURE__ */ import_react3.default.createElement("label", { htmlFor: keyId }, keyName), /* @__PURE__ */ import_react3.default.createElement(
    import_dsh_client_ui_primitives2.Input,
    {
      id: keyId,
      type: "password",
      value: keyDraft,
      onChange: (event) => {
        setKeyDraft(event.target.value);
        setDraft(startDraft({ service, privateURL }));
        setStatus("");
      },
      placeholder: replacingKey || service === "private" ? copy.newKey : copy.keyPlaceholder,
      autoComplete: "off",
      autoFocus: replacingKey,
      spellCheck: false,
      disabled: !editable
    }
  ), official && /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-head" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, keyConfigured ? "" : copy.keyEnvironment), /* @__PURE__ */ import_react3.default.createElement(ExternalLink, { href: `${workbenchURL(address)}/apikey` }, copy.getKey))), official && loginInUse && /* @__PURE__ */ import_react3.default.createElement(Notice, null, copy.loginNewer));
  const editor = /* @__PURE__ */ import_react3.default.createElement("form", { onSubmit: save, className: "somark-form" }, /* @__PURE__ */ import_react3.default.createElement("fieldset", { className: "somark-section", "aria-labelledby": serviceId }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-head" }, /* @__PURE__ */ import_react3.default.createElement("div", null, /* @__PURE__ */ import_react3.default.createElement("h4", { id: serviceId, className: activation ? "somark-only-spoken" : "somark-title" }, copy.field), /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, copy.fieldHint))), /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-services" }, SERVICES.map((id, index) => /* @__PURE__ */ import_react3.default.createElement("label", { key: id, className: "somark-service" }, /* @__PURE__ */ import_react3.default.createElement(
    "input",
    {
      type: "radio",
      name: serviceId,
      value: id,
      checked: service === id,
      disabled: !editable,
      onChange: () => selectService(id),
      "data-modal-autofocus": (service ? service === id : index === 0) || void 0
    }
  ), /* @__PURE__ */ import_react3.default.createElement(Icon, { name: id, size: 20 }), /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-name" }, copy[id], id === inEffect && /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Tag, { tone: "success" }, copy.current), id === service && inEffect && id !== inEffect && /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Tag, { tone: "neutral" }, copy.notInUse)), id === (inEffect || service) ? /* @__PURE__ */ import_react3.default.createElement(Icon, { name: "check", size: 16 }) : /* @__PURE__ */ import_react3.default.createElement("span", null), /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, copy.about[id])))), service && service !== "private" && /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, copy.address(baseURL))), service === "private" && /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-panel" }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-field" }, /* @__PURE__ */ import_react3.default.createElement("label", { htmlFor: urlId }, copy.privateAddress), /* @__PURE__ */ import_react3.default.createElement(
    import_dsh_client_ui_primitives2.Input,
    {
      id: urlId,
      value: baseURL,
      disabled: !editable,
      placeholder: "http://localhost:8080/api/v1",
      onChange: (event) => {
        setDraft(startDraft({ service, privateURL: event.target.value }));
        setStatus("");
      },
      spellCheck: false
    }
  )), keyPanel), service === "oxr-free" && /* @__PURE__ */ import_react3.default.createElement(Notice, null, copy.free), official && /* @__PURE__ */ import_react3.default.createElement("section", { className: "somark-section", "aria-labelledby": `${methodId}-heading` }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-head" }, /* @__PURE__ */ import_react3.default.createElement("h4", { id: `${methodId}-heading`, className: "somark-title" }, copy.connection), /* @__PURE__ */ import_react3.default.createElement(
    import_dsh_client_ui_primitives2.SegmentedControl,
    {
      id: methodId,
      label: copy.connectionLabel,
      value: shownMethod,
      options: [
        { value: "login", label: copy.viaLogin },
        { value: "key", label: copy.viaKey }
      ],
      onChange: (next) => {
        setMethod(next);
        setStatus("");
      }
    }
  )), /* @__PURE__ */ import_react3.default.createElement("div", { id: `${methodId}-${shownMethod}-panel`, role: "tabpanel", "aria-labelledby": `${methodId}-${shownMethod}`, className: "somark-panel" }, shownMethod === "login" ? loginPanel : keyPanel)), (snapshot.status === "unavailable" || snapshot.status === "ready" && !snapshot.writable) && /* @__PURE__ */ import_react3.default.createElement(Notice, null, copy.unavailable), (status === "failed" || status === "invalidURL") && /* @__PURE__ */ import_react3.default.createElement(Notice, { tone: "error" }, copy[status]), (canCancel || startsFree || saving) && /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-actions somark-actions-end" }, !startsFree && /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { type: "button", variant: "ghost", onClick: cancel, disabled: saving }, copy.cancel), (entered || startsFree || saving) && /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { type: "submit", variant: "primary", disabled: !canSave }, saving ? copy.saving : startsFree ? copy.start : copy.save)), switching !== void 0 && /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Modal, { open: true, title: copy.switchTitle(copy[switching]), closeLabel: copy.close, onClose: () => setSwitching(void 0) }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-confirm" }, /* @__PURE__ */ import_react3.default.createElement("span", null, copy.switchIntro(copy[inEffect])), /* @__PURE__ */ import_react3.default.createElement("ul", null, currentLogin && /* @__PURE__ */ import_react3.default.createElement("li", null, copy.switchSignOut), currentKey && /* @__PURE__ */ import_react3.default.createElement("li", null, copy.switchKey)), (switching === "somark-cn" || switching === "somark-global") && /* @__PURE__ */ import_react3.default.createElement("span", null, copy.switchThenLogin), /* @__PURE__ */ import_react3.default.createElement("span", { className: "somark-hint" }, copy.switchEnv), /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-actions somark-actions-end" }, /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { type: "button", variant: "ghost", onClick: () => setSwitching(void 0) }, copy.cancel), /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Button, { type: "button", variant: "primary", onClick: confirmSwitch }, switching === "somark-cn" || switching === "somark-global" ? copy.switchConfirmLogin : copy.switchConfirm)))), /* @__PURE__ */ import_react3.default.createElement("span", { role: "status", className: "somark-only-spoken" }, status === "saved" ? copy.saved : ""));
  return activation ? /* @__PURE__ */ import_react3.default.createElement(import_dsh_client_ui_primitives2.Modal, { open: true, title: copy.title, closeLabel: copy.close, onClose: saving ? () => {
  } : onDismiss }, /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-page" }, editor)) : /* @__PURE__ */ import_react3.default.createElement("div", { className: "somark-page" }, editor, /* @__PURE__ */ import_react3.default.createElement(FeatureSettings, { form, copy, tier }));
}
var inject = ["slots", "configForms"];
function apply(ctx) {
  const form = ctx.configForms.get(entryId);
  const settings = ctx.configForms.describe();
  const activationSlot = "plugins.bundle.activation";
  const configurationSlot = "plugins.bundle.config";
  ctx.effect(() => {
    const style = document.createElement("style");
    style.dataset.plugin = packageName;
    style.textContent = setup_default;
    document.head.append(style);
    return () => style.remove();
  });
  ctx.effect(() => ctx.slots.inject(activationSlot, () => ctx.slots.register(
    { name: activationSlot, id: packageName, key: packageName },
    ({ onDismiss, onOpenDetails }) => /* @__PURE__ */ import_react3.default.createElement(ServiceSettings, { form, settings, onDismiss, onSaved: onOpenDetails })
  )));
  ctx.effect(() => ctx.slots.inject(configurationSlot, () => ctx.slots.register(
    { name: configurationSlot, id: packageName, key: packageName },
    () => /* @__PURE__ */ import_react3.default.createElement(ServiceSettings, { form, settings })
  )));
}
return module.exports;
} });
