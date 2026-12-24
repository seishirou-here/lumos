import assert from 'node:assert/strict';
import test from 'node:test';

import {
  detectShareSource,
  extractFirstHttpUrl,
  formatDisplayUrl,
  formatSharedMemoContent,
  getAgyTagFromContent,
  hasAgyHashtag,
  isAgyTag,
  isShareTargetPath,
  normalizeHttpUrl,
  parseShareTargetFromLocation,
  parseShareTargetParams,
  setAgyTagInContent,
  toggleAgyTagInContent,
} from './shareTarget.ts';

test('extractFirstHttpUrl extracts URL bundled inside Android X/Instagram text and strips trailing punctuation', () => {
  const xShare = extractFirstHttpUrl(
    'Check out this thread! (https://x.com/karpathy/status/123456789?s=20).',
  );
  assert.deepEqual(xShare, {
    url: 'https://x.com/karpathy/status/123456789',
    rawMatch: 'https://x.com/karpathy/status/123456789?s=20',
  });

  const igShare = extractFirstHttpUrl(
    'https://www.instagram.com/reel/De4piKICmRP/?igsh=abc123',
  );
  assert.deepEqual(igShare, {
    url: 'https://www.instagram.com/reel/De4piKICmRP/',
    rawMatch: 'https://www.instagram.com/reel/De4piKICmRP/?igsh=abc123',
  });

  // Balanced parentheses in URLs (e.g. Wikipedia) are preserved
  const wiki = extractFirstHttpUrl(
    'Lihat https://en.wikipedia.org/wiki/Lumos_(spell), menarik!',
  );
  assert.equal(wiki?.url, 'https://en.wikipedia.org/wiki/Lumos_(spell)');
});

