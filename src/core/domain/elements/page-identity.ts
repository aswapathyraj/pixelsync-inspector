export const SUPPORTED_PAGE_PROTOCOLS = ['http:', 'https:'] as const;

export const MAX_PATHNAME_LENGTH = 512;
export const MAX_PAGE_TITLE_LENGTH = 160;
export const FALLBACK_PAGE_TITLE = 'Untitled page';

export interface PageIdentity {
  readonly url: string;
  readonly origin: string;
  readonly pathname: string;
  readonly title: string;
}

/**
 * Returns true only for regular http(s) pages. Browser surfaces (chrome://, devtools://,
 * the Chrome Web Store, etc.) are intentionally excluded by protocol.
 */
export function isSupportedPageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      (SUPPORTED_PAGE_PROTOCOLS as readonly string[]).includes(parsed.protocol) &&
      parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

/**
 * Normalizes a pathname for display without ever including a query string or hash.
 * Control characters are removed and the result is capped so untrusted page data
 * cannot bloat layout or persisted records.
 */
export function sanitizePathname(pathname: string): string {
  // eslint-disable-next-line no-control-regex -- stripping control characters is the intent
  const withoutControls = pathname.replace(/[\u0000-\u001f\u007f]/g, '');
  const pathOnly = withoutControls.split(/[?#]/, 1)[0] ?? '';
  const trimmed = pathOnly.trim();
  if (trimmed.length === 0) {
    return '/';
  }
  const rooted = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const collapsed = rooted.replace(/\/{2,}/g, '/');
  return collapsed.length > MAX_PATHNAME_LENGTH
    ? collapsed.slice(0, MAX_PATHNAME_LENGTH)
    : collapsed;
}

export function sanitizePageTitle(title: string): string {
  const cleaned = title.replace(/\s+/g, ' ').trim();
  if (cleaned.length === 0) {
    return FALLBACK_PAGE_TITLE;
  }
  return cleaned.length > MAX_PAGE_TITLE_LENGTH
    ? `${cleaned.slice(0, MAX_PAGE_TITLE_LENGTH - 1)}…`
    : cleaned;
}

/**
 * Builds a privacy-preserving page identity. Query strings, hashes, and credentials are
 * dropped; unsupported or malformed URLs return null.
 */
export function toPageIdentity(rawUrl: string, rawTitle: string): PageIdentity | null {
  if (!isSupportedPageUrl(rawUrl)) {
    return null;
  }
  const parsed = new URL(rawUrl);
  const pathname = sanitizePathname(parsed.pathname);
  return {
    url: `${parsed.origin}${pathname}`,
    origin: parsed.origin,
    pathname,
    title: sanitizePageTitle(rawTitle),
  };
}

/** Short, human-friendly hostname for compact UI chrome. */
export function displayHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin.replace(/^https?:\/\//, '') || 'Unknown page';
  }
}
