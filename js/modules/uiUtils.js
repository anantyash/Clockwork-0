/**
 * Shared UI & URL Utility Module
 * Reusable components across Favicons, Todos, and Bookmarks to eliminate duplication.
 */

export const ICONS = {
  edit: `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
      <path d="m15 5 4 4"/>
    </svg>
  `,
  delete: `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"/>
      <line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  `,
  save: `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="20 6 9 17 4 12"/>
    </svg>
  `,
  cancel: `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"/>
      <line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  `,
  dragHandle: `
    <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
      <circle cx="9" cy="6" r="1.5" />
      <circle cx="15" cy="6" r="1.5" />
      <circle cx="9" cy="12" r="1.5" />
      <circle cx="15" cy="12" r="1.5" />
      <circle cx="9" cy="18" r="1.5" />
      <circle cx="15" cy="18" r="1.5" />
    </svg>
  `,
  copy: `
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  `,
  chevron: `
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <polyline points="6 9 12 15 18 9"/>
    </svg>
  `,
};

/**
 * Normalize and validate user-entered URL.
 * Returns normalized URL string or null if invalid.
 */
export function normalizeUrl(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  const candidate =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const host = parsed.hostname;
    if (!host || (!host.includes(".") && host !== "localhost")) {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Extract hostname from a URL string.
 */
export function extractDomain(url) {
  try {
    const parsed = new URL(
      url.startsWith("http://") || url.startsWith("https://")
        ? url
        : `https://${url}`,
    );
    return parsed.hostname;
  } catch {
    return "";
  }
}

/**
 * Derive a clean readable fallback title from a URL when HTML SEO fetch is unavailable.
 */
export function getFallbackTitleFromUrl(url) {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, "");
    const path = parsed.pathname.replace(/\/+$/, "");
    if (!path || path === "/") return host;
    const shortPath = path.length > 32 ? path.slice(0, 32) + "..." : path;
    return `${host}${shortPath}`;
  } catch {
    return url;
  }
}

/**
 * Create a favicon <img> element with automatic fallback letter badge on error.
 */
export function createFaviconElement(url, title = "", fallbackClass = "fav-fallback-letter") {
  const domain = extractDomain(url);
  const wrap = document.createDocumentFragment();

  const img = document.createElement("img");
  img.src = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
  img.alt = title || domain || "Site icon";
  img.loading = "lazy";

  const fallback = document.createElement("span");
  fallback.className = fallbackClass;
  fallback.textContent = (title || domain || "•").charAt(0).toUpperCase();
  fallback.style.display = "none";

  img.onerror = () => {
    img.style.display = "none";
    fallback.style.display = "inline-flex";
  };

  wrap.appendChild(img);
  wrap.appendChild(fallback);
  return wrap;
}

function isPrivateHostname(hostname) {
  if (!hostname) return true;
  const h = hostname.toLowerCase();
  return (
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "[::1]" ||
    h.endsWith(".local") ||
    /^10\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h)
  );
}

const BLOCKED_TITLES = new Set([
  "just a moment...",
  "attention required! | cloudflare",
  "access denied",
  "403 forbidden",
  "robot or human?",
  "verify you are human",
  "security check",
]);

function extractTitleFromHtml(html) {
  if (!html) return null;
  const doc = new DOMParser().parseFromString(html, "text/html");

  const headTitle = doc.head?.querySelector("title")?.textContent?.trim();
  const docTitle = doc.title?.trim();
  const ogTitle = doc
    .querySelector('meta[property="og:title"], meta[name="og:title"]')
    ?.getAttribute("content")
    ?.trim();
  const twitterTitle = doc
    .querySelector('meta[name="twitter:title"], meta[property="twitter:title"]')
    ?.getAttribute("content")
    ?.trim();
  const metaTitle = doc
    .querySelector('meta[name="title"]')
    ?.getAttribute("content")
    ?.trim();
  const h1Title = doc.querySelector("h1")?.textContent?.trim();

  const candidates = [headTitle, docTitle, ogTitle, twitterTitle, metaTitle, h1Title];
  for (const candidate of candidates) {
    if (candidate && !BLOCKED_TITLES.has(candidate.toLowerCase())) {
      return candidate.replace(/\s+/g, " ").slice(0, 140);
    }
  }
  return null;
}

