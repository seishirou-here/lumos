import { getMessaging } from 'firebase-admin/messaging';

import { getFirestoreDb } from './firebase.js';

/**
 * Send phone notifications through Firebase Cloud Messaging (free on Spark).
 * Device tokens are written by the PWA into `pushTokens/{sha256(token)}`.
 * Messages are data-only; `src/web/src/sw.ts` renders them synchronously.
 */

const PUSH_TOKENS_COLLECTION = 'pushTokens';
const ONE_DAY_SECONDS = 24 * 60 * 60;
const FCM_MULTICAST_CHUNK_SIZE = 500;

/**
 * Only prune tokens on definitive unregistered / invalid-token errors.
 * Never prune on generic `messaging/invalid-argument`, which also triggers on payload errors.
 */
export const STALE_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

export interface PushPayload {
  title: string;
  body: string;
  /** Path opened when the notification is tapped (default `/`). */
  url?: string;
  /** Same tag replaces the previous notification instead of stacking. */
  tag?: string;
  /** Delivery & presentation urgency (default `high` for reminders & alerts). */
  priority?: 'high' | 'normal';
}

export interface PushResult {
  total: number;
  sent: number;
  failed: number;
  pruned: number;
  errors: string[];
}

export async function sendPushToAllDevices(payload: PushPayload): Promise<PushResult> {
  const db = getFirestoreDb(); // also initializes the Admin app
  const snapshot = await db.collection(PUSH_TOKENS_COLLECTION).get();

  const devices = snapshot.docs
    .map((docSnap) => ({ id: docSnap.id, token: docSnap.get('token') as unknown }))
    .filter((d): d is { id: string; token: string } => typeof d.token === 'string' && d.token.length > 0);

  const result: PushResult = { total: devices.length, sent: 0, failed: 0, pruned: 0, errors: [] };
  if (devices.length === 0) return result;

  const priority = payload.priority ?? 'high';
  const data: Record<string, string> = {
    title: payload.title.slice(0, 120),
    body: payload.body.slice(0, 240),
    url: (payload.url ?? '/').slice(0, 512),
    priority,
  };
  if (payload.tag) data.tag = payload.tag.slice(0, 128);

  const messaging = getMessaging();
  for (let offset = 0; offset < devices.length; offset += FCM_MULTICAST_CHUNK_SIZE) {
    const chunk = devices.slice(offset, offset + FCM_MULTICAST_CHUNK_SIZE);
    const response = await messaging.sendEachForMulticast({
      tokens: chunk.map((d) => d.token),
      data,
      android: {
        priority,
      },
      webpush: {
        headers: { Urgency: priority, TTL: String(ONE_DAY_SECONDS) },
      },
    });

    result.sent += response.successCount;
    result.failed += response.failureCount;

    await Promise.all(
      response.responses.map(async (res, index) => {
        if (res.success) return;
        const code = res.error?.code ?? 'unknown';
        result.errors.push(`${code}: ${(res.error?.message ?? '').slice(0, 120)}`.trim());
        if (STALE_TOKEN_CODES.has(code)) {
          await db.collection(PUSH_TOKENS_COLLECTION).doc(chunk[index].id).delete().catch(() => {});
          result.pruned += 1;
        }
      }),
    );
  }

  return result;
}
