import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';

import type {
  CalendarColorKey,
  CalendarEventItem,
  CalendarRecurrence,
  CalendarTagItem,
  RecurrenceFreq,
} from '@shared/types';
import {
  buildReminderIndexDoc,
  formatLocalDate,
  getEffectiveReminderOffsets,
} from '@shared/recurrence';

import {
  DEFAULT_CALENDAR_TAGS,
  isCalendarColorKey,
  normalizeTagSlug,
} from './calendarColors';
import { db } from './firebase';

const CALENDAR_COLLECTION = 'calendarEvents';
const TAGS_COLLECTION = 'calendarTags';
const META_COLLECTION = 'meta';
const REMINDER_INDEX_DOC_ID = 'reminderIndex';

function requireDb() {
  if (!db) {
    throw new Error('Cloud Firestore belum dikonfigurasi.');
  }
  return db;
}

function parseRecurrence(raw: unknown): CalendarRecurrence | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const freq = obj.freq;
  if (freq !== 'weekly' && freq !== 'monthly' && freq !== 'yearly' && freq !== 'none') {
    return undefined;
  }
  if (freq === 'none') return undefined;

  const recurrence: CalendarRecurrence = { freq: freq as RecurrenceFreq };
  if (typeof obj.interval === 'number' && Number.isFinite(obj.interval) && obj.interval >= 1) {
    recurrence.interval = Math.floor(obj.interval);
  }
  if (Array.isArray(obj.byWeekday)) {
    const valid = obj.byWeekday.filter(
      (d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
    );
    if (valid.length > 0) recurrence.byWeekday = valid;
  }
  if (typeof obj.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.until)) {
    recurrence.until = obj.until;
  }
  if (Array.isArray(obj.exdates)) {
    const valid = obj.exdates.filter(
      (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
    );
    if (valid.length > 0) recurrence.exdates = valid;
  }
  return recurrence;
}

