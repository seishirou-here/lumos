import {
  Bell,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe2,
  History,
  Layers,
  ListTree,
  MapPin,
  Plus,
  Repeat,
  Rows3,
  Settings2,
  SlidersHorizontal,
} from 'lucide-react';
import { useMemo, useState } from 'react';

import type { CalendarEventItem, CalendarOccurrence, CalendarTagItem } from '@shared/types';
import {
  addDays,
  expandAllEvents,
  formatRecurrenceSummary,
  getEffectiveReminderOffsets,
  getNextOccurrence,
  isEventRecurring,
  parseDateOnly,
} from '@shared/recurrence';

import { getSwatch, resolveEventSwatch } from '../../lib/calendarColors';
import { cn, haptic } from '../../lib/utils';
import {
  SHORT_MONTHS_ID,
  formatCountdownId,
  formatMonthYearId,
  formatOccurrenceTime,
  formatShortDateId,
} from './calendarDates';

export interface TimelineViewProps {
  todayStr: string;
  events: CalendarEventItem[];
  tags: CalendarTagItem[];
  tagMap: Map<string, CalendarTagItem>;
  hiddenTagIds: Set<string>;
  searchQuery: string;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  onSelectOccurrence: (occ: CalendarOccurrence) => void;
  onEditEvent: (event: CalendarEventItem) => void;
  onCreateEvent: (defaultTagId?: string) => void;
  onOpenTagManager?: () => void;
}

type HorizonKey = '1m' | '4m' | '1y';
type GlobalGrouping = 'chronological' | 'by-tag';
type RowDensity = 'comfortable' | 'compact';

const HORIZON_DAYS: Record<HorizonKey, number> = {
  '1m': 31,
  '4m': 120,
  '1y': 365,
};

const PAST_LOOKBACK_DAYS = 30;

interface MonthBucket {
  monthKey: string; // YYYY-MM
  label: string;
  items: CalendarOccurrence[];
}

function groupByMonth(occurrences: CalendarOccurrence[]): MonthBucket[] {
  const map = new Map<string, MonthBucket>();
  for (const occ of occurrences) {
    const parts = parseDateOnly(occ.occurrenceDate);
    const monthKey = `${parts.year}-${String(parts.month).padStart(2, '0')}`;
    let bucket = map.get(monthKey);
    if (!bucket) {
      bucket = {
        monthKey,
        label: formatMonthYearId(parts.year, parts.month),
        items: [],
      };
      map.set(monthKey, bucket);
    }
    bucket.items.push(occ);
  }
  return Array.from(map.values()).sort((a, b) => a.monthKey.localeCompare(b.monthKey));
}

