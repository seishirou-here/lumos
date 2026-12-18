import { Bell, CalendarDays, MapPin, Plus, Repeat } from 'lucide-react';
import { useMemo } from 'react';

import type { CalendarOccurrence, CalendarTagItem } from '@shared/types';
import { addDays, formatRecurrenceSummary, getEffectiveReminderOffsets } from '@shared/recurrence';

import { resolveEventSwatch } from '../../lib/calendarColors';
import { cn, haptic } from '../../lib/utils';
import {
  formatCountdownId,
  formatFullDateId,
  formatOccurrenceTime,
  groupOccurrencesByDate,
} from './calendarDates';

interface AgendaViewProps {
  startDate: string;
  daysCount?: number;
  todayStr: string;
  occurrences: CalendarOccurrence[];
  tagMap: Map<string, CalendarTagItem>;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
  onSelectOccurrence: (occ: CalendarOccurrence) => void;
  onCreateAtDate: (dateStr: string) => void;
}

export function AgendaView({
  startDate,
  daysCount = 35,
  todayStr,
  occurrences,
  tagMap,
  hasActiveFilters = false,
  onResetFilters,
  onSelectOccurrence,
  onCreateAtDate,
}: AgendaViewProps) {
  const endDate = useMemo(() => addDays(startDate, daysCount), [startDate, daysCount]);

  const groupedDays = useMemo(() => {
    const map = groupOccurrencesByDate(occurrences, startDate, endDate);
    return Array.from(map.entries())
      .filter(([, list]) => list.length > 0)
      .sort(([a], [b]) => a.localeCompare(b));
  }, [occurrences, startDate, endDate]);

  if (groupedDays.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-lumos-line/85 bg-lumos-surface/50 px-6 py-14 text-center">
        <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-lumos-accent/25 bg-lumos-accent/10 text-lumos-accent">
          <CalendarDays className="h-5 w-5" />
        </div>
        <p className="text-sm font-semibold text-zinc-200">
          {hasActiveFilters ? 'Tidak ada jadwal yang cocok' : 'Agenda masih lapang'}
        </p>
        <p className="mt-1 max-w-[30ch] text-xs leading-relaxed text-zinc-400">
          {hasActiveFilters
            ? 'Coba ubah pencarian atau reset filter tag di atas.'
            : 'Tidak ada jadwal dalam rentang 35 hari dari periode ini.'}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {hasActiveFilters && onResetFilters && (
            <button
              type="button"
              onClick={() => {
                haptic(6);
                onResetFilters();
              }}
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-lumos-line bg-lumos-elevated px-4 text-xs font-medium text-zinc-200 transition-colors hover:border-lumos-accent/40 hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95"
            >
              Reset Filter
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              haptic(8);
              onCreateAtDate(todayStr);
            }}
            className="flex min-h-10 items-center gap-1.5 rounded-xl bg-lumos-accent px-4 text-xs font-semibold text-lumos-accent-ink transition-colors hover:bg-lumos-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/60 active:scale-95"
          >
            <Plus className="h-4 w-4" />
            Tambah Jadwal Baru
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groupedDays.map(([dateStr, items]) => {
        const isToday = dateStr === todayStr;
        const countdown = formatCountdownId(dateStr, todayStr);

        return (
          <div
            key={dateStr}
            className="overflow-hidden rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 shadow-panel backdrop-blur-xl"
          >
            <div
              className={cn(
                'flex items-center justify-between border-b border-lumos-line/50 px-4 py-2.5',
                isToday ? 'bg-lumos-accent/[0.09]' : 'bg-lumos-elevated/45',
              )}
            >
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'text-xs font-semibold sm:text-[13px]',
                    isToday ? 'text-lumos-accent' : 'text-zinc-200',
                  )}
                >
                  {formatFullDateId(dateStr)}
                </span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[10px] font-semibold',
                    isToday
                      ? 'bg-lumos-accent text-lumos-accent-ink'
                      : 'bg-zinc-800/90 text-zinc-400',
                  )}
                >
                  {countdown}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  onCreateAtDate(dateStr);
                }}
                aria-label={`Tambah jadwal di ${dateStr}`}
                className="grid h-8 w-8 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-lumos-elevated hover:text-lumos-accent"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <div className="divide-y divide-lumos-line/40">
              {items.map((occ) => {
                const swatch = resolveEventSwatch(occ.event, tagMap);
                const hasReminder = getEffectiveReminderOffsets(occ.event).length > 0;

                return (
                  <button
                    key={occ.occurrenceKey}
                    type="button"
                    onClick={() => {
                      haptic(8);
                      onSelectOccurrence(occ);
                    }}
                    className="flex w-full items-stretch gap-3 px-4 py-3 text-left transition-colors hover:bg-lumos-elevated/55 active:bg-lumos-elevated"
                  >
                    <span className={cn('w-1 shrink-0 rounded-full', swatch.bar)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-zinc-400 tabular-nums">
                          {formatOccurrenceTime(occ)}
                        </span>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                          {occ.isRecurring && (
                            <span className="inline-flex items-center gap-1 text-[10.5px] text-zinc-400">
                              <Repeat className="h-3 w-3" />
                              <span className="hidden sm:inline">
                                {formatRecurrenceSummary(occ.event.recurrence, occ.event.start)}
                              </span>
                            </span>
                          )}
                          {hasReminder && (
                            <Bell className="h-3.5 w-3.5 text-lumos-accent" aria-label="Pengingat aktif" />
                          )}
                        </div>
                      </div>

                      <p className="mt-0.5 text-sm font-semibold text-zinc-100">
                        {occ.event.title}
                      </p>

                      {occ.event.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-zinc-400">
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
                          const tagSw = resolveEventSwatch(
                            { ...occ.event, tags: [tagId], color: undefined },
                            tagMap,
                          );
                          return (
                            <span
                              key={tagId}
                              className={cn(
                                'rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold',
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
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
