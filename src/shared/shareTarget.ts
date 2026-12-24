/**
 * Web Share Target parsing, URL extraction, and `#agy` memo formatting helpers.
 * Pure & dependency-free so it runs identically in the PWA and Node unit tests.
 */

export interface SharedPayload {
  /** Cleaned share title (empty if absent, generic app name, or duplicate of text/URL). */
  title: string;
  /** Cleaned caption/body text (with the primary URL removed if it was embedded in `text`). */
  text: string;
  /** Validated `http:` or `https:` URL from `url` param or extracted from `text`/`title`. */
  url: string | null;
  /** Friendly platform or domain label for UI preview (e.g. `X`, `Instagram`, `YouTube`). */
  sourceLabel: string | null;
  /** Raw trimmed params received from the share intent. */
  rawTitle: string;
  rawText: string;
  rawUrl: string;
}

export interface ShareRouteParseResult {
  isShareRoute: boolean;
  payload: SharedPayload | null;
}

export interface FormatSharedMemoOptions {
  /** Ensure `#agy` tag is attached (defaults to `true`). */
  includeAgyTag?: boolean;
  /** Maximum memo length (defaults to `4000`, matching Lumos Composer). */
  maxLength?: number;
}

export type AgyPresetTag = 'agy' | 'agy_visual' | 'agy_engagement';

export interface AgyPresetOption {
  tag: AgyPresetTag;
  label: string;
  hint: string;
}

export const AGY_PRESETS: readonly AgyPresetOption[] = [
  {
    tag: 'agy',
    label: '#agy',
    hint: 'Umum / brainstorm',
  },
  {
    tag: 'agy_visual',
    label: '#agy_visual',
    hint: 'Cek visual & isi Reels',
  },
  {
    tag: 'agy_engagement',
    label: '#agy_engagement',
    hint: 'Cek engagement & komentar',
  },
] as const;

const DEFAULT_MAX_MEMO_LENGTH = 4000;

/** Universal tracking query parameters ("trashlinks") stripped from shared URLs. */
const UNIVERSAL_TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'mc_cid',
  'mc_eid',
  'igshid',
  'igsh',
  '_ga',
  '_gl',
  'si',
  'feature',
  'ref_src',
  'ref_url',
  'ref',
]);

/** Host-specific tracking query parameters stripped per platform. */
const HOST_TRACKING_PARAMS: ReadonlyArray<{
  hosts: readonly string[];
  params: ReadonlySet<string>;
}> = [
  {
    hosts: ['x.com', 'twitter.com', 'fxtwitter.com', 'vxtwitter.com'],
    params: new Set(['s', 't', 'src']),
  },
  {
    hosts: ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'],
    params: new Set([
      '_r',
      '_t',
      'is_from_webapp',
      'sender_device',
      'sender_web_id',
      'refer',
      'enter_from',
    ]),
  },
  {
    hosts: ['threads.net', 'threads.com'],
    params: new Set(['xmt', 'slof']),
  },
];

/** Generic Android app titles that add noise when a URL is already present. */
const GENERIC_APP_TITLES = new Set([
  'instagram',
  'x',
  'twitter',
  'threads',
  'youtube',
  'tiktok',
  'reddit',
  'facebook',
  'linkedin',
  'share',
]);