export function TimelineView({
  todayStr,
  events,
  tags,
  tagMap,
  hiddenTagIds,
  searchQuery,
  hasActiveFilters = false,
  onResetFilters,
  onSelectOccurrence,
  onEditEvent,
  onCreateEvent,
  onOpenTagManager,
}: TimelineViewProps) {
  // 'global' or a specific tag ID
  const [scope, setScope] = useState<'global' | string>('global');
  const [horizon, setHorizon] = useState<HorizonKey>('4m');
  const [rollupRecurring, setRollupRecurring] = useState(true);
  const [showPast, setShowPast] = useState(false);
  const [globalGrouping, setGlobalGrouping] = useState<GlobalGrouping>('chronological');
  const [density, setDensity] = useState<RowDensity>('comfortable');
  const [tagsDrawerOpen, setTagsDrawerOpen] = useState(false);
  const [optionsDrawerOpen, setOptionsDrawerOpen] = useState(false);
  const [recurringTrayOpen, setRecurringTrayOpen] = useState(false);
  const [collapsedMonths, setCollapsedMonths] = useState<Set<string>>(() => new Set());
  const [collapsedTagLanes, setCollapsedTagLanes] = useState<Set<string>>(() => new Set());

  const rangeStart = useMemo(() => addDays(todayStr, -PAST_LOOKBACK_DAYS), [todayStr]);
  const rangeEnd = useMemo(() => addDays(todayStr, HORIZON_DAYS[horizon]), [todayStr, horizon]);

  // Filter base events by search, desktop hidden tags (in global), and active scope
  const scopedBaseEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      const evTags = ev.tags ?? [];
      if (scope === 'global') {
        if (hiddenTagIds.size > 0 && evTags.length > 0 && evTags.every((t) => hiddenTagIds.has(t))) {
          return false;
        }
      } else {
        if (!evTags.includes(scope)) return false;
      }

      if (q) {
        const haystack = [
          ev.title,
          ev.location ?? '',
          ev.description ?? '',
          ...evTags.map((t) => `#${tagMap.get(t)?.name ?? t}`),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [events, scope, hiddenTagIds, searchQuery, tagMap]);

  // Frequent recurring events (weekly / monthly) rolled up into the active tray when `rollupRecurring` is ON
  const frequentRecurringSeries = useMemo(() => {
    return scopedBaseEvents
      .filter(
        (ev) =>
          ev.recurrence?.freq === 'weekly' || ev.recurrence?.freq === 'monthly',
      )
      .map((ev) => ({
        event: ev,
        next: getNextOccurrence(ev, todayStr, HORIZON_DAYS[horizon]),
      }))
      .sort((a, b) => {
        if (!a.next && !b.next) return a.event.title.localeCompare(b.event.title, 'id');
        if (!a.next) return 1;
        if (!b.next) return -1;
        return a.next.occurrenceDate.localeCompare(b.next.occurrenceDate);
      });
  }, [scopedBaseEvents, todayStr, horizon]);

  // Events expanded onto the chronological rail
  const railSourceEvents = useMemo(() => {
    if (!rollupRecurring) return scopedBaseEvents;
    // Keep non-recurring + yearly milestones (holidays, birthdays) on the main rail
    return scopedBaseEvents.filter(
      (ev) => ev.recurrence?.freq !== 'weekly' && ev.recurrence?.freq !== 'monthly',
    );
  }, [scopedBaseEvents, rollupRecurring]);

  const allRailOccurrences = useMemo(
    () => expandAllEvents(railSourceEvents, rangeStart, rangeEnd),
    [railSourceEvents, rangeStart, rangeEnd],
  );

  const pastOccurrences = useMemo(
    () => allRailOccurrences.filter((o) => o.endDate < todayStr),
    [allRailOccurrences, todayStr],
  );

  const upcomingOccurrences = useMemo(
    () => allRailOccurrences.filter((o) => o.endDate >= todayStr),
    [allRailOccurrences, todayStr],
  );

  const upcomingMonthBuckets = useMemo(
    () => groupByMonth(upcomingOccurrences),
    [upcomingOccurrences],
  );

  // Per-tag counts for the top scope pill strip
  const tagEventCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of events) {
      for (const tid of ev.tags ?? []) {
        counts.set(tid, (counts.get(tid) ?? 0) + 1);
      }
    }
    return counts;
  }, [events]);

  // Grouped lanes for Global -> "Grup per Tag" view
  const tagLanes = useMemo(() => {
    if (scope !== 'global' || globalGrouping !== 'by-tag') return [];
    const lanes: Array<{
      tag: CalendarTagItem | null;
      key: string;
      label: string;
      items: CalendarOccurrence[];
    }> = [];

    for (const tag of tags) {
      if (hiddenTagIds.has(tag.id)) continue;
      const items = upcomingOccurrences.filter((o) => o.event.tags?.includes(tag.id));
      if (items.length > 0) {
        lanes.push({ tag, key: tag.id, label: `#${tag.name}`, items });
      }
    }

    const untagged = upcomingOccurrences.filter(
      (o) => !o.event.tags || o.event.tags.length === 0,
    );
    if (untagged.length > 0) {
      lanes.push({ tag: null, key: '__untagged', label: 'Tanpa Tag', items: untagged });
    }
    return lanes;
  }, [scope, globalGrouping, tags, hiddenTagIds, upcomingOccurrences]);

  const activeScopeTag = scope === 'global' ? null : tagMap.get(scope) ?? null;
  const activeScopeSwatch = activeScopeTag ? getSwatch(activeScopeTag.color) : null;

  const toggleMonth = (key: string) => {
    haptic(6);
    setCollapsedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleTagLane = (key: string) => {
    haptic(6);
    setCollapsedTagLanes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const renderTimelineNode = (occ: CalendarOccurrence, isPastNode = false) => {
    const swatch = resolveEventSwatch(occ.event, tagMap);
    const parts = parseDateOnly(occ.occurrenceDate);
    const isToday = occ.occurrenceDate <= todayStr && occ.endDate >= todayStr;
    const countdown = formatCountdownId(occ.occurrenceDate, todayStr);
    const hasReminder = getEffectiveReminderOffsets(occ.event).length > 0;
    const isCompact = density === 'compact';

    return (
      <div key={occ.occurrenceKey} className="relative flex items-start gap-3 pl-5">
        {/* Vertical rail node dot */}
        <span
          aria-hidden="true"
          className={cn(
            'absolute left-0 top-3.5 h-2.5 w-2.5 -translate-x-1/2 rounded-full ring-4 ring-lumos-surface',
            isToday ? 'bg-lumos-accent shadow-[0_0_10px_rgb(var(--lumos-accent))]' : swatch.dot,
            isPastNode && 'opacity-50',
          )}
        />

        {/* Compact Date Column (Desktop & Tablet) */}
        <div className="hidden w-20 shrink-0 pt-2 text-right sm:block">
          <p
            className={cn(
              'text-xs font-semibold tabular-nums',
              isToday ? 'text-lumos-accent' : isPastNode ? 'text-zinc-500' : 'text-zinc-200',
            )}
          >
            {parts.day} {SHORT_MONTHS_ID[parts.month - 1]}
          </p>
          <p className="text-[10px] text-zinc-500 tabular-nums">
            {occ.allDay ? 'Seharian' : occ.startTime}
          </p>
        </div>

        {/* Event Card / Compact Row */}
        <button
          type="button"
          onClick={() => {
            haptic(8);
            onSelectOccurrence(occ);
          }}
          className={cn(
            'group flex min-w-0 flex-1 items-stretch gap-2.5 rounded-xl border text-left transition-all hover:border-lumos-line-strong active:scale-[0.99]',
            isPastNode
              ? 'border-lumos-line/45 bg-lumos-elevated/30 opacity-75 hover:opacity-100'
              : isToday
                ? 'border-lumos-accent/40 bg-lumos-accent/[0.07] hover:bg-lumos-accent/[0.11]'
                : 'border-lumos-line/65 bg-lumos-elevated/55 hover:bg-lumos-elevated',
            isCompact ? 'px-3 py-2' : 'p-3',
          )}
        >
          <span className={cn('w-1 shrink-0 rounded-full', swatch.bar)} />

          <div className="min-w-0 flex-1">
            {isCompact ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="text-[11px] font-medium text-zinc-400 tabular-nums sm:hidden">
                    {formatShortDateId(occ.occurrenceDate)}
                  </span>
                  <span className="truncate text-xs font-semibold text-zinc-100">
                    {occ.event.title}
                  </span>
                  {occ.isRecurring && <Repeat className="h-3 w-3 shrink-0 text-zinc-500" />}
                  {hasReminder && <Bell className="h-3 w-3 shrink-0 text-lumos-accent" />}
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {scope === 'global' &&
                    (occ.event.tags ?? []).slice(0, 2).map((tagId) => {
                      const tag = tagMap.get(tagId);
                      const tagSw = tag ? getSwatch(tag.color) : swatch;
                      return (
                        <span
                          key={tagId}
                          className={cn(
                            'rounded border px-1.5 py-0.5 text-[10px] font-medium',
                            tagSw.pillBg,
                            tagSw.pillBorder,
                            tagSw.pillText,
                          )}
                        >
                          #{tag?.name ?? tagId}
                        </span>
                      );
                    })}
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums',
                      isToday
                        ? 'bg-lumos-accent text-lumos-accent-ink'
                        : isPastNode
                          ? 'bg-zinc-800/80 text-zinc-500'
                          : 'bg-zinc-800/90 text-zinc-300',
                    )}
                  >
                    {countdown}
                  </span>
                </div>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="font-medium text-zinc-300 sm:hidden">
                      {formatShortDateId(occ.occurrenceDate)} ·
                    </span>
                    <Clock className="hidden h-3 w-3 shrink-0 sm:inline" />
                    <span className="truncate tabular-nums">{formatOccurrenceTime(occ)}</span>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {occ.isRecurring && (
                      <Repeat className="h-3 w-3 text-zinc-400" aria-label="Berulang" />
                    )}
                    {hasReminder && (
                      <Bell className="h-3 w-3 text-lumos-accent" aria-label="Reminder aktif" />
                    )}
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums',
                        isToday
                          ? 'bg-lumos-accent text-lumos-accent-ink'
                          : isPastNode
                            ? 'bg-zinc-800/80 text-zinc-500'
                            : 'bg-zinc-800/90 text-zinc-300',
                      )}
                    >
                      {countdown}
                    </span>
                  </div>
                </div>

                <p className="mt-1 text-sm font-semibold text-zinc-100">{occ.event.title}</p>

                {occ.event.description && (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-400">
                    {occ.event.description}
                  </p>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {occ.event.location && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                      <MapPin className="h-3 w-3" />
                      {occ.event.location}
                    </span>
                  )}
                  {(occ.event.tags ?? []).map((tagId) => {
                    const tag = tagMap.get(tagId);
                    const tagSw = tag ? getSwatch(tag.color) : swatch;
                    return (
                      <span
                        key={tagId}
                        className={cn(
                          'rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                          tagSw.pillBg,
                          tagSw.pillBorder,
                          tagSw.pillText,
                        )}
                      >
                        #{tag?.name ?? tagId}
                      </span>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </button>
      </div>
    );
  };

  const horizonLabel =
    horizon === '1m' ? '1 Bln' : horizon === '4m' ? 'Semester' : '1 Tahun';
  const optionsSummaryParts = [
    horizonLabel,
    rollupRecurring ? 'Ringkas Rutin' : 'Semua Rutin',
    scope === 'global'
      ? globalGrouping === 'by-tag'
        ? 'Grup Tag'
        : 'Kronologis'
      : null,
    density === 'compact' ? 'Padat' : 'Detail',
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-3.5">
      {/* ── COLLAPSIBLE TIMELINE TAGS & OPTIONS BAR ───────────────────── */}
      <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 p-2.5 shadow-panel backdrop-blur-xl">
        {/* Compact Single-Row Collapsible Triggers */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Collapsible Scope / Tags Trigger */}
          <button
            type="button"
            aria-expanded={tagsDrawerOpen}
            onClick={() => {
              haptic(6);
              setTagsDrawerOpen((v) => !v);
            }}
            className={cn(
              'flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition-all active:scale-[0.98]',
              activeScopeTag && activeScopeSwatch
                ? activeScopeSwatch.chipActive
                : tagsDrawerOpen
                  ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent'
                  : 'border-lumos-line bg-lumos-elevated/60 text-zinc-200 hover:border-lumos-line-strong',
            )}
          >
            {activeScopeTag && activeScopeSwatch ? (
              <>
                <span className={cn('h-2 w-2 rounded-full', activeScopeSwatch.dot)} />
                <span>#{activeScopeTag.name}</span>
              </>
            ) : (
              <>
                <Globe2 className="h-3.5 w-3.5 text-lumos-accent" />
                <span>Global</span>
                <span className="rounded-full bg-black/25 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-400">
                  {tags.length} tag
                </span>
              </>
            )}
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 opacity-75 transition-transform duration-150',
                tagsDrawerOpen && 'rotate-180',
              )}
            />
          </button>

          {/* Collapsible Timeline Options Trigger (Rentang, Ringkas Rutin, Kronologis, Detail) */}
          <button
            type="button"
            aria-expanded={optionsDrawerOpen}
            onClick={() => {
              haptic(6);
              setOptionsDrawerOpen((v) => !v);
            }}
            className={cn(
              'flex min-h-10 min-w-0 items-center gap-2 rounded-xl border px-3 text-xs font-medium transition-all active:scale-[0.98]',
              optionsDrawerOpen
                ? 'border-lumos-accent/45 bg-lumos-accent/15 text-lumos-accent'
                : 'border-lumos-line bg-lumos-elevated/60 text-zinc-300 hover:border-lumos-line-strong hover:text-zinc-100',
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-lumos-accent" />
            <span className="truncate text-[11.5px] sm:hidden">
              {horizonLabel} · Opsi
            </span>
            <span className="hidden truncate text-[11.5px] sm:inline">
              {optionsSummaryParts.join(' · ')}
            </span>
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 shrink-0 opacity-75 transition-transform duration-150',
                optionsDrawerOpen && 'rotate-180',
              )}
            />
          </button>
        </div>

        {/* Collapsible Drawer 1: Tag Scope Selector */}
        {tagsDrawerOpen && (
          <div className="mt-2.5 border-t border-lumos-line/55 pt-2.5 animate-fade-in">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  setScope('global');
                  setTagsDrawerOpen(false);
                }}
                className={cn(
                  'flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-all active:scale-95',
                  scope === 'global'
                    ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent shadow-sm'
                    : 'border-lumos-line bg-lumos-elevated/60 text-zinc-300 hover:text-zinc-100',
                )}
              >
                <Globe2 className="h-3.5 w-3.5" />
                <span>Global</span>
                <span className="rounded-full bg-black/25 px-1.5 text-[10px] tabular-nums">
                  {events.length}
                </span>
              </button>

              {tags.map((tag) => {
                const sw = getSwatch(tag.color);
                const active = scope === tag.id;
                const count = tagEventCounts.get(tag.id) ?? 0;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      setScope(active ? 'global' : tag.id);
                      setTagsDrawerOpen(false);
                    }}
                    className={cn(
                      'flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all active:scale-95',
                      active
                        ? sw.chipActive
                        : 'border-lumos-line bg-lumos-elevated/50 text-zinc-300 hover:text-zinc-100',
                    )}
                  >
                    <span className={cn('h-2 w-2 rounded-full', sw.dot)} />
                    <span>#{tag.name}</span>
                    <span className="rounded-full bg-black/20 px-1.5 text-[10px] tabular-nums opacity-80">
                      {count}
                    </span>
                  </button>
                );
              })}

              {onOpenTagManager && (
                <button
                  type="button"
                  onClick={() => {
                    haptic(8);
                    setTagsDrawerOpen(false);
                    onOpenTagManager();
                  }}
                  className="flex min-h-9 items-center gap-1 rounded-full border border-dashed border-lumos-line-strong px-3 text-xs font-medium text-zinc-400 hover:border-lumos-accent/40 hover:text-zinc-200 active:scale-95"
                >
                  <Settings2 className="h-3.5 w-3.5 text-lumos-accent" />
                  <span>Kelola Tag</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Collapsible Drawer 2: Timeline Display Options */}
        {optionsDrawerOpen && (
          <div className="mt-2.5 space-y-2.5 border-t border-lumos-line/55 pt-2.5 animate-fade-in">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-400">Rentang Waktu</span>
              <div className="flex items-center gap-1 rounded-xl border border-lumos-line bg-lumos-elevated/60 p-0.5 text-[11px]">
                {(
                  [
                    { id: '1m', label: '1 Bln' },
                    { id: '4m', label: 'Semester' },
                    { id: '1y', label: '1 Tahun' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      setHorizon(opt.id);
                    }}
                    className={cn(
                      'min-h-8 rounded-lg px-3 font-medium transition-colors',
                      horizon === opt.id
                        ? 'bg-lumos-accent/20 text-lumos-accent'
                        : 'text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-400">Tampilan</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setRollupRecurring((v) => !v);
                  }}
                  title="Ringkas jadwal mingguan & bulanan ke panel khusus agar timeline tidak penuh"
                  className={cn(
                    'flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-medium transition-colors active:scale-95',
                    rollupRecurring
                      ? 'border-lumos-accent/40 bg-lumos-accent/15 text-lumos-accent'
                      : 'border-lumos-line bg-lumos-elevated/60 text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  <Repeat className="h-3.5 w-3.5" />
                  <span>Ringkas Rutin</span>
                </button>

                {scope === 'global' && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic(6);
                      setGlobalGrouping((g) =>
                        g === 'chronological' ? 'by-tag' : 'chronological',
                      );
                    }}
                    title="Ganti tampilan Global: kronologis atau dikelompokkan per tag"
                    className={cn(
                      'flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-medium transition-colors active:scale-95',
                      globalGrouping === 'by-tag'
                        ? 'border-lumos-accent/40 bg-lumos-accent/15 text-lumos-accent'
                        : 'border-lumos-line bg-lumos-elevated/60 text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {globalGrouping === 'by-tag' ? (
                      <Layers className="h-3.5 w-3.5" />
                    ) : (
                      <ListTree className="h-3.5 w-3.5" />
                    )}
                    <span>{globalGrouping === 'by-tag' ? 'Grup Tag' : 'Kronologis'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setDensity((d) => (d === 'comfortable' ? 'compact' : 'comfortable'));
                  }}
                  title="Ubah kepadatan baris timeline"
                  className={cn(
                    'flex min-h-9 items-center gap-1.5 rounded-xl border px-2.5 text-[11px] font-medium transition-colors active:scale-95',
                    density === 'compact'
                      ? 'border-lumos-accent/40 bg-lumos-accent/15 text-lumos-accent'
                      : 'border-lumos-line bg-lumos-elevated/60 text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  <Rows3 className="h-3.5 w-3.5" />
                  <span>{density === 'compact' ? 'Padat' : 'Detail'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── PER-TAG FOCUS SUMMARY BANNER ──────────────────────────────── */}
      {activeScopeTag && activeScopeSwatch && (
        <div
          className={cn(
            'flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 backdrop-blur-xl',
            activeScopeSwatch.pillBg,
            activeScopeSwatch.pillBorder,
          )}
        >
          <div className="flex items-center gap-3">
            <span className={cn('h-9 w-1.5 rounded-full', activeScopeSwatch.bar)} />
            <div>
              <h3 className={cn('text-sm font-semibold', activeScopeSwatch.pillText)}>
                Timeline #{activeScopeTag.name}
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-300/80">
                {upcomingOccurrences.length} agenda mendatang ·{' '}
                {frequentRecurringSeries.length} jadwal rutin · {pastOccurrences.length} lewat
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              haptic(8);
              onCreateEvent(activeScopeTag.id);
            }}
            className="flex min-h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-black/25 px-3 text-xs font-semibold text-zinc-100 transition-colors hover:bg-black/40 active:scale-95"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah di #{activeScopeTag.name}</span>
          </button>
        </div>
      )}

      {/* ── COLLAPSIBLE RECURRING SERIES TRAY (Anti-Spam Rollup!) ─────── */}
      {rollupRecurring && frequentRecurringSeries.length > 0 && (
        <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-3.5 shadow-panel backdrop-blur-xl">
            <button
              type="button"
              aria-expanded={recurringTrayOpen}
              onClick={() => {
                haptic(6);
                setRecurringTrayOpen((v) => !v);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
            >
            <span className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Repeat className="h-3.5 w-3.5 text-lumos-accent" />
              <span>Jadwal Rutin Aktif (Mingguan / Bulanan)</span>
              <span className="rounded-full bg-lumos-accent/15 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-lumos-accent">
                {frequentRecurringSeries.length}
              </span>
            </span>
            {recurringTrayOpen ? (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronRight className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {recurringTrayOpen && (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {frequentRecurringSeries.map(({ event, next }) => {
                const swatch = resolveEventSwatch(event, tagMap);
                const hasReminder = getEffectiveReminderOffsets(event).length > 0;
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      if (next) onSelectOccurrence(next);
                      else onEditEvent(event);
                    }}
                    className="flex items-stretch gap-2.5 rounded-xl border border-lumos-line/65 bg-lumos-elevated/55 p-2.5 text-left transition-colors hover:border-lumos-line-strong hover:bg-lumos-elevated active:scale-[0.99]"
                  >
                    <span className={cn('w-1 shrink-0 rounded-full', swatch.bar)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-zinc-100">
                          {event.title}
                        </span>
                        {hasReminder && <Bell className="h-3 w-3 shrink-0 text-lumos-accent" />}
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                        {formatRecurrenceSummary(event.recurrence, event.start)}
                        {next && !next.allDay && next.startTime ? ` · ${next.startTime}` : ''}
                      </p>
                      <p className="mt-1 text-[10.5px] font-medium text-lumos-accent">
                        {next
                          ? `Berikutnya: ${formatShortDateId(next.occurrenceDate)} (${formatCountdownId(next.occurrenceDate, todayStr)})`
                          : 'Rangkaian selesai dalam rentang ini'}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── COLLAPSIBLE PAST EVENTS TOGGLE ────────────────────────────── */}
      {pastOccurrences.length > 0 && (
        <div className="rounded-2xl border border-lumos-line/60 bg-lumos-surface/65 p-3 backdrop-blur-xl">
          <button
            type="button"
            aria-expanded={showPast}
            onClick={() => {
              haptic(6);
              setShowPast((v) => !v);
            }}
            className="flex min-h-9 w-full items-center justify-between gap-2 rounded-xl px-1 text-left text-xs font-medium text-zinc-400 hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
          >
            <span className="flex items-center gap-2">
              <History className="h-3.5 w-3.5" />
              <span>
                {showPast ? 'Sembunyikan' : 'Tampilkan'} {pastOccurrences.length} agenda lewat (30 hari terakhir)
              </span>
            </span>
            {showPast ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          {showPast && (
            <div className="mt-3 ml-2 space-y-2 border-l border-lumos-line/60">
              {pastOccurrences.map((occ) => renderTimelineNode(occ, true))}
            </div>
          )}
        </div>
      )}

      {/* ── GLOWING "HARI INI" ANCHOR DIVIDER ─────────────────────────── */}
      <div className="flex items-center gap-3 px-1">
        <span className="h-2.5 w-2.5 rounded-full bg-lumos-accent shadow-[0_0_10px_rgb(var(--lumos-accent))]" />
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lumos-accent">
          Hari Ini · {formatShortDateId(todayStr)}
        </span>
        <span className="h-px flex-1 bg-gradient-to-r from-lumos-accent/45 to-transparent" />
      </div>

      {/* ── MAIN TIMELINE BODY ────────────────────────────────────────── */}
      {upcomingOccurrences.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-lumos-line/85 bg-lumos-surface/50 px-6 py-12 text-center">
          <p className="text-sm font-semibold text-zinc-200">
            {hasActiveFilters
              ? 'Tidak ada jadwal yang cocok'
              : rollupRecurring && frequentRecurringSeries.length > 0
                ? 'Semua agenda mendatang berupa jadwal rutin di atas'
                : 'Belum ada milestone di timeline ini'}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {hasActiveFilters
              ? 'Coba ubah kata kunci pencarian atau reset filter tag di atas.'
              : rollupRecurring && frequentRecurringSeries.length > 0
                ? 'Matikan "Ringkas Rutin" jika ingin melihat seluruh tanggal berulang di rel timeline.'
                : 'Tambahkan jadwal, deadline, atau libur tahunan agar muncul rapi di sini.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {hasActiveFilters && onResetFilters && (
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  onResetFilters();
                }}
                className="min-h-10 rounded-xl border border-lumos-line bg-lumos-elevated px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-lumos-accent/40 hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
              >
                Reset Filter
              </button>
            )}
            {rollupRecurring && frequentRecurringSeries.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  setRollupRecurring(false);
                }}
                className="min-h-10 rounded-xl border border-lumos-line bg-lumos-elevated px-3.5 text-xs font-medium text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
              >
                Tampilkan semua tanggal rutin
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                haptic(8);
                onCreateEvent(scope === 'global' ? undefined : scope);
              }}
              className="flex min-h-10 items-center gap-1.5 rounded-xl bg-lumos-accent px-4 text-xs font-semibold text-lumos-accent-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/60 active:scale-95"
            >
              <Plus className="h-4 w-4" />
              Tambah Jadwal
            </button>
          </div>
        </div>
      ) : scope === 'global' && globalGrouping === 'by-tag' ? (
        /* Global Grouped-by-Tag Lanes (Anti-Chaos for Dense Semesters) */
        <div className="space-y-3">
          {tagLanes.map((lane) => {
            const sw = lane.tag ? getSwatch(lane.tag.color) : getSwatch('slate');
            const isCollapsed = collapsedTagLanes.has(lane.key);
            const recurringCount = lane.items.filter((i) => isEventRecurring(i.event)).length;

            return (
              <div
                key={lane.key}
                className="overflow-hidden rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 shadow-panel backdrop-blur-xl"
              >
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleTagLane(lane.key)}
                  className="flex w-full items-center justify-between gap-2 border-b border-lumos-line/50 bg-lumos-elevated/45 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lumos-accent/50"
                >
                  <div className="flex items-center gap-2.5">
                    <span className={cn('h-3 w-3 rounded-full', sw.dot)} />
                    <span className="text-xs font-semibold text-zinc-100">{lane.label}</span>
                    <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-300">
                      {lane.items.length} agenda
                    </span>
                    {recurringCount > 0 && (
                      <span className="hidden text-[10.5px] text-zinc-500 sm:inline">
                        · {recurringCount} berulang
                      </span>
                    )}
                  </div>
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>

                {!isCollapsed && (
                  <div className="p-3.5">
                    <div className="ml-2 space-y-2.5 border-l border-lumos-line/70">
                      {lane.items.map((occ) => renderTimelineNode(occ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* Chronological Month Accordions (Works for both Global & Per-Tag Focus!) */
        <div className="space-y-3">
          {upcomingMonthBuckets.map((bucket) => {
            const isCollapsed = collapsedMonths.has(bucket.monthKey);
            return (
              <div
                key={bucket.monthKey}
                className="overflow-hidden rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 shadow-panel backdrop-blur-xl"
              >
                <button
                  type="button"
                  aria-expanded={!isCollapsed}
                  onClick={() => toggleMonth(bucket.monthKey)}
                  className="flex w-full items-center justify-between gap-2 border-b border-lumos-line/50 bg-lumos-elevated/45 px-4 py-2.5 text-left transition-colors hover:bg-lumos-elevated/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lumos-accent/50"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold uppercase tracking-[0.1em] text-zinc-200">
                      {bucket.label}
                    </span>
                    <span className="rounded-full bg-zinc-800/90 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-400">
                      {bucket.items.length}
                    </span>
                  </div>
                  {isCollapsed ? (
                    <ChevronRight className="h-4 w-4 text-zinc-400" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-zinc-400" />
                  )}
                </button>

                {!isCollapsed && (
                  <div className="p-3.5">
                    <div className="ml-2 space-y-2.5 border-l border-lumos-line/70">
                      {bucket.items.map((occ) => renderTimelineNode(occ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
