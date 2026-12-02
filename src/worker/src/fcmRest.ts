import { deleteFirestoreDoc, fetchPushTokens, type PushTokenDevice } from './firestoreRest.js';
import {
  buildFcmMessageBody,
  STALE_ERROR_CODES,
  type WorkerPushPayload,
} from './workerSecurity.js';

export { buildFcmMessageBody, resolveFcmHttpsLink, STALE_ERROR_CODES } from './workerSecurity.js';
export type { WorkerPushPayload } from './workerSecurity.js';

export interface WorkerPushResult {
  total: number;
  sent: number;
  pruned: number;
  errors: string[];
}

const FETCH_TIMEOUT_MS = 10_000;

/** Send high-priority FCM HTTP v1 Web Push notifications to all stored devices. */
export async function sendFcmPushToAll(
  projectId: string,
  accessToken: string,
  payload: WorkerPushPayload,
  options?: {
    devices?: PushTokenDevice[];
    appOrigin?: string;
  },
): Promise<WorkerPushResult> {
  const devices = options?.devices ?? (await fetchPushTokens(projectId, accessToken));
  if (devices.length === 0) {
    return { total: 0, sent: 0, pruned: 0, errors: [] };
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
  const result: WorkerPushResult = {
    total: devices.length,
    sent: 0,
    pruned: 0,
    errors: [],
  };

  for (const device of devices) {
    const messageBody = buildFcmMessageBody(device.token, payload, options?.appOrigin);

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messageBody),
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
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
        await deleteFirestoreDoc(projectId, accessToken, 'pushTokens', device.docId).catch(
          () => false,
        );
        result.pruned += 1;
      } else {
        result.errors.push(`${fcmCode}: ${(errJson.error?.message ?? 'FCM send failed').slice(0, 120)}`);
      }
    } catch (err) {
      result.errors.push(
        `NETWORK: ${err instanceof Error ? err.message.slice(0, 120) : 'fetch failed'}`,
      );
    }
  }

  return result;
}
