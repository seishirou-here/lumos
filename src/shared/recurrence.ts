import type {
  CalendarEventItem,
  CalendarOccurrence,
  CalendarRecurrence,
  ReminderIndexDoc,
} from './types.js';

export interface DateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
}

export interface ParsedEventDateTime {
  date: string; // YYYY-MM-DD
  time: string | null; // HH:mm
}

export const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_WIB_OFFSET_MINUTES = 420; // Asia/Jakarta UTC+7

const SHORT_WEEKDAYS_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Format a Date into local `YYYY-MM-DD` (never shifts via UTC unless timeZone is UTC). */
export function formatLocalDate(date: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Format a Date into local `HH:mm` (24h). */
export function formatLocalTime(date: Date = new Date(), timeZone?: string): string {
  if (timeZone) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${h === '24' ? '00' : h}:${m}`;
  }
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Build `YYYY-MM-DD` from integer year, month (1-12), day (1-31). */
export function buildDateStr(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

/** Parse `YYYY-MM-DD` (or ISO prefix) into integer DateParts. */
export function parseDateOnly(raw: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw.trim());
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/** Parse event start/end string (`YYYY-MM-DD` or `YYYY-MM-DDTHH:mm...`) cleanly. */
export function parseEventDateTime(raw: string): ParsedEventDateTime {
  const trimmed = raw.trim();
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(trimmed);
  if (!match) {
    return { date: formatLocalDate(), time: null };
  }
  return {
    date: match[1],
    time: match[2] ?? null,
  };
}

/** Convert `YYYY-MM-DD` into a pure UTC midnight epoch ms for timezone-free day math. */
function dateStrToUtcMs(dateStr: string): number {
  const { year, month, day } = parseDateOnly(dateStr);
  return Date.UTC(year, month - 1, day);
}

/** Convert a UTC midnight epoch ms back to `YYYY-MM-DD`. */
function utcMsToDateStr(ms: number): string {
  const d = new Date(ms);
  return buildDateStr(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** Add `deltaDays` to a `YYYY-MM-DD` date string without any DST/timezone drift. */
export function addDays(dateStr: string, deltaDays: number): string {
  return utcMsToDateStr(dateStrToUtcMs(dateStr) + deltaDays * DAY_MS);
}

/** Number of calendar days from `fromDate` to `toDate` (`toDate - fromDate`). */
export function diffDays(fromDate: string, toDate: string): number {
  return Math.round((dateStrToUtcMs(toDate) - dateStrToUtcMs(fromDate)) / DAY_MS);
}

/** Weekday index `0 (Sun) .. 6 (Sat)` for a `YYYY-MM-DD` date string. */
export function getWeekday(dateStr: string): number {
  return new Date(dateStrToUtcMs(dateStr)).getUTCDay();
}

/** Number of days in a given month (1..12), leap-year aware. */
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Parse `HH:mm` into total minutes since midnight (0..1439). */
export function timeToMinutes(time: string | null): number {
  if (!time) return 0;
  const [hStr, mStr] = time.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return Math.max(0, Math.min(23 * 60 + 59, h * 60 + m));
}

function parseStrictTimeMinutes(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(raw.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/**
 * Shift end time when start time changes while preserving previous duration
 * (defaults to 60 minutes if missing/invalid), clamped at `'23:59'` instead of wrapping past midnight.
 */
export function shiftEndTimePreservingDuration(
  prevStart: string,
  prevEnd: string,
  nextStart: string,
): string {
  const nextMin = parseStrictTimeMinutes(nextStart);
  if (nextMin === null) return prevEnd;

  const prevStartMin = parseStrictTimeMinutes(prevStart);
  const prevEndMin = parseStrictTimeMinutes(prevEnd);
  const durationMinutes =
    prevStartMin !== null && prevEndMin !== null && prevEndMin > prevStartMin
      ? prevEndMin - prevStartMin
      : 60;

  const clampedEndMin = Math.min(23 * 60 + 59, nextMin + durationMinutes);
  return `${pad2(Math.floor(clampedEndMin / 60))}:${pad2(clampedEndMin % 60)}`;
}

function makeOccurrence(
  event: CalendarEventItem,
  occurrenceDate: string,
  spanDays: number,
  startTime: string | null,
  endTime: string | null,
  allDay: boolean,
  isRecurring: boolean,
): CalendarOccurrence {
  return {
    occurrenceKey: `${event.id}::${occurrenceDate}`,
    eventId: event.id,
    event,
    occurrenceDate,
    endDate: spanDays > 0 ? addDays(occurrenceDate, spanDays) : occurrenceDate,
    startTime: allDay ? null : startTime,
    endTime: allDay ? null : endTime,
    allDay,
    isRecurring,
  };
}

/**
 * Expand a single CalendarEventItem into concrete occurrences overlapping `[rangeStart, rangeEnd]`.
 * Both range boundaries are inclusive `YYYY-MM-DD` strings.
 */
export function expandEventOccurrences(
  event: CalendarEventItem,
  rangeStart: string,
  rangeEnd: string,
): CalendarOccurrence[] {
  if (rangeEnd < rangeStart) return [];

  const parsedStart = parseEventDateTime(event.start);
  const parsedEnd = event.end ? parseEventDateTime(event.end) : null;
  const allDay = event.allDay !== false && !parsedStart.time;
  const startTime = allDay ? null : (parsedStart.time ?? '09:00');
  const endTime = allDay ? null : (parsedEnd?.time ?? null);

  let spanDays = 0;
  if (parsedEnd) {
    const rawDiff = diffDays(parsedStart.date, parsedEnd.date);
    if (rawDiff > 0) {
      spanDays = rawDiff;
    }
  }

  const recurrence = event.recurrence;
  const freq = recurrence?.freq ?? 'none';

  // Non-recurring event
  if (!recurrence || freq === 'none') {
    const endDate = spanDays > 0 ? addDays(parsedStart.date, spanDays) : parsedStart.date;
    if (endDate < rangeStart || parsedStart.date > rangeEnd) return [];
    return [makeOccurrence(event, parsedStart.date, spanDays, startTime, endTime, allDay, false)];
  }

  const interval = Math.max(1, Math.floor(recurrence.interval ?? 1));
  const until = recurrence.until && /^\d{4}-\d{2}-\d{2}$/.test(recurrence.until)
    ? recurrence.until
    : null;
  const effectiveMaxStart = until && until < rangeEnd ? until : rangeEnd;
  if (effectiveMaxStart < parsedStart.date) return [];

  // Earliest start date that could still overlap `rangeStart` via multi-day span
  const earliestOverlapStart = addDays(rangeStart, -spanDays);
  const scanStart = earliestOverlapStart > parsedStart.date ? earliestOverlapStart : parsedStart.date;
  const exdates = new Set(recurrence.exdates ?? []);
  const results: CalendarOccurrence[] = [];

  if (freq === 'weekly') {
    const rawDays =
      recurrence.byWeekday && recurrence.byWeekday.length > 0
        ? recurrence.byWeekday
        : [getWeekday(parsedStart.date)];
    const weekdays = Array.from(
      new Set(rawDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
    ).sort((a, b) => a - b);
    if (weekdays.length === 0) return [];

    // Align to Sunday of the anchor event's week
    const anchorSunday = addDays(parsedStart.date, -getWeekday(parsedStart.date));
    const scanSunday = addDays(scanStart, -getWeekday(scanStart));
    const weeksDelta = Math.max(0, Math.floor(diffDays(anchorSunday, scanSunday) / 7));
    const alignedWeekOffset =
      weeksDelta % interval === 0
        ? weeksDelta
        : weeksDelta + (interval - (weeksDelta % interval));

    let weekSunday = addDays(anchorSunday, alignedWeekOffset * 7);
    // Safety cap: max 4000 iterations (~75 years)
    let guard = 0;
    while (weekSunday <= effectiveMaxStart && guard < 4000) {
      guard += 1;
      for (const wd of weekdays) {
        const occDate = addDays(weekSunday, wd);
        if (occDate < parsedStart.date) continue;
        if (occDate > effectiveMaxStart) break;
        const occEnd = spanDays > 0 ? addDays(occDate, spanDays) : occDate;
        if (occEnd < rangeStart) continue;
        if (exdates.has(occDate)) continue;
        results.push(makeOccurrence(event, occDate, spanDays, startTime, endTime, allDay, true));
      }
      weekSunday = addDays(weekSunday, interval * 7);
    }
    return results;
  }

  if (freq === 'monthly') {
    const anchor = parseDateOnly(parsedStart.date);
    const startParts = parseDateOnly(scanStart);
    const endParts = parseDateOnly(effectiveMaxStart);

    const anchorMonthIndex = anchor.year * 12 + (anchor.month - 1);
    const scanMonthIndex = Math.max(
      anchorMonthIndex,
      startParts.year * 12 + (startParts.month - 1),
    );
    const endMonthIndex = endParts.year * 12 + (endParts.month - 1);

    const delta = scanMonthIndex - anchorMonthIndex;
    const firstIndex =
      delta % interval === 0 ? scanMonthIndex : scanMonthIndex + (interval - (delta % interval));

    for (let idx = firstIndex; idx <= endMonthIndex; idx += interval) {
      const year = Math.floor(idx / 12);
      const month = (idx % 12) + 1;
      const clampedDay = Math.min(anchor.day, daysInMonth(year, month));
      const occDate = buildDateStr(year, month, clampedDay);
      if (occDate < parsedStart.date || occDate > effectiveMaxStart) continue;
      const occEnd = spanDays > 0 ? addDays(occDate, spanDays) : occDate;
      if (occEnd < rangeStart) continue;
      if (exdates.has(occDate)) continue;
      results.push(makeOccurrence(event, occDate, spanDays, startTime, endTime, allDay, true));
    }
    return results;
  }

  if (freq === 'yearly') {
    const anchor = parseDateOnly(parsedStart.date);
    const startParts = parseDateOnly(scanStart);
    const endParts = parseDateOnly(effectiveMaxStart);

    const scanYear = Math.max(anchor.year, startParts.year);
    const delta = scanYear - anchor.year;
    const firstYear =
      delta % interval === 0 ? scanYear : scanYear + (interval - (delta % interval));

    for (let year = firstYear; year <= endParts.year; year += interval) {
      const clampedDay = Math.min(anchor.day, daysInMonth(year, anchor.month));
      const occDate = buildDateStr(year, anchor.month, clampedDay);
      if (occDate < parsedStart.date || occDate > effectiveMaxStart) continue;
      const occEnd = spanDays > 0 ? addDays(occDate, spanDays) : occDate;
      if (occEnd < rangeStart) continue;
      if (exdates.has(occDate)) continue;
      results.push(makeOccurrence(event, occDate, spanDays, startTime, endTime, allDay, true));
    }
    return results;
  }

  return results;
}

/** Sort comparator: date asc, all-day first, start time asc, title asc. */
export function compareOccurrences(a: CalendarOccurrence, b: CalendarOccurrence): number {
  if (a.occurrenceDate !== b.occurrenceDate) {
    return a.occurrenceDate.localeCompare(b.occurrenceDate);
  }
  if (a.allDay !== b.allDay) {
    return a.allDay ? -1 : 1;
  }
  const timeDiff = timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
  if (timeDiff !== 0) return timeDiff;
  return a.event.title.localeCompare(b.event.title, 'id');
}

/** Expand and chronologically sort all events within `[rangeStart, rangeEnd]`. */
export function expandAllEvents(
  events: CalendarEventItem[],
  rangeStart: string,
  rangeEnd: string,
): CalendarOccurrence[] {
  const all: CalendarOccurrence[] = [];
  for (const event of events) {
    all.push(...expandEventOccurrences(event, rangeStart, rangeEnd));
  }
  return all.sort(compareOccurrences);
}

/** Find the next occurrence of an event on or after `fromDate` (up to `maxHorizonDays`). */
export function getNextOccurrence(
  event: CalendarEventItem,
  fromDate: string,
  maxHorizonDays = 400,
): CalendarOccurrence | null {
  const rangeEnd = addDays(fromDate, maxHorizonDays);
  const occurrences = expandEventOccurrences(event, fromDate, rangeEnd);
  return occurrences.find((o) => o.endDate >= fromDate) ?? null;
}

/** Format a timestamp (epoch ms) or `YYYY-MM-DD` string into `DD/MM/YYYY`. */
export function formatDateDDMMYYYY(
  input: number | string | Date,
  timeZone?: string,
): string {
  if (typeof input === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (match) {
      return `${match[3]}/${match[2]}/${match[1]}`;
    }
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) {
      return formatDateDDMMYYYY(parsed, timeZone);
    }
    return input;
  }
  const date = input instanceof Date ? input : new Date(input);
  const ymd = formatLocalDate(date, timeZone);
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

/** Max reminder offsets allowed per calendar event. */
export const MAX_REMINDER_OFFSETS = 3;

/**
 * Resolve normalized, unique, sorted (descending, e.g. [1440, 30, 0]) reminder offsets for an event.
 * Falls back cleanly to legacy `reminderMinutes` when `reminderOffsets` is absent.
 */
export function getEffectiveReminderOffsets(
  event: Pick<CalendarEventItem, 'reminderOffsets' | 'reminderMinutes'>,
): number[] {
  const raw: number[] = [];
  if (Array.isArray(event.reminderOffsets) && event.reminderOffsets.length > 0) {
    for (const val of event.reminderOffsets) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        raw.push(Math.floor(val));
      }
    }
  } else if (
    typeof event.reminderMinutes === 'number' &&
    Number.isFinite(event.reminderMinutes) &&
    event.reminderMinutes >= 0
  ) {
    raw.push(Math.floor(event.reminderMinutes));
  }

  return Array.from(new Set(raw))
    .sort((a, b) => b - a)
    .slice(0, MAX_REMINDER_OFFSETS);
}

/**
 * Compute exact UTC epoch ms when a specific `offsetMinutes` reminder should fire for an occurrence,
 * interpreting local event wall-clock times with `tzOffsetMinutes` (default WIB +420).
 */
export function computeReminderTriggerEpochMsForOffset(
  occurrence: CalendarOccurrence,
  offsetMinutes: number,
  tzOffsetMinutes: number = DEFAULT_WIB_OFFSET_MINUTES,
): number {
  const baseTime = occurrence.allDay
    ? (occurrence.event.reminderTime ?? '07:00')
    : (occurrence.startTime ?? '09:00');
  const { year, month, day } = parseDateOnly(occurrence.occurrenceDate);
  const mins = timeToMinutes(baseTime);
  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;

  // Wall-clock local time converted to UTC epoch ms
  const eventUtcMs =
    Date.UTC(year, month - 1, day, hours, minutes, 0, 0) - tzOffsetMinutes * 60_000;

  return eventUtcMs - offsetMinutes * 60_000;
}

/**
 * Compute exact UTC epoch ms for an occurrence's primary reminder offset.
 * Kept for backward compatibility; multi-reminder callers should use `computeAllReminderTriggers`.
 */
export function computeReminderTriggerEpochMs(
  occurrence: CalendarOccurrence,
  tzOffsetMinutes: number = DEFAULT_WIB_OFFSET_MINUTES,
): number | null {
  const offsets = getEffectiveReminderOffsets(occurrence.event);
  if (offsets.length === 0) return null;
  return computeReminderTriggerEpochMsForOffset(occurrence, offsets[0], tzOffsetMinutes);
}

/** Compute all reminder triggers (sorted earliest-fire first) for a single occurrence. */
export function computeAllReminderTriggers(
  occurrence: CalendarOccurrence,
  tzOffsetMinutes: number = DEFAULT_WIB_OFFSET_MINUTES,
): Array<{ offsetMinutes: number; triggerMs: number }> {
  const offsets = getEffectiveReminderOffsets(occurrence.event);
  return offsets
    .map((offsetMinutes) => ({
      offsetMinutes,
      triggerMs: computeReminderTriggerEpochMsForOffset(
        occurrence,
        offsetMinutes,
        tzOffsetMinutes,
      ),
    }))
    .sort((a, b) => a.triggerMs - b.triggerMs);
}

/**
 * Build compact single-document `meta/reminderIndex` payload containing only active/upcoming
 * events with at least one reminder (keeps Cloudflare 1m cron under 3% of Spark Free reads
 * and prevents unbounded historical growth toward Firestore's 1 MiB document cap).
 */
export function buildReminderIndexDoc(
  events: CalendarEventItem[],
  updatedAt: number = Date.now(),
): ReminderIndexDoc {
  const cutoffDate = addDays(formatLocalDate(new Date(updatedAt), 'Asia/Jakarta'), -2);
  const indexed: CalendarEventItem[] = [];
  for (const ev of events) {
    const offsets = getEffectiveReminderOffsets(ev);
    if (offsets.length === 0) continue;

    // Prune clearly expired events (non-recurring ended >2 days ago, or recurring past `until`)
    const hasRecurrence = Boolean(ev.recurrence && ev.recurrence.freq !== 'none');
    if (hasRecurrence) {
      if (ev.recurrence?.until && ev.recurrence.until < cutoffDate) continue;
    } else {
      const endParsed = parseEventDateTime(ev.end ?? ev.start);
      if (endParsed && endParsed.date < cutoffDate) continue;
    }

    const compact: CalendarEventItem = {
      id: ev.id,
      title: ev.title.slice(0, 160),
      start: ev.start,
      allDay: ev.allDay,
      reminderMinutes: offsets[0],
      reminderOffsets: offsets,
    };
    if (ev.end) compact.end = ev.end;
    if (ev.location) compact.location = ev.location.slice(0, 160);
    if (ev.tags && ev.tags.length > 0) compact.tags = ev.tags.slice(0, 16);
    if (ev.recurrence && ev.recurrence.freq !== 'none') compact.recurrence = ev.recurrence;
    if (ev.reminderTime) compact.reminderTime = ev.reminderTime;
    indexed.push(compact);
  }
  return {
    version: 1,
    updatedAt,
    events: indexed,
  };
}

/** Human-friendly Indonesian summary of a recurrence rule. */
export function formatRecurrenceSummary(
  recurrence?: CalendarRecurrence,
  start?: string,
): string {
  if (!recurrence || recurrence.freq === 'none') return 'Tidak berulang';
  const interval = Math.max(1, recurrence.interval ?? 1);
  const parsed = start ? parseEventDateTime(start) : null;

  if (recurrence.freq === 'weekly') {
    const days =
      recurrence.byWeekday && recurrence.byWeekday.length > 0
        ? [...recurrence.byWeekday].sort((a, b) => a - b)
        : parsed
          ? [getWeekday(parsed.date)]
          : [];
    const dayLabels = days.map((d) => SHORT_WEEKDAYS_ID[d] ?? '').filter(Boolean);
    const prefix = interval === 1 ? 'Tiap minggu' : `Tiap ${interval} minggu`;
    return dayLabels.length > 0 ? `${prefix} · ${dayLabels.join(', ')}` : prefix;
  }

  if (recurrence.freq === 'monthly') {
    const dayNum = parsed ? parseDateOnly(parsed.date).day : null;
    const prefix = interval === 1 ? 'Tiap bulan' : `Tiap ${interval} bulan`;
    return dayNum ? `${prefix} · tgl ${dayNum}` : prefix;
  }

  if (recurrence.freq === 'yearly') {
    const parts = parsed ? parseDateOnly(parsed.date) : null;
    const prefix = interval === 1 ? 'Tiap tahun' : `Tiap ${interval} tahun`;
    return parts
      ? `${prefix} · ${parts.day} ${SHORT_MONTHS_ID[parts.month - 1]}`
      : prefix;
  }

  return 'Berulang';
}

/** Human-friendly Indonesian summary of a reminder offset. */
export function formatReminderSummary(
  reminderMinutes?: number | null,
  allDay?: boolean,
  reminderTime?: string,
): string {
  if (reminderMinutes === null || reminderMinutes === undefined) return 'Mati';
  const timeStr = reminderTime ?? '07:00';
  if (allDay) {
    if (reminderMinutes === 0) return `Hari H · ${timeStr}`;
    if (reminderMinutes === 1440) return `H-1 · ${timeStr}`;
  }
  if (reminderMinutes === 0) return 'Tepat waktu';
  if (reminderMinutes < 60) return `${reminderMinutes} menit sebelum`;
  if (reminderMinutes === 60) return '1 jam sebelum';
  if (reminderMinutes < 1440 && reminderMinutes % 60 === 0) {
    return `${reminderMinutes / 60} jam sebelum`;
  }
  if (reminderMinutes === 1440) return '1 hari sebelum';
  if (reminderMinutes % 1440 === 0) return `${reminderMinutes / 1440} hari sebelum`;
  return `${reminderMinutes} menit sebelum`;
}

/** Human-friendly Indonesian summary of a single or multi-offset reminder list. */
export function formatMultiReminderSummary(
  offsets: number[],
  allDay?: boolean,
  reminderTime?: string,
): string {
  if (!offsets || offsets.length === 0) return 'Mati';
  return offsets.map((m) => formatReminderSummary(m, allDay, reminderTime)).join(' · ');
}

/** Check if an event has an active recurrence rule. */
export function isEventRecurring(event: CalendarEventItem): boolean {
  return Boolean(event.recurrence && event.recurrence.freq !== 'none');
}
