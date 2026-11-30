import type { MemoItem, ScheduleDraftFromMemo } from './types.js';

export interface DetectedMemoDate {
  /** Local `YYYY-MM-DD`. */
  date: string;
  /** Local `HH:mm` (24h) or null if all-day / no time found. */
  time: string | null;
  /** Raw matched phrase from the memo text. */
  matchedText: string;
  /** Short Indonesian pill label (e.g. `Besok · 14:00` or `12/12/2026`). */
  label: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS_MAP: Record<string, number> = {
  jan: 1,
  januari: 1,
  january: 1,
  feb: 2,
  februari: 2,
  february: 2,
  mar: 3,
  maret: 3,
  march: 3,
  apr: 4,
  april: 4,
  mei: 5,
  may: 5,
  jun: 6,
  juni: 6,
  june: 6,
  jul: 7,
  juli: 7,
  july: 7,
  agu: 8,
  ags: 8,
  agustus: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  okt: 10,
  oktober: 10,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  des: 12,
  desember: 12,
  dec: 12,
  december: 12,
};

const WEEKDAY_MAP: Record<string, number> = {
  minggu: 0,
  ahad: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  "jum'at": 5,
  sabtu: 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function buildYmd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${pad2(month)}-${pad2(day)}`;
}

function parseYmd(raw: string): { year: number; month: number; day: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
  }
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) };
}

function shiftDate(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYmd(ymd);
  const d = new Date(Date.UTC(year, month - 1, day) + deltaDays * DAY_MS);
  return buildYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

function weekdayOf(ymd: string): number {
  const { year, month, day } = parseYmd(ymd);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= maxDay;
}

function formatDmy(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  return `${d}/${m}/${y}`;
}

function extractTime(text: string): { time: string; raw: string } | null {
  // 1. Explicit "jam/pukul HH[:.]MM [pagi|siang|sore|malam]" or "jam 8 malam"
  const prefixed =
    /\b(?:jam|pukul|pkl\.?)\s*(\d{1,2})(?:[:.](\d{2}))?(?:\s*(pagi|siang|sore|malam|wib))?\b/i.exec(
      text,
    );
  if (prefixed) {
    let hour = Number(prefixed[1]);
    const minute = prefixed[2] ? Number(prefixed[2]) : 0;
    const period = prefixed[3]?.toLowerCase();
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23) {
      if ((period === 'sore' || period === 'malam') && hour >= 1 && hour <= 11) {
        hour += 12;
      } else if (period === 'siang' && hour >= 1 && hour <= 4) {
        hour += 12;
      }
      if (hour >= 0 && hour <= 23) {
        return { time: `${pad2(hour)}:${pad2(minute)}`, raw: prefixed[0] };
      }
    }
  }

  // 2. Standalone 24h HH:MM or HH.MM (avoiding DD.MM.YYYY)
  const standalone = /(?<!\d[/.:-])\b([01]?\d|2[0-3])[:.]([0-5]\d)\b(?![/.:-]\d)/i.exec(text);
  if (standalone) {
    const hour = Number(standalone[1]);
    const minute = Number(standalone[2]);
    // Ignore obvious date-like "12.05" unless accompanied by ":" or >12 hour or >31
    if (standalone[0].includes(':') || hour > 12 || minute > 12) {
      return { time: `${pad2(hour)}:${pad2(minute)}`, raw: standalone[0] };
    }
  }

  return null;
}

/**
 * Pure local Indonesian/English date & time detector (Rp 0, zero AI API calls).
 * Returns null if no date phrase is found in the memo.
 */
export function detectMemoScheduleHint(
  content: string,
  referenceDate?: string,
): DetectedMemoDate | null {
  const ref =
    referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
      ? referenceDate
      : (() => {
          const now = new Date();
          return buildYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
        })();
  const refParts = parseYmd(ref);
  const timeMatch = extractTime(content);
  const time = timeMatch?.time ?? null;

  const makeResult = (date: string, matchedText: string, prefixLabel?: string): DetectedMemoDate => {
    const base = prefixLabel ?? formatDmy(date);
    return {
      date,
      time,
      matchedText: timeMatch ? `${matchedText} ${timeMatch.raw}`.trim() : matchedText,
      label: time ? `${base} · ${time}` : base,
    };
  };

  // 1. Explicit numeric DD/MM/YYYY or DD-MM-YYYY or DD/MM
  const numericFull = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/.exec(content);
  if (numericFull) {
    const day = Number(numericFull[1]);
    const month = Number(numericFull[2]);
    const rawYear = Number(numericFull[3]);
    const year = rawYear < 100 ? 2000 + rawYear : rawYear;
    if (isValidCalendarDate(year, month, day)) {
      return makeResult(buildYmd(year, month, day), numericFull[0]);
    }
  }

  // 2. Named month: "12 des", "12 desember 2026", "5 jan"
  const monthNames = Object.keys(MONTHS_MAP).join('|');
  const namedDateRegex = new RegExp(
    `\\b(\\d{1,2})\\s+(${monthNames})(?:\\s+(\\d{4}))?\\b`,
    'i',
  );
  const namedMatch = namedDateRegex.exec(content);
  if (namedMatch) {
    const day = Number(namedMatch[1]);
    const month = MONTHS_MAP[namedMatch[2].toLowerCase()];
    let year = namedMatch[3] ? Number(namedMatch[3]) : refParts.year;
    if (month && isValidCalendarDate(year, month, day)) {
      let candidate = buildYmd(year, month, day);
      // If year omitted and date already passed this year, roll to next year
      if (!namedMatch[3] && candidate < ref) {
        year += 1;
        if (isValidCalendarDate(year, month, day)) {
          candidate = buildYmd(year, month, day);
        }
      }
      return makeResult(candidate, namedMatch[0]);
    }
  }

  // 3. Relative Indonesian keywords: "hari ini", "besok", "lusa"
  const relative = /\b(hari ini|besok|lusa)\b/i.exec(content);
  if (relative) {
    const kw = relative[1].toLowerCase();
    if (kw === 'hari ini') return makeResult(ref, relative[0], 'Hari ini');
    if (kw === 'besok') return makeResult(shiftDate(ref, 1), relative[0], 'Besok');
    if (kw === 'lusa') return makeResult(shiftDate(ref, 2), relative[0], 'Lusa');
  }

  // 4. Indonesian weekday names: "senin", "jumat", "rabu depan", etc.
  const weekdayRegex = /\b(minggu|ahad|senin|selasa|rabu|kamis|jum'?at|sabtu)(\s+depan)?\b/i;
  const weekdayMatch = weekdayRegex.exec(content);
  if (weekdayMatch) {
    const targetWd = WEEKDAY_MAP[weekdayMatch[1].toLowerCase()];
    if (targetWd !== undefined) {
      const currentWd = weekdayOf(ref);
      let delta = (targetWd - currentWd + 7) % 7;
      if (delta === 0) delta = 7; // next occurrence of that weekday
      if (weekdayMatch[2] && delta < 7) delta += 7;
      const date = shiftDate(ref, delta);
      const niceDay = weekdayMatch[1].charAt(0).toUpperCase() + weekdayMatch[1].slice(1).toLowerCase();
      return makeResult(date, weekdayMatch[0], `${niceDay}, ${formatDmy(date).slice(0, 5)}`);
    }
  }

  return null;
}

/** Build a clean pre-filled calendar event draft from any MemoItem. */
export function buildScheduleDraftFromMemo(
  memo: MemoItem,
  referenceDate?: string,
  availableCalendarTagIds?: string[],
): ScheduleDraftFromMemo {
  const ref =
    referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
      ? referenceDate
      : (() => {
          const now = new Date();
          return buildYmd(now.getFullYear(), now.getMonth() + 1, now.getDate());
        })();
  const hint = detectMemoScheduleHint(memo.content, ref);

  // Strip leading checklist prefix & trailing hashtags for a crisp title
  const firstLine =
    memo.content
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*[-*]\s*\[[ xX]\]\s*/, '').trim())
      .find((line) => line.length > 0) ?? memo.content.trim();
  const cleanTitle = firstLine
    .replace(/#[\p{L}\p{N}_-]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

  const inlineTags = (memo.content.match(/#[\p{L}\p{N}_-]+/gu) ?? []).map((t) =>
    t.slice(1).toLowerCase(),
  );
  const allMemoTags = Array.from(
    new Set([...inlineTags, ...(memo.tags ?? []).map((t) => t.toLowerCase())]),
  );

  const allowedSet = availableCalendarTagIds ? new Set(availableCalendarTagIds) : null;
  const matchedTags = allMemoTags.filter((t) =>
    t !== 'agy' && (allowedSet ? allowedSet.has(t) : ['kuliah', 'event', 'personal', 'libur'].includes(t)),
  );

  return {
    memoId: memo.id,
    title: cleanTitle || 'Jadwal dari Memo',
    description: memo.content.trim(),
    startDate: hint?.date ?? ref,
    startTime: hint?.time ?? null,
    allDay: !hint?.time,
    tags: matchedTags.length > 0 ? matchedTags : undefined,
  };
}
