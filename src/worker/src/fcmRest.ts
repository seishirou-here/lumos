import { deleteFirestoreDoc, fetchPushTokens } from './firestoreRest.js';

export interface WorkerPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  priority?: 'high' | 'normal';
}

export interface WorkerPushResult {
  total: number;
  sent: number;
  pruned: number;
  errors: string[];
}

const STALE_ERROR_CODES = new Set([
  'UNREGISTERED',
  'INVALID_ARGUMENT',
  'SENDER_ID_MISMATCH',
]);

/** Send high-priority FCM HTTP v1 Web Push notifications to all stored devices. */
export async function sendFcmPushToAll(
  projectId: string,
  accessToken: string,
  payload: WorkerPushPayload,
): Promise<WorkerPushResult> {
  const devices = await fetchPushTokens(projectId, accessToken);
  if (devices.length === 0) {
    return { total: 0, sent: 0, pruned: 0, errors: [] };
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  const priority = payload.priority ?? 'high';
  const result: WorkerPushResult = {
    total: devices.length,
    sent: 0,
    pruned: 0,
    errors: [],
  };

  for (const device of devices) {
    const messageBody = {
      message: {
        token: device.token,
        data: {
          title: payload.title.slice(0, 120),
          body: payload.body.slice(0, 240),
          url: payload.url || '/',
          tag: payload.tag || 'lumos-reminder',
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
          fcm_options: {
            link: payload.url || '/',
          },
        },
      },
    };

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messageBody),
    });

    if (res.ok) {
      result.sent += 1;
      continue;
    }

    const errJson = (await res.json().catch(() => ({}))) as {
      error?: {
        status?: string;
        message?: string;
        details?: Array<{ errorCode?: string }>;
      };
    };
    const fcmCode =
      errJson.error?.details?.find((d) => d.errorCode)?.errorCode ||
      errJson.error?.status ||
      String(res.status);

    if (STALE_ERROR_CODES.has(fcmCode)) {
      await deleteFirestoreDoc(projectId, accessToken, 'pushTokens', device.docId).catch(() => {});
      result.pruned += 1;
    } else {
      result.errors.push(`${fcmCode}: ${errJson.error?.message ?? 'FCM send failed'}`);
    }
  }

  return result;
}