function toCalendarEvent(id: string, data: DocumentData): CalendarEventItem {
  const start =
    typeof data.start === 'string' && data.start.trim()
      ? data.start.trim()
      : formatLocalDate();

  const rawOffsets = Array.isArray(data.reminderOffsets)
    ? data.reminderOffsets.filter(
        (v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0,
      )
    : undefined;
  const legacyMinutes =
    typeof data.reminderMinutes === 'number' && Number.isFinite(data.reminderMinutes)
      ? data.reminderMinutes
      : null;
  const effectiveOffsets = getEffectiveReminderOffsets({
    reminderOffsets: rawOffsets,
    reminderMinutes: legacyMinutes,
  });

  return {
    id,
    title: typeof data.title === 'string' ? data.title : '(Tanpa Judul)',
    start,
    end: typeof data.end === 'string' && data.end.trim() ? data.end.trim() : undefined,
    allDay: data.allDay !== false && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(start),
    description: typeof data.description === 'string' ? data.description : undefined,
    location: typeof data.location === 'string' ? data.location : undefined,
    tags: Array.isArray(data.tags)
      ? data.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : undefined,
    color: typeof data.color === 'string' ? data.color : undefined,
    recurrence: parseRecurrence(data.recurrence),
    reminderMinutes: effectiveOffsets.length > 0 ? effectiveOffsets[0] : null,
    ...(effectiveOffsets.length > 0 ? { reminderOffsets: effectiveOffsets } : {}),
    reminderTime:
      typeof data.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(data.reminderTime)
        ? data.reminderTime
        : undefined,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : undefined,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

function toCalendarTag(id: string, data: DocumentData, fallbackOrder: number): CalendarTagItem {
  const name =
    typeof data.name === 'string' && data.name.trim()
      ? normalizeTagSlug(data.name)
      : normalizeTagSlug(id);
  const color: CalendarColorKey = isCalendarColorKey(data.color) ? data.color : 'slate';
  const defaultPrivate = (name || id) === 'personal' || (name || id) === 'pribadi';
  const defaultReminderOffsets = Array.isArray(data.defaultReminderOffsets)
    ? data.defaultReminderOffsets
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0)
        .map((v) => Math.floor(v))
        .slice(0, 3)
    : undefined;

  return {
    id,
    name: name || id,
    color,
    isPrivate: typeof data.isPrivate === 'boolean' ? data.isPrivate : defaultPrivate,
    ...(defaultReminderOffsets && defaultReminderOffsets.length > 0
      ? { defaultReminderOffsets }
      : {}),
    sortOrder: typeof data.sortOrder === 'number' ? data.sortOrder : fallbackOrder,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
  };
}

/** Real-time subscription to calendar events stored in Cloud Firestore. */
export function subscribeCalendarEvents(
  onData: (events: CalendarEventItem[]) => void,
  onError?: (error: Error) => void,
): () => void {
  const firestore = requireDb();
  const eventsQuery = query(collection(firestore, CALENDAR_COLLECTION), orderBy('start', 'asc'));

  return onSnapshot(
    eventsQuery,
    (snapshot) => {
      const events = snapshot.docs.map((docSnap) => toCalendarEvent(docSnap.id, docSnap.data()));
      onData(events);
    },
    (error) => {
      onError?.(error);
    },
  );
}

/** Build a clean Firestore payload with zero `undefined` values. */
function buildEventPayload(event: CalendarEventItem): Record<string, unknown> {
  const now = Date.now();
  const payload: Record<string, unknown> = {
    title: event.title.trim(),
    start: event.start,
    allDay: event.allDay ?? true,
    createdAt: event.createdAt ?? now,
    updatedAt: now,
  };

  if (event.end && event.end.trim()) payload.end = event.end.trim();
  if (event.description && event.description.trim()) payload.description = event.description.trim();
  if (event.location && event.location.trim()) payload.location = event.location.trim();
  if (event.tags && event.tags.length > 0) payload.tags = Array.from(new Set(event.tags));
  if (event.color) payload.color = event.color;

  if (event.recurrence && event.recurrence.freq !== 'none') {
    const rec: Record<string, unknown> = { freq: event.recurrence.freq };
    if (event.recurrence.interval && event.recurrence.interval > 1) {
      rec.interval = Math.floor(event.recurrence.interval);
    }
    if (event.recurrence.byWeekday && event.recurrence.byWeekday.length > 0) {
      rec.byWeekday = Array.from(new Set(event.recurrence.byWeekday)).sort((a, b) => a - b);
    }
    if (event.recurrence.until) rec.until = event.recurrence.until;
    if (event.recurrence.exdates && event.recurrence.exdates.length > 0) {
      rec.exdates = Array.from(new Set(event.recurrence.exdates)).sort();
    }
    payload.recurrence = rec;
  }

  const offsets = getEffectiveReminderOffsets(event);
  if (offsets.length > 0) {
    payload.reminderMinutes = offsets[0];
    payload.reminderOffsets = offsets;
    if (event.allDay !== false && event.reminderTime) {
      payload.reminderTime = event.reminderTime;
    }
  } else {
    payload.reminderMinutes = null;
  }

  return payload;
}

/**
 * Persist compact single-doc `meta/reminderIndex` for Cloudflare Workers 1-read/min Cron.
 * Keeps Spark Free reads < 3% of daily quota regardless of total calendar event count.
 */
export async function syncFirestoreReminderIndex(events: CalendarEventItem[]): Promise<void> {
  const firestore = requireDb();
  const indexDoc = buildReminderIndexDoc(events);
  await setDoc(doc(firestore, META_COLLECTION, REMINDER_INDEX_DOC_ID), indexDoc);
}

/** Save or update a calendar event in Firestore (works offline via persistent cache). */
export async function saveFirestoreCalendarEvent(event: CalendarEventItem): Promise<void> {
  const firestore = requireDb();
  const payload = buildEventPayload(event);
  await setDoc(doc(firestore, CALENDAR_COLLECTION, event.id), payload);
}

/** Delete a calendar event by ID in Firestore. */
export async function deleteFirestoreCalendarEvent(id: string): Promise<void> {
  const firestore = requireDb();
  await deleteDoc(doc(firestore, CALENDAR_COLLECTION, id));
}

/** Exclude a single date (`YYYY-MM-DD`) from a recurring event series. */
export async function skipRecurringOccurrence(
  event: CalendarEventItem,
  occurrenceDate: string,
): Promise<void> {
  if (!event.recurrence || event.recurrence.freq === 'none') {
    await deleteFirestoreCalendarEvent(event.id);
    return;
  }
  const exdates = Array.from(new Set([...(event.recurrence.exdates ?? []), occurrenceDate])).sort();
  await saveFirestoreCalendarEvent({
    ...event,
    recurrence: {
      ...event.recurrence,
      exdates,
    },
  });
}

/** Real-time subscription to calendar category tags, seeding the 3 defaults once if empty. */
export function subscribeCalendarTags(
  onData: (tags: CalendarTagItem[]) => void,
  onError?: (error: Error) => void,
): () => void {
  const firestore = requireDb();
  const tagsQuery = query(collection(firestore, TAGS_COLLECTION), orderBy('sortOrder', 'asc'));
  let seeded = false;

  return onSnapshot(
    tagsQuery,
    (snapshot) => {
      if (snapshot.empty) {
        onData(DEFAULT_CALENDAR_TAGS);
        if (!seeded && !snapshot.metadata.fromCache) {
          seeded = true;
          void seedDefaultCalendarTags();
        }
        return;
      }
      const tags = snapshot.docs.map((docSnap, idx) =>
        toCalendarTag(docSnap.id, docSnap.data(), idx),
      );
      onData(tags);
    },
    (error) => {
      onError?.(error);
    },
  );
}

async function seedDefaultCalendarTags(): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  for (const tag of DEFAULT_CALENDAR_TAGS) {
    batch.set(doc(firestore, TAGS_COLLECTION, tag.id), {
      name: tag.name,
      color: tag.color,
      isPrivate: Boolean(tag.isPrivate),
      sortOrder: tag.sortOrder,
      createdAt: tag.createdAt,
    });
  }
  await batch.commit();
}

function buildTagPayload(tag: CalendarTagItem): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    name: normalizeTagSlug(tag.name) || tag.id,
    color: tag.color,
    isPrivate: Boolean(tag.isPrivate),
    sortOrder: tag.sortOrder,
    createdAt: tag.createdAt,
  };
  if (tag.defaultReminderOffsets && tag.defaultReminderOffsets.length > 0) {
    payload.defaultReminderOffsets = tag.defaultReminderOffsets.slice(0, 3);
  }
  return payload;
}

