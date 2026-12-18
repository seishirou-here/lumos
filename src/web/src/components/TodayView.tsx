import {
  ArrowRight,
  Bell,
  Calendar as CalendarIcon,
  CalendarPlus,
  CheckCircle2,
  Circle,
  Clock,
  MapPin,
  Pin,
  Plus,
  SendHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';

import { getSubChecklistStats } from '@shared/memoChecklist';
import {
  addDays,
  expandAllEvents,
  formatDateDDMMYYYY,
  getEffectiveReminderOffsets,
} from '@shared/recurrence';
import type { CalendarEventItem, CalendarOccurrence, CalendarTagItem, MemoItem } from '@shared/types';

import { getSwatch, resolveEventSwatch } from '../lib/calendarColors';
import { useCurrentDate } from '../lib/useCurrentDate';
import { cn, haptic } from '../lib/utils';
import { formatFullDateId, formatOccurrenceTime } from './calendar/calendarDates';
import { MemoCard } from './MemoCard';

interface TodayViewProps {
  memos: MemoItem[];
  events: CalendarEventItem[];
  tags: CalendarTagItem[];
  agyPendingCount: number;
  isHydrating: boolean;
  onQuickDump: (content: string) => Promise<void>;
  onEditMemo: (id: string, nextContent: string, memo: MemoItem) => Promise<void>;
  onTogglePin: (id: string, pinned: boolean) => void;
  onToggleComplete: (id: string, completed: boolean) => void;
  onArchiveMemo: (id: string, archived: boolean) => void;
  onDeleteMemo: (id: string) => void;
  onPromoteToCalendar: (memo: MemoItem) => void;
  onOpenNewEvent: (dateStr: string) => void;
  onOpenCalendarEvent: (occ: CalendarOccurrence) => void;
  onGoToMemos: (tag?: string) => void;
  onGoToCalendar: () => void;
}

function getGreetingId(nowMs: number): string {
  const hour = new Date(nowMs).getHours();
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export function TodayView({
  memos,
  events,
  tags,
  agyPendingCount,
  isHydrating,
  onQuickDump,
  onEditMemo,
  onTogglePin,
  onToggleComplete,
  onArchiveMemo,
  onDeleteMemo,
  onPromoteToCalendar,
  onOpenNewEvent,
  onOpenCalendarEvent,
  onGoToMemos,
  onGoToCalendar,
}: TodayViewProps) {
  const { todayWib: todayYmd, nowMs } = useCurrentDate();
  const [quickText, setQuickText] = useState('');
  const [isDumping, setIsDumping] = useState(false);
  const quickTextareaRef = useRef<HTMLTextAreaElement>(null);

  const tomorrowYmd = useMemo(() => addDays(todayYmd, 1), [todayYmd]);
  const dayAfterYmd = useMemo(() => addDays(todayYmd, 2), [todayYmd]);

  useLayoutEffect(() => {
    const el = quickTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [quickText]);

  const tagMap = useMemo(() => {
    const map = new Map<string, CalendarTagItem>();
    for (const t of tags) map.set(t.id, t);
    return map;
  }, [tags]);

  // Expand occurrences for today + next 48 hours
  const { todayOccs, upcomingOccs } = useMemo(() => {
    const expanded = expandAllEvents(events, todayYmd, dayAfterYmd);
    const todayList: CalendarOccurrence[] = [];
    const upcomingList: CalendarOccurrence[] = [];

    for (const occ of expanded) {
      if (occ.occurrenceDate <= todayYmd && occ.endDate >= todayYmd) {
        todayList.push(occ);
      } else if (occ.occurrenceDate > todayYmd && occ.occurrenceDate <= dayAfterYmd) {
        upcomingList.push(occ);
      }
    }
    return { todayOccs: todayList, upcomingOccs: upcomingList };
  }, [events, todayYmd, dayAfterYmd]);

  const activeMemos = useMemo(
    () => memos.filter((m) => !m.deletedAt && !m.archived && !m.completed),
    [memos],
  );
  const pinnedMemos = useMemo(() => activeMemos.filter((m) => Boolean(m.pinned)), [activeMemos]);
  const recentUnpinnedMemos = useMemo(
    () => activeMemos.filter((m) => !m.pinned).slice(0, 4),
    [activeMemos],
  );

  const submitQuickDump = async () => {
    const trimmed = quickText.trim();
    if (!trimmed || isDumping) return;
    haptic(10);
    setIsDumping(true);
    setQuickText('');
    try {
      await onQuickDump(trimmed);
    } catch {
      setQuickText(trimmed);
    } finally {
      setIsDumping(false);
    }
  };

  const handleQuickDumpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await submitQuickDump();
  };

  const handleQuickKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (((e.ctrlKey || e.metaKey) && e.key === 'Enter') || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault();
      void submitQuickDump();
    }
  };

  return (
    <section aria-label="Ringkasan Hari Ini" className="space-y-4 pb-10">
      {/* Top Hero Focus Bar */}
      <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/75 p-4 shadow-panel backdrop-blur-sm sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-lumos-accent" aria-hidden="true" />
              <span className="text-xs font-medium text-zinc-400">{getGreetingId(nowMs)}</span>
              <span className="rounded-md border border-lumos-line/70 bg-lumos-elevated/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-400">
                {formatDateDDMMYYYY(todayYmd)}
              </span>
            </div>
            <h2 className="mt-1 text-base font-semibold tracking-tight text-zinc-100 sm:text-lg">
              {formatFullDateId(todayYmd)}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              {todayOccs.length > 0
                ? `${todayOccs.length} jadwal hari ini`
                : 'Tidak ada jadwal hari ini'}{' '}
              · {activeMemos.length} memo aktif
              {pinnedMemos.length > 0 ? ` · ${pinnedMemos.length} dipin` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                haptic(8);
                onOpenNewEvent(todayYmd);
              }}
              className="flex min-h-10 items-center gap-1.5 rounded-xl bg-lumos-accent px-3.5 text-xs font-semibold text-lumos-accent-ink shadow-md shadow-lumos-accent/20 transition-colors hover:bg-lumos-accent-soft active:scale-95"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Jadwal</span>
            </button>
            <button
              type="button"
              onClick={() => {
                haptic(6);
                onGoToMemos();
              }}
              className="flex min-h-10 items-center gap-1.5 rounded-xl border border-lumos-line bg-lumos-elevated/70 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-lumos-line-strong hover:text-zinc-100 active:scale-95"
            >
              <span>Memos</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Inline 0-Tap Quick Dump Bar */}
        <form onSubmit={(e) => void handleQuickDumpSubmit(e)} className="mt-3.5 flex items-end gap-2">
          <textarea
            id="today-quick-dump"
            ref={quickTextareaRef}
            rows={1}
            value={quickText}
            onChange={(e) => setQuickText(e.target.value)}
            onKeyDown={handleQuickKeyDown}
            placeholder="Quick dump ke Memos… (#tag atau - [ ] list; Shift+Enter baris baru)"
            aria-label="Quick dump memo baru"
            className="min-h-10 flex-1 resize-none overflow-y-auto rounded-xl border border-lumos-line bg-lumos-elevated/75 px-3.5 py-2.5 text-base leading-snug text-zinc-100 placeholder-zinc-500 caret-lumos-accent transition-colors focus:border-lumos-accent/55 focus:outline-none sm:text-[13px]"
          />
          <button
            type="submit"
            disabled={!quickText.trim() || isDumping}
            aria-label="Simpan memo cepat"
            className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-lumos-accent/35 bg-lumos-accent/15 px-3.5 text-xs font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95 disabled:opacity-45"
          >
            <SendHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dump</span>
          </button>
        </form>
      </div>

      {/* Optional #agy Pending Banner */}
      {agyPendingCount > 0 && (
        <button
          type="button"
          onClick={() => {
            haptic(8);
            onGoToMemos('agy');
          }}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-violet-500/30 bg-violet-500/10 px-4 py-3 text-left transition-colors hover:bg-violet-500/15 active:scale-[0.99]"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Sparkles className="h-4 w-4 shrink-0 text-violet-300" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-violet-200">
                {agyPendingCount} memo #agy menunggu approval
              </p>
              <p className="truncate text-[11px] text-violet-300/75">
                Tap untuk lihat daftar antrean #agy di Memos
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-violet-300" />
        </button>
      )}

      {/* Main 2-Column Command Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 lg:items-start">
        {/* LEFT: Agenda Hari Ini + 48 Jam Ke Depan */}
        <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/70 p-4 shadow-panel">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
              <CalendarIcon className="h-3.5 w-3.5 text-lumos-accent" />
              <span>Agenda Hari Ini</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                haptic(6);
                onGoToCalendar();
              }}
              className="text-[11px] font-medium text-lumos-accent hover:underline"
            >
              Buka Kalender
            </button>
          </div>

          {todayOccs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-lumos-line/80 px-4 py-6 text-center">
              <p className="text-xs font-medium text-zinc-300">Hari ini kosong</p>
              <p className="mt-1 text-[11px] text-zinc-500">
                Waktunya fokus tugas prioritas atau istirahat sejenak.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {todayOccs.map((occ) => {
                const swatch = resolveEventSwatch(occ.event, tagMap);
                const hasReminder = getEffectiveReminderOffsets(occ.event).length > 0;
                return (
                  <button
                    key={occ.occurrenceKey}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      onOpenCalendarEvent(occ);
                    }}
                    className="flex w-full items-stretch gap-3 rounded-xl border border-lumos-line/70 bg-lumos-elevated/55 p-3 text-left transition-colors hover:border-lumos-line-strong hover:bg-lumos-elevated active:scale-[0.99]"
                  >
                    <span className={cn('w-1 shrink-0 rounded-full', swatch.bar)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums text-zinc-400">
                          <Clock className="h-3 w-3" />
                          {formatOccurrenceTime(occ)}
                        </span>
                        {hasReminder && (
                          <Bell className="h-3 w-3 shrink-0 text-lumos-accent" aria-hidden="true" />
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-sm font-semibold text-zinc-100">
                        {occ.event.title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {occ.event.location && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                            <MapPin className="h-3 w-3" />
                            {occ.event.location}
                          </span>
                        )}
                        {(occ.event.tags ?? []).map((tid) => {
                          const tag = tagMap.get(tid);
                          const sw = tag ? getSwatch(tag.color) : swatch;
                          return (
                            <span
                              key={tid}
                              className={cn(
                                'rounded border px-1.5 py-0.5 text-[10px] font-medium',
                                sw.pillBg,
                                sw.pillBorder,
                                sw.pillText,
                              )}
                            >
                              #{tag?.name ?? tid}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Upcoming 48 Hours (Besok & Lusa) */}
          <div className="mt-4 border-t border-lumos-line/55 pt-3.5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              48 Jam Ke Depan
            </p>
            {upcomingOccs.length === 0 ? (
              <p className="text-xs text-zinc-500">Tidak ada jadwal di besok & lusa.</p>
            ) : (
              <div className="space-y-1.5">
                {upcomingOccs.slice(0, 5).map((occ) => {
                  const swatch = resolveEventSwatch(occ.event, tagMap);
                  const dayLabel =
                    occ.occurrenceDate === tomorrowYmd
                      ? 'Besok'
                      : formatDateDDMMYYYY(occ.occurrenceDate).slice(0, 5);
                  return (
                    <button
                      key={occ.occurrenceKey}
                      type="button"
                      onClick={() => {
                        haptic(6);
                        onOpenCalendarEvent(occ);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl border border-transparent px-2.5 py-2 text-left transition-colors hover:border-lumos-line/70 hover:bg-lumos-elevated/60"
                    >
                      <span className={cn('h-2 w-2 shrink-0 rounded-full', swatch.dot)} />
                      <span className="w-12 shrink-0 text-[11px] font-semibold text-zinc-400 tabular-nums">
                        {dayLabel}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-200">
                        {occ.event.title}
                      </span>
                      <span className="shrink-0 text-[10.5px] tabular-nums text-zinc-500">
                        {occ.allDay ? 'Seharian' : occ.startTime}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: Disematkan & Memo Prioritas Aktif */}
        <div className="space-y-4">
          {pinnedMemos.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  <Pin className="h-3.5 w-3.5 text-lumos-accent" />
                  <span>Disematkan ({pinnedMemos.length})</span>
                </h3>
              </div>
              {pinnedMemos.map((memo, index) => (
                <MemoCard
                  key={memo.id}
                  memo={memo}
                  index={index}
                  onEdit={onEditMemo}
                  onTogglePin={onTogglePin}
                  onToggleComplete={onToggleComplete}
                  onArchive={onArchiveMemo}
                  onDelete={onDeleteMemo}
                  onSelectTag={(tag) => onGoToMemos(tag)}
                  onPromoteToCalendar={onPromoteToCalendar}
                />
              ))}
            </div>
          )}

          {/* Active Checklist / Recent Memos */}
          <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/70 p-4 shadow-panel">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-lumos-accent" />
                <span>Memo Aktif Terbaru</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  onGoToMemos();
                }}
                className="text-[11px] font-medium text-lumos-accent hover:underline"
              >
                Lihat semua ({activeMemos.length})
              </button>
            </div>

            {isHydrating ? (
              <p className="text-xs text-zinc-500">Memuat memo…</p>
            ) : recentUnpinnedMemos.length === 0 ? (
              <p className="text-xs text-zinc-500">
                {pinnedMemos.length > 0
                  ? 'Semua memo aktif lainnya sudah selesai.'
                  : 'Belum ada memo aktif — tulis cepat lewat kolom di atas.'}
              </p>
            ) : (
              <div className="space-y-2">
                {recentUnpinnedMemos.map((memo) => {
                  const checklistStats = getSubChecklistStats(memo.content);
                  const memoTags = memo.tags ?? [];
                  return (
                    <div
                      key={memo.id}
                      className="flex items-start gap-1.5 rounded-xl border border-lumos-line/60 bg-lumos-elevated/45 p-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          haptic([10, 25]);
                          onToggleComplete(memo.id, true);
                        }}
                        aria-label="Tandai memo selesai"
                        className="-ml-1.5 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-zinc-500 transition-colors hover:bg-lumos-surface hover:text-emerald-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/45 active:scale-90"
                      >
                        <Circle className="h-4 w-4" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 whitespace-pre-wrap break-words text-xs leading-relaxed text-zinc-200">
                          {memo.content}
                        </p>
                        {(checklistStats.total > 0 || memoTags.length > 0) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {checklistStats.total > 0 && (
                              <span className="rounded-full border border-lumos-line/70 bg-lumos-surface/80 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-400">
                                {checklistStats.done}/{checklistStats.total}
                              </span>
                            )}
                            {memoTags.slice(0, 3).map((tag) => (
                              <button
                                key={tag}
                                type="button"
                                onClick={() => {
                                  haptic(6);
                                  onGoToMemos(tag);
                                }}
                                className="rounded-md border border-lumos-line/70 bg-lumos-surface/70 px-1.5 py-0.5 text-[10px] font-medium text-lumos-accent transition-colors hover:border-lumos-accent/40 hover:bg-lumos-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                              >
                                #{tag}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                haptic(6);
                                onTogglePin(memo.id, true);
                              }}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[10.5px] font-medium text-zinc-400 transition-colors hover:bg-lumos-surface hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                            >
                              <Pin className="h-3 w-3" />
                              Pin
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                haptic(6);
                                onPromoteToCalendar(memo);
                              }}
                              className="inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[10.5px] font-medium text-zinc-400 transition-colors hover:bg-lumos-surface hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                            >
                              <CalendarPlus className="h-3 w-3" />
                              Jadwal
                            </button>
                          </div>
                          <span className="text-[10px] font-medium tabular-nums text-zinc-400">
                            {formatDateDDMMYYYY(memo.createdAt, 'Asia/Jakarta')}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
