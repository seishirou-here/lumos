import type { SharedPayload } from '@shared/shareTarget';

const PENDING_SHARE_KEY = 'lumos-pending-share-v1';
const PENDING_SHARE_TTL_MS = 15 * 60 * 1000;

interface StoredSharePayload {
  payload: SharedPayload;
  capturedAt: number;
}

/**
 * Temporarily stash an incoming Web Share Target payload in `sessionStorage` so it
 * survives Firebase Auth hydration or `signInWithRedirect` round-trips.
 */
export function savePendingShare(payload: SharedPayload): void {
  try {
    const entry: StoredSharePayload = {
      payload,
      capturedAt: Date.now(),
    };
    window.sessionStorage.setItem(PENDING_SHARE_KEY, JSON.stringify(entry));
  } catch {
    // Private browsing or disabled storage: React state still carries the payload.
  }
}

export function readPendingShare(): SharedPayload | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_SHARE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<StoredSharePayload> | null;
    if (
      !parsed ||
      typeof parsed.capturedAt !== 'number' ||
      Date.now() - parsed.capturedAt > PENDING_SHARE_TTL_MS ||
      !parsed.payload ||
      typeof parsed.payload !== 'object'
    ) {
      window.sessionStorage.removeItem(PENDING_SHARE_KEY);
      return null;
    }

    const candidate = parsed.payload as Partial<SharedPayload>;
    if (
      typeof candidate.title !== 'string' ||
      typeof candidate.text !== 'string' ||
      (candidate.url !== null && typeof candidate.url !== 'string')
    ) {
      window.sessionStorage.removeItem(PENDING_SHARE_KEY);
      return null;
    }

    return candidate as SharedPayload;
  } catch {
    return null;
  }
}

export function clearPendingShare(): void {
  try {
    window.sessionStorage.removeItem(PENDING_SHARE_KEY);
  } catch {
    // Ignore storage cleanup errors.
  }
}