/** Create or update a manual calendar tag in Firestore. */
export async function saveFirestoreCalendarTag(tag: CalendarTagItem): Promise<void> {
  const firestore = requireDb();
  await setDoc(doc(firestore, TAGS_COLLECTION, tag.id), buildTagPayload(tag));
}

/**
 * Rename a tag safely: updates the tag doc (keeping stable `id` so linked events never break,
 * or re-mapping if slug changed) and updates color/name/privacy/default reminders cleanly.
 */
export async function updateFirestoreCalendarTag(
  existing: CalendarTagItem,
  nextName: string,
  nextColor: CalendarColorKey,
  allEvents: CalendarEventItem[],
  options?: { isPrivate?: boolean; defaultReminderOffsets?: number[] },
): Promise<void> {
  const firestore = requireDb();
  const cleanName = normalizeTagSlug(nextName);
  if (!cleanName) throw new Error('Nama tag tidak boleh kosong.');

  const nextTag: CalendarTagItem = {
    ...existing,
    id: cleanName,
    name: cleanName,
    color: nextColor,
    isPrivate: options?.isPrivate ?? existing.isPrivate,
    defaultReminderOffsets: options?.defaultReminderOffsets ?? existing.defaultReminderOffsets,
  };

  if (cleanName === existing.id) {
    await saveFirestoreCalendarTag(nextTag);
    return;
  }

  // Migrate slug cleanly: create new tag doc, delete old tag doc, update event references
  const batch = writeBatch(firestore);
  batch.set(doc(firestore, TAGS_COLLECTION, cleanName), buildTagPayload(nextTag));
  batch.delete(doc(firestore, TAGS_COLLECTION, existing.id));

  for (const ev of allEvents) {
    if (!ev.tags?.includes(existing.id)) continue;
    const updatedTags = Array.from(
      new Set(ev.tags.map((t) => (t === existing.id ? cleanName : t))),
    );
    batch.set(
      doc(firestore, CALENDAR_COLLECTION, ev.id),
      buildEventPayload({ ...ev, tags: updatedTags }),
    );
  }
  await batch.commit();
}

