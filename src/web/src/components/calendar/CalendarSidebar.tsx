import {
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Repeat,
  Settings2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import type { CalendarEventItem, CalendarOccurrence, CalendarTagItem } from '@shared/types';
import { parseDateOnly } from '@shared/recurrence';

import { getSwatch, resolveEventSwatch } from '../../lib/calendarColors';
import { cn, haptic } from '../../lib/utils';
import {
  WEEKDAY_NARROW_MON_FIRST,
  formatCountdownId,
  formatMonthYearId,
  formatOccurrenceTime,
  getMonthGridDates,
  shiftMonth,
} from './calendarDates';

interface CalendarSidebarProps {
  todayStr: string;
  selectedDate: string;
  anchorDate: string;
  tags: CalendarTagItem[];
  tagMap: Map<string, CalendarTagItem>;
  events: CalendarEventItem[];
  hiddenTagIds: Set<string>;
  busyDates: Set<string>;
  upcoming: CalendarOccurrence[];
  onSelectDate: (dateStr: string) => void;
  onToggleTagVisibility: (tagId: string) => void;
  onShowAllTags: () => void;
  onOpenTagManager: (editingTagId?: string) => void;
  onSelectOccurrence: (occ: CalendarOccurrence) => void;
}

export function CalendarSidebar({
  todayStr,
  selectedDate,
  anchorDate,
  tags,
  tagMap,
  events,
  hiddenTagIds,
  busyDates,
  upcoming,
  onSelectDate,
  onToggleTagVisibility,
  onShowAllTags,
  onOpenTagManager,
  onSelectOccurrence,
}: CalendarSidebarProps) {
  const [miniAnchor, setMiniAnchor] = useState(anchorDate);
  const [tagsOpen, setTagsOpen] = useState(false);
  useEffect(() => {
    setMiniAnchor(anchorDate);
  }, [anchorDate]);

  const miniParts = parseDateOnly(miniAnchor);
  const miniGrid = useMemo(
    () => getMonthGridDates(miniParts.year, miniParts.month),
    [miniParts.year, miniParts.month],
  );
  const displayMiniAnchor = miniAnchor;

  const eventCountByTag = useMemo(() => {
    const counts = new Map<string, number>();
    for (const ev of events) {
      for (const tagId of ev.tags ?? []) {
        counts.set(tagId, (counts.get(tagId) ?? 0) + 1);
      }
    }
    return counts;
  }, [events]);

  return (
    <aside className="hidden w-56 shrink-0 flex-col gap-3.5 lg:flex xl:w-60">
      {/* Mini-Month Navigator */}
      <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-3.5 shadow-panel backdrop-blur-xl">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-zinc-100">
            {formatMonthYearId(miniParts.year, miniParts.month)}
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                haptic(6);
                setMiniAnchor(shiftMonth(displayMiniAnchor, -1));
              }}
              aria-label="Bulan sebelumnya"
              className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-lumos-elevated hover:text-zinc-100"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                haptic(6);
                setMiniAnchor(shiftMonth(displayMiniAnchor, 1));
              }}
              aria-label="Bulan berikutnya"
              className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-lumos-elevated hover:text-zinc-100"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="mb-1 grid grid-cols-7 text-center text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          {WEEKDAY_NARROW_MON_FIRST.map((label, idx) => (
            <span key={idx} className="py-0.5">
              {label}
            </span>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-y-0.5 text-center">
          {miniGrid.map((dateStr) => {
            const parts = parseDateOnly(dateStr);
            const inMonth = parts.month === miniParts.month;
            const isToday = dateStr === todayStr;
            const isSelected = dateStr === selectedDate;
            const hasEvents = busyDates.has(dateStr);

            return (
              <button
                key={dateStr}
                type="button"
                onClick={() => {
                  haptic(6);
                  onSelectDate(dateStr);
                  setMiniAnchor(dateStr);
                }}
                className={cn(
                  'relative mx-auto flex h-7 w-7 flex-col items-center justify-center rounded-full text-[11px] font-medium transition-all',
                  isToday
                    ? 'bg-lumos-accent font-semibold text-lumos-accent-ink shadow-sm'
                    : isSelected
                      ? 'bg-lumos-accent/20 text-lumos-accent ring-1 ring-lumos-accent/50'
                      : inMonth
                        ? 'text-zinc-300 hover:bg-lumos-elevated hover:text-zinc-100'
                        : 'text-zinc-600 hover:bg-lumos-elevated/60 hover:text-zinc-400',
                )}
              >
                <span className="leading-none">{parts.day}</span>
                {hasEvents && !isToday && (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'mt-0.5 h-1 w-1 rounded-full',
                      isSelected ? 'bg-lumos-accent' : 'bg-zinc-400/75',
                    )}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Apple Calendar Style Collapsible Tag Checklist + CRUD Shortcut */}
      <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-3 shadow-panel backdrop-blur-xl">
        <div className="flex items-center justify-between gap-1.5">
          <button
            type="button"
            aria-expanded={tagsOpen}
            onClick={() => {
              haptic(6);
              setTagsOpen((v) => !v);
            }}
            className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg py-0.5 text-left"
          >
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150',
                !tagsOpen && '-rotate-90',
              )}
            />
            <h3 className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              Tag ({tags.length - hiddenTagIds.size}/{tags.length})
            </h3>
          </button>

          <div className="flex items-center gap-1">
            {hiddenTagIds.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  onShowAllTags();
                }}
                className="rounded-md px-1.5 py-0.5 text-[10px] font-medium text-lumos-accent hover:bg-lumos-accent/10"
              >
                Semua
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                haptic(8);
                onOpenTagManager();
              }}
              title="Kelola & tambah tag kalender"
              className="flex h-7 items-center gap-1 rounded-lg border border-lumos-line bg-lumos-elevated/70 px-2 text-[11px] font-medium text-zinc-300 transition-colors hover:border-lumos-accent/40 hover:text-lumos-accent"
            >
              <Plus className="h-3 w-3" />
              <span>Tag</span>
            </button>
          </div>
        </div>

        {/* Compact Color Dot Summary when Collapsed */}
        {!tagsOpen && (
          <button
            type="button"
            onClick={() => {
              haptic(6);
              setTagsOpen(true);
            }}
            className="mt-2 flex w-full flex-wrap items-center gap-1.5 rounded-xl bg-lumos-elevated/45 px-2.5 py-2 text-left transition-colors hover:bg-lumos-elevated/80"
          >
            {tags.map((tag) => {
              const sw = getSwatch(tag.color);
              const isVisible = !hiddenTagIds.has(tag.id);
              return (
                <span
                  key={tag.id}
                  className={cn(
                    'inline-flex items-center gap-1 text-[10.5px] font-medium',
                    isVisible ? 'text-zinc-300' : 'text-zinc-600 line-through',
                  )}
                >
                  <span className={cn('h-2 w-2 rounded-full', sw.dot, !isVisible && 'opacity-30')} />
                  #{tag.name}
                </span>
              );
            })}
          </button>
        )}

        {tagsOpen && (
          <div className="mt-2.5 animate-fade-in">
            <div className="space-y-1">
              {tags.map((tag) => {
                const swatch = getSwatch(tag.color);
                const isVisible = !hiddenTagIds.has(tag.id);
                const count = eventCountByTag.get(tag.id) ?? 0;

                return (
                  <div
                    key={tag.id}
                    className="group flex items-center gap-1.5 rounded-xl px-1.5 py-1 transition-colors hover:bg-lumos-elevated/70"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        haptic(6);
                        onToggleTagVisibility(tag.id);
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                    >
                      <span
                        className={cn(
                          'grid h-4 w-4 shrink-0 place-items-center rounded-[5px] border transition-colors',
                          isVisible
                            ? swatch.checkbox
                            : 'border-zinc-700 bg-transparent text-transparent',
                        )}
                      >
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                      <span
                        className={cn(
                          'truncate text-xs font-medium transition-colors',
                          isVisible ? 'text-zinc-200' : 'text-zinc-500 line-through',
                        )}
                      >
                        #{tag.name}
                      </span>
                    </button>

                    <span className="shrink-0 text-[10px] font-medium tabular-nums text-zinc-500">
                      {count}
                    </span>

                    <button
                      type="button"
                      onClick={() => {
                        haptic(6);
                        onOpenTagManager(tag.id);
                      }}
                      aria-label={`Ubah tag #${tag.name}`}
                      title={`Ubah tag #${tag.name}`}
                      className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-zinc-500 opacity-0 transition-opacity hover:bg-lumos-surface hover:text-zinc-200 group-hover:opacity-100 focus-visible:opacity-100"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                haptic(8);
                onOpenTagManager();
              }}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-lumos-line/80 py-1.5 text-[11px] font-medium text-zinc-400 transition-colors hover:border-lumos-accent/40 hover:text-zinc-200"
            >
              <Settings2 className="h-3 w-3" />
              <span>Kelola Tag &amp; Libur RI</span>
            </button>
          </div>
        )}
      </div>

      {/* Upcoming Next 3 Occurrences */}
      <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-3.5 shadow-panel backdrop-blur-xl">
        <h3 className="mb-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
          Mendatang
        </h3>

        {upcoming.length === 0 ? (
          <p className="text-xs text-zinc-500">Belum ada agenda mendatang.</p>
        ) : (
          <div className="space-y-1.5">
            {upcoming.slice(0, 4).map((occ) => {
              const swatch = resolveEventSwatch(occ.event, tagMap);
              return (
                <button
                  key={occ.occurrenceKey}
                  type="button"
                  onClick={() => {
                    haptic(6);
                    onSelectOccurrence(occ);
                  }}
                  className="flex w-full items-start gap-2 rounded-xl border border-transparent bg-lumos-elevated/45 p-2 text-left transition-colors hover:border-lumos-line hover:bg-lumos-elevated"
                >
                  <span className={cn('mt-0.5 h-8 w-1 shrink-0 rounded-full', swatch.bar)} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {occ.event.title}
                      </span>
                      <span className="shrink-0 text-[10px] font-semibold text-lumos-accent">
                        {formatCountdownId(occ.occurrenceDate, todayStr)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-zinc-400">
                      <span className="truncate">{formatOccurrenceTime(occ)}</span>
                      {occ.isRecurring && <Repeat className="h-2.5 w-2.5 shrink-0 text-zinc-500" />}
                      {occ.event.reminderMinutes !== null &&
                        occ.event.reminderMinutes !== undefined && (
                          <Bell className="h-2.5 w-2.5 shrink-0 text-lumos-accent/80" />
                        )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
