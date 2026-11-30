import type { CalendarColorKey, CalendarEventItem, CalendarTagItem } from '@shared/types';

export interface CalendarSwatchStyle {
  key: CalendarColorKey;
  label: string;
  hex: string;
  dot: string;
  bar: string;
  pillBg: string;
  pillBorder: string;
  pillText: string;
  chipActive: string;
  checkbox: string;
}

/**
 * 8 curated OLED-safe botanical & jewel swatches harmonious with both
 * Kuro Sakura (rose accent) and Kuro Midori (emerald accent).
 */
export const CALENDAR_SWATCHES: Record<CalendarColorKey, CalendarSwatchStyle> = {
  teal: {
    key: 'teal',
    label: 'Jade',
    hex: '#2dd4bf',
    dot: 'bg-teal-400',
    bar: 'bg-teal-400',
    pillBg: 'bg-teal-500/15',
    pillBorder: 'border-teal-500/30',
    pillText: 'text-teal-200',
    chipActive: 'border-teal-400/50 bg-teal-500/20 text-teal-200',
    checkbox: 'border-teal-400/70 bg-teal-400 text-zinc-950',
  },
  amber: {
    key: 'amber',
    label: 'Lumos Gold',
    hex: '#fbbf24',
    dot: 'bg-amber-400',
    bar: 'bg-amber-400',
    pillBg: 'bg-amber-500/15',
    pillBorder: 'border-amber-500/30',
    pillText: 'text-amber-200',
    chipActive: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
    checkbox: 'border-amber-400/70 bg-amber-400 text-zinc-950',
  },
  violet: {
    key: 'violet',
    label: 'Wisteria',
    hex: '#a78bfa',
    dot: 'bg-violet-400',
    bar: 'bg-violet-400',
    pillBg: 'bg-violet-500/15',
    pillBorder: 'border-violet-500/30',
    pillText: 'text-violet-200',
    chipActive: 'border-violet-400/50 bg-violet-500/20 text-violet-200',
    checkbox: 'border-violet-400/70 bg-violet-400 text-zinc-950',
  },
  rose: {
    key: 'rose',
    label: 'Sakura Rose',
    hex: '#fb7185',
    dot: 'bg-rose-400',
    bar: 'bg-rose-400',
    pillBg: 'bg-rose-500/15',
    pillBorder: 'border-rose-500/30',
    pillText: 'text-rose-200',
    chipActive: 'border-rose-400/50 bg-rose-500/20 text-rose-200',
    checkbox: 'border-rose-400/70 bg-rose-400 text-zinc-950',
  },
  sky: {
    key: 'sky',
    label: 'Sora Sky',
    hex: '#38bdf8',
    dot: 'bg-sky-400',
    bar: 'bg-sky-400',
    pillBg: 'bg-sky-500/15',
    pillBorder: 'border-sky-500/30',
    pillText: 'text-sky-200',
    chipActive: 'border-sky-400/50 bg-sky-500/20 text-sky-200',
    checkbox: 'border-sky-400/70 bg-sky-400 text-zinc-950',
  },
  emerald: {
    key: 'emerald',
    label: 'Midori Leaf',
    hex: '#34d399',
    dot: 'bg-emerald-400',
    bar: 'bg-emerald-400',
    pillBg: 'bg-emerald-500/15',
    pillBorder: 'border-emerald-500/30',
    pillText: 'text-emerald-200',
    chipActive: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
    checkbox: 'border-emerald-400/70 bg-emerald-400 text-zinc-950',
  },
  coral: {
    key: 'coral',
    label: 'Sunset Coral',
    hex: '#fb923c',
    dot: 'bg-orange-400',
    bar: 'bg-orange-400',
    pillBg: 'bg-orange-500/15',
    pillBorder: 'border-orange-500/30',
    pillText: 'text-orange-200',
    chipActive: 'border-orange-400/50 bg-orange-500/20 text-orange-200',
    checkbox: 'border-orange-400/70 bg-orange-400 text-zinc-950',
  },
  slate: {
    key: 'slate',
    label: 'Stone Mist',
    hex: '#94a3b8',
    dot: 'bg-slate-400',
    bar: 'bg-slate-400',
    pillBg: 'bg-slate-500/15',
    pillBorder: 'border-slate-500/30',
    pillText: 'text-slate-200',
    chipActive: 'border-slate-400/50 bg-slate-500/20 text-slate-200',
    checkbox: 'border-slate-400/70 bg-slate-400 text-zinc-950',
  },
};

export const CALENDAR_SWATCH_LIST: CalendarSwatchStyle[] = Object.values(CALENDAR_SWATCHES);

/** Default 3 tags seeded automatically if `calendarTags` is empty. */
export const DEFAULT_CALENDAR_TAGS: CalendarTagItem[] = [
  { id: 'kuliah', name: 'kuliah', color: 'teal', isPrivate: false, sortOrder: 0, createdAt: 1 },
  { id: 'event', name: 'event', color: 'amber', isPrivate: false, sortOrder: 1, createdAt: 2 },
  { id: 'personal', name: 'personal', color: 'violet', isPrivate: true, sortOrder: 2, createdAt: 3 },
];

export function isCalendarColorKey(value: unknown): value is CalendarColorKey {
  return typeof value === 'string' && value in CALENDAR_SWATCHES;
}

export function getSwatch(color?: string | null): CalendarSwatchStyle {
  if (isCalendarColorKey(color)) {
    return CALENDAR_SWATCHES[color];
  }
  return CALENDAR_SWATCHES.slate;
}

/** Resolve swatch for an event: explicit event.color -> first matching tag's color -> fallback. */
export function resolveEventSwatch(
  event: CalendarEventItem,
  tagMap: Map<string, CalendarTagItem>,
): CalendarSwatchStyle {
  if (isCalendarColorKey(event.color)) {
    return CALENDAR_SWATCHES[event.color];
  }
  const firstTagId = event.tags?.[0];
  if (firstTagId) {
    const tag = tagMap.get(firstTagId);
    if (tag) return getSwatch(tag.color);
    // Built-in fallback if tag hasn't hydrated yet
    if (firstTagId === 'kuliah') return CALENDAR_SWATCHES.teal;
    if (firstTagId === 'event') return CALENDAR_SWATCHES.amber;
    if (firstTagId === 'personal') return CALENDAR_SWATCHES.violet;
    if (firstTagId === 'libur') return CALENDAR_SWATCHES.rose;
  }
  return CALENDAR_SWATCHES.slate;
}

/** Normalize a manual tag input into a clean lowercase slug. */
export function normalizeTagSlug(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .slice(0, 32);
}