test('normalizeHttpUrl rejects non-http(s) schemes and malformed URLs', () => {
  assert.equal(normalizeHttpUrl('https://x.com/user/status/1'), 'https://x.com/user/status/1');
  assert.equal(normalizeHttpUrl('http://example.com/test'), 'http://example.com/test');
  assert.equal(normalizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(normalizeHttpUrl('data:text/html,<h1>x</h1>'), null);
  assert.equal(normalizeHttpUrl('file:///etc/passwd'), null);
  assert.equal(normalizeHttpUrl('not a url'), null);
  assert.equal(normalizeHttpUrl(''), null);
});

test('parseShareTargetParams handles Android X share where URL is bundled inside text', () => {
  const payload = parseShareTargetParams(
    '?title=Karpathy+on+X&text=Great+post+about+LLMs+https%3A%2F%2Fx.com%2Fkarpathy%2Fstatus%2F999%3Fs%3D20&url=',
  );
  assert.ok(payload);
  assert.equal(payload.title, 'Karpathy on X');
  assert.equal(payload.text, 'Great post about LLMs');
  assert.equal(payload.url, 'https://x.com/karpathy/status/999');
  assert.equal(payload.sourceLabel, 'X');

  const formatted = formatSharedMemoContent(payload);
  assert.equal(
    formatted,
    'Karpathy on X\nGreat post about LLMs\nhttps://x.com/karpathy/status/999\n#agy',
  );
});

test('parseShareTargetParams handles Android Instagram Reel share and strips generic app title', () => {
  const payload = parseShareTargetParams(
    '?title=Instagram&text=https%3A%2F%2Fwww.instagram.com%2Freel%2FDe4piKICmRP%2F%3Figsh%3Dxyz',
  );
  assert.ok(payload);
  assert.equal(payload.title, '');
  assert.equal(payload.text, '');
  assert.equal(payload.url, 'https://www.instagram.com/reel/De4piKICmRP/');
  assert.equal(payload.sourceLabel, 'Instagram');

  assert.equal(
    formatSharedMemoContent(payload),
    'https://www.instagram.com/reel/De4piKICmRP/\n#agy',
  );
});

test('parseShareTargetParams deduplicates when Chrome sends same URL in both url and text', () => {
  const payload = parseShareTargetParams(
    '?title=Stripe+Docs&text=https%3A%2F%2Fstripe.com%2Fdocs&url=https%3A%2F%2Fstripe.com%2Fdocs',
  );
  assert.ok(payload);
  assert.equal(payload.title, 'Stripe Docs');
  assert.equal(payload.text, '');
  assert.equal(payload.url, 'https://stripe.com/docs');
  assert.equal(payload.sourceLabel, 'stripe.com');
  assert.equal(
    formatSharedMemoContent(payload),
    'Stripe Docs\nhttps://stripe.com/docs\n#agy',
  );
});

test('parseShareTargetParams supports plain text shares without URLs and rejects empty/unsafe-only shares', () => {
  const textOnly = parseShareTargetParams('?text=Ide+bisnis+ERP+UMKM');
  assert.ok(textOnly);
  assert.equal(textOnly.url, null);
  assert.equal(textOnly.sourceLabel, null);
  assert.equal(formatSharedMemoContent(textOnly), 'Ide bisnis ERP UMKM\n#agy');

  assert.equal(parseShareTargetParams(''), null);
  assert.equal(parseShareTargetParams('?title=&text=&url='), null);
  assert.equal(parseShareTargetParams('?url=javascript:alert(1)'), null);
});

test('parseShareTargetFromLocation only activates on /share route', () => {
  assert.equal(isShareTargetPath('/share'), true);
  assert.equal(isShareTargetPath('/share/'), true);
  assert.equal(isShareTargetPath('/'), false);

  const nonShare = parseShareTargetFromLocation('/', '?tab=stream&text=hello');
  assert.equal(nonShare.isShareRoute, false);
  assert.equal(nonShare.payload, null);

  const emptyShare = parseShareTargetFromLocation('/share', '');
  assert.equal(emptyShare.isShareRoute, true);
  assert.equal(emptyShare.payload, null);

  const validShare = parseShareTargetFromLocation(
    '/share',
    '?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ',
  );
  assert.equal(validShare.isShareRoute, true);
  assert.equal(validShare.payload?.sourceLabel, 'YouTube');
});

test('formatSharedMemoContent avoids duplicate #agy and preserves URL + #agy under maxLength', () => {
  const alreadyTagged = parseShareTargetParams(
    '?text=Cek+konten+ini+%23agy+https%3A%2F%2Fx.com%2Ffoo%2Fstatus%2F1',
  );
  assert.ok(alreadyTagged);
  const formatted = formatSharedMemoContent(alreadyTagged);
  assert.equal(formatted, 'Cek konten ini #agy\nhttps://x.com/foo/status/1');
  assert.equal(hasAgyHashtag(formatted), true);

  const longText = 'A'.repeat(200);
  const longPayload = parseShareTargetParams(
    `?text=${longText}+https%3A%2F%2Fx.com%2Ffoo%2Fstatus%2F1`,
  );
  assert.ok(longPayload);
  const truncated = formatSharedMemoContent(longPayload, { maxLength: 80 });
  assert.ok(truncated.length <= 80);
  assert.ok(truncated.includes('https://x.com/foo/status/1'));
  assert.ok(truncated.endsWith('#agy'));
});

test('toggleAgyTagInContent adds and removes #agy cleanly', () => {
  assert.equal(toggleAgyTagInContent('https://x.com/a/status/1', true), 'https://x.com/a/status/1\n#agy');
  assert.equal(
    toggleAgyTagInContent('https://x.com/a/status/1\n#agy', true),
    'https://x.com/a/status/1\n#agy',
  );
  assert.equal(
    toggleAgyTagInContent('https://x.com/a/status/1\n#agy', false),
    'https://x.com/a/status/1',
  );
  assert.equal(
    toggleAgyTagInContent('Cek #agy #bisnis\nhttps://x.com/a/status/1', false),
    'Cek #bisnis\nhttps://x.com/a/status/1',
  );
});

test('detectShareSource and formatDisplayUrl handle major platforms cleanly', () => {
  assert.equal(detectShareSource('https://mobile.twitter.com/user/status/1'), 'X');
  assert.equal(detectShareSource('https://www.instagram.com/p/abc/'), 'Instagram');
  assert.equal(detectShareSource('https://www.threads.net/@user/post/1'), 'Threads');
  assert.equal(detectShareSource('https://vm.tiktok.com/ZM123/'), 'TikTok');
  assert.equal(detectShareSource('https://github.com/org/repo'), 'GitHub');
  assert.equal(formatDisplayUrl('https://www.instagram.com/reel/De4piKICmRP/'), 'instagram.com/reel/De4piKICmRP/');
});

test('normalizeHttpUrl strips IG, X, TikTok, and UTM trashlinks while preserving YouTube v param', () => {
  assert.equal(
    normalizeHttpUrl('https://www.instagram.com/p/DgzcDonnXzI/?igsh=MzRlODBiNWFlZA==&utm_source=ig_web_copy_link'),
    'https://www.instagram.com/p/DgzcDonnXzI/',
  );
  assert.equal(
    normalizeHttpUrl('https://x.com/user/status/123456789?s=20&t=abcXYZ&utm_medium=social'),
    'https://x.com/user/status/123456789',
  );
  assert.equal(
    normalizeHttpUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ&si=tracking123&feature=share'),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  );
});

test('isAgyTag, getAgyTagFromContent, and setAgyTagInContent switch #agy presets cleanly', () => {
  assert.equal(isAgyTag('agy'), true);
  assert.equal(isAgyTag('agy_visual'), true);
  assert.equal(isAgyTag('agy_engagement'), true);
  assert.equal(isAgyTag('bisnis'), false);

  const initial = 'https://www.instagram.com/p/DgzcDonnXzI/\n#agy';
  const visual = setAgyTagInContent(initial, 'agy_visual');
  assert.equal(visual, 'https://www.instagram.com/p/DgzcDonnXzI/\n#agy_visual');
  assert.equal(getAgyTagFromContent(visual), 'agy_visual');

  const engagement = setAgyTagInContent(visual, 'agy_engagement');
  assert.equal(engagement, 'https://www.instagram.com/p/DgzcDonnXzI/\n#agy_engagement');
  assert.equal(getAgyTagFromContent(engagement), 'agy_engagement');

  assert.equal(setAgyTagInContent(engagement, null), 'https://www.instagram.com/p/DgzcDonnXzI/');
});