const URL_CANDIDATE_REGEX = /https?:\/\/[^\s<>"'`]+/gi;

const AGY_TAG_TEST_REGEX = /(?:^|[^\p{L}\p{N}_-])#agy(?:_[\p{L}\p{N}_-]+)?(?=$|[^\p{L}\p{N}_-])/iu;
const AGY_TAG_MATCH_REGEX = /(?:^|[^\p{L}\p{N}_-])#(agy(?:_[\p{L}\p{N}_-]+)?)(?=$|[^\p{L}\p{N}_-])/iu;
const AGY_TAG_STRIP_REGEX = /(?:^|(?<=[\s]))#agy(?:_[\p{L}\p{N}_-]+)?(?=$|[^\p{L}\p{N}_-])/giu;

/** Return true if a lowercase/raw tag name is `#agy` or a `#agy_*` intent tag. */
export function isAgyTag(tag: string): boolean {
  const normalized = tag.trim().replace(/^#/, '').toLowerCase();
  return normalized === 'agy' || normalized.startsWith('agy_');
}

function countChar(input: string, ch: string): number {
  let count = 0;
  for (let i = 0; i < input.length; i += 1) {
    if (input[i] === ch) count += 1;
  }
  return count;
}

/**
 * Trim trailing prose punctuation and unmatched closing delimiters (`)`, `]`, `}`)
 * from a URL candidate extracted out of free-form text.
 */
function trimTrailingUrlPunctuation(raw: string): string {
  let cleaned = raw.trim();

  // Strip surrounding angle brackets like `<https://example.com>`
  if (cleaned.startsWith('<') && cleaned.endsWith('>')) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  let changed = true;
  while (changed && cleaned.length > 0) {
    changed = false;
    const last = cleaned[cleaned.length - 1];

    if ('.,;:!?"\'…'.includes(last)) {
      cleaned = cleaned.slice(0, -1);
      changed = true;
      continue;
    }

    if (last === ')' && countChar(cleaned, ')') > countChar(cleaned, '(')) {
      cleaned = cleaned.slice(0, -1);
      changed = true;
      continue;
    }

    if (last === ']' && countChar(cleaned, ']') > countChar(cleaned, '[')) {
      cleaned = cleaned.slice(0, -1);
      changed = true;
      continue;
    }

    if (last === '}' && countChar(cleaned, '}') > countChar(cleaned, '{')) {
      cleaned = cleaned.slice(0, -1);
      changed = true;
      continue;
    }
  }

  return cleaned;
}

/** Strip tracking / trash query parameters while preserving meaningful ones (e.g. YouTube `v`). */
export function stripTrackingQueryParams(parsed: URL): URL {
  const host = parsed.hostname.toLowerCase().replace(/^(?:www|m|mobile)\./, '');
  const hostRule = HOST_TRACKING_PARAMS.find((rule) => rule.hosts.includes(host));

  const keysToDelete: string[] = [];
  parsed.searchParams.forEach((_value, key) => {
    const lower = key.toLowerCase();
    if (lower.startsWith('utm_') || UNIVERSAL_TRACKING_PARAMS.has(lower)) {
      keysToDelete.push(key);
      return;
    }
    if (hostRule?.params.has(lower)) {
      keysToDelete.push(key);
    }
  });

  for (const key of keysToDelete) {
    parsed.searchParams.delete(key);
  }
  return parsed;
}

/**
 * Validate and normalize an external `http:` or `https:` URL.
 * Rejects dangerous schemes (`javascript:`, `data:`, `file:`, etc.), malformed URLs,
 * and strips tracking query parameters ("trashlinks").
 */
export function normalizeHttpUrl(candidate: string | null | undefined): string | null {
  if (!candidate) return null;
  const cleaned = trimTrailingUrlPunctuation(candidate);
  if (!cleaned) return null;

  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (!parsed.hostname) {
      return null;
    }
    stripTrackingQueryParams(parsed);
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Extract the first valid `http(s)` URL embedded inside free-form share text
 * (e.g., Android X / Instagram share intents that bundle the URL inside `text`).
 */
export function extractFirstHttpUrl(
  input: string,
): { url: string; rawMatch: string } | null {
  if (!input) return null;

  const regex = new RegExp(URL_CANDIDATE_REGEX.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(input)) !== null) {
    const trimmedMatch = trimTrailingUrlPunctuation(match[0]);
    const normalized = normalizeHttpUrl(trimmedMatch);
    if (normalized) {
      return { url: normalized, rawMatch: trimmedMatch };
    }
  }

  return null;
}

/** Map a validated URL to a concise platform/domain label for UI display. */
export function detectShareSource(url: string | null): string | null {
  if (!url) return null;
  try {
    const host = new URL(url)
      .hostname.toLowerCase()
      .replace(/^(?:www|m|mobile)\./, '');

    if (
      host === 'x.com' ||
      host === 'twitter.com' ||
      host === 't.co' ||
      host === 'fxtwitter.com' ||
      host === 'vxtwitter.com'
    ) {
      return 'X';
    }
    if (host === 'instagram.com' || host === 'instagr.am') return 'Instagram';
    if (host === 'threads.net' || host === 'threads.com') return 'Threads';
    if (host === 'youtube.com' || host === 'youtu.be' || host === 'music.youtube.com') {
      return 'YouTube';
    }
    if (host === 'tiktok.com' || host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      return 'TikTok';
    }
    if (host === 'reddit.com' || host === 'redd.it') return 'Reddit';
    if (host === 'github.com') return 'GitHub';
    if (host === 'linkedin.com' || host === 'lnkd.in') return 'LinkedIn';
    if (host === 'medium.com') return 'Medium';
    if (host === 'facebook.com' || host === 'fb.watch' || host === 'fb.com') {
      return 'Facebook';
    }
    return host || 'Web';
  } catch {
    return null;
  }
}

/** Format a URL into a short human-readable display string without the protocol. */
export function formatDisplayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    const path = parsed.pathname === '/' ? '' : parsed.pathname;
    const query = parsed.search ? parsed.search : '';
    return `${host}${path}${query}`;
  } catch {
    return url;
  }
}

