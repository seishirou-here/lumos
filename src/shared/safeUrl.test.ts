import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isSameOriginUrl,
  isValidIsoDate,
  resolveSafeNotificationUrl,
} from './safeUrl.ts';

test('resolveSafeNotificationUrl enforces same-origin http(s) URLs and rejects redirects/schemes', () => {
  const origin = 'https://lumos-project-shiro.web.app';

  assert.equal(
    resolveSafeNotificationUrl('/?tab=calendar&event=ev1&date=2026-12-02', origin),
    `${origin}/?tab=calendar&event=ev1&date=2026-12-02`,
  );
  assert.equal(
    resolveSafeNotificationUrl(`${origin}/?tab=today`, origin),
    `${origin}/?tab=today`,
  );

  // Cross-origin, protocol-relative, dangerous scheme, and malformed URLs all fall back to `/`
  assert.equal(resolveSafeNotificationUrl('https://evil.example/phish', origin), `${origin}/`);
  assert.equal(resolveSafeNotificationUrl('//evil.example/phish', origin), `${origin}/`);
  assert.equal(resolveSafeNotificationUrl('javascript:alert(1)', origin), `${origin}/`);
  assert.equal(resolveSafeNotificationUrl('data:text/html,<h1>x</h1>', origin), `${origin}/`);
  assert.equal(resolveSafeNotificationUrl('http://[invalid', origin), `${origin}/`);
  assert.equal(resolveSafeNotificationUrl(undefined, origin), `${origin}/`);
  assert.equal(resolveSafeNotificationUrl('', origin), `${origin}/`);
});

test('isSameOriginUrl rejects origin-prefix spoofing domains', () => {
  const origin = 'https://lumos-project-shiro.web.app';
  assert.equal(isSameOriginUrl(`${origin}/?tab=today`, origin), true);
  assert.equal(isSameOriginUrl(`${origin}.evil.example/`, origin), false);
  assert.equal(isSameOriginUrl('not-a-url', origin), false);
});

test('isValidIsoDate validates real calendar YYYY-MM-DD dates strictly', () => {
  assert.equal(isValidIsoDate('2026-12-02'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('2026-00-10'), false);
  assert.equal(isValidIsoDate('not-a-date'), false);
  assert.equal(isValidIsoDate(null), false);
});
