import assert from 'node:assert/strict';
import test from 'node:test';

import {
  continueChecklistOnEnter,
  getSubChecklistStats,
  hasSubChecklist,
  parseMemoLines,
  toggleMemoChecklistLine,
} from './memoChecklist.ts';
import {
  buildScheduleDraftFromMemo,
  detectMemoScheduleHint,
} from './memoDateParser.ts';
import type { MemoItem } from './types.ts';

test('detectMemoScheduleHint parses Indonesian relative dates, weekdays, named months & times', () => {
  // Reference Monday 2026-11-30
  const ref = '2026-11-30';

  const tomorrow = detectMemoScheduleHint('Kumpul tugas C++ besok jam 14:30 #kuliah', ref);
  assert.equal(tomorrow?.date, '2026-12-01');
  assert.equal(tomorrow?.time, '14:30');

  const friday = detectMemoScheduleHint('Submit laporan jumat 23:59', ref);
  assert.equal(friday?.date, '2026-12-04');
  assert.equal(friday?.time, '23:59');

  const named = detectMemoScheduleHint('Presentasi 15 des jam 8 malam', ref);
  assert.equal(named?.date, '2026-12-15');
  assert.equal(named?.time, '20:00');

  const numeric = detectMemoScheduleHint('Rapat proyek 05/12/2026 pukul 09.15', ref);
  assert.equal(numeric?.date, '2026-12-05');
  assert.equal(numeric?.time, '09:15');

  const none = detectMemoScheduleHint('Ide random tanpa tanggal #lumos', ref);
  assert.equal(none, null);
});

test('buildScheduleDraftFromMemo extracts clean title, time & matching calendar tags', () => {
  const memo: MemoItem = {
    id: 'm1',
    content: '- [ ] Review slide presentasi besok jam 10:00 #kuliah #agy',
    createdAt: Date.now(),
    status: 'synced',
    tags: ['kuliah', 'agy'],
  };
  const draft = buildScheduleDraftFromMemo(memo, '2026-11-30', ['kuliah', 'event', 'personal']);
  assert.equal(draft.title, 'Review slide presentasi besok jam 10:00');
  assert.equal(draft.startDate, '2026-12-01');
  assert.equal(draft.startTime, '10:00');
  assert.equal(draft.allDay, false);
  assert.deepEqual(draft.tags, ['kuliah']);
});

test('memoChecklist parses and toggles inline - [ ] / - [x] lines cleanly', () => {
  const content = 'Belanja bulanan #personal\n- [ ] Beras\n- [x] Sabun\nCatatan tambahan';
  assert.equal(hasSubChecklist(content), true);
  assert.deepEqual(getSubChecklistStats(content), { total: 2, done: 1 });

  const lines = parseMemoLines(content);
  assert.equal(lines[0].kind, 'text');
  assert.equal(lines[1].kind, 'checklist');
  assert.equal(lines[1].checked, false);
  assert.equal(lines[2].checked, true);

  const toggled = toggleMemoChecklistLine(content, 1);
  assert.equal(toggled, 'Belanja bulanan #personal\n- [x] Beras\n- [x] Sabun\nCatatan tambahan');

  const untoggled = toggleMemoChecklistLine(toggled, 2);
  assert.equal(untoggled, 'Belanja bulanan #personal\n- [x] Beras\n- [ ] Sabun\nCatatan tambahan');
});

test('continueChecklistOnEnter inserts next checklist line, preserves indent, and exits empty item', () => {
  const withText = '- [ ] Beli kopi';
  const cont = continueChecklistOnEnter(withText, withText.length, withText.length);
  assert.deepEqual(cont, {
    nextValue: '- [ ] Beli kopi\n- [ ] ',
    nextCursor: '- [ ] Beli kopi\n- [ ] '.length,
  });

  const indented = '  - [x] Selesai';
  const contIndent = continueChecklistOnEnter(indented, indented.length, indented.length);
  assert.deepEqual(contIndent, {
    nextValue: '  - [x] Selesai\n  - [ ] ',
    nextCursor: '  - [x] Selesai\n  - [ ] '.length,
  });

  const empty = 'Judul\n- [ ] ';
  const exited = continueChecklistOnEnter(empty, empty.length, empty.length);
  assert.deepEqual(exited, {
    nextValue: 'Judul\n',
    nextCursor: 'Judul\n'.length,
  });

  const plain = 'Catatan biasa';
  assert.equal(continueChecklistOnEnter(plain, plain.length, plain.length), null);

  // Respect maxLength cap
  assert.equal(continueChecklistOnEnter(withText, withText.length, withText.length, 18), null);
});
