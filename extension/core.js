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
