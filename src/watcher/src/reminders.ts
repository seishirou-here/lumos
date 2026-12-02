import type { DocumentData, Firestore } from 'firebase-admin/firestore';

import {
  DEFAULT_WIB_OFFSET_MINUTES,
  addDays,
  buildReminderIndexDoc,
  computeAllReminderTriggers,
  expandAllEvents,
  formatLocalDate,
  formatReminderSummary,
  getEffectiveReminderOffsets,
} from '../../shared/recurrence.js';
import type {
  CalendarEventItem,
  CalendarOccurrence,
  CalendarRecurrence,
  RecurrenceFreq,
} from '../../shared/types.js';

import { getFirestoreDb } from './firebase.js';
import { sendWindowsToast } from './notify.js';
import { sendPushToAllDevices } from './push.js';

const CALENDAR_COLLECTION = 'calendarEvents';
const REMINDER_LOGS_COLLECTION = 'reminderLogs';
const META_COLLECTION = 'meta';
const REMINDER_INDEX_DOC_ID = 'reminderIndex';
const WIB_TIMEZONE = 'Asia/Jakarta';
const TICK_INTERVAL_MS = 30_000;
const INITIAL_RETRY_MS = 5_000;
const MAX_RETRY_MS = 30_000;
const DEFAULT_MAX_LATENESS_MS = 90 * 60_000; // 90 minutes

function parseRecurrence(raw: unknown): CalendarRecurrence | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const freq = obj.freq;
  if (freq !== 'weekly' && freq !== 'monthly' && freq !== 'yearly') return undefined;

  const rec: CalendarRecurrence = { freq: freq as RecurrenceFreq };
  if (typeof obj.interval === 'number' && Number.isFinite(obj.interval) && obj.interval >= 1) {
    rec.interval = Math.floor(obj.interval);
  }
  if (Array.isArray(obj.byWeekday)) {
    const valid = obj.byWeekday.filter(
      (d): d is number => typeof d === 'number' && Number.isInteger(d) && d >= 0 && d <= 6,
    );
    if (valid.length > 0) rec.byWeekday = valid;
  }
  if (typeof obj.until === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(obj.until)) {
    rec.until = obj.until;
  }
  if (Array.isArray(obj.exdates)) {
    const valid = obj.exdates.filter(
      (d): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d),
    );
    if (valid.length > 0) rec.exdates = valid;
  }
  return rec;
}

function toCalendarEvent(id: string, data: DocumentData): CalendarEventItem {
  const start =
    typeof data.start === 'string' && data.start.trim()
      ? data.start.trim()
      : formatLocalDate(new Date(), WIB_TIMEZONE);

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
    recurrence: parseRecurrence(data.recurrence),
    reminderMinutes: effectiveOffsets.length > 0 ? effectiveOffsets[0] : null,
    ...(effectiveOffsets.length > 0 ? { reminderOffsets: effectiveOffsets } : {}),
    reminderTime:
      typeof data.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(data.reminderTime)
        ? data.reminderTime
        : undefined,
  };
}

function makeDedupDocId(occ: CalendarOccurrence, offsetMinutes: number): string {
  return `${occ.eventId}_${occ.occurrenceDate}_${offsetMinutes}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

function isAlreadyExistsError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  return code === 6 || code === 'already-exists' || String(code) === '6';
}

function buildNotificationBody(occ: CalendarOccurrence, offsetMinutes: number): string {
  const parts: string[] = [];
  if (occ.allDay) {
    parts.push(`Tgl ${occ.occurrenceDate} (Seharian)`);
  } else if (occ.startTime && occ.endTime) {
    parts.push(`${occ.startTime}–${occ.endTime} WIB`);
  } else if (occ.startTime) {
    parts.push(`Jam ${occ.startTime} WIB`);
  }

  const reminderLabel = formatReminderSummary(
    offsetMinutes,
    occ.allDay,
    occ.event.reminderTime,
  );
  if (reminderLabel && reminderLabel !== 'Mati') {
    parts.push(reminderLabel);
  }
  if (occ.event.location) {
    parts.push(occ.event.location);
  }
  if (occ.event.tags && occ.event.tags.length > 0) {
    parts.push(occ.event.tags.map((t) => `#${t}`).join(' '));
  }
  return parts.join(' · ');
}