async function readHeadHtml(response, maxBytes = 131072) {
  if (!response.body || typeof response.body.getReader !== "function") {
    const text = await response.text();
    return text.slice(0, maxBytes);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let html = "";
  let totalBytes = 0;

  try {
    while (totalBytes < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      html += decoder.decode(value, { stream: true });
      if (/<\/head>/i.test(html) || /<\/title>/i.test(html)) {
        break;
      }
    }
    html += decoder.decode();
  } finally {
    reader.cancel().catch(() => {});
  }

  return html;
}

/**
 * Fetch the SEO title (<title>, og:title, twitter:title, or <h1>) for a URL.
 * Returns { title: string, resolved: boolean }.
 */
export async function fetchSeoTitle(url, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  // 1. Direct HTML fetch (works inside Chrome Extension with host_permissions)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: "follow",
    });

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const isBinary =
      contentType.startsWith("image/") ||
      contentType.startsWith("video/") ||
      contentType.startsWith("audio/") ||
      contentType.includes("application/pdf") ||
      contentType.includes("application/octet-stream");

    if (response.ok && !isBinary) {
      const html = await readHeadHtml(response);
      const parsedTitle = extractTitleFromHtml(html);
      if (parsedTitle) {
        clearTimeout(timer);
        return { title: parsedTitle, resolved: true };
      }
    }
  } catch {
    // Fall through to metadata fallback
  }

  // 2. Fallback metadata lookup for public URLs if direct fetch was blocked by CORS or bot checks
  const host = extractDomain(url);
  if (!isPrivateHostname(host)) {
    try {
      const metaRes = await fetch(
        `https://api.microlink.io/?url=${encodeURIComponent(url)}`,
        { signal: controller.signal },
      );
      if (metaRes.ok) {
        const json = await metaRes.json();
        const remoteTitle = json?.data?.title?.trim();
        if (remoteTitle && !BLOCKED_TITLES.has(remoteTitle.toLowerCase())) {
          clearTimeout(timer);
          return {
            title: remoteTitle.replace(/\s+/g, " ").slice(0, 140),
            resolved: true,
          };
        }
      }
    } catch {
      // Ignore fallback errors
    }
  }

  clearTimeout(timer);
  return { title: getFallbackTitleFromUrl(url), resolved: false };
}

/**
 * Create a reusable small icon button (used in Todo and Bookmark lists).
 */
export function createActionButton({
  className = "",
  title = "",
  ariaLabel = "",
  iconHtml = "",
  onClick,
}) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `todo-action-btn ${className}`.trim();
  if (title) btn.title = title;
  if (ariaLabel) btn.setAttribute("aria-label", ariaLabel);
  btn.innerHTML = iconHtml;
  if (onClick) {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      onClick(e);
    });
  }
  return btn;
}

/**
 * Build a reusable inline text editor with Save/Cancel buttons and Enter/Escape support.
 * Returns { inputEl, actionsEl }.
 */
export function createInlineEditor({
  initialValue = "",
  maxLength = 100,
  placeholder = "",
  ariaLabel = "Edit value",
  saveTitle = "Save (Enter)",
  cancelTitle = "Cancel (Esc)",
  onSave,
  onCancel,
}) {
  const inputEl = document.createElement("input");
  inputEl.type = "text";
  inputEl.className = "todo-edit-input";
  inputEl.value = initialValue;
  if (maxLength) inputEl.maxLength = maxLength;
  if (placeholder) inputEl.placeholder = placeholder;
  inputEl.setAttribute("aria-label", ariaLabel);

  const actionsEl = document.createElement("div");
  actionsEl.className = "todo-actions is-editing-actions";

  const triggerSave = () => onSave?.(inputEl.value, inputEl);
  const triggerCancel = () => onCancel?.();

  inputEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      triggerSave();
    } else if (e.key === "Escape") {
      e.preventDefault();
      triggerCancel();
    }
  });

  const saveBtn = createActionButton({
    className: "todo-save-btn",
    title: saveTitle,
    ariaLabel: saveTitle,
    iconHtml: ICONS.save,
    onClick: triggerSave,
  });

  const cancelBtn = createActionButton({
    className: "todo-cancel-btn",
    title: cancelTitle,
    ariaLabel: cancelTitle,
    iconHtml: ICONS.cancel,
    onClick: triggerCancel,
  });

  actionsEl.appendChild(saveBtn);
  actionsEl.appendChild(cancelBtn);

  requestAnimationFrame(() => {
    inputEl.focus();
    inputEl.select();
  });

  return { inputEl, actionsEl };
}
