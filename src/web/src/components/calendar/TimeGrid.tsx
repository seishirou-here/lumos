import { Bell, Repeat } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type { CalendarOccurrence, CalendarTagItem } from '@shared/types';
import {
  formatLocalTime,
  getEffectiveReminderOffsets,
  parseDateOnly,
  timeToMinutes,
} from '@shared/recurrence';

import { resolveEventSwatch } from '../../lib/calendarColors';
import { cn, haptic } from '../../lib/utils';
import {
  WEEKDAY_SHORT_ID,
  formatOccurrenceTime,
  groupOccurrencesByDate,
} from './calendarDates';

interface TimeGridProps {
  dates: string[]; // 7 dates for week view, 1 date for day view
  todayStr: string;
  occurrences: CalendarOccurrence[];
  tagMap: Map<string, CalendarTagItem>;
  onSelectOccurrence: (occ: CalendarOccurrence) => void;
  onCreateAtSlot: (dateStr: string, startTime: string) => void;
}

const HOUR_HEIGHT = 56; // px per hour
const HOURS = Array.from({ length: 24 }, (_, i) => i);

interface PositionedBlock {
  occ: CalendarOccurrence;
  top: number;
  height: number;
  colIndex: number;
  colCount: number;
}

/** Simple greedy column layout so overlapping timed events sit cleanly side-by-side. */
function layoutTimedEvents(timed: CalendarOccurrence[]): PositionedBlock[] {
  const items = timed
    .map((occ) => {
      const startMin = timeToMinutes(occ.startTime ?? '09:00');
      const rawEnd = occ.endTime ? timeToMinutes(occ.endTime) : startMin + 60;
      const endMin = Math.max(startMin + 30, rawEnd > startMin ? rawEnd : startMin + 60);
      return { occ, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const clusters: Array<typeof items> = [];
  let currentCluster: typeof items = [];
  let clusterMaxEnd = -1;

  for (const item of items) {
    if (currentCluster.length === 0 || item.startMin < clusterMaxEnd) {
      currentCluster.push(item);
      clusterMaxEnd = Math.max(clusterMaxEnd, item.endMin);
    } else {
      clusters.push(currentCluster);
      currentCluster = [item];
      clusterMaxEnd = item.endMin;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned: PositionedBlock[] = [];
  for (const cluster of clusters) {
    const colEnds: number[] = [];
    const assigned: Array<{ item: (typeof items)[number]; col: number }> = [];

    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      assigned.push({ item, col });
    }

    const colCount = Math.max(1, colEnds.length);
    for (const { item, col } of assigned) {
      positioned.push({
        occ: item.occ,
        top: (item.startMin / 60) * HOUR_HEIGHT,
        height: Math.max(26, ((item.endMin - item.startMin) / 60) * HOUR_HEIGHT),
        colIndex: col,
        colCount,
      });
    }
  }
  return positioned;
}

export function TimeGrid({
  dates,
  todayStr,
  occurrences,
  tagMap,
  onSelectOccurrence,
  onCreateAtSlot,
}: TimeGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [nowMinutes, setNowMinutes] = useState(() => timeToMinutes(formatLocalTime()));

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (dates.includes(todayStr)) {
      const targetHour = Math.max(0, nowMinutes / 60 - 1);
      el.scrollTop = Math.max(0, targetHour * HOUR_HEIGHT - 12);
    } else {
      el.scrollTop = 7 * HOUR_HEIGHT - 16;
    }
    // Re-scroll only when view date count / today presence changes, not every minute tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dates.length, dates.includes(todayStr)]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMinutes(timeToMinutes(formatLocalTime()));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const byDate = useMemo(
    () => groupOccurrencesByDate(occurrences, dates[0], dates[dates.length - 1]),
    [occurrences, dates],
  );

  const hasAnyAllDay = useMemo(
    () => dates.some((d) => (byDate.get(d) ?? []).some((o) => o.allDay)),
    [dates, byDate],
  );

  const isWeek = dates.length > 1;
  const showsToday = dates.includes(todayStr);
  const nowTimeLabel = `${String(Math.floor(nowMinutes / 60)).padStart(2, '0')}:${String(nowMinutes % 60).padStart(2, '0')}`;

  return (
    <div className="isolate overflow-hidden rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 shadow-panel backdrop-blur-xl">
      {/* Scrollable container wraps sticky day header + all-day tray + 24h grid so scrollbars never misalign columns */}
      <div
        ref={scrollRef}
        className="relative max-h-[calc(100dvh-16rem)] overflow-y-auto overflow-x-hidden [scrollbar-gutter:stable]"
      >
        <div className="sticky top-0 z-30 bg-lumos-surface/95 backdrop-blur-md">
          {/* Day Header Row */}
          <div
            className="grid border-b border-lumos-line/60 bg-lumos-elevated/60"
            style={{ gridTemplateColumns: `56px repeat(${dates.length}, minmax(0, 1fr))` }}
          >
            <div className="flex items-center justify-center border-r border-lumos-line/45 text-[10px] font-medium text-zinc-400">
              WIB
            </div>
            {dates.map((dateStr) => {
              const parts = parseDateOnly(dateStr);
              const isToday = dateStr === todayStr;
              const weekdayLabel =
                WEEKDAY_SHORT_ID[new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay()];

              return (
                <div
                  key={dateStr}
                  className={cn(
                    'flex flex-col items-center justify-center border-r border-lumos-line/40 py-2.5 last:border-r-0',
                    isToday && 'bg-lumos-accent/[0.06]',
                  )}
                >
                  <span
                    className={cn(
                      'text-[10px] font-semibold uppercase tracking-wider',
                      isToday ? 'text-lumos-accent' : 'text-zinc-400',
                    )}
                  >
                    {weekdayLabel}
                  </span>
                  <span
                    className={cn(
                      'mt-1 grid h-7 w-7 place-items-center rounded-full text-xs font-semibold tabular-nums',
                      isToday
                        ? 'bg-lumos-accent text-lumos-accent-ink shadow-sm'
                        : 'text-zinc-200',
                    )}
                  >
                    {parts.day}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Sticky All-Day Tray */}
          {hasAnyAllDay && (
            <div
              className="grid border-b border-lumos-line/60 bg-lumos-surface/95"
              style={{ gridTemplateColumns: `56px repeat(${dates.length}, minmax(0, 1fr))` }}
            >
              <div className="flex items-center justify-center border-r border-lumos-line/45 px-1 py-2 text-[9.5px] font-medium uppercase tracking-wider text-zinc-400">
                Sehari
              </div>
              {dates.map((dateStr) => {
                const allDayItems = (byDate.get(dateStr) ?? []).filter((o) => o.allDay);
                return (
                  <div
                    key={dateStr}
                    className="flex flex-col gap-1 border-r border-lumos-line/40 p-1.5 last:border-r-0"
                  >
                    {allDayItems.map((occ) => {
                      const swatch = resolveEventSwatch(occ.event, tagMap);
                      return (
                        <button
                          key={occ.occurrenceKey}
                          type="button"
                          onClick={() => {
                            haptic(6);
                            onSelectOccurrence(occ);
                          }}
                          className={cn(
                            'flex items-center gap-1 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] font-medium transition-transform hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-[0.98]',
                            swatch.pillBg,
                            swatch.pillBorder,
                            swatch.pillText,
                          )}
                        >
                          <span className={cn('h-2.5 w-0.5 shrink-0 rounded-full', swatch.bar)} />
                          <span className="truncate">{occ.event.title}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 24-Hour Time Grid */}
        <div
          className="relative grid"
          style={{
            gridTemplateColumns: `56px repeat(${dates.length}, minmax(0, 1fr))`,
            height: `${24 * HOUR_HEIGHT}px`,
          }}
        >
          {/* Left Hour Ruler */}
          <div className="relative border-r border-lumos-line/45">
            {HOURS.map((hour) => (
              <div
                key={hour}
                style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                className="absolute inset-x-0 pr-2 text-right"
              >
                {hour > 0 && (
                  <span className="-translate-y-2 inline-block text-[10px] font-medium tabular-nums text-zinc-400">
                    {String(hour).padStart(2, '0')}:00
                  </span>
                )}
              </div>
            ))}
            {showsToday && (
              <div
                aria-hidden="true"
                style={{ top: `${(nowMinutes / 60) * HOUR_HEIGHT}px` }}
                className="pointer-events-none absolute right-1 z-20 -translate-y-1/2 rounded-md bg-lumos-accent px-1.5 py-0.5 text-[9.5px] font-bold leading-none tabular-nums text-lumos-accent-ink shadow-sm"
              >
                {nowTimeLabel}
              </div>
            )}
          </div>

          {/* Day Columns */}
          {dates.map((dateStr) => {
            const isToday = dateStr === todayStr;
            const timedEvents = (byDate.get(dateStr) ?? []).filter((o) => !o.allDay);
            const blocks = layoutTimedEvents(timedEvents);

            return (
              <div
                key={dateStr}
                className={cn(
                  'relative border-r border-lumos-line/40 last:border-r-0',
                  isToday && 'bg-lumos-accent/[0.025]',
                )}
              >
                {/* Clickable Hour Slots + subtle half-hour hairlines */}
                {HOURS.map((hour) => (
                  <button
                    key={hour}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      onCreateAtSlot(dateStr, `${String(hour).padStart(2, '0')}:00`);
                    }}
                    aria-label={`Tambah jadwal ${dateStr} jam ${String(hour).padStart(2, '0')}:00`}
                    style={{ top: `${hour * HOUR_HEIGHT}px`, height: `${HOUR_HEIGHT}px` }}
                    className="absolute inset-x-0 border-b border-lumos-line/35 text-left transition-colors hover:bg-lumos-elevated/45 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-lumos-accent/55"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-lumos-line/20"
                    />
                  </button>
                ))}

                {/* Current Time Glowing Indicator */}
                {isToday && (
                  <div
                    aria-hidden="true"
                    style={{ top: `${(nowMinutes / 60) * HOUR_HEIGHT}px` }}
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                  >
                    <span className="-ml-1.5 h-2.5 w-2.5 rounded-full bg-lumos-accent shadow-[0_0_10px_rgb(var(--lumos-accent))]" />
                    <span className="h-[1.5px] flex-1 bg-lumos-accent shadow-[0_0_8px_rgb(var(--lumos-accent))]" />
                  </div>
                )}

                {/* Timed Event Blocks */}
                {blocks.map(({ occ, top, height, colIndex, colCount }) => {
                  const swatch = resolveEventSwatch(occ.event, tagMap);
                  const widthPct = 100 / colCount;
                  const leftPct = colIndex * widthPct;
                  const hasReminder = getEffectiveReminderOffsets(occ.event).length > 0;

                  return (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      title={`${occ.event.title} (${formatOccurrenceTime(occ)})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        haptic(8);
                        onSelectOccurrence(occ);
                      }}
                      style={{
                        top: `${top + 1}px`,
                        height: `${height - 2}px`,
                        left: `calc(${leftPct}% + 2px)`,
                        width: `calc(${widthPct}% - 4px)`,
                      }}
                      className={cn(
                        'absolute z-10 flex overflow-hidden rounded-lg border text-left shadow-sm backdrop-blur-sm transition-transform hover:z-20 hover:brightness-110 active:scale-[0.98]',
                        swatch.pillBg,
                        swatch.pillBorder,
                        swatch.pillText,
                      )}
                    >
                      <span className={cn('w-1 shrink-0', swatch.bar)} />
                      <div className="min-w-0 flex-1 px-1.5 py-1">
                        <p
                          className={cn(
                            'text-[11px] font-semibold leading-tight',
                            height >= 56 ? 'line-clamp-2' : 'truncate',
                          )}
                        >
                          {occ.event.title}
                        </p>
                        {height >= 42 && (
                          <div className="mt-0.5 flex items-center gap-1 text-[10px] opacity-80 tabular-nums">
                            <span className="truncate">
                              {occ.startTime}
                              {!isWeek && occ.endTime ? ` – ${occ.endTime}` : ''}
                              {!isWeek && occ.event.location ? ` · ${occ.event.location}` : ''}
                            </span>
                            {occ.isRecurring && <Repeat className="h-2.5 w-2.5 shrink-0 opacity-75" />}
                            {hasReminder && <Bell className="h-2.5 w-2.5 shrink-0 opacity-85" />}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
