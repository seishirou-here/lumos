import assert from 'node:assert/strict';
import test from 'node:test';

import {
  filterEventsForExport,
  generateCsvExport,
  generateIcsExport,
  generateJsonExport,
  generateMarkdownExport,
  generatePlainTextExport,
  generateXlsxBytes,
  hasPrivateTagSelected,
  isTagPrivate,
  resolveExportRange,
} from './exportSchedule.ts';
import { expandAllEvents } from './recurrence.ts';
import type { CalendarEventItem, CalendarTagItem } from './types.ts';

const TAGS: CalendarTagItem[] = [
  { id: 'kuliah', name: 'kuliah', color: 'teal', sortOrder: 0, createdAt: 1 },
  { id: 'event', name: 'event', color: 'amber', sortOrder: 1, createdAt: 2 },
  { id: 'personal', name: 'personal', color: 'violet', isPrivate: true, sortOrder: 2, createdAt: 3 },
  { id: 'kesehatan', name: 'kesehatan', color: 'rose', isPrivate: true, sortOrder: 3, createdAt: 4 },
];

const EVENTS: CalendarEventItem[] = [
  {
    id: 'ev-1',
    title: 'Kuliah Struktur Data',
    start: '2026-12-01T08:00',
    end: '2026-12-01T10:00',
    allDay: false,
    location: 'Lab B201',
    description: 'Bawa catatan rahasia dosen',
    tags: ['kuliah'],
    recurrence: { freq: 'weekly', byWeekday: [2], until: '2026-12-22', exdates: ['2026-12-08'] },
    reminderOffsets: [1440, 30],
  },
  {
    id: 'ev-2',
    title: 'Seminar AI Kampus',
    start: '2026-12-02',
    allDay: true,
    tags: ['event'],
  },
  {
    id: 'ev-3',
    title: 'Bimbingan + Urusan Pribadi',
    start: '2026-12-03T13:00',
    allDay: false,
    tags: ['kuliah', 'personal'],
  },
  {
    id: 'ev-4',
    title: 'Kontrol Dokter Gigi',
    start: '2026-12-04T16:00',
    allDay: false,
    tags: ['kesehatan'],
  },
  {
    id: 'ev-5',
    title: 'Event Tanpa Tag',
    start: '2026-12-05',
    allDay: true,
  },
];

test('filterEventsForExport enforces private tag exclusion even on multi-tagged events', () => {
  assert.equal(isTagPrivate(TAGS[2]), true);
  assert.equal(isTagPrivate(TAGS[0]), false);

  // Safe share preset: all non-private tags, excludePrivateTags=true, includeUntagged=false
  const safe = filterEventsForExport(EVENTS, TAGS, {
    selectedTagIds: ['kuliah', 'event'],
    excludePrivateTags: true,
    includeUntagged: false,
  });
  assert.deepEqual(
    safe.map((e) => e.id),
    ['ev-1', 'ev-2'],
  );

  // Single tag (#kuliah) without private exclusion includes ev-1 and ev-3
  const onlyKuliah = filterEventsForExport(EVENTS, TAGS, {
    selectedTagIds: ['kuliah'],
    excludePrivateTags: false,
    includeUntagged: false,
  });
  assert.deepEqual(
    onlyKuliah.map((e) => e.id),
    ['ev-1', 'ev-3'],
  );

  // Full backup includes all 5 events
  const backup = filterEventsForExport(EVENTS, TAGS, {
    selectedTagIds: TAGS.map((t) => t.id),
    excludePrivateTags: false,
    includeUntagged: true,
  });
  assert.equal(backup.length, 5);
});

test('generateIcsExport emits RFC 5545 VCALENDAR with RRULE, EXDATE, VALARM, and privacy toggle', () => {
  const safeEvents = [EVENTS[0], EVENTS[1]];
  const icsNoDesc = generateIcsExport(safeEvents, TAGS, {
    includeDescription: false,
    title: 'Jadwal Kuliah',
  });
  assert.match(icsNoDesc, /BEGIN:VCALENDAR/);
  assert.match(icsNoDesc, /RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20261222T235959Z/);
  assert.match(icsNoDesc, /EXDATE;TZID=Asia\/Jakarta:20261208T080000/);
  assert.match(icsNoDesc, /TRIGGER:-P1D/);
  assert.match(icsNoDesc, /TRIGGER:-PT30M/);
  assert.match(icsNoDesc, /DTSTART;VALUE=DATE:20261202/);
  assert.match(icsNoDesc, /DTEND;VALUE=DATE:20261203/); // exclusive next day
  assert.doesNotMatch(icsNoDesc, /catatan rahasia/);

  const icsWithDesc = generateIcsExport([EVENTS[0]], TAGS, {
    includeDescription: true,
  });
  assert.match(icsWithDesc, /DESCRIPTION:Bawa catatan rahasia dosen/);
});