/** Check whether a URL pathname matches the Web Share Target action (`/share`). */
export function isShareTargetPath(pathname: string): boolean {
  return pathname === '/share' || pathname === '/share/';
}

function normalizeMultiline(value: string): string {
  return value.replace(/\r\n?/g, '\n').trim();
}

function stripSubstringCleanly(source: string, token: string): string {
  if (!source || !token) return source;
  const idx = source.indexOf(token);
  if (idx === -1) return source;

  const without = `${source.slice(0, idx)}${source.slice(idx + token.length)}`;
  return without
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Parse Web Share Target query params (`title`, `text`, `url`) into a clean `SharedPayload`.
 * Returns `null` if no meaningful content or valid URL is present.
 */
export function parseShareTargetParams(
  search: string | URLSearchParams,
): SharedPayload | null {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const rawTitle = normalizeMultiline(params.get('title') ?? '');
  const rawText = normalizeMultiline(params.get('text') ?? '');
  const rawUrl = (params.get('url') ?? '').trim();

  if (!rawTitle && !rawText && !rawUrl) {
    return null;
  }

  let resolvedUrl = normalizeHttpUrl(rawUrl);
  let extractedFrom: 'url' | 'text' | 'title' | null = resolvedUrl ? 'url' : null;
  let matchedRawUrl: string | null = resolvedUrl ? rawUrl : null;

  if (!resolvedUrl && rawText) {
    const extracted = extractFirstHttpUrl(rawText);
    if (extracted) {
      resolvedUrl = extracted.url;
      extractedFrom = 'text';
      matchedRawUrl = extracted.rawMatch;
    }
  }

  if (!resolvedUrl && rawTitle) {
    const extracted = extractFirstHttpUrl(rawTitle);
    if (extracted) {
      resolvedUrl = extracted.url;
      extractedFrom = 'title';
      matchedRawUrl = extracted.rawMatch;
    }
  }

  // Clean text: avoid duplicating the extracted URL
  let cleanedText = rawText;
  if (cleanedText && resolvedUrl) {
    if (normalizeHttpUrl(cleanedText) === resolvedUrl) {
      cleanedText = '';
    } else if (extractedFrom === 'text' && matchedRawUrl) {
      cleanedText = stripSubstringCleanly(cleanedText, matchedRawUrl);
    } else if (extractedFrom === 'url') {
      cleanedText = stripSubstringCleanly(cleanedText, rawUrl);
      if (cleanedText === rawText) {
        cleanedText = stripSubstringCleanly(cleanedText, resolvedUrl);
      }
    }
  }

  // Clean title: drop generic app names or titles duplicating URL/text
  let cleanedTitle = rawTitle;
  if (cleanedTitle && resolvedUrl) {
    if (normalizeHttpUrl(cleanedTitle) === resolvedUrl) {
      cleanedTitle = '';
    } else if (GENERIC_APP_TITLES.has(cleanedTitle.toLowerCase())) {
      cleanedTitle = '';
    } else if (extractedFrom === 'title' && matchedRawUrl) {
      cleanedTitle = stripSubstringCleanly(cleanedTitle, matchedRawUrl);
    }
  }

  if (cleanedTitle && cleanedText) {
    const titleLower = cleanedTitle.toLowerCase();
    const textLower = cleanedText.toLowerCase();
    if (textLower === titleLower || textLower.startsWith(titleLower)) {
      cleanedTitle = '';
    }
  }

  if (!cleanedTitle && !cleanedText && !resolvedUrl) {
    return null;
  }

  return {
    title: cleanedTitle,
    text: cleanedText,
    url: resolvedUrl,
    sourceLabel: detectShareSource(resolvedUrl),
    rawTitle,
    rawText,
    rawUrl,
  };
}

/** Parse share target payload from a browser `location.pathname` and `location.search`. */
export function parseShareTargetFromLocation(
  pathname: string,
  search: string,
): ShareRouteParseResult {
  const isShareRoute = isShareTargetPath(pathname);
  if (!isShareRoute) {
    return { isShareRoute: false, payload: null };
  }
  return {
    isShareRoute: true,
    payload: parseShareTargetParams(search),
  };
}

/** Check whether memo text already contains a `#agy` or `#agy_*` hashtag. */
export function hasAgyHashtag(content: string): boolean {
  return AGY_TAG_TEST_REGEX.test(content);
}

/** Return the active `#agy` / `#agy_*` tag name (lowercase, without `#`) from memo text, or `null`. */
export function getAgyTagFromContent(content: string): string | null {
  const match = AGY_TAG_MATCH_REGEX.exec(content);
  return match ? match[1].toLowerCase() : null;
}

/**
 * Replace any existing `#agy*` hashtag with `#<tag>`, or remove it when `tag` is `null`.
 */
export function setAgyTagInContent(content: string, tag: AgyPresetTag | null): string {
  const stripped = content
    .trim()
    .replace(AGY_TAG_STRIP_REGEX, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!tag) return stripped;
  const hashTag = `#${tag}`;
  if (!stripped) return hashTag;
  return `${stripped}\n${hashTag}`;
}

/**
 * Add or remove the `#agy` hashtag cleanly inside memo text.
 */
export function toggleAgyTagInContent(content: string, includeAgy: boolean): string {
  const trimmed = content.trim();
  if (includeAgy) {
    if (!trimmed) return '#agy';
    if (hasAgyHashtag(trimmed)) return trimmed;
    return `${trimmed}\n#agy`;
  }

  return setAgyTagInContent(trimmed, null);
}

/**
 * Format a `SharedPayload` into a clean Lumos memo (defaulting to `#agy` tagged).
 * If the combined content exceeds `maxLength`, trims caption/title first so the URL
 * and `#agy` tag are preserved intact.
 */
export function formatSharedMemoContent(
  payload: SharedPayload,
  options: FormatSharedMemoOptions = {},
): string {
  const includeAgyTag = options.includeAgyTag !== false;
  const maxLength = options.maxLength ?? DEFAULT_MAX_MEMO_LENGTH;

  const bodyParts: string[] = [];
  if (payload.title) bodyParts.push(payload.title);
  if (payload.text) bodyParts.push(payload.text);

  const bodyText = bodyParts.join('\n');
  const urlPart = payload.url ?? '';

  const needsAgySuffix =
    includeAgyTag && !hasAgyHashtag(bodyText) && !hasAgyHashtag(urlPart);
  const tailParts: string[] = [];
  if (urlPart) tailParts.push(urlPart);
  if (needsAgySuffix) tailParts.push('#agy');
  const tail = tailParts.join('\n');

  if (!bodyText) {
    return tail.slice(0, maxLength);
  }

  if (!tail) {
    return bodyText.length <= maxLength
      ? bodyText
      : `${bodyText.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
  }

  const combined = `${bodyText}\n${tail}`;
  if (combined.length <= maxLength) {
    return combined;
  }

  // Reserve room for `\n` + tail + ellipsis so URL and #agy are never truncated away.
  const availableForBody = maxLength - tail.length - 2;
  if (availableForBody <= 0) {
    return tail.slice(0, maxLength);
  }

  const truncatedBody = `${bodyText.slice(0, availableForBody).trimEnd()}…`;
  return `${truncatedBody}\n${tail}`;
}
