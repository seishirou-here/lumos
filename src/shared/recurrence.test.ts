import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addDays,
  computeReminderTriggerEpochMs,
  diffDays,
  expandAllEvents,
  expandEventOccurrences,
  getNextOccurrence,
} from './recurrence.ts';
import type { CalendarEventItem } from './types.ts';

test('pure date math avoids UTC drift across month & leap year boundaries', () => {
  assert.equal(addDays('2026-11-28', 3), '2026-12-01');
  assert.equal(addDays('2024-02-28', 1), '2024-02-29');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
  assert.equal(diffDays('2026-11-28', '2026-12-05'), 7);
});

test('weekly recurrence expands selected weekdays, respects until and exdates', () => {
  const lecture: CalendarEventItem = {
    id: 'ev-cpp',
    title: 'Kuliah C++',
    start: '2026-11-02T08:00', // Monday
    end: '2026-11-02T10:00',
    allDay: false,
    tags: ['kuliah'],
    recurrence: {
      freq: 'weekly',
      byWeekday: [1, 3], // Mon & Wed
      until: '2026-11-16',
      exdates: ['2026-11-09'],
    },
  };

  const occs = expandEventOccurrences(lecture, '2026-11-01', '2026-11-30');
  assert.deepEqual(
    occs.map((o) => o.occurrenceDate),
    ['2026-11-02', '2026-11-04', '2026-11-11', '2026-11-16'],
  );
  assert.equal(occs[0].startTime, '08:00');
  assert.equal(occs[0].endTime, '10:00');
  assert.equal(occs[0].isRecurring, true);
});

test('monthly recurrence clamps 31st cleanly on shorter months and February', () => {
  const bill: CalendarEventItem = {
    id: 'ev-kos',
    title: 'Bayar Kos',
    start: '2026-01-31',
    allDay: true,
    tags: ['personal'],
    recurrence: { freq: 'monthly' },
  };

  const occs = expandEventOccurrences(bill, '2026-01-01', '2026-05-31');
  assert.deepEqual(
    occs.map((o) => o.occurrenceDate),
    ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31'],
  );
});

test('yearly recurrence handles Indonesian holidays and Feb 29 leap year clamping', () => {
  const independence: CalendarEventItem = {
    id: 'holiday-id-0817',
    title: 'Hari Kemerdekaan RI',
    start: '2026-08-17',
    allDay: true,
    tags: ['libur'],
    recurrence: { freq: 'yearly' },
  };
  const leap: CalendarEventItem = {
    id: 'ev-leap',
    title: 'Leap Day Check',
    start: '2024-02-29',
    allDay: true,
    recurrence: { freq: 'yearly' },
  };

  const holOccs = expandEventOccurrences(independence, '2026-01-01', '2028-12-31');
  assert.deepEqual(
    holOccs.map((o) => o.occurrenceDate),
    ['2026-08-17', '2027-08-17', '2028-08-17'],
  );

  const leapOccs = expandEventOccurrences(leap, '2024-01-01', '2028-12-31');
  assert.deepEqual(
    leapOccs.map((o) => o.occurrenceDate),
    ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'],
  );
});

test('multi-day event overlaps window even when starting before rangeStart', () => {
  const uas: CalendarEventItem = {
    id: 'ev-uas',
    title: 'Pekan UAS',
    start: '2026-12-14',
    end: '2026-12-18',
    allDay: true,
    tags: ['kuliah'],
  };

  const occs = expandEventOccurrences(uas, '2026-12-16', '2026-12-20');
  assert.equal(occs.length, 1);
  assert.equal(occs[0].occurrenceDate, '2026-12-14');
  assert.equal(occs[0].endDate, '2026-12-18');
});

test('computeReminderTriggerEpochMs converts WIB wall-clock accurately', () => {
  const timed: CalendarEventItem = {
    id: 'ev-timed',
    title: 'Presentasi',
    start: '2026-11-28T09:00',
    allDay: false,
    reminderMinutes: 15,
  };
  const occ = expandEventOccurrences(timed, '2026-11-28', '2026-11-28')[0];
  const triggerMs = computeReminderTriggerEpochMs(occ);
  // 2026-11-28 08:45 WIB == 2026-11-28 01:45:00.000Z
  assert.equal(triggerMs, Date.UTC(2026, 10, 28, 1, 45, 0, 0));

  const allDay: CalendarEventItem = {
    id: 'ev-holiday',
    title: 'Natal',
    start: '2026-12-25',
    allDay: true,
    reminderMinutes: 1440,
    reminderTime: '07:00',
  };
  const holOcc = expandEventOccurrences(allDay, '2026-12-25', '2026-12-25')[0];
  const holTrigger = computeReminderTriggerEpochMs(holOcc);
  // H-1 = 2026-12-24 07:00 WIB == 2026-12-24 00:00:00.000Z
  assert.equal(holTrigger, Date.UTC(2026, 11, 24, 0, 0, 0, 0));
});

test('expandAllEvents sorts all-day before timed and finds next occurrence', () => {
  const events: CalendarEventItem[] = [
    { id: '2', title: 'Sore', start: '2026-11-28T15:00', allDay: false },
    { id: '1', title: 'Pagi', start: '2026-11-28T08:00', allDay: false },
    { id: '3', title: 'Seharian', start: '2026-11-28', allDay: true },
  ];
  const sorted = expandAllEvents(events, '2026-11-28', '2026-11-28');
  assert.deepEqual(
    sorted.map((o) => o.eventId),
    ['3', '1', '2'],
  );

  const weekly: CalendarEventItem = {
    id: 'w1',
    title: 'Weekly',
    start: '2026-11-02',
    allDay: true,
    recurrence: { freq: 'weekly', byWeekday: [1] },
  };
  const next = getNextOccurrence(weekly, '2026-11-28');
  assert.equal(next?.occurrenceDate, '2026-11-30');
});