test('CSV, Markdown, Plain Text, JSON, and native XLSX generators produce valid outputs', () => {
  const range = resolveExportRange('week', '2026-12-02');
  assert.equal(range.start, '2026-11-30');
  assert.equal(range.end, '2026-12-06');

  const occs = expandAllEvents([EVENTS[0], EVENTS[1]], '2026-12-01', '2026-12-05');

  const csv = generateCsvExport(occs, TAGS, { includeDescription: false });
  assert.equal(csv.startsWith('\uFEFFTanggal,Hari,Mulai'), true);
  assert.match(csv, /01\/12\/2026,Selasa,08:00,10:00,Kuliah Struktur Data/);
  assert.doesNotMatch(csv, /catatan rahasia/);

  const mdChecklist = generateMarkdownExport(occs, TAGS, {
    includeDescription: false,
    markdownStyle: 'checklist',
    title: 'Jadwal Minggu Ini',
  });
  assert.match(mdChecklist, /## Selasa, 01\/12\/2026/);
  assert.match(mdChecklist, /- \[ \] `08:00–10:00` \*\*Kuliah Struktur Data\*\*/);

  const mdTable = generateMarkdownExport(occs, TAGS, {
    includeDescription: false,
    markdownStyle: 'table',
  });
  assert.match(mdTable, /\| Tanggal \| Hari \| Waktu \| Judul/);

  const plain = generatePlainTextExport(occs, TAGS, { includeDescription: false });
  assert.match(plain, /• 08:00–10:00 — Kuliah Struktur Data \(Lab B201\) #kuliah/);

  const json = JSON.parse(
    generateJsonExport([EVENTS[0]], TAGS, { includeDescription: false }),
  ) as { totalEvents: number; events: Array<{ description?: string }> };
  assert.equal(json.totalEvents, 1);
  assert.equal(json.events[0].description, undefined);

  const xlsxBytes = generateXlsxBytes(occs, TAGS, { includeDescription: false });
  // Valid PKZIP local header magic "PK\x03\x04"
  assert.equal(xlsxBytes[0], 0x50);
  assert.equal(xlsxBytes[1], 0x4b);
  assert.equal(xlsxBytes[2], 0x03);
  assert.equal(xlsxBytes[3], 0x04);
  const decoded = new TextDecoder().decode(xlsxBytes);
  assert.match(decoded, /xl\/worksheets\/sheet1\.xml/);
  assert.match(decoded, /Kuliah Struktur Data/);
});

test('hasPrivateTagSelected and export sanitization enforce privacy guardrail and CSV/ICS/XML safety', () => {
  assert.equal(hasPrivateTagSelected([], TAGS), false);
  assert.equal(hasPrivateTagSelected(['kuliah', 'event'], TAGS), false);
  assert.equal(hasPrivateTagSelected(['kuliah', 'personal'], TAGS), true);
  assert.equal(hasPrivateTagSelected(['KESEHATAN'], TAGS), true);

  // Formula-like title/location neutralized in CSV while standalone `-` placeholder remains intact
  const crafted: CalendarEventItem = {
    id: 'ev-crafted\r\nSUMMARY:INJECTED',
    title: '=HYPERLINK("https://example.invalid","x")',
    start: '2026-12-06',
    allDay: true,
    location: '+1+1',
    tags: ['kuliah'],
  };
  const occs = expandAllEvents([crafted], '2026-12-06', '2026-12-06');
  const csv = generateCsvExport(occs, TAGS, { includeDescription: false });
  assert.match(csv, /"'=HYPERLINK/);
  assert.match(csv, /'\+1\+1/);
  // Standalone `-` in all-day end time column is not prefixed with `'`
  assert.match(csv, /Seharian,-,/);

  const ics = generateIcsExport([crafted], TAGS, { includeDescription: false });
  assert.match(ics, /UID:ev-craftedSUMMARY:INJECTED@lumos\.app/);
  assert.doesNotMatch(ics, /UID:ev-crafted\r?\n/);

  const xlsxBytes = generateXlsxBytes(
    expandAllEvents(
      [{ id: 'ev-ctrl', title: 'Bad\x00\x07Title', start: '2026-12-06', allDay: true }],
      '2026-12-06',
      '2026-12-06',
    ),
    TAGS,
    { includeDescription: false },
  );
  const decodedXlsx = new TextDecoder().decode(xlsxBytes);
  assert.match(decodedXlsx, /BadTitle/);
});
