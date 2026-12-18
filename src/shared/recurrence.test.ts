import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addDays,
  buildReminderIndexDoc,
  computeAllReminderTriggers,
  computeReminderTriggerEpochMs,
  diffDays,
  expandAllEvents,
  expandEventOccurrences,
  formatDateDDMMYYYY,
  formatMultiReminderSummary,
  getEffectiveReminderOffsets,
  getNextOccurrence,
  shiftEndTimePreservingDuration,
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

test('multi-reminder offsets normalize, cap at 3, compute all triggers and compact index', () => {
  const multi: CalendarEventItem = {
    id: 'ev-uas-cpp',
    title: 'UAS Struktur Data',
    start: '2026-12-10T09:00',
    allDay: false,
    tags: ['kuliah'],
    reminderOffsets: [15, 1440, 30, 15, 0], // duplicates & >3 capped to [1440, 30, 15]
  };
  const offsets = getEffectiveReminderOffsets(multi);
  assert.deepEqual(offsets, [1440, 30, 15]);
  assert.equal(
    formatMultiReminderSummary(offsets, false),
    '1 hari sebelum · 30 menit sebelum · 15 menit sebelum',
  );

  const occ = expandEventOccurrences(multi, '2026-12-10', '2026-12-10')[0];
  const triggers = computeAllReminderTriggers(occ);
  assert.deepEqual(
    triggers.map((t) => t.offsetMinutes),
    [1440, 30, 15],
  );
  // 1440 min before 2026-12-10 09:00 WIB == 2026-12-09 02:00 UTC
  assert.equal(triggers[0].triggerMs, Date.UTC(2026, 11, 9, 2, 0, 0, 0));

  // Index only includes events with reminders
  const noReminder: CalendarEventItem = {
    id: 'ev-none',
    title: 'Tanpa Reminder',
    start: '2026-12-11',
    allDay: true,
  };
  const indexDoc = buildReminderIndexDoc([multi, noReminder], 1700000000000);
  assert.equal(indexDoc.events.length, 1);
  assert.equal(indexDoc.events[0].id, 'ev-uas-cpp');
  assert.deepEqual(indexDoc.events[0].reminderOffsets, [1440, 30, 15]);
});

test('buildReminderIndexDoc prunes expired events and caps title/location length', () => {
  const nowMs = Date.UTC(2026, 11, 2, 5, 0, 0); // 2026-12-02 12:00 WIB
  const pastOneTime: CalendarEventItem = {
    id: 'ev-past',
    title: 'Event Lama',
    start: '2026-11-20T09:00',
    allDay: false,
    reminderOffsets: [30],
  };
  const endedRecurring: CalendarEventItem = {
    id: 'ev-ended-rec',
    title: 'Kelas Semester Lalu',
    start: '2026-09-01T08:00',
    allDay: false,
    recurrence: { freq: 'weekly', byWeekday: [2], until: '2026-11-25' },
    reminderOffsets: [30],
  };
  const activeUpcoming: CalendarEventItem = {
    id: 'ev-future',
    title: 'A'.repeat(250),
    location: 'B'.repeat(250),
    start: '2026-12-05T10:00',
    allDay: false,
    reminderOffsets: [15],
  };

  const doc = buildReminderIndexDoc([pastOneTime, endedRecurring, activeUpcoming], nowMs);
  assert.deepEqual(
    doc.events.map((e) => e.id),
    ['ev-future'],
  );
  assert.equal(doc.events[0].title.length, 160);
  assert.equal(doc.events[0].location?.length, 160);
});

test('formatDateDDMMYYYY formats ISO dates and epoch timestamps in WIB', () => {
  assert.equal(formatDateDDMMYYYY('2026-11-30'), '30/11/2026');
  // 2026-11-30 17:30 UTC == 2026-12-01 00:30 WIB
  const lateUtc = Date.UTC(2026, 10, 30, 17, 30, 0, 0);
  assert.equal(formatDateDDMMYYYY(lateUtc, 'Asia/Jakarta'), '01/12/2026');
});

test('shiftEndTimePreservingDuration preserves duration, defaults to 60m, and clamps at 23:59', () => {
  assert.equal(shiftEndTimePreservingDuration('08:00', '10:30', '13:00'), '15:30');
  assert.equal(shiftEndTimePreservingDuration('09:00', '', '14:15'), '15:15');
  assert.equal(shiftEndTimePreservingDuration('10:00', '09:00', '11:00'), '12:00');
  assert.equal(shiftEndTimePreservingDuration('09:00', '10:00', '23:30'), '23:59');
  assert.equal(shiftEndTimePreservingDuration('08:00', '10:00', '22:30'), '23:59');
  assert.equal(shiftEndTimePreservingDuration('09:00', '10:00', ''), '10:00');
});
