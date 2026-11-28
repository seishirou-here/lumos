import { Bell, MapPin, Plus, Repeat } from 'lucide-react';
import { useMemo } from 'react';

import type { CalendarOccurrence, CalendarTagItem } from '@shared/types';
import { parseDateOnly } from '@shared/recurrence';

import { resolveEventSwatch } from '../../lib/calendarColors';
import { cn, haptic } from '../../lib/utils';
import {
  WEEKDAY_HEADERS_MON_FIRST,
  WEEKDAY_NARROW_MON_FIRST,
  formatFullDateId,
  formatOccurrenceTime,
  getMonthGridDates,
  groupOccurrencesByDate,
} from './calendarDates';

interface MonthGridProps {
  year: number;
  month: number; // 1..12
  todayStr: string;
  selectedDate: string;
  occurrences: CalendarOccurrence[];
  tagMap: Map<string, CalendarTagItem>;
  onSelectDate: (dateStr: string) => void;
  onSelectOccurrence: (occ: CalendarOccurrence) => void;
  onCreateAtDate: (dateStr: string) => void;
}

const DESKTOP_MAX_VISIBLE = 3;

export function MonthGrid({
  year,
  month,
  todayStr,
  selectedDate,
  occurrences,
  tagMap,
  onSelectDate,
  onSelectOccurrence,
  onCreateAtDate,
}: MonthGridProps) {
  const gridDates = useMemo(() => getMonthGridDates(year, month), [year, month]);
  const byDate = useMemo(
    () => groupOccurrencesByDate(occurrences, gridDates[0], gridDates[gridDates.length - 1]),
    [occurrences, gridDates],
  );

  const selectedDayEvents = byDate.get(selectedDate) ?? [];

  return (
    <div className="flex flex-col gap-3">
      {/* ── DESKTOP macOS APPLE CALENDAR MONTH GRID ─────────────────── */}
      <div className="hidden overflow-hidden rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 shadow-panel backdrop-blur-xl lg:block">
        <div className="grid grid-cols-7 border-b border-lumos-line/60 bg-lumos-elevated/40">
          {WEEKDAY_HEADERS_MON_FIRST.map((day, idx) => (
            <div
              key={day}
              className={cn(
                'px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-[0.12em]',
                idx >= 5 ? 'text-zinc-500' : 'text-zinc-400',
              )}
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 divide-x divide-y divide-lumos-line/45">
          {gridDates.map((dateStr) => {
            const parts = parseDateOnly(dateStr);
            const inMonth = parts.month === month;
            const isToday = dateStr === todayStr;
            const isSelected = dateStr === selectedDate;
            const dayEvents = byDate.get(dateStr) ?? [];
            const overflow = Math.max(0, dayEvents.length - DESKTOP_MAX_VISIBLE);

            return (
              <div
                key={dateStr}
                role="button"
                tabIndex={0}
                onClick={() => {
                  haptic(6);
                  onSelectDate(dateStr);
                }}
                onDoubleClick={() => {
                  haptic(10);
                  onCreateAtDate(dateStr);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDate(dateStr);
                  }
                }}
                className={cn(
                  'group relative flex min-h-[112px] cursor-pointer flex-col p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-lumos-accent/60',
                  !inMonth && 'bg-lumos-bg/40',
                  isSelected && 'bg-lumos-accent/[0.06]',
                  !isSelected && 'hover:bg-lumos-elevated/40',
                )}
              >
                <div className="mb-1 flex items-center justify-between px-0.5">
                  <span
                    className={cn(
                      'inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums transition-colors',
                      isToday
                        ? 'bg-lumos-accent font-semibold text-lumos-accent-ink shadow-sm'
                        : isSelected
                          ? 'bg-lumos-accent/20 font-semibold text-lumos-accent'
                          : inMonth
                            ? 'text-zinc-200'
                            : 'text-zinc-600',
                    )}
                  >
                    {parts.day}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      haptic(8);
                      onCreateAtDate(dateStr);
                    }}
                    aria-label={`Tambah jadwal pada ${dateStr}`}
                    title="Tambah jadwal"
                    className="grid h-5 w-5 place-items-center rounded-md text-zinc-500 opacity-0 transition-opacity hover:bg-lumos-elevated hover:text-lumos-accent group-hover:opacity-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex flex-1 flex-col gap-1">
                  {dayEvents.slice(0, DESKTOP_MAX_VISIBLE).map((occ) => {
                    const swatch = resolveEventSwatch(occ.event, tagMap);
                    return (
                      <button
                        key={occ.occurrenceKey}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          haptic(6);
                          onSelectDate(dateStr);
                          onSelectOccurrence(occ);
                        }}
                        className={cn(
                          'flex w-full items-center gap-1.5 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight transition-transform hover:brightness-110 active:scale-[0.98]',
                          swatch.pillBg,
                          swatch.pillBorder,
                          swatch.pillText,
                        )}
                      >
                        <span className={cn('h-3 w-0.5 shrink-0 rounded-full', swatch.bar)} />
                        {!occ.allDay && occ.startTime && (
                          <span className="shrink-0 text-[10px] font-semibold opacity-80 tabular-nums">
                            {occ.startTime}
                          </span>
                        )}
                        <span className="min-w-0 flex-1 truncate font-medium">
                          {occ.event.title}
                        </span>
                        {occ.isRecurring && (
                          <Repeat className="h-2.5 w-2.5 shrink-0 opacity-70" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}

                  {overflow > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        haptic(6);
                        onSelectDate(dateStr);
                      }}
                      className="px-1.5 text-left text-[10.5px] font-medium text-zinc-400 hover:text-lumos-accent"
                    >
                      +{overflow} lainnya
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── MOBILE iOS APPLE CALENDAR SPLIT-STACK ───────────────────── */}
      <div className="flex flex-col gap-3 lg:hidden">
        {/* Compact Dot-Indicator Month Grid */}
        <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 p-2.5 shadow-panel backdrop-blur-xl">
          <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            {WEEKDAY_NARROW_MON_FIRST.map((day, idx) => (
              <span key={idx} className={cn('py-1', idx >= 5 && 'text-zinc-600')}>
                {day}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-y-1">
            {gridDates.map((dateStr) => {
              const parts = parseDateOnly(dateStr);
              const inMonth = parts.month === month;
              const isToday = dateStr === todayStr;
              const isSelected = dateStr === selectedDate;
              const dayEvents = byDate.get(dateStr) ?? [];

              // Deduplicate dot swatches up to 3 distinct dots
              const dotSwatches = dayEvents
                .slice(0, 3)
                .map((occ) => resolveEventSwatch(occ.event, tagMap));

              return (
                <button
                  key={dateStr}
                  type="button"
                  onClick={() => {
                    haptic(6);
                    onSelectDate(dateStr);
                  }}
                  className={cn(
                    'flex min-h-[46px] flex-col items-center justify-center rounded-xl transition-all active:scale-95',
                    isSelected && !isToday && 'bg-lumos-accent/15 ring-1 ring-lumos-accent/45',
                    !isSelected && 'hover:bg-lumos-elevated/60',
                  )}
                >
                  <span
                    className={cn(
                      'grid h-7 w-7 place-items-center rounded-full text-[13px] font-medium tabular-nums',
                      isToday
                        ? 'bg-lumos-accent font-semibold text-lumos-accent-ink shadow-sm'
                        : isSelected
                          ? 'font-semibold text-lumos-accent'
                          : inMonth
                            ? 'text-zinc-200'
                            : 'text-zinc-600',
                    )}
                  >
                    {parts.day}
                  </span>

                  <span className="mt-1 flex h-1.5 items-center justify-center gap-0.5">
                    {dotSwatches.map((sw, idx) => (
                      <span
                        key={idx}
                        aria-hidden="true"
                        className={cn('h-1.5 w-1.5 rounded-full', sw.dot)}
                      />
                    ))}
                    {dayEvents.length > 3 && (
                      <span className="text-[8px] font-bold leading-none text-zinc-400">+</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Agenda Panel (Directly under month dots — iOS Calendar UX) */}
        <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 p-3.5 shadow-panel backdrop-blur-xl">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                {formatFullDateId(selectedDate)}
              </h3>
              <p className="text-[11px] text-zinc-400">
                {selectedDayEvents.length === 0
                  ? 'Tidak ada jadwal'
                  : `${selectedDayEvents.length} jadwal`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                haptic(8);
                onCreateAtDate(selectedDate);
              }}
              className="flex min-h-9 items-center gap-1 rounded-xl border border-lumos-accent/35 bg-lumos-accent/15 px-3 text-xs font-semibold text-lumos-accent transition-colors active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah</span>
            </button>
          </div>

          {selectedDayEvents.length === 0 ? (
            <div className="rounded-xl border border-dashed border-lumos-line/80 px-4 py-6 text-center">
              <p className="text-xs text-zinc-400">Hari ini masih kosong, Paa.</p>
              <button
                type="button"
                onClick={() => {
                  haptic(8);
                  onCreateAtDate(selectedDate);
                }}
                className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-lg px-3 text-xs font-medium text-lumos-accent hover:bg-lumos-accent/10"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah jadwal di tanggal ini
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {selectedDayEvents.map((occ) => {
                const swatch = resolveEventSwatch(occ.event, tagMap);
                const hasReminder =
                  occ.event.reminderMinutes !== null && occ.event.reminderMinutes !== undefined;

                return (
                  <button
                    key={occ.occurrenceKey}
                    type="button"
                    onClick={() => {
                      haptic(8);
                      onSelectOccurrence(occ);
                    }}
                    className="flex w-full items-stretch gap-3 rounded-xl border border-lumos-line/70 bg-lumos-elevated/60 p-3 text-left transition-all active:scale-[0.99] active:bg-lumos-elevated"
                  >
                    <span className={cn('w-1 shrink-0 rounded-full', swatch.bar)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-zinc-400 tabular-nums">
                          {formatOccurrenceTime(occ)}
                        </span>
                        <div className="flex items-center gap-1.5 text-zinc-400">
                          {occ.isRecurring && <Repeat className="h-3 w-3" aria-label="Berulang" />}
                          {hasReminder && (
                            <Bell className="h-3 w-3 text-lumos-accent" aria-label="Pengingat aktif" />
                          )}
                        </div>
                      </div>

                      <p className="mt-0.5 text-sm font-semibold text-zinc-100">
                        {occ.event.title}
                      </p>

                      {(occ.event.location || (occ.event.tags && occ.event.tags.length > 0)) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          {occ.event.location && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                              <MapPin className="h-3 w-3" />
                              {occ.event.location}
                            </span>
                          )}
                          {(occ.event.tags ?? []).map((tagId) => {
                            const tag = tagMap.get(tagId);
                            const tagSw = tag ? resolveEventSwatch({ ...occ.event, tags: [tagId], color: undefined }, tagMap) : swatch;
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
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