/** Delete a tag and safely unlink it from any events referencing it. */
export async function deleteFirestoreCalendarTag(
  tagId: string,
  allEvents: CalendarEventItem[],
): Promise<void> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  batch.delete(doc(firestore, TAGS_COLLECTION, tagId));

  for (const ev of allEvents) {
    if (!ev.tags?.includes(tagId)) continue;
    const remaining = ev.tags.filter((t) => t !== tagId);
    batch.set(
      doc(firestore, CALENDAR_COLLECTION, ev.id),
      buildEventPayload({ ...ev, tags: remaining.length > 0 ? remaining : undefined }),
    );
  }
  await batch.commit();
}

/** Fixed annual Indonesian national holidays (Gregorian calendar, idempotent by ID). */
const FIXED_ID_HOLIDAYS: Array<{ id: string; title: string; monthDay: string; desc: string }> = [
  {
    id: 'holiday-id-0101',
    title: 'Tahun Baru Masehi',
    monthDay: '01-01',
    desc: 'Hari Libur Nasional Indonesia (Tahunan)',
  },
  {
    id: 'holiday-id-0501',
    title: 'Hari Buruh Internasional',
    monthDay: '05-01',
    desc: 'Hari Libur Nasional Indonesia (Tahunan)',
  },
  {
    id: 'holiday-id-0601',
    title: 'Hari Lahir Pancasila',
    monthDay: '06-01',
    desc: 'Hari Libur Nasional Indonesia (Tahunan)',
  },
  {
    id: 'holiday-id-0817',
    title: 'Hari Kemerdekaan RI',
    monthDay: '08-17',
    desc: 'Hari Proklamasi Kemerdekaan Republik Indonesia (Tahunan)',
  },
  {
    id: 'holiday-id-1225',
    title: 'Hari Raya Natal',
    monthDay: '12-25',
    desc: 'Hari Libur Nasional Indonesia (Tahunan)',
  },
];

/**
 * Idempotently import fixed annual Indonesian national holidays under `#libur` (rose swatch).
 * Returns how many new events were created.
 */
export async function importFixedIndonesianHolidays(
  existingEvents: CalendarEventItem[],
  existingTags: CalendarTagItem[],
): Promise<number> {
  const firestore = requireDb();
  const batch = writeBatch(firestore);
  const existingEventIds = new Set(existingEvents.map((e) => e.id));
  const hasLiburTag = existingTags.some((t) => t.id === 'libur');
  const currentYear = new Date().getFullYear();

  if (!hasLiburTag) {
    batch.set(doc(firestore, TAGS_COLLECTION, 'libur'), {
      name: 'libur',
      color: 'rose',
      sortOrder: existingTags.length,
      createdAt: Date.now(),
    });
  }

  let created = 0;
  for (const hol of FIXED_ID_HOLIDAYS) {
    if (existingEventIds.has(hol.id)) continue;
    const ev: CalendarEventItem = {
      id: hol.id,
      title: hol.title,
      start: `${currentYear}-${hol.monthDay}`,
      allDay: true,
      tags: ['libur'],
      description: hol.desc,
      recurrence: { freq: 'yearly' },
      reminderMinutes: 1440,
      reminderTime: '07:00',
    };
    batch.set(doc(firestore, CALENDAR_COLLECTION, hol.id), buildEventPayload(ev));
    created += 1;
  }

  if (created > 0 || !hasLiburTag) {
    await batch.commit();
  }
  return created;
}
