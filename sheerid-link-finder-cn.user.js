// ==UserScript==
// @name         SheerID 链接助手
// @namespace    local.sheerid.linkfinder
// @version      3.0.0
// @description  在本地扫描并提取当前网页中的 SheerID 验证链接与 verificationId，支持深色模式、详情展开、悬浮球与手机端底部抽屉布局。
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @noframes
// @run-at       document-idle
// ==/UserScript==

(function (globalScope) {
  "use strict";

  const SHEERID_ORIGIN = "https://services.sheerid.com";
  const VERIFY_URL_PATTERN =
    /https:\/\/services\.sheerid\.com\/verify\/([a-f0-9]{24})\/?(?=$|[\s"'<>\\`),;\]}?&#])/gi;

  const HTML_ENTITY_MAP = {
    "&amp;": "&",
    "&#x26;": "&",
    "&#38;": "&",
    "&#x2f;": "/",
    "&#47;": "/",
    "&#x3a;": ":",
    "&#58;": ":",
    "&#x3d;": "=",
    "&#61;": "=",
    "&#x3f;": "?",
    "&#63;": "?",
  };

  function normalizeSourceText(source) {
    if (typeof source !== "string" || !source) return "";
    return source
      .replace(/\\\\u(0026|002f|003a|003d|003f)/gi, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16))
      )
      .replace(/\\u(0026|002f|003a|003d|003f)/gi, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16))
      )
      .replace(/\\x(26|2f|3a|3d|3f)/gi, (_, hex) =>
        String.fromCharCode(parseInt(hex, 16))
      )
      .replace(/\\\\\//g, "/")
      .replace(/\\\//g, "/")
      .replace(
        /&amp;|&#x26;|&#38;|&#x2f;|&#47;|&#x3a;|&#58;|&#x3d;|&#61;|&#x3f;|&#63;/gi,
        (entity) => HTML_ENTITY_MAP[entity.toLowerCase()] || entity
      );
  }

  function stripTrailingPunctuation(value) {
    return value.replace(/[.,;:!?]+$/, "");
  }

  function parseCandidateUrl(candidate) {
    if (typeof candidate !== "string" || !candidate) return null;
    try {
      const url = new URL(stripTrailingPunctuation(candidate.trim()));
      if (url.origin !== SHEERID_ORIGIN) return null;
      const match = url.pathname.match(/^\/verify\/([a-f0-9]{24})\/?$/i);
      if (!match) return null;
      decodeURIComponent(url.pathname);
      return {
        url: url.href,
        programId: match[1].toLowerCase(),
      };
    } catch {
      return null;
    }
  }

  function decodeScTitle(redirectUrl) {
    if (!redirectUrl) return "";
    try {
      const sc = new URL(redirectUrl).searchParams.get("sc");
      if (!sc) return "";
      const base64 = sc.replace(/-/g, "+").replace(/_/g, "/");
      const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
      let decoded = "";
      if (typeof atob === "function") {
        const binary = atob(padded);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        decoded = new TextDecoder().decode(bytes);
      } else if (typeof Buffer !== "undefined") {
        decoded = Buffer.from(padded, "base64").toString("utf8");
      } else {
        return "";
      }
      const skuMatch = decoded.match(/[a-z][a-z0-9._-]+(?::[a-z0-9._-]+)+/i);
      if (skuMatch) return skuMatch[0];
      const textMatches = decoded.match(/[a-zA-Z0-9._:-]{6,}/g) || [];
      return textMatches.find((s) => !/^\d+$/.test(s)) || "";
    } catch {
      return "";
    }
  }

  function extractSafeHost(rawRedirectUrl) {
    if (!rawRedirectUrl) return "";
    try {
      const parsed = new URL(rawRedirectUrl);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return "";
      }
      return parsed.hostname || "";
    } catch {
      return "";
    }
  }

  function extractLinkMeta(rawUrl) {
    const parsed = parseCandidateUrl(rawUrl);
    if (!parsed) {
      return {
        url: "",
        programId: "",
        verificationId: "",
        hasVerificationId: false,
        title: "",
        redirectHost: "",
        redirectUrl: "",
      };
    }
    try {
      const urlObj = new URL(parsed.url);
      const verificationId = urlObj.searchParams.get("verificationId") || "";
      const redirectUrl = urlObj.searchParams.get("redirectUrl") || "";
      const title = decodeScTitle(redirectUrl);
      const redirectHost = extractSafeHost(redirectUrl);
      return {
        url: parsed.url,
        programId: parsed.programId,
        verificationId,
        hasVerificationId: Boolean(verificationId),
        title,
        redirectHost,
        redirectUrl,
      };
    } catch {
      return {
        url: parsed.url,
        programId: parsed.programId,
        verificationId: "",
        hasVerificationId: false,
        title: "",
        redirectHost: "",
        redirectUrl: "",
      };
    }
  }

  function extractUrlsFromText(source) {
    if (typeof source !== "string" || !source.includes("services.sheerid.com")) {
      return [];
    }
    const normalized = normalizeSourceText(source);
    const seen = new Set();
    const urls = [];
    VERIFY_URL_PATTERN.lastIndex = 0;
    let match;
    while ((match = VERIFY_URL_PATTERN.exec(normalized)) !== null) {
      const start = match.index;
      const prevChar = start > 0 ? normalized[start - 1] : "";
      const quoted = prevChar === '"' || prevChar === "'" || prevChar === "`";
      const endPattern = quoted
        ? /^[^\s"'<>\\`]*/
        : /^[^\s"'<>\\`),;\]}]*/;
      const tailMatch = normalized.slice(start).match(endPattern);
      const rawCandidate = tailMatch ? tailMatch[0] : match[0];
      const parsed = parseCandidateUrl(rawCandidate);
      if (parsed && !seen.has(parsed.url)) {
        seen.add(parsed.url);
        urls.push(parsed.url);
      }
    }
    return urls;
  }

  function formatShortId(value, head = 6, tail = 4) {
    if (typeof value !== "string" || !value) return "";
    if (value.length <= head + tail + 2) return value;
    return `${value.slice(0, head)}…${value.slice(-tail)}`;
  }

  function matchesProgramFilter(programId, normalizedFilter) {
    if (!normalizedFilter) return true;
    if (normalizedFilter.length === 24) {
      return programId === normalizedFilter;
    }
    return programId.startsWith(normalizedFilter);
  }

  function scanDocument(doc, options = {}) {
    if (!doc) return [];
    const filter =
      typeof options.programIdFilter === "string"
        ? options.programIdFilter.trim().toLowerCase()
        : "";

    const byUrl = new Map();

    function record(rawUrl, sourceType) {
      const meta = extractLinkMeta(rawUrl);
      if (!meta.url) return;
      if (!matchesProgramFilter(meta.programId, filter)) return;
      const existing = byUrl.get(meta.url);
      if (existing) {
        if (!existing.sources.includes(sourceType)) {
          existing.sources.push(sourceType);
        }
        return;
      }
      byUrl.set(meta.url, {
        ...meta,
        sources: [sourceType],
      });
    }

    const scripts = doc.scripts || [];
    for (const script of scripts) {
      const content =
        script && typeof script.textContent === "string" ? script.textContent : "";
      for (const foundUrl of extractUrlsFromText(content)) {
        record(foundUrl, "script");
      }
    }

    if (typeof doc.querySelectorAll === "function") {
      const anchors = doc.querySelectorAll("a[href]") || [];
      for (const anchor of anchors) {
        const href =
          typeof anchor.getAttribute === "function"
            ? anchor.getAttribute("href")
            : anchor.href;
        if (typeof href === "string" && href.includes("services.sheerid.com")) {
          record(normalizeSourceText(href), "link");
        }
      }

      const iframes = doc.querySelectorAll("iframe[src]") || [];
      for (const iframe of iframes) {
        const src =
          typeof iframe.getAttribute === "function"
            ? iframe.getAttribute("src")
            : iframe.src;
        if (typeof src === "string" && src.includes("services.sheerid.com")) {
          record(normalizeSourceText(src), "iframe");
        }
      }

      const dataAttrs = ["data-href", "data-url", "data-sheerid-url", "data-verify-url"];
      const dataSelector = dataAttrs
        .map((attr) => `[${attr}*="services.sheerid.com"]`)
        .join(",");
      const dataNodes = doc.querySelectorAll(dataSelector) || [];
      for (const node of dataNodes) {
        if (typeof node.getAttribute !== "function") continue;
        for (const attr of dataAttrs) {
          const val = node.getAttribute(attr);
          if (typeof val === "string" && val.includes("services.sheerid.com")) {
            record(normalizeSourceText(val), "data");
          }
        }
      }
    }

    return [...byUrl.values()];
  }

  const api = {
    SHEERID_ORIGIN,
    normalizeSourceText,
    parseCandidateUrl,
    extractLinkMeta,
    extractUrlsFromText,
    formatShortId,
    scanDocument,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  globalScope.SheerIDFinderCore = api;
})(typeof globalThis !== "undefined" ? globalThis : window);

/*
 * SheerID 链接助手 v3.0.0 - 桌面/手机自适应面板
 *
 * 桌面端 ASCII 线框:
 * ┌─────────────────────────────────────────┐
 * │ SheerID 链接助手     [↻] [⚙•] [−] [×]   │
 * ├─────────────────────────────────────────┤
 * │ (可选展开⚙设置栏)                        │
 * │ 项目 ID: [ 完整ID或前几位前缀      ] 清空 │
 * │ [✓] 检测到链接时自动弹出面板             │
 * │ [✓] 检测到链接时显示右下角悬浮球         │
 * │ [✓] 页面动态变化时自动重新扫描           │
 * ├─────────────────────────────────────────┤
 * │ 共发现 2 条链接           [复制全部链接] │
 * │ ─────────────────────────────────────── │
 * │ 1. plan:student:annual   [脚本] [详情▾] │
 * │    来自: one.google.com                  │
 * │    ID: 69ab12…f01e            [复制 ID] │
 * │    https://services.sheerid.com/ver...  │
 * │                [分享] [打开] [复制链接] │
 * ├─────────────────────────────────────────┤
 * │ ✓ 已复制验证链接              仅本地解析 │
 * └─────────────────────────────────────────┘
 *
 * 手机端 (< 640px 或触屏): 底部抽屉 (Bottom Sheet) + 安全区适配 + 大触控区 + 可拖拽悬浮球
 */
(() => {
  "use strict";

  if (globalThis.__sheerIdFinderLoaded && globalThis.sheerIdLinkFinder?.isConnected()) {
    return;
  }

  const Core = globalThis.SheerIDFinderCore;
  if (!Core) {
    console.error("SheerID 链接助手: core.js 未加载");
    return;
  }

  const STORAGE_KEY = "sheeridFinderSettings";
  const SOURCE_LABELS = {
    script: "脚本",
    iframe: "内嵌框",
    link: "链接",
    data: "数据属性",
  };

  const isCoarsePointer = () => {
    try {
      return window.matchMedia("(pointer: coarse)").matches;
    } catch {
      return false;
    }
  };

  const isMobileViewport = () => {
    try {
      return window.innerWidth < 640 || isCoarsePointer();
    } catch {
      return false;
    }
  };

  let settings = {
    autoPopup: !isMobileViewport(),
    showFloatingPill: true,
    autoRescan: true,
    programIdFilter: "",
  };
  let lastLinks = [];
  let lastSignature = "";
  let statusResetTimer;
  let userDismissed = false;
  let isPanelVisible = false;
  let pillPos = null;
  let panelPos = null;

  function loadSettings() {
    return new Promise((resolve) => {
      const defaults = {
        autoPopup: !isMobileViewport(),
        showFloatingPill: true,
        autoRescan: true,
        programIdFilter: "",
      };
      if (typeof chrome !== "undefined" && chrome.storage?.local) {
        try {
          chrome.storage.local.get([STORAGE_KEY], (result) => {
            const saved = result && result[STORAGE_KEY];
            if (saved && typeof saved === "object") {
              settings = {
                autoPopup:
                  typeof saved.autoPopup === "boolean" ? saved.autoPopup : defaults.autoPopup,
                showFloatingPill:
                  typeof saved.showFloatingPill === "boolean"
                    ? saved.showFloatingPill
                    : defaults.showFloatingPill,
                autoRescan:
                  typeof saved.autoRescan === "boolean" ? saved.autoRescan : defaults.autoRescan,
                programIdFilter:
                  typeof saved.programIdFilter === "string"
                    ? saved.programIdFilter.trim()
                    : "",
              };
            } else {
              settings = defaults;
            }
            resolve(settings);
          });
          return;
        } catch {
          // 降级到 localStorage
        }
      }
      try {
        const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          if (saved && typeof saved === "object") {
            settings = {
              autoPopup:
                typeof saved.autoPopup === "boolean" ? saved.autoPopup : defaults.autoPopup,
              showFloatingPill:
                typeof saved.showFloatingPill === "boolean"
                  ? saved.showFloatingPill
                  : defaults.showFloatingPill,
              autoRescan:
                typeof saved.autoRescan === "boolean" ? saved.autoRescan : defaults.autoRescan,
              programIdFilter:
                typeof saved.programIdFilter === "string" ? saved.programIdFilter.trim() : "",
            };
            resolve(settings);
            return;
          }
        }
      } catch {
        // 忽略受限上下文存储异常
      }
      settings = defaults;
      resolve(settings);
    });
  }

  function saveSettings() {
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      try {
        chrome.storage.local.set({ [STORAGE_KEY]: settings });
        return;
      } catch {
        // 降级到 localStorage
      }
    }
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // 忽略受限上下文存储异常
    }
  }

  function reportBadge(count) {
    if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
    try {
      const maybePromise = chrome.runtime.sendMessage({ type: "SHEERID_BADGE", count });
      if (maybePromise && typeof maybePromise.catch === "function") {
        maybePromise.catch(() => {});
      }
    } catch {
      // 忽略扩展上下文失效
    }
  }

  const STYLES = `
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    :host {
      color-scheme: light dark;
      --bg: #ffffff;
      --bg-subtle: #f4f7f7;
      --bg-summary: #f9fbfb;
      --border: #c3d1d3;
      --border-soft: #e3ebeb;
      --text: #172435;
      --text-muted: #52676f;
      --text-strong: #103b3d;
      --accent: #165c54;
      --accent-hover: #10483f;
      --accent-soft: #e1efeb;
      --accent-soft-hover: #cfe6df;
      --accent-ink: #164c48;
      --header-bg: #103b3d;
      --header-fg: #ffffff;
      --tag-bg: #f1f7f6;
      --tag-border: #cfe0de;
      --tag-ink: #1c534f;
      --danger: #a53030;
      --ok-bg: #176953;
      --shadow: 0 10px 28px rgba(16, 59, 61, 0.2), 0 2px 6px rgba(16, 59, 61, 0.1);
      --focus: #288e83;
      --scrim: rgba(10, 26, 28, 0.36);
    }
    @media (prefers-color-scheme: dark) {
      :host {
        --bg: #131c1e;
        --bg-subtle: #1a2629;
        --bg-summary: #172124;
        --border: #2e4246;
        --border-soft: #243538;
        --text: #e6f0f0;
        --text-muted: #98afb3;
        --text-strong: #d4ebe8;
        --accent: #227c71;
        --accent-hover: #299184;
        --accent-soft: #1d3634;
        --accent-soft-hover: #254542;
        --accent-ink: #bce2dc;
        --header-bg: #0c2c2e;
        --header-fg: #f0f7f7;
        --tag-bg: #1a3030;
        --tag-border: #2d4c4c;
        --tag-ink: #9cd4cc;
        --danger: #ea7878;
        --ok-bg: #1d7a61;
        --shadow: 0 12px 32px rgba(0, 0, 0, 0.48), 0 2px 8px rgba(0, 0, 0, 0.3);
        --focus: #3ab3a4;
        --scrim: rgba(0, 0, 0, 0.55);
      }
    }

    .scrim {
      position: fixed;
      inset: 0;
      background: var(--scrim);
      pointer-events: auto;
      touch-action: none;
    }

    .panel {
      position: fixed;
      top: 20px;
      right: 20px;
      width: min(352px, calc(100vw - 24px));
      color: var(--text);
      background: var(--bg);
      font: 12.5px/1.45 system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
      border: 1px solid var(--border);
      border-radius: 10px;
      box-shadow: var(--shadow);
      overflow: hidden;
      pointer-events: auto;
      display: flex;
      flex-direction: column;
      max-height: min(82vh, 640px);
    }

    .sheet-handle {
      display: none;
      width: 36px;
      height: 4px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.45);
      margin: 6px auto 0;
      flex: none;
    }

    .header-wrap {
      background: var(--header-bg);
      color: var(--header-fg);
      user-select: none;
      touch-action: none;
      cursor: grab;
      flex: none;
    }
    .header-wrap.dragging { cursor: grabbing; }

    header {
      display: flex;
      align-items: center;
      gap: 2px;
      padding: 6px 6px 6px 12px;
      min-height: 36px;
    }

    h2 {
      flex: 1;
      min-width: 0;
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    button {
      border: 0;
      font: inherit;
      cursor: pointer;
      border-radius: 6px;
      transition: background-color 0.14s ease, color 0.14s ease, opacity 0.14s ease;
    }
    button:active { opacity: 0.85; }
    button:focus-visible,
    input:focus-visible,
    a:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 1px;
    }

    header button {
      position: relative;
      width: 28px;
      height: 28px;
      padding: 0;
      font-size: 15px;
      line-height: 1;
      color: #eaf2f2;
      background: transparent;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex: none;
    }
    header button:hover { background: rgba(255, 255, 255, 0.16); }
    header button[aria-pressed="true"] { background: rgba(255, 255, 255, 0.24); }
    header button[data-filtered="true"]::after {
      content: "";
      position: absolute;
      top: 4px;
      right: 4px;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #f0b429;
    }

    .settings {
      padding: 10px 12px;
      background: var(--bg-subtle);
      border-bottom: 1px solid var(--border-soft);
      display: grid;
      gap: 8px;
      font-size: 12px;
      flex: none;
    }
    .filter-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .filter-row label {
      flex: none;
      color: var(--text-muted);
      font-weight: 500;
    }
    .filter-input {
      flex: 1;
      min-width: 0;
      height: 28px;
      padding: 2px 8px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--bg);
      color: var(--text);
      font: 12px/1.2 ui-monospace, Consolas, monospace;
    }
    .filter-hint {
      margin: -2px 0 0;
      font-size: 11px;
      color: var(--text-muted);
    }
    .filter-hint.is-warn { color: var(--danger); }

    .btn-ghost {
      min-height: 26px;
      padding: 2px 8px;
      color: var(--text-muted);
      background: transparent;
      border: 1px solid var(--border);
      font-size: 11.5px;
      white-space: nowrap;
    }
    .btn-ghost:hover { background: var(--accent-soft); color: var(--accent-ink); }

    .toggle-row {
      display: flex;
      align-items: center;
      gap: 8px;
      color: var(--text);
      cursor: pointer;
      min-height: 24px;
    }
    .toggle-row input {
      width: 15px;
      height: 15px;
      margin: 0;
      accent-color: var(--accent);
      flex: none;
    }

    .body {
      padding: 0;
      display: flex;
      flex-direction: column;
      min-height: 0;
      flex: 1 1 auto;
    }
    .summary-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: var(--bg-summary);
      border-bottom: 1px solid var(--border-soft);
      font-size: 12px;
      color: var(--text-muted);
      flex: none;
    }
    .summary-count strong {
      color: var(--text-strong);
      font-weight: 700;
    }
    .state-box {
      padding: 18px 14px;
      display: grid;
      gap: 8px;
      text-align: left;
    }
    .state-title {
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--text-strong);
    }
    .state-box.is-error .state-title { color: var(--danger); }
    .state-desc {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      line-height: 1.5;
    }
    .state-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      padding-top: 4px;
    }

    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      flex: 1 1 auto;
    }
    li {
      padding: 10px 12px;
      display: grid;
      gap: 6px;
      border-bottom: 1px solid var(--border-soft);
      background: var(--bg);
    }
    li:last-child { border-bottom: 0; }

    .item-head {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .item-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--text-strong);
    }
    .source-tag {
      flex: none;
      padding: 1px 6px;
      border: 1px solid var(--tag-border);
      border-radius: 4px;
      background: var(--tag-bg);
      color: var(--tag-ink);
      font-size: 10.5px;
      font-weight: 500;
    }
    .btn-detail {
      flex: none;
      padding: 1px 6px;
      font-size: 10.5px;
      color: var(--text-muted);
      background: transparent;
      border: 1px solid var(--border-soft);
      min-height: 22px;
    }
    .btn-detail:hover { background: var(--bg-subtle); color: var(--text); }

    .host-line {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .vid-row {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px 8px;
      background: var(--bg-subtle);
      border-radius: 6px;
      font-size: 11.5px;
    }
    .vid-label {
      flex: none;
      color: var(--text-muted);
    }
    .vid-value {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: ui-monospace, Consolas, monospace;
      color: var(--text-strong);
      font-weight: 600;
      cursor: pointer;
    }

    .detail-box {
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid var(--border-soft);
      background: var(--bg-summary);
      display: grid;
      gap: 4px;
      font-size: 11px;
      color: var(--text-muted);
      word-break: break-all;
    }
    .detail-box code {
      font-family: ui-monospace, Consolas, monospace;
      color: var(--text);
      user-select: text;
    }

    .url-input {
      width: 100%;
      min-width: 0;
      padding: 4px 6px;
      border: 1px solid var(--border-soft);
      border-radius: 5px;
      background: var(--bg-subtle);
      color: var(--text-muted);
      font: 11px/1.3 ui-monospace, Consolas, monospace;
      text-overflow: ellipsis;
    }

    .item-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }

    .btn-primary {
      min-height: 28px;
      padding: 3px 10px;
      font-size: 11.5px;
      font-weight: 600;
      color: #ffffff;
      background: var(--accent);
      white-space: nowrap;
    }
    .btn-primary:hover { background: var(--accent-hover); }
    .btn-primary.is-copied,
    .btn-subtle.is-copied,
    .btn-ghost.is-copied {
      background: var(--ok-bg);
      color: #ffffff;
      border-color: var(--ok-bg);
    }

    .btn-subtle {
      min-height: 24px;
      padding: 2px 8px;
      font-size: 11px;
      font-weight: 600;
      color: var(--accent-ink);
      background: var(--accent-soft);
      white-space: nowrap;
    }
    .btn-subtle:hover { background: var(--accent-soft-hover); }

    .btn-link {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 28px;
      padding: 3px 10px;
      border-radius: 6px;
      border: 1px solid var(--border);
      color: var(--accent-ink);
      background: var(--bg);
      font-size: 11.5px;
      font-weight: 500;
      text-decoration: none;
      white-space: nowrap;
    }
    .btn-link:hover { background: var(--bg-subtle); }

    .footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 12px;
      border-top: 1px solid var(--border-soft);
      background: var(--bg-subtle);
      font-size: 11px;
      color: var(--text-muted);
      flex: none;
    }
    #status {
      margin: 0;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .privacy-note {
      flex: none;
      color: var(--accent-ink);
      font-weight: 500;
      cursor: help;
    }

    .fab-pill {
      position: fixed;
      right: 14px;
      bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-height: 40px;
      padding: 0 13px;
      border-radius: 999px;
      background: var(--header-bg);
      color: #ffffff;
      border: 1px solid rgba(255, 255, 255, 0.22);
      box-shadow: var(--shadow);
      font: 600 13px/1 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
      pointer-events: auto;
      touch-action: none;
      user-select: none;
      z-index: 1;
    }
    .fab-pill .fab-count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      border-radius: 999px;
      background: rgba(255, 255, 255, 0.22);
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
    }

    /* 手机端 / 触屏底部抽屉适配 */
    @media (max-width: 639px), (pointer: coarse) {
      .panel {
        top: auto !important;
        left: 0 !important;
        right: 0 !important;
        bottom: 0 !important;
        width: 100vw;
        max-width: 100vw;
        max-height: 76vh;
        max-height: 76dvh;
        border-radius: 14px 14px 0 0;
        border-left: 0;
        border-right: 0;
        border-bottom: 0;
        font-size: 14px;
      }
      .sheet-handle { display: block; }
      .header-wrap { cursor: default; }
      header {
        padding: 4px 8px 6px 14px;
        min-height: 46px;
        gap: 4px;
      }
      h2 { font-size: 15px; }
      header button {
        width: 38px;
        height: 38px;
        font-size: 18px;
      }
      #btn-minimize { display: none; }
      .settings {
        padding: 12px 14px;
        gap: 10px;
        font-size: 13.5px;
      }
      .filter-input {
        height: 38px;
        font-size: 16px; /* 防止 iOS Safari 聚焦输入框自动放大 */
      }
      .toggle-row { min-height: 32px; }
      .toggle-row input { width: 18px; height: 18px; }
      .summary-bar {
        padding: 10px 14px;
        font-size: 13.5px;
      }
      li {
        padding: 12px 14px;
        gap: 8px;
      }
      .item-title { font-size: 14px; }
      .source-tag { font-size: 11px; padding: 2px 6px; }
      .btn-detail { min-height: 30px; padding: 2px 8px; font-size: 12px; }
      .host-line { font-size: 12px; }
      .vid-row { padding: 6px 10px; font-size: 13px; }
      .url-input { padding: 7px 8px; font-size: 13px; }
      .item-actions {
        justify-content: stretch;
        gap: 8px;
      }
      .item-actions .btn-primary {
        flex: 1 1 auto;
      }
      .btn-primary,
      .btn-link,
      .btn-ghost {
        min-height: 40px;
        padding: 6px 12px;
        font-size: 13.5px;
      }
      .btn-subtle {
        min-height: 32px;
        padding: 4px 10px;
        font-size: 12.5px;
      }
      .footer {
        padding: 8px 14px calc(10px + env(safe-area-inset-bottom, 0px));
        font-size: 12px;
      }
      .fab-pill {
        min-height: 44px;
        padding: 0 15px;
        font-size: 14px;
      }
    }

    [hidden] { display: none !important; }
  `;

  const host = document.createElement("div");
  host.setAttribute("data-sheerid-finder-host", "1");
  host.style.cssText =
    "all:initial!important;position:fixed!important;inset:0!important;" +
    "z-index:2147483647!important;pointer-events:none!important;display:block!important;";
  const shadow = host.attachShadow({ mode: "closed" });

  function mountStyles() {
    try {
      if (typeof CSSStyleSheet === "function" && "adoptedStyleSheets" in shadow) {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(STYLES);
        shadow.adoptedStyleSheets = [sheet];
        return;
      }
    } catch {
      // 兼容旧版手机 WebView / Safari Userscripts
    }
    const styleEl = document.createElement("style");
    styleEl.textContent = STYLES;
    shadow.append(styleEl);
  }
  mountStyles();

  function el(tag, attrs = {}, text = "") {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== undefined && v !== null) node.setAttribute(k, v);
    }
    if (text) node.textContent = text;
    return node;
  }

  const scrim = el("div", { class: "scrim", hidden: "" });
  const fabPill = el("button", {
    type: "button",
    class: "fab-pill",
    hidden: "",
    "aria-label": "打开 SheerID 链接助手",
    title: "点击打开面板，按住可拖动位置",
  });
  const fabText = el("span", {}, "SheerID");
  const fabCount = el("span", { class: "fab-count" }, "0");
  fabPill.append(fabText, fabCount);

  const panel = el("section", {
    class: "panel",
    hidden: "",
    role: "dialog",
    "aria-modal": "false",
    "aria-labelledby": "panel-title",
  });

  const headerWrap = el("div", { class: "header-wrap" });
  const sheetHandle = el("div", { class: "sheet-handle", "aria-hidden": "true" });
  const header = el("header");
  const title = el("h2", { id: "panel-title" }, "SheerID 链接助手");
  const refreshBtn = el("button", { type: "button", title: "重新扫描", "aria-label": "重新扫描" }, "↻");
  const settingsBtn = el(
    "button",
    {
      type: "button",
      title: "筛选与设置",
      "aria-label": "筛选与设置",
      "aria-expanded": "false",
      "aria-pressed": "false",
    },
    "⚙"
  );
  const minimizeBtn = el(
    "button",
    {
      id: "btn-minimize",
      type: "button",
      title: "折叠面板",
      "aria-label": "折叠面板",
      "aria-controls": "panel-body",
      "aria-expanded": "true",
    },
    "−"
  );
  const closeBtn = el("button", { type: "button", title: "隐藏面板 (Esc)", "aria-label": "隐藏面板" }, "×");
  header.append(title, refreshBtn, settingsBtn, minimizeBtn, closeBtn);
  headerWrap.append(sheetHandle, header);

  const settingsPane = el("div", { class: "settings", hidden: "" });
  const filterRow = el("div", { class: "filter-row" });
  const filterLabel = el("label", { for: "program-filter" }, "项目 ID");
  const filterInput = el("input", {
    id: "program-filter",
    class: "filter-input",
    type: "text",
    inputmode: "text",
    autocomplete: "off",
    placeholder: "留空扫描全部，支持前缀",
    spellcheck: "false",
  });
  const filterClearBtn = el("button", { type: "button", class: "btn-ghost", title: "清空筛选" }, "清空");
  filterRow.append(filterLabel, filterInput, filterClearBtn);
  const filterHint = el("p", { class: "filter-hint", hidden: "" });

  function makeToggleRow(labelText) {
    const row = el("label", { class: "toggle-row" });
    const checkbox = el("input", { type: "checkbox" });
    const span = el("span", {}, labelText);
    row.append(checkbox, span);
    return { row, checkbox };
  }

  const autoPopupToggle = makeToggleRow("检测到链接时自动弹出面板");
  const floatingPillToggle = makeToggleRow("检测到链接时显示右下角悬浮球");
  const autoRescanToggle = makeToggleRow("页面动态变化时自动重新扫描");
  settingsPane.append(
    filterRow,
    filterHint,
    autoPopupToggle.row,
    floatingPillToggle.row,
    autoRescanToggle.row
  );

  const body = el("div", { class: "body", id: "panel-body" });
  const summaryBar = el("div", { class: "summary-bar", hidden: "" });
  const summaryCount = el("span", { class: "summary-count" });
  const copyAllBtn = el("button", { type: "button", class: "btn-ghost" }, "复制全部链接");
  summaryBar.append(summaryCount, copyAllBtn);

  const stateBox = el("div", { class: "state-box", hidden: "" });
  const stateTitle = el("p", { class: "state-title" });
  const stateDesc = el("p", { class: "state-desc" });
  const stateActions = el("div", { class: "state-actions" });
  const clearFilterInStateBtn = el("button", { type: "button", class: "btn-ghost", hidden: "" }, "清空筛选");
  const rescanBtn = el("button", { type: "button", class: "btn-primary" }, "重新扫描");
  stateActions.append(clearFilterInStateBtn, rescanBtn);
  stateBox.append(stateTitle, stateDesc, stateActions);

  const list = el("ul", { "aria-label": "提取到的验证链接列表" });
  body.append(summaryBar, stateBox, list);

  const footer = el("div", { class: "footer" });
  const status = el("p", { id: "status", role: "status", "aria-live": "polite" }, "就绪");
  const privacy = el(
    "span",
    {
      class: "privacy-note",
      title: "全部解析均在浏览器本地完成，不会联网上传。verificationId 属于单次会话凭证，请勿公开分享。",
    },
    "仅本地解析"
  );
  footer.append(status, privacy);

  panel.append(headerWrap, settingsPane, body, footer);
  shadow.append(scrim, fabPill, panel);

  function setStatus(message, sticky = false) {
    clearTimeout(statusResetTimer);
    status.textContent = message;
    if (!sticky) {
      statusResetTimer = setTimeout(() => {
        status.textContent = lastLinks.length
          ? `共 ${lastLinks.length} 条可用`
          : "未检测到链接";
      }, 2400);
    }
  }

  function updateFilterIndicator() {
    const val = settings.programIdFilter.trim();
    settingsBtn.setAttribute("data-filtered", val ? "true" : "false");
    if (!val) {
      filterHint.hidden = true;
      filterHint.classList.remove("is-warn");
      return;
    }
    filterHint.hidden = false;
    if (!/^[a-f0-9]+$/i.test(val)) {
      filterHint.textContent = "提示：项目 ID 通常为十六进制字符 (0-9, a-f)。";
      filterHint.classList.add("is-warn");
    } else if (val.length < 24) {
      filterHint.textContent = `当前按前缀筛选（前 ${val.length} 位）`;
      filterHint.classList.remove("is-warn");
    } else if (val.length === 24) {
      filterHint.textContent = "当前按完整 24 位项目 ID 精确筛选";
      filterHint.classList.remove("is-warn");
    } else {
      filterHint.textContent = "提示：项目 ID 长度一般为 24 位，当前输入偏长。";
      filterHint.classList.add("is-warn");
    }
  }

  function flashButton(button, defaultLabel, copiedLabel = "✓ 已复制") {
    if (!button) return;
    button.textContent = copiedLabel;
    button.classList.add("is-copied");
    setTimeout(() => {
      if (button.isConnected) {
        button.textContent = defaultLabel;
        button.classList.remove("is-copied");
      }
    }, 1500);
  }

  function fallbackExecCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:-9999px;left:-9999px;opacity:0;";
    shadow.append(ta);
    let ok = false;
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    } finally {
      ta.remove();
    }
    return ok;
  }

  async function copyText(text, button, defaultLabel, successMessage, fallbackInput) {
    let copied = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (!copied) {
      copied = fallbackExecCopy(text);
    }
    if (copied) {
      setStatus(successMessage);
      flashButton(button, defaultLabel);
      return;
    }
    if (fallbackInput) {
      fallbackInput.focus();
      fallbackInput.select();
      try {
        fallbackInput.setSelectionRange(0, fallbackInput.value.length);
      } catch {
        // 忽略部分浏览器不支持
      }
    }
    setStatus("剪贴板受限，已选中文本，请长按复制或按 Ctrl+C", true);
  }

  async function shareLink(item) {
    if (!navigator.share) return;
    try {
      await navigator.share({
        title: item.title || "SheerID 验证链接",
        url: item.url,
      });
      setStatus("已调起系统分享");
    } catch (error) {
      if (error && error.name !== "AbortError") {
        setStatus("分享失败，请使用复制链接", true);
      }
    }
  }

  function updateScrimAndFab() {
    const mobileSheet = window.innerWidth < 640 || isCoarsePointer();
    scrim.hidden = !(isPanelVisible && mobileSheet);
    const shouldShowFab =
      !isPanelVisible && settings.showFloatingPill && lastLinks.length > 0;
    fabPill.hidden = !shouldShowFab;
    if (lastLinks.length > 0) {
      fabCount.textContent = lastLinks.length > 99 ? "99+" : String(lastLinks.length);
      fabPill.setAttribute("aria-label", `发现 ${lastLinks.length} 条 SheerID 链接，点击打开`);
    }
    if (shouldShowFab && fabPos) {
      placeFab(fabPos.x, fabPos.y);
    }
  }

  function showState(kind, titleText, descText, showRescanButton, showClearFilter = false) {
    stateBox.hidden = false;
    stateBox.classList.toggle("is-error", kind === "error");
    stateTitle.textContent = titleText;
    stateDesc.textContent = descText;
    stateActions.hidden = !(showRescanButton || showClearFilter);
    rescanBtn.hidden = !showRescanButton;
    clearFilterInStateBtn.hidden = !showClearFilter;
    summaryBar.hidden = true;
    list.hidden = true;
  }

  function renderLinks(links) {
    list.replaceChildren();
    if (links.length === 0) {
      const hasFilter = Boolean(settings.programIdFilter);
      const filteredTip = hasFilter
        ? `当前已启用筛选（${Core.formatShortId(settings.programIdFilter)}），可点击“清空筛选”查看全部链接。`
        : "可能原因：页面仍在异步加载、链接位于外部 JS 脚本，或当前页面未发起验证。";
      showState("empty", "未检测到 SheerID 验证链接", filteredTip, true, hasFilter);
      setStatus("未检测到链接", true);
      return;
    }

    stateBox.hidden = true;
    summaryBar.hidden = false;
    list.hidden = false;

    const strongCount = el("strong", {}, String(links.length));
    summaryCount.replaceChildren("共发现 ", strongCount, " 条链接");
    copyAllBtn.hidden = links.length < 2;

    const canShare = typeof navigator.share === "function";

    links.forEach((item, index) => {
      const row = el("li");

      const head = el("div", { class: "item-head" });
      const labelText = item.title
        ? `${index + 1}. ${item.title}`
        : `${index + 1}. 项目 ${Core.formatShortId(item.programId)}`;
      const itemTitle = el(
        "span",
        { class: "item-title", title: item.title || item.programId },
        labelText
      );
      const sourceText = item.sources.map((s) => SOURCE_LABELS[s] || s).join("/");
      const sourceTag = el(
        "span",
        { class: "source-tag", title: `发现位置：${sourceText}` },
        sourceText
      );
      const detailBtn = el(
        "button",
        { type: "button", class: "btn-detail", "aria-expanded": "false" },
        "详情▾"
      );
      head.append(itemTitle, sourceTag, detailBtn);
      row.append(head);

      if (item.redirectHost) {
        row.append(el("div", { class: "host-line" }, `跳回域名：${item.redirectHost}`));
      }

      if (item.verificationId) {
        const vidRow = el("div", { class: "vid-row" });
        const vidLabel = el("span", { class: "vid-label" }, "ID:");
        const vidValue = el(
          "span",
          {
            class: "vid-value",
            title: `${item.verificationId}（点击复制）`,
          },
          Core.formatShortId(item.verificationId)
        );
        const vidCopyBtn = el("button", { type: "button", class: "btn-subtle" }, "复制 ID");
        const onCopyVid = () =>
          copyText(item.verificationId, vidCopyBtn, "复制 ID", "✓ 已复制 verificationId");
        vidValue.addEventListener("click", onCopyVid);
        vidCopyBtn.addEventListener("click", onCopyVid);
        vidRow.append(vidLabel, vidValue, vidCopyBtn);
        row.append(vidRow);
      }

      const detailBox = el("div", { class: "detail-box", hidden: "" });
      const progLine = el("div");
      progLine.append("项目 ID: ", el("code", {}, item.programId));
      detailBox.append(progLine);
      if (item.verificationId) {
        const fullVidLine = el("div");
        fullVidLine.append("完整 ID: ", el("code", {}, item.verificationId));
        detailBox.append(fullVidLine);
      }
      if (item.redirectHost) {
        const hostLine = el("div");
        hostLine.append("回调域名: ", el("code", {}, item.redirectHost));
        detailBox.append(hostLine);
      }
      row.append(detailBox);

      detailBtn.addEventListener("click", () => {
        const opening = detailBox.hidden;
        detailBox.hidden = !opening;
        detailBtn.setAttribute("aria-expanded", String(opening));
        detailBtn.textContent = opening ? "收起▴" : "详情▾";
        keepInView();
      });

      const urlField = el("input", {
        type: "text",
        class: "url-input",
        readonly: "",
        value: item.url,
        title: item.url,
        "aria-label": `验证链接 ${index + 1}`,
      });
      urlField.addEventListener("click", () => urlField.select());
      row.append(urlField);

      const actions = el("div", { class: "item-actions" });
      if (canShare) {
        const shareBtn = el(
          "button",
          {
            type: "button",
            class: "btn-ghost",
            title: "调用系统分享（建议仅发送给自己的设备）",
          },
          "分享"
        );
        shareBtn.addEventListener("click", () => shareLink(item));
        actions.append(shareBtn);
      }
      const openLink = el(
        "a",
        {
          class: "btn-link",
          href: item.url,
          target: "_blank",
          rel: "noopener noreferrer",
          title: "在新标签页打开该验证链接",
        },
        "打开"
      );
      const copyBtn = el("button", { type: "button", class: "btn-primary" }, "复制链接");
      copyBtn.addEventListener("click", () => {
        copyText(item.url, copyBtn, "复制链接", "✓ 已复制验证链接", urlField);
      });
      actions.append(openLink, copyBtn);
      row.append(actions);

      list.append(row);
    });

    setStatus(`共 ${links.length} 条可用`, true);
  }

  function linksSignature(links) {
    return links.map((item) => `${item.url}|${item.sources.join(",")}`).join("\n");
  }

  function scan({ silent = false } = {}) {
    if (!silent) {
      showState("loading", "正在扫描当前页面…", "仅读取页面内联脚本、超链接、内嵌框与数据属性。", false);
    }
    try {
      const nextLinks = Core.scanDocument(document, {
        programIdFilter: settings.programIdFilter,
      });
      const nextSig = linksSignature(nextLinks);
      const changed = nextSig !== lastSignature;
      lastLinks = nextLinks;
      lastSignature = nextSig;
      reportBadge(lastLinks.length);
      if (!silent || changed) {
        renderLinks(lastLinks);
      }
      updateScrimAndFab();
      if (!silent) keepInView();
      return { changed, count: lastLinks.length };
    } catch (error) {
      lastLinks = [];
      lastSignature = "";
      reportBadge(0);
      showState("error", "扫描出现异常", error?.message || "请尝试刷新页面后重试。", true);
      setStatus("扫描失败", true);
      updateScrimAndFab();
      return { changed: true, count: 0 };
    }
  }

  function showPanel() {
    userDismissed = false;
    isPanelVisible = true;
    panel.hidden = false;
    updateScrimAndFab();
    scan();
    keepInView();
  }

  function hidePanel() {
    userDismissed = true;
    isPanelVisible = false;
    panel.hidden = true;
    updateScrimAndFab();
  }

  function togglePanel() {
    if (isPanelVisible) {
      hidePanel();
    } else {
      showPanel();
    }
  }

  refreshBtn.addEventListener("click", () => scan());
  rescanBtn.addEventListener("click", () => scan());
  closeBtn.addEventListener("click", hidePanel);
  scrim.addEventListener("click", hidePanel);

  copyAllBtn.addEventListener("click", () => {
    if (!lastLinks.length) return;
    const allText = lastLinks.map((item) => item.url).join("\n");
    copyText(allText, copyAllBtn, "复制全部链接", `✓ 已复制全部 ${lastLinks.length} 条链接`);
  });

  settingsBtn.addEventListener("click", () => {
    const opening = settingsPane.hidden;
    if (opening && body.hidden) {
      body.hidden = false;
      footer.hidden = false;
      minimizeBtn.textContent = "−";
      minimizeBtn.title = "折叠面板";
      minimizeBtn.setAttribute("aria-label", "折叠面板");
      minimizeBtn.setAttribute("aria-expanded", "true");
    }
    settingsPane.hidden = !opening;
    settingsBtn.setAttribute("aria-expanded", String(opening));
    settingsBtn.setAttribute("aria-pressed", String(opening));
    updateFilterIndicator();
    keepInView();
  });

  minimizeBtn.addEventListener("click", () => {
    const collapsed = !body.hidden;
    body.hidden = collapsed;
    footer.hidden = collapsed;
    settingsPane.hidden = collapsed ? true : settingsBtn.getAttribute("aria-pressed") !== "true";
    minimizeBtn.textContent = collapsed ? "+" : "−";
    const label = collapsed ? "展开面板" : "折叠面板";
    minimizeBtn.title = label;
    minimizeBtn.setAttribute("aria-label", label);
    minimizeBtn.setAttribute("aria-expanded", String(!collapsed));
    keepInView();
  });

  let filterTimer;
  function applyFilter(value) {
    settings.programIdFilter = value.trim();
    updateFilterIndicator();
    saveSettings();
    scan();
  }

  filterInput.addEventListener("input", () => {
    clearTimeout(filterTimer);
    filterTimer = setTimeout(() => applyFilter(filterInput.value), 200);
  });

  const clearFilter = () => {
    filterInput.value = "";
    applyFilter("");
  };
  filterClearBtn.addEventListener("click", clearFilter);
  clearFilterInStateBtn.addEventListener("click", clearFilter);

  autoPopupToggle.checkbox.addEventListener("change", () => {
    settings.autoPopup = autoPopupToggle.checkbox.checked;
    saveSettings();
    setStatus(settings.autoPopup ? "已开启自动弹出" : "已关闭自动弹出（保留悬浮球/角标）");
  });

  floatingPillToggle.checkbox.addEventListener("change", () => {
    settings.showFloatingPill = floatingPillToggle.checkbox.checked;
    saveSettings();
    updateScrimAndFab();
    setStatus(settings.showFloatingPill ? "已开启悬浮球" : "已关闭悬浮球");
  });

  autoRescanToggle.checkbox.addEventListener("change", () => {
    settings.autoRescan = autoRescanToggle.checkbox.checked;
    saveSettings();
    if (settings.autoRescan) {
      startObserver();
      setStatus("已开启页面变化自动重扫");
    } else {
      stopObserver();
      setStatus("已关闭自动重扫");
    }
  });

  shadow.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isPanelVisible) {
      hidePanel();
    }
  });

  const MARGIN = 12;
  function placePanel(x, y) {
    if (window.innerWidth < 640 || isCoarsePointer()) return;
    const maxX = Math.max(MARGIN, window.innerWidth - panel.offsetWidth - MARGIN);
    const maxY = Math.max(MARGIN, window.innerHeight - panel.offsetHeight - MARGIN);
    const clampedX = Math.max(MARGIN, Math.min(x, maxX));
    const clampedY = Math.max(MARGIN, Math.min(y, maxY));
    panelPos = { x: clampedX, y: clampedY };
    panel.style.right = "auto";
    panel.style.left = `${clampedX}px`;
    panel.style.top = `${clampedY}px`;
  }

  function keepInView() {
    if (!isPanelVisible) return;
    updateScrimAndFab();
    if (window.innerWidth < 640 || isCoarsePointer()) {
      panel.style.left = "";
      panel.style.top = "";
      panel.style.right = "";
      return;
    }
    if (panelPos) {
      placePanel(panelPos.x, panelPos.y);
    }
  }

  function placeFab(x, y) {
    const w = fabPill.offsetWidth || 96;
    const h = fabPill.offsetHeight || 40;
    const maxX = Math.max(8, window.innerWidth - w - 8);
    const maxY = Math.max(8, window.innerHeight - h - 8);
    const clampedX = Math.max(8, Math.min(x, maxX));
    const clampedY = Math.max(8, Math.min(y, maxY));
    fabPos = { x: clampedX, y: clampedY };
    fabPill.style.right = "auto";
    fabPill.style.bottom = "auto";
    fabPill.style.left = `${clampedX}px`;
    fabPill.style.top = `${clampedY}px`;
  }

  // 桌面面板拖拽
  let panelDrag;
  headerWrap.addEventListener("pointerdown", (event) => {
    if (window.innerWidth < 640 || isCoarsePointer()) return;
    if (panelDrag || event.target.closest("button")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const { left, top } = panel.getBoundingClientRect();
    panelDrag = { id: event.pointerId, x: event.clientX - left, y: event.clientY - top };
    try {
      headerWrap.setPointerCapture(event.pointerId);
    } catch {
      // 忽略
    }
    headerWrap.classList.add("dragging");
  });
  headerWrap.addEventListener("pointermove", (event) => {
    if (panelDrag?.id === event.pointerId) {
      placePanel(event.clientX - panelDrag.x, event.clientY - panelDrag.y);
    }
  });
  const endPanelDrag = () => {
    panelDrag = undefined;
    headerWrap.classList.remove("dragging");
  };
  headerWrap.addEventListener("lostpointercapture", endPanelDrag);
  headerWrap.addEventListener("pointerup", endPanelDrag);
  headerWrap.addEventListener("pointercancel", endPanelDrag);

  // 悬浮球：区分点击与拖拽
  let fabDrag;
  let fabMoved = false;
  fabPill.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const rect = fabPill.getBoundingClientRect();
    fabMoved = false;
    fabDrag = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };
    try {
      fabPill.setPointerCapture(event.pointerId);
    } catch {
      // 忽略
    }
  });
  fabPill.addEventListener("pointermove", (event) => {
    if (!fabDrag || fabDrag.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - fabDrag.startX);
    const dy = Math.abs(event.clientY - fabDrag.startY);
    if (dx > 6 || dy > 6) fabMoved = true;
    if (fabMoved) {
      placeFab(event.clientX - fabDrag.offsetX, event.clientY - fabDrag.offsetY);
    }
  });
  const endFabDrag = () => {
    if (!fabDrag) return;
    const wasClick = !fabMoved;
    fabDrag = undefined;
    if (wasClick) showPanel();
  };
  fabPill.addEventListener("pointerup", endFabDrag);
  fabPill.addEventListener("pointercancel", () => {
    fabDrag = undefined;
  });

  // 适配旋转屏幕 & 手机软键盘弹出
  window.addEventListener("resize", () => {
    keepInView();
    if (fabPos && !fabPill.hidden) placeFab(fabPos.x, fabPos.y);
  });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", () => {
      if (isPanelVisible && (window.innerWidth < 640 || isCoarsePointer())) {
        const vh = Math.max(240, window.visualViewport.height);
        panel.style.maxHeight = `${Math.floor(vh * 0.85)}px`;
      } else {
        panel.style.maxHeight = "";
      }
      keepInView();
    });
  }

  // SPA 页面动态监听
  let observer = null;
  let observeTimer;
  function handleMutations(mutations) {
    if (!settings.autoRescan) return;
    const relevant = mutations.some((m) => m.target !== host && !host.contains(m.target));
    if (!relevant) return;
    clearTimeout(observeTimer);
    observeTimer = setTimeout(() => {
      const result = scan({ silent: true });
      if (result.count > 0 && result.changed && settings.autoPopup && !isPanelVisible && !userDismissed) {
        isPanelVisible = true;
        panel.hidden = false;
        updateScrimAndFab();
        keepInView();
      }
    }, 800);
  }

  function startObserver() {
    if (observer || typeof MutationObserver !== "function" || !document.documentElement) return;
    observer = new MutationObserver(handleMutations);
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  function stopObserver() {
    clearTimeout(observeTimer);
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  if (typeof chrome !== "undefined" && chrome.runtime?.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message) return;
      if (message.type === "SHEERID_TOGGLE") {
        togglePanel();
        sendResponse({ ok: true, visible: isPanelVisible });
      } else if (message.type === "SHEERID_OPEN") {
        showPanel();
        sendResponse({ ok: true, visible: true });
      }
    });
  }

  document.documentElement.append(host);
  globalThis.__sheerIdFinderLoaded = true;
  globalThis.sheerIdLinkFinder = {
    toggle: togglePanel,
    open: showPanel,
    hide: hidePanel,
    rescan: () => scan(),
    isConnected: () => host.isConnected,
  };

  loadSettings().then(() => {
    filterInput.value = settings.programIdFilter;
    autoPopupToggle.checkbox.checked = settings.autoPopup;
    floatingPillToggle.checkbox.checked = settings.showFloatingPill;
    autoRescanToggle.checkbox.checked = settings.autoRescan;
    updateFilterIndicator();
    const res = scan({ silent: false });
    if (res.count > 0 && settings.autoPopup) {
      isPanelVisible = true;
      panel.hidden = false;
    }
    updateScrimAndFab();
    keepInView();
    if (settings.autoRescan) startObserver();
  });
})();


if (typeof GM_registerMenuCommand === "function") {
  try {
    GM_registerMenuCommand("打开/隐藏 SheerID 链接助手", () => {
      if (globalThis.sheerIdLinkFinder) globalThis.sheerIdLinkFinder.toggle();
    });
  } catch (e) {
    // 忽略脚本管理器差异
  }
}