export interface ReminderCheckResult {
  checkedEvents: number;
  dueCount: number;
  sentCount: number;
  skippedAlreadySent: number;
}

const MAX_PUSH_RETRIES_PER_REMINDER = 3;
const toastedDedupIds = new Set<string>();
const retryCountByDedupId = new Map<string, number>();

function trackBoundedSet(set: Set<string>, key: string, maxEntries = 500): void {
  if (set.size >= maxEntries) {
    const oldest = set.values().next().value;
    if (oldest !== undefined) set.delete(oldest);
  }
  set.add(key);
}

/**
 * Evaluate due reminders for the provided events and send high-priority FCM pushes.
 * Uses atomic `reminderLogs/{dedupId}.create()` so Watcher & Cloudflare Worker never double-send.
 * Logs event IDs and dates only (never raw titles) so watcher.log and CI stdout cannot leak private schedules.
 */
export async function checkAndDispatchDueReminders(
  db: Firestore,
  events: CalendarEventItem[],
  options: {
    source: string;
    nowMs?: number;
    maxLatenessMs?: number;
    log?: (msg: string) => void;
  },
): Promise<ReminderCheckResult> {
  const nowMs = options.nowMs ?? Date.now();
  const maxLatenessMs = options.maxLatenessMs ?? DEFAULT_MAX_LATENESS_MS;
  const log = options.log ?? (() => {});

  const withReminders = events.filter((e) => getEffectiveReminderOffsets(e).length > 0);

  const summary: ReminderCheckResult = {
    checkedEvents: withReminders.length,
    dueCount: 0,
    sentCount: 0,
    skippedAlreadySent: 0,
  };
  if (withReminders.length === 0) return summary;

  const todayWib = formatLocalDate(new Date(nowMs), WIB_TIMEZONE);
  const occurrences = expandAllEvents(
    withReminders,
    addDays(todayWib, -1),
    addDays(todayWib, 2),
  );

  for (const occ of occurrences) {
    const triggers = computeAllReminderTriggers(occ, DEFAULT_WIB_OFFSET_MINUTES);
    for (const { offsetMinutes, triggerMs } of triggers) {
      if (triggerMs > nowMs) continue;
      if (nowMs - triggerMs > maxLatenessMs) continue;

      summary.dueCount += 1;
      const dedupId = makeDedupDocId(occ, offsetMinutes);
      const logRef = db.collection(REMINDER_LOGS_COLLECTION).doc(dedupId);

      // Atomic claim: prevents duplicate pushes across laptop watcher & Cloudflare Worker
      try {
        await logRef.create({
          eventId: occ.eventId,
          occurrenceDate: occ.occurrenceDate,
          reminderMinutes: offsetMinutes,
          sentAt: nowMs,
          sentBy: options.source,
        });
      } catch (err) {
        if (isAlreadyExistsError(err)) {
          summary.skippedAlreadySent += 1;
          continue;
        }
        log(
          `Reminder dedup error (${dedupId}): ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }

      const url = `/?tab=calendar&event=${encodeURIComponent(occ.eventId)}&date=${encodeURIComponent(occ.occurrenceDate)}`;
      const title = `🔔 ${occ.event.title}`;
      const body = buildNotificationBody(occ, offsetMinutes);

      // Dual-Device Alert: show native Windows Toast at most once per dedupId
      if (
        options.source === 'watcher' &&
        process.platform === 'win32' &&
        !toastedDedupIds.has(dedupId)
      ) {
        trackBoundedSet(toastedDedupIds, dedupId);
        void sendWindowsToast(title, body).catch((toastErr) => {
          log(
            `Calendar Windows Toast warning (${dedupId}): ${toastErr instanceof Error ? toastErr.message : String(toastErr)}`,
          );
        });
      }

      try {
        const pushRes = await sendPushToAllDevices({
          title,
          body,
          url,
          tag: `lumos-cal-${occ.eventId}-${occ.occurrenceDate}-${offsetMinutes}`,
          priority: 'high',
        });

        if (pushRes.total > 0 && pushRes.sent === 0) {
          const attempts = (retryCountByDedupId.get(dedupId) ?? 0) + 1;
          retryCountByDedupId.set(dedupId, attempts);
          if (attempts < MAX_PUSH_RETRIES_PER_REMINDER) {
            await logRef.delete().catch(() => {});
          }
          log(
            `Reminder push failed (${dedupId}, attempt ${attempts}/${MAX_PUSH_RETRIES_PER_REMINDER}): ${pushRes.errors.length} error(s).`,
          );
        } else {
          retryCountByDedupId.delete(dedupId);
          if (pushRes.sent > 0) {
            summary.sentCount += 1;
          }
          log(
            `Reminder processed (${options.source}, id=${occ.eventId}, date=${occ.occurrenceDate}, -${offsetMinutes}m): ${pushRes.sent}/${pushRes.total} device(s).`,
          );
        }
      } catch (err) {
        const attempts = (retryCountByDedupId.get(dedupId) ?? 0) + 1;
        retryCountByDedupId.set(dedupId, attempts);
        if (attempts < MAX_PUSH_RETRIES_PER_REMINDER) {
          await logRef.delete().catch(() => {});
        }
        log(
          `Reminder push exception (${dedupId}, attempt ${attempts}/${MAX_PUSH_RETRIES_PER_REMINDER}): ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  return summary;
}

/** One-shot reminder sweep for CLI (`npm run reminders:check`) and GitHub Actions cron. */
export async function runOneShotReminderCheck(
  source = 'cli',
  maxLatenessMs = DEFAULT_MAX_LATENESS_MS,
): Promise<ReminderCheckResult> {
  const db = getFirestoreDb();
  const snap = await db.collection(CALENDAR_COLLECTION).get();
  const events = snap.docs.map((d) => toCalendarEvent(d.id, d.data()));
  return checkAndDispatchDueReminders(db, events, {
    source,
    maxLatenessMs,
    log: (msg) => console.log(`[${new Date().toISOString()}] ${msg}`),
  });
}

/**
 * Start a live `onSnapshot` calendar cache + 30-second reminder ticker inside the always-on watcher.
 * Uses almost zero Firestore reads because events stay cached in memory.
 */
export function startCalendarReminderLoop(
  db: Firestore,
  log: (message: string) => void,
): () => void {
  let cachedEvents: CalendarEventItem[] = [];
  let lastSyncedIndexSig = '';
  let unsubscribe: (() => void) | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelayMs = INITIAL_RETRY_MS;
  let stopped = false;
  let checking = false;

  const syncIndexIfChanged = async (events: CalendarEventItem[]) => {
    const indexDoc = buildReminderIndexDoc(events);
    const sig = JSON.stringify(indexDoc.events);
    if (sig === lastSyncedIndexSig) return;
    try {
      await db.collection(META_COLLECTION).doc(REMINDER_INDEX_DOC_ID).set(indexDoc);
      lastSyncedIndexSig = sig;
    } catch (err) {
      log(
        `Failed to sync meta/reminderIndex: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  };

  const runCheck = async () => {
    if (stopped || checking || cachedEvents.length === 0) return;
    checking = true;
    try {
      await checkAndDispatchDueReminders(db, cachedEvents, {
        source: 'watcher',
        log,
      });
    } catch (err) {
      log(
        `Calendar reminder tick error: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      checking = false;
    }
  };

  const scheduleReconnect = () => {
    if (stopped || reconnectTimer) return;
    const delay = retryDelayMs;
    retryDelayMs = Math.min(retryDelayMs * 2, MAX_RETRY_MS);
    log(`Reconnecting Calendar reminder listener in ${Math.round(delay / 1000)}s...`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!stopped) attach();
    }, delay);
  };

  const attach = () => {
    if (unsubscribe) {
      try {
        unsubscribe();
      } catch {
        // Ignore cleanup errors
      }
      unsubscribe = null;
    }

    unsubscribe = db.collection(CALENDAR_COLLECTION).onSnapshot(
      (snapshot) => {
        retryDelayMs = INITIAL_RETRY_MS;
        cachedEvents = snapshot.docs.map((d) => toCalendarEvent(d.id, d.data()));
        void syncIndexIfChanged(cachedEvents);
        void runCheck();
      },
      (error) => {
        log(`Calendar listener error: ${error.message}`);
        scheduleReconnect();
      },
    );
  };

  attach();
  const intervalId = setInterval(() => {
    void runCheck();
  }, TICK_INTERVAL_MS);

  return () => {
    stopped = true;
    clearInterval(intervalId);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (unsubscribe) {
      try {
        unsubscribe();
      } catch {
        // Ignore
      }
    }
  };
}
