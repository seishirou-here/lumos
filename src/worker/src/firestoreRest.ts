import type { CalendarEventItem, CalendarRecurrence, RecurrenceFreq } from '../../shared/types.js';

export type FirestoreRestValue =
  | { nullValue: null }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { stringValue: string }
  | { arrayValue: { values?: FirestoreRestValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreRestValue> } };

export interface FirestoreRestDocument {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
}

/** Decode a Firestore REST v1 Value into a plain JS value. */
export function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val) return undefined;
  if ('nullValue' in val) return null;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('stringValue' in val) return val.stringValue;
  if ('arrayValue' in val) {
    return (val.arrayValue.values ?? []).map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreDocument(doc: FirestoreRestDocument): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

/** Encode a plain JS value into a Firestore REST v1 Value. */
export function encodeFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => encodeFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function encodeFields(obj: Record<string, unknown>): Record<string, FirestoreRestValue> {
  const fields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) fields[k] = encodeFirestoreValue(v);
  }
  return fields;
}

function baseUrl(projectId: string): string {
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}

function parseRecurrence(raw: unknown): CalendarRecurrence | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const freq = obj.freq;
  if (freq !== 'weekly' && freq !== 'monthly' && freq !== 'yearly') return undefined;
  const rec: CalendarRecurrence = { freq: freq as RecurrenceFreq };
  if (typeof obj.interval === 'number' && obj.interval >= 1) rec.interval = Math.floor(obj.interval);
  if (Array.isArray(obj.byWeekday)) {
    const valid = obj.byWeekday.filter((d): d is number => typeof d === 'number' && d >= 0 && d <= 6);
    if (valid.length > 0) rec.byWeekday = valid;
  }
  if (typeof obj.until === 'string') rec.until = obj.until;
  if (Array.isArray(obj.exdates)) {
    const valid = obj.exdates.filter((d): d is string => typeof d === 'string');
    if (valid.length > 0) rec.exdates = valid;
  }
  return rec;
}

function toIndexedEvent(raw: unknown): CalendarEventItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.start !== 'string') return null;
  const reminderOffsets = Array.isArray(obj.reminderOffsets)
    ? obj.reminderOffsets.filter((v): v is number => typeof v === 'number' && v >= 0)
    : undefined;
  return {
    id: obj.id,
    title: typeof obj.title === 'string' ? obj.title : '(Tanpa Judul)',
    start: obj.start,
    end: typeof obj.end === 'string' ? obj.end : undefined,
    allDay: obj.allDay !== false && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(obj.start),
    location: typeof obj.location === 'string' ? obj.location : undefined,
    tags: Array.isArray(obj.tags) ? obj.tags.filter((t): t is string => typeof t === 'string') : undefined,
    recurrence: parseRecurrence(obj.recurrence),
    reminderMinutes: typeof obj.reminderMinutes === 'number' ? obj.reminderMinutes : null,
    reminderOffsets,
    reminderTime: typeof obj.reminderTime === 'string' ? obj.reminderTime : undefined,
  };
}

const FETCH_TIMEOUT_MS = 10_000;
const MAX_TOKEN_PAGES = 5;

export interface PushTokenDevice {
  docId: string;
  token: string;
}

/**
 * Read single compact `meta/reminderIndex` doc (1 Firestore read per tick!).
 * Returns `null` if the index document has not been created yet.
 */
export async function fetchReminderIndexEvents(
  projectId: string,
  accessToken: string,
): Promise<CalendarEventItem[] | null> {
  const res = await fetch(`${baseUrl(projectId)}/meta/reminderIndex`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore get meta/reminderIndex failed (HTTP ${res.status}).`);
  }
  const doc = (await res.json()) as FirestoreRestDocument;
  const decoded = decodeFirestoreDocument(doc);
  const rawList = Array.isArray(decoded.events) ? decoded.events : [];
  return rawList.map(toIndexedEvent).filter((e): e is CalendarEventItem => e !== null);
}

/** Read all registered FCM push tokens with pagination (only invoked when a notification is due). */
export async function fetchPushTokens(
  projectId: string,
  accessToken: string,
): Promise<PushTokenDevice[]> {
  const result: PushTokenDevice[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_TOKEN_PAGES; page++) {
    const query = pageToken
      ? `pageSize=50&pageToken=${encodeURIComponent(pageToken)}`
      : 'pageSize=50';
    const res = await fetch(`${baseUrl(projectId)}/pushTokens?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`Firestore list pushTokens failed (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      documents?: FirestoreRestDocument[];
      nextPageToken?: string;
    };
    for (const doc of data.documents ?? []) {
      const decoded = decodeFirestoreDocument(doc);
      const token = typeof decoded.token === 'string' ? decoded.token.trim() : '';
      const docId = doc.name?.split('/').pop() ?? '';
      if (token && docId) {
        result.push({ docId, token });
      }
    }
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }

  return result;
}

/**
 * Atomic dedup claim on `reminderLogs/{dedupId}`.
 * Returns `true` if claimed by this worker, `false` if already claimed (HTTP 409).
 */
export async function claimReminderLog(
  projectId: string,
  accessToken: string,
  dedupId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const res = await fetch(
    `${baseUrl(projectId)}/reminderLogs?documentId=${encodeURIComponent(dedupId)}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ fields: encodeFields(payload) }),
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  if (res.status === 409) return false;
  if (!res.ok) {
    throw new Error(`Firestore claim reminderLogs/${dedupId} failed (HTTP ${res.status}).`);
  }
  return true;
}

export async function deleteFirestoreDoc(
  projectId: string,
  accessToken: string,
  collectionName: string,
  docId: string,
): Promise<boolean> {
  const res = await fetch(
    `${baseUrl(projectId)}/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );
  return res.ok || res.status === 404;
}
