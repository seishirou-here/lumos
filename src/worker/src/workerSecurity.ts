/**
 * Pure, zero-import security and FCM payload helpers for the Cloudflare Worker.
 * Isolated so Node.js `node --test` can unit-test them directly without bundler resolution.
 */

export interface WorkerPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  priority?: 'high' | 'normal';
}

/**
 * Only prune tokens on definitive unregistered / project-mismatch FCM errors.
 * Never prune on generic `INVALID_ARGUMENT`, which also fires for payload issues
 * (e.g., invalid `fcm_options.link` or oversized data fields).
 */
export const STALE_ERROR_CODES = new Set([
  'UNREGISTERED',
  'SENDER_ID_MISMATCH',
]);

/**
 * Resolve an optional full HTTPS link for FCM `webpush.fcm_options.link` (FCM HTTP v1
 * rejects relative paths). Returns `undefined` if no valid HTTPS origin/link is configured.
 */
export function resolveFcmHttpsLink(rawUrl?: string, appOrigin?: string): string | undefined {
  const target = (rawUrl || '/').trim();
  if (appOrigin) {
    try {
      const originUrl = new URL(appOrigin);
      if (originUrl.protocol !== 'https:') return undefined;
      const resolved = new URL(target, originUrl.origin);
      if (resolved.origin !== originUrl.origin || resolved.protocol !== 'https:') {
        return undefined;
      }
      return resolved.href;
    } catch {
      return undefined;
    }
  }
  try {
    const parsed = new URL(target);
    return parsed.protocol === 'https:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

export function buildFcmMessageBody(
  deviceToken: string,
  payload: WorkerPushPayload,
  appOrigin?: string,
): Record<string, unknown> {
  const priority = payload.priority ?? 'high';
  const httpsLink = resolveFcmHttpsLink(payload.url, appOrigin);
  return {
    message: {
      token: deviceToken,
      data: {
        title: payload.title.slice(0, 120),
        body: payload.body.slice(0, 240),
        url: (payload.url || '/').slice(0, 512),
        tag: (payload.tag || 'lumos-reminder').slice(0, 128),
        priority,
      },
      android: {
        priority: priority === 'high' ? 'HIGH' : 'NORMAL',
        ttl: '3600s',
      },
      webpush: {
        headers: {
          Urgency: priority === 'high' ? 'high' : 'normal',
          TTL: '3600',
        },
        ...(httpsLink ? { fcm_options: { link: httpsLink } } : {}),
      },
    },
  };
}

/** Constant-time Bearer token verification using fixed-length SHA-256 digests. */
export async function verifyBearerSecret(
  authHeader: string | null,
  secret: string,
): Promise<boolean> {
  if (!authHeader || !secret) return false;
  const enc = new TextEncoder();
  const [actualHash, expectedHash] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(authHeader)),
    crypto.subtle.digest('SHA-256', enc.encode(`Bearer ${secret}`)),
  ]);
  const a = new Uint8Array(actualHash);
  const b = new Uint8Array(expectedHash);
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}
