/**
 * Safe same-origin URL and calendar date validation helpers shared across the PWA and Service Worker.
 */

/**
 * Resolve a notification or deep-link URL against `origin`, strictly requiring an
 * `http:` or `https:` scheme and exact origin match. Falls back to `${origin}/` on any
 * cross-origin, protocol-relative (`//evil.example`), non-HTTP(S), or malformed input.
 */
export function resolveSafeNotificationUrl(rawUrl: unknown, origin: string): string {
  const fallback = new URL('/', origin).href;
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;

  try {
    const base = new URL(origin);
    const parsed = new URL(trimmed, base.origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return fallback;
    }
    if (parsed.origin !== base.origin) {
      return fallback;
    }
    return parsed.href;
  } catch {
    return fallback;
  }
}

/** Strictly verify that `candidateUrl` shares the exact same origin as `origin`. */
export function isSameOriginUrl(candidateUrl: string, origin: string): boolean {
  try {
    return new URL(candidateUrl).origin === new URL(origin).origin;
  } catch {
    return false;
  }
}

/** Validate a strict calendar `YYYY-MM-DD` date string (real month 01..12 and valid day). */
export function isValidIsoDate(raw: string | null | undefined): raw is string {
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [y, m, d] = raw.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() + 1 === m && dt.getUTCDate() === d;
}
