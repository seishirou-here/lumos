import assert from 'node:assert/strict';
import test from 'node:test';

import {
  decodeFirestoreDocument,
  decodeFirestoreValue,
  encodeFirestoreValue,
} from './firestoreRest.ts';
import { parseServiceAccountJson } from './googleAuth.ts';
import {
  buildFcmMessageBody,
  resolveFcmHttpsLink,
  STALE_ERROR_CODES,
  verifyBearerSecret,
} from './workerSecurity.ts';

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

test('FCM payload builder omits relative fcm_options.link and never prunes INVALID_ARGUMENT', () => {
  assert.equal(STALE_ERROR_CODES.has('INVALID_ARGUMENT'), false);
  assert.equal(STALE_ERROR_CODES.has('UNREGISTERED'), true);
  assert.equal(STALE_ERROR_CODES.has('SENDER_ID_MISMATCH'), true);

  // Relative URL without APP_ORIGIN omits webpush.fcm_options so FCM v1 does not reject with INVALID_ARGUMENT
  assert.equal(resolveFcmHttpsLink('/?tab=today'), undefined);
  const bodyNoOrigin = buildFcmMessageBody('tok-1', {
    title: 'Tes',
    body: 'Isi',
    url: '/?tab=calendar&event=1',
  }) as { message: { webpush: Record<string, unknown> } };
  assert.equal('fcm_options' in bodyNoOrigin.message.webpush, false);

  // With valid HTTPS APP_ORIGIN, same-origin path resolves to HTTPS link; cross-origin is rejected
  assert.equal(
    resolveFcmHttpsLink('/?tab=today', 'https://lumos-project-shiro.web.app'),
    'https://lumos-project-shiro.web.app/?tab=today',
  );
  assert.equal(
    resolveFcmHttpsLink('https://evil.example/phish', 'https://lumos-project-shiro.web.app'),
    undefined,
  );
});

test('parseServiceAccountJson pins Google OAuth2 token_uri and verifyBearerSecret checks exact Bearer token', async () => {
  assert.throws(() =>
    parseServiceAccountJson(
      JSON.stringify({
        project_id: 'p',
        client_email: 'a@b.iam.gserviceaccount.com',
        private_key: 'dummy',
        token_uri: 'https://evil.example/token',
      }),
    ),
  );

  assert.equal(await verifyBearerSecret('Bearer super-secret-token', 'super-secret-token'), true);
  assert.equal(await verifyBearerSecret('Bearer wrong-secret', 'super-secret-token'), false);
  assert.equal(await verifyBearerSecret('super-secret-token', 'super-secret-token'), false);
  assert.equal(await verifyBearerSecret(null, 'super-secret-token'), false);
  assert.equal(await verifyBearerSecret('Bearer ', ''), false);
});
