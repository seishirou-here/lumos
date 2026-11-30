import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decodeFirestoreDocument,
  decodeFirestoreValue,
  encodeFirestoreValue,
} from './firestoreRest.ts';

test('Firestore REST value encoder/decoder round-trips nested reminder payloads cleanly', () => {
  const original = {
    eventId: 'ev-1',
    occurrenceDate: '2026-12-01',
    reminderMinutes: 30,
    allDay: false,
    tags: ['kuliah', 'event'],
    recurrence: { freq: 'weekly', interval: 1, byWeekday: [1, 3] },
    nullable: null,
  };

  const encoded = encodeFirestoreValue(original);
  assert.equal('mapValue' in encoded, true);
  const decoded = decodeFirestoreValue(encoded);
  assert.deepEqual(decoded, original);

  const docDecoded = decodeFirestoreDocument({
    name: 'projects/lumos/databases/(default)/documents/meta/reminderIndex',
    fields: {
      version: { integerValue: '1' },
      updatedAt: { integerValue: '1700000000000' },
      events: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  id: { stringValue: 'ev-1' },
                  title: { stringValue: 'Kuliah C++' },
                  start: { stringValue: '2026-12-01T08:00' },
                  reminderOffsets: {
                    arrayValue: { values: [{ integerValue: '1440' }, { integerValue: '30' }] },
                  },
                },
              },
            },
          ],
        },
      },
    },
  });

  assert.equal(docDecoded.version, 1);
  assert.equal(Array.isArray(docDecoded.events), true);
  assert.deepEqual((docDecoded.events as Array<Record<string, unknown>>)[0].reminderOffsets, [
    1440,
    30,
  ]);
});
