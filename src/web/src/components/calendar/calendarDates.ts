import type { CalendarOccurrence } from '@shared/types';
import {
  addDays,
  buildDateStr,
  daysInMonth,
  diffDays,
  getWeekday,
  parseDateOnly,
} from '@shared/recurrence';

export const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

export const SHORT_MONTHS_ID = [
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

export const WEEKDAY_FULL_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
] as const;

export const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;

/** Monday-first headers (Apple / Indonesian standard). */
export const WEEKDAY_HEADERS_MON_FIRST = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
export const WEEKDAY_NARROW_MON_FIRST = ['S', 'S', 'R', 'K', 'J', 'S', 'M'] as const;

/** Monday-first weekday indices mapped to JS getDay() (0=Sun..6=Sat). */
export const WEEKDAY_ORDER_MON_FIRST: Array<{ index: number; short: string; narrow: string }> = [
  { index: 1, short: 'Sen', narrow: 'S' },
  { index: 2, short: 'Sel', narrow: 'S' },
  { index: 3, short: 'Rab', narrow: 'R' },
  { index: 4, short: 'Kam', narrow: 'K' },
  { index: 5, short: 'Jum', narrow: 'J' },
  { index: 6, short: 'Sab', narrow: 'S' },
  { index: 0, short: 'Min', narrow: 'M' },
];

/** Monday-first offset: Mon=0, Tue=1, ..., Sun=6. */
export function getMondayFirstOffset(dateStr: string): number {
  const wd = getWeekday(dateStr);
  return wd === 0 ? 6 : wd - 1;
}

/** 42 dates (6 rows x 7 cols, Monday-first) covering the given year & month (1..12). */
export function getMonthGridDates(year: number, month: number): string[] {
  const firstOfMonth = buildDateStr(year, month, 1);
  const leading = getMondayFirstOffset(firstOfMonth);
  const gridStart = addDays(firstOfMonth, -leading);
  const dates: string[] = [];
  for (let i = 0; i < 42; i += 1) {
    dates.push(addDays(gridStart, i));
  }
  return dates;
}

/** 7 dates (Monday..Sunday) for the week containing `anchorDate`. */
export function getWeekDates(anchorDate: string): string[] {
  const offset = getMondayFirstOffset(anchorDate);
  const monday = addDays(anchorDate, -offset);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Shift a date string by `deltaMonths`, clamping day to end of target month. */
export function shiftMonth(dateStr: string, deltaMonths: number): string {
  const { year, month, day } = parseDateOnly(dateStr);
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  const nextDay = Math.min(day, daysInMonth(nextYear, nextMonth));
  return buildDateStr(nextYear, nextMonth, nextDay);
}

/** Format `YYYY-MM-DD` -> `"Sabtu, 28 November 2026"`. */
export function formatFullDateId(dateStr: string): string {
  const { year, month, day } = parseDateOnly(dateStr);
  const wd = WEEKDAY_FULL_ID[getWeekday(dateStr)];
  return `${wd}, ${day} ${MONTH_NAMES_ID[month - 1]} ${year}`;
}

/** Format `YYYY-MM-DD` -> `"Sab, 28 Nov"`. */
export function formatShortDateId(dateStr: string): string {
  const { month, day } = parseDateOnly(dateStr);
  const wd = WEEKDAY_SHORT_ID[getWeekday(dateStr)];
  return `${wd}, ${day} ${SHORT_MONTHS_ID[month - 1]}`;
}

/** Format `YYYY-MM-DD` -> `"28 Nov 2026"`. */
export function formatDayMonthYearId(dateStr: string): string {
  const { year, month, day } = parseDateOnly(dateStr);
  return `${day} ${SHORT_MONTHS_ID[month - 1]} ${year}`;
}

/** Format year & month (1..12) -> `"November 2026"`. */
export function formatMonthYearId(year: number, month: number): string {
  return `${MONTH_NAMES_ID[month - 1]} ${year}`;
}

/** Format `"23 – 29 Nov 2026"` or `"30 Nov – 6 Des 2026"` for week headers. */
export function formatWeekRangeId(weekDates: string[]): string {
  const first = parseDateOnly(weekDates[0]);
  const last = parseDateOnly(weekDates[weekDates.length - 1]);
  if (first.year === last.year && first.month === last.month) {
    return `${first.day} – ${last.day} ${MONTH_NAMES_ID[first.month - 1]} ${first.year}`;
  }
  if (first.year === last.year) {
    return `${first.day} ${SHORT_MONTHS_ID[first.month - 1]} – ${last.day} ${SHORT_MONTHS_ID[last.month - 1]} ${first.year}`;
  }
  return `${first.day} ${SHORT_MONTHS_ID[first.month - 1]} ${first.year} – ${last.day} ${SHORT_MONTHS_ID[last.month - 1]} ${last.year}`;
}

/** Format relative countdown label (`Hari Ini`, `Besok`, `H-3`, `Kemarin`, `3 hari lalu`). */
export function formatCountdownId(targetDate: string, todayStr: string): string {
  const delta = diffDays(todayStr, targetDate);
  if (delta === 0) return 'Hari Ini';
  if (delta === 1) return 'Besok';
  if (delta > 1) return `H-${delta}`;
  if (delta === -1) return 'Kemarin';
  return `${Math.abs(delta)}h lalu`;
}

/** Format time range for an occurrence (`Seharian`, `08:00`, or `08:00 – 10:00`). */
export function formatOccurrenceTime(occ: CalendarOccurrence): string {
  if (occ.allDay) {
    if (occ.endDate > occ.occurrenceDate) {
      const startParts = parseDateOnly(occ.occurrenceDate);
      const endParts = parseDateOnly(occ.endDate);
      if (startParts.month === endParts.month) {
        return `Seharian · ${startParts.day}–${endParts.day} ${SHORT_MONTHS_ID[startParts.month - 1]}`;
      }
      return `Seharian · ${startParts.day} ${SHORT_MONTHS_ID[startParts.month - 1]}–${endParts.day} ${SHORT_MONTHS_ID[endParts.month - 1]}`;
    }
    return 'Seharian';
  }
  if (occ.startTime && occ.endTime) return `${occ.startTime} – ${occ.endTime}`;
  return occ.startTime ?? 'Seharian';
}

/**
 * Group occurrences by every date (`YYYY-MM-DD`) they cover inside `[rangeStart, rangeEnd]`.
 * Multi-day events appear on each day they span.
 */
export function groupOccurrencesByDate(
  occurrences: CalendarOccurrence[],
  rangeStart: string,
  rangeEnd: string,
): Map<string, CalendarOccurrence[]> {
  const map = new Map<string, CalendarOccurrence[]>();

  for (const occ of occurrences) {
    const start = occ.occurrenceDate < rangeStart ? rangeStart : occ.occurrenceDate;
    const end = occ.endDate > rangeEnd ? rangeEnd : occ.endDate;
    let cursor = start;
    let safety = 0;
    while (cursor <= end && safety < 400) {
      safety += 1;
      let list = map.get(cursor);
      if (!list) {
        list = [];
        map.set(cursor, list);
      }
      list.push(occ);
      cursor = addDays(cursor, 1);
    }
  }

  return map;
}
