import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  PanelLeft,
  Plus,
  Search,
  Settings2,
  Tag,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from 'react';

import type {
  CalendarColorKey,
  CalendarEventItem,
  CalendarOccurrence,
  CalendarTagItem,
} from '@shared/types';
import {
  addDays,
  expandAllEvents,
  parseDateOnly,
} from '@shared/recurrence';

import { DEFAULT_CALENDAR_TAGS, getSwatch } from '../lib/calendarColors';
import {
  deleteFirestoreCalendarEvent,
  deleteFirestoreCalendarTag,
  importFixedIndonesianHolidays,
  saveFirestoreCalendarEvent,
  saveFirestoreCalendarTag,
  skipRecurringOccurrence,
  subscribeCalendarEvents,
  subscribeCalendarTags,
  syncFirestoreReminderIndex,
  updateFirestoreCalendarTag,
} from '../lib/firestoreCalendar';
import { showToast } from '../lib/toast';
import { useCurrentDate } from '../lib/useCurrentDate';
import { cn, haptic } from '../lib/utils';
import { AgendaView } from './calendar/AgendaView';
import {
  formatFullDateId,
  formatMonthYearId,
  formatWeekRangeId,
  getMonthGridDates,
  getWeekDates,
  groupOccurrencesByDate,
  shiftMonth,
} from './calendar/calendarDates';
import { CalendarSidebar } from './calendar/CalendarSidebar';
import {
  DesktopDayInspector,
  EventModalSheet,
  type EventDraftInitial,
} from './calendar/EventModalSheet';
import { ExportScheduleSheet } from './calendar/ExportScheduleSheet';
import { MonthGrid } from './calendar/MonthGrid';
import { TagManagerSheet } from './calendar/TagManagerSheet';
import { TimeGrid } from './calendar/TimeGrid';
import { TimelineView } from './calendar/TimelineView';

export type DesktopViewMode = 'month' | 'week' | 'day' | 'timeline';
export type MobileViewMode = 'month' | 'agenda' | 'timeline';

export interface CalendarViewState {
  desktopView: DesktopViewMode;
  mobileView: MobileViewMode;
  sidebarOpen: boolean;
  anchorDate: string;
  selectedDate: string;
  hiddenTagIds: Set<string>;
  searchQuery: string;
}

export function createInitialCalendarViewState(todayStr: string): CalendarViewState {
  return {
    desktopView: 'month',
    mobileView: 'month',
    sidebarOpen: true,
    anchorDate: todayStr,
    selectedDate: todayStr,
    hiddenTagIds: new Set(),
    searchQuery: '',
  };
}

interface CalendarViewProps {
  /** Shared calendar events & tags hydrated at workspace level (falls back to local subscription if omitted). */
  sharedEvents?: CalendarEventItem[];
  sharedTags?: CalendarTagItem[];
  sharedTagsHydrated?: boolean;
  sharedSyncError?: string | null;
  /** Optional preserved view/filter state across tab switches. */
  viewState?: CalendarViewState;
  onViewStateChange?: Dispatch<SetStateAction<CalendarViewState>>;
  /** Optional event ID opened from an FCM notification deep-link (`/?tab=calendar&event=<id>`). */
  deepLinkEventId?: string | null;
  /** Optional occurrence date from deep-link (`&date=YYYY-MM-DD`). */
  deepLinkDate?: string | null;
  onConsumeDeepLink?: () => void;
  /** Optional pre-filled event draft (e.g., from Memo -> Kalender or TodayView "+ Jadwal"). */
  pendingDraft?: EventDraftInitial | null;
  onConsumeDraft?: () => void;
}

export function CalendarView({
  sharedEvents,
  sharedTags,
  sharedTagsHydrated,
  sharedSyncError,
  viewState,
  onViewStateChange,
  deepLinkEventId,
  deepLinkDate,
  onConsumeDeepLink,
  pendingDraft,
  onConsumeDraft,
}: CalendarViewProps) {
  const { todayWib: todayStr } = useCurrentDate();

  const [localEvents, setLocalEvents] = useState<CalendarEventItem[]>([]);
  const [localTags, setLocalTags] = useState<CalendarTagItem[]>(DEFAULT_CALENDAR_TAGS);
  const [localTagsHydrated, setLocalTagsHydrated] = useState(false);
  const [localSyncError, setLocalSyncError] = useState<string | null>(null);

  const events = sharedEvents ?? localEvents;
  const tags = sharedTags ?? localTags;
  const tagsHydrated = sharedTags !== undefined ? (sharedTagsHydrated ?? true) : localTagsHydrated;
  const syncError = sharedSyncError ?? localSyncError;

  const [localViewState, setLocalViewState] = useState<CalendarViewState>(() =>
    createInitialCalendarViewState(todayStr),
  );
  const activeViewState = viewState ?? localViewState;
  const updateViewState: Dispatch<SetStateAction<CalendarViewState>> =
    onViewStateChange ?? setLocalViewState;

  const {
    desktopView,
    mobileView,
    sidebarOpen,
    anchorDate,
    selectedDate,
    hiddenTagIds,
    searchQuery,
  } = activeViewState;

  const setDesktopView = useCallback(
    (next: DesktopViewMode) => updateViewState((prev) => ({ ...prev, desktopView: next })),
    [updateViewState],
  );
  const setMobileView = useCallback(
    (next: MobileViewMode) => updateViewState((prev) => ({ ...prev, mobileView: next })),
    [updateViewState],
  );
  const setSidebarOpen = useCallback(
    (updater: (v: boolean) => boolean) =>
      updateViewState((prev) => ({ ...prev, sidebarOpen: updater(prev.sidebarOpen) })),
    [updateViewState],
  );
  const setAnchorDate = useCallback(
    (next: string) => updateViewState((prev) => ({ ...prev, anchorDate: next })),
    [updateViewState],
  );
  const setSelectedDate = useCallback(
    (next: string) => updateViewState((prev) => ({ ...prev, selectedDate: next })),
    [updateViewState],
  );
  const setHiddenTagIds = useCallback(
    (updater: Set<string> | ((prev: Set<string>) => Set<string>)) =>
      updateViewState((prev) => ({
        ...prev,
        hiddenTagIds: typeof updater === 'function' ? updater(prev.hiddenTagIds) : updater,
      })),
    [updateViewState],
  );
  const setSearchQuery = useCallback(
    (next: string) => updateViewState((prev) => ({ ...prev, searchQuery: next })),
    [updateViewState],
  );

  const [mobileTagsOpen, setMobileTagsOpen] = useState(false);

  // Selection & modal/sheet states
  const [selectedOccurrence, setSelectedOccurrence] = useState<CalendarOccurrence | null>(null);
  const [sheetState, setSheetState] = useState<
    | { kind: 'closed' }
    | { kind: 'view'; occurrence: CalendarOccurrence }
    | { kind: 'create'; draft: EventDraftInitial }
    | { kind: 'edit'; event: CalendarEventItem }
  >({ kind: 'closed' });
  const [tagManagerState, setTagManagerState] = useState<{ open: boolean; editTagId?: string }>({
    open: false,
  });
  const [exportOpen, setExportOpen] = useState(false);

  // Subscribe to Firestore events & tags only if not provided by parent workspace
  useEffect(() => {
    if (sharedEvents !== undefined && sharedTags !== undefined) return;
    const unsubEvents = subscribeCalendarEvents(
      (cloudEvents) => {
        setLocalEvents(cloudEvents);
        setLocalSyncError(null);
      },
      (err) => {
        console.error('Lumos Calendar: failed to subscribe to events:', err);
        if (/permission|insufficient/i.test(err.message)) {
          setLocalEvents([]);
        }
        setLocalSyncError(err.message);
      },
    );
    const unsubTags = subscribeCalendarTags(
      (cloudTags) => {
        setLocalTags(cloudTags);
        setLocalTagsHydrated(true);
      },
      (err) => {
        console.error('Lumos Calendar: failed to subscribe to tags:', err);
      },
    );
    return () => {
      unsubEvents();
      unsubTags();
    };
  }, [sharedEvents, sharedTags]);

  // Open pre-filled create sheet when promoted from a Memo or TodayView
  useEffect(() => {
    if (!pendingDraft) return;
    updateViewState((prev) => ({
      ...prev,
      anchorDate: pendingDraft.date,
      selectedDate: pendingDraft.date,
    }));
    setSheetState({ kind: 'create', draft: pendingDraft });
    onConsumeDraft?.();
  }, [pendingDraft, onConsumeDraft, updateViewState]);

  const tagMap = useMemo(() => {
    const map = new Map<string, CalendarTagItem>();
    for (const t of tags) map.set(t.id, t);
    return map;
  }, [tags]);

  // Handle FCM notification deep-link once events hydrate
  useEffect(() => {
    if (!deepLinkEventId || events.length === 0) return;
    const found = events.find((e) => e.id === deepLinkEventId);
    if (!found) return;

    const targetDate = deepLinkDate || found.start.slice(0, 10) || todayStr;
    setAnchorDate(targetDate);
    setSelectedDate(targetDate);

    const occs = expandAllEvents([found], addDays(targetDate, -7), addDays(targetDate, 7));
    const exact =
      occs.find((o) => o.occurrenceDate === targetDate) ??
      occs[0] ?? {
        occurrenceKey: `${found.id}::${targetDate}`,
        eventId: found.id,
        event: found,
        occurrenceDate: targetDate,
        endDate: targetDate,
        startTime: null,
        endTime: null,
        allDay: found.allDay !== false,
        isRecurring: Boolean(found.recurrence && found.recurrence.freq !== 'none'),
      };

    setSelectedOccurrence(exact);
    if (window.innerWidth < 1024) {
      setSheetState({ kind: 'view', occurrence: exact });
    }
    onConsumeDeepLink?.();
  }, [deepLinkEventId, deepLinkDate, events, todayStr, onConsumeDeepLink]);

  // Filter base events by unified tag visibility (`hiddenTagIds`) & search query
  const visibleEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      const evTags = ev.tags ?? [];
      if (hiddenTagIds.size > 0 && evTags.length > 0) {
        const allHidden = evTags.every((tid) => hiddenTagIds.has(tid));
        if (allHidden) return false;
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
  }, [events, hiddenTagIds, searchQuery, tagMap]);

  const hasActiveFilters = Boolean(searchQuery.trim()) || hiddenTagIds.size > 0;
  const visibleTags = useMemo(
    () => tags.filter((t) => !hiddenTagIds.has(t.id)),
    [tags, hiddenTagIds],
  );
  const singleFocusedTag =
    hiddenTagIds.size > 0 && visibleTags.length === 1 ? visibleTags[0] : null;

  const handleResetFilters = useCallback(() => {
    haptic(6);
    setSearchQuery('');
    setHiddenTagIds(new Set());
  }, [setSearchQuery, setHiddenTagIds]);

  const anchorParts = useMemo(() => parseDateOnly(anchorDate), [anchorDate]);
  const monthGrid = useMemo(
    () => getMonthGridDates(anchorParts.year, anchorParts.month),
    [anchorParts.year, anchorParts.month],
  );
  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);

  // Expand occurrences covering the visible window (month grid + agenda buffer)
  const windowRange = useMemo(() => {
    const start = monthGrid[0] < weekDates[0] ? monthGrid[0] : weekDates[0];
    const agendaEnd = addDays(anchorDate, 40);
    const monthEnd = monthGrid[monthGrid.length - 1];
    const end = agendaEnd > monthEnd ? agendaEnd : monthEnd;
    return { start, end };
  }, [monthGrid, weekDates, anchorDate]);

  const windowOccurrences = useMemo(
    () => expandAllEvents(visibleEvents, windowRange.start, windowRange.end),
    [visibleEvents, windowRange],
  );

  const byDateMap = useMemo(
    () => groupOccurrencesByDate(windowOccurrences, windowRange.start, windowRange.end),
    [windowOccurrences, windowRange],
  );

  const selectedDayOccurrences = byDateMap.get(selectedDate) ?? [];

  // When searching in Month view yields zero results inside the visible month, find the nearest match date
  const nearestSearchMatchDate = useMemo(() => {
    if (!searchQuery.trim() || visibleEvents.length === 0) return null;
    const monthHasMatch = monthGrid.some((d) => (byDateMap.get(d)?.length ?? 0) > 0);
    if (monthHasMatch) return null;

    const wide = expandAllEvents(visibleEvents, addDays(todayStr, -365), addDays(todayStr, 730));
    if (wide.length === 0) return null;
    const upcoming = wide.find((o) => o.endDate >= todayStr);
    return (upcoming ?? wide[wide.length - 1]).occurrenceDate;
  }, [searchQuery, visibleEvents, monthGrid, byDateMap, todayStr]);

  // Keep selectedOccurrence in sync after edits/deletes
  useEffect(() => {
    if (!selectedOccurrence) return;
    const updated = windowOccurrences.find(
      (o) => o.occurrenceKey === selectedOccurrence.occurrenceKey,
    );
    if (updated) {
      if (updated.event !== selectedOccurrence.event) {
        setSelectedOccurrence(updated);
      }
    } else {
      const stillExists = events.some((e) => e.id === selectedOccurrence.eventId);
      if (!stillExists) setSelectedOccurrence(null);
    }
  }, [windowOccurrences, selectedOccurrence, events]);

  // Busy dates for sidebar mini-month + upcoming 30-day preview
  const upcomingOccurrences = useMemo(
    () => expandAllEvents(visibleEvents, todayStr, addDays(todayStr, 45)),
    [visibleEvents, todayStr],
  );

  const busyDates = useMemo(() => {
    const set = new Set<string>();
    for (const [dateStr, list] of byDateMap.entries()) {
      if (list.length > 0) set.add(dateStr);
    }
    for (const occ of upcomingOccurrences) {
      set.add(occ.occurrenceDate);
    }
    return set;
  }, [byDateMap, upcomingOccurrences]);

  // Navigation handlers
  const handleNavigate = (dir: -1 | 1, isMobile: boolean) => {
    haptic(6);
    if (!isMobile && desktopView === 'week') {
      const next = addDays(anchorDate, dir * 7);
      setAnchorDate(next);
      setSelectedDate(next);
      return;
    }
    if (!isMobile && desktopView === 'day') {
      const next = addDays(anchorDate, dir);
      setAnchorDate(next);
      setSelectedDate(next);
      return;
    }
    const next = shiftMonth(anchorDate, dir);
    setAnchorDate(next);
    setSelectedDate(next);
  };

  const handleJumpToday = () => {
    haptic(8);
    setAnchorDate(todayStr);
    setSelectedDate(todayStr);
  };

  const handleSelectDate = useCallback((dateStr: string) => {
    setSelectedDate(dateStr);
    setAnchorDate(dateStr);
    setSelectedOccurrence(null);
  }, []);

  const handleSelectOccurrence = useCallback((occ: CalendarOccurrence) => {
    setSelectedDate(occ.occurrenceDate);
    setSelectedOccurrence(occ);
    if (window.innerWidth < 1024) {
      setSheetState({ kind: 'view', occurrence: occ });
    }
  }, []);

  const handleCreateAtDate = useCallback(
    (dateStr: string, startTime?: string) => {
      const defaultTagId = singleFocusedTag ? singleFocusedTag.id : tags[0]?.id ?? 'kuliah';
      setSheetState({
        kind: 'create',
        draft: {
          date: dateStr,
          startTime,
          allDay: !startTime,
          defaultTagId,
        },
      });
    },
    [singleFocusedTag, tags],
  );

  const handleToggleTagVisibility = useCallback((tagId: string) => {
    setHiddenTagIds((prev) => {
      const next = new Set(prev);
      if (next.has(tagId)) next.delete(tagId);
      else next.add(tagId);
      return next;
    });
  }, []);

  // Firestore mutations (also keep compact `meta/reminderIndex` synced for Cloudflare 1m cron)
  const handleSaveEvent = async (event: CalendarEventItem) => {
    const isUpdate = events.some((e) => e.id === event.id);
    try {
      await saveFirestoreCalendarEvent(event);
      const nextEvents = isUpdate
        ? events.map((e) => (e.id === event.id ? event : e))
        : [...events, event];
      void syncFirestoreReminderIndex(nextEvents).catch(() => {});
      showToast({
        message: isUpdate ? 'Jadwal diperbarui' : 'Jadwal disimpan',
        tone: 'success',
      });
    } catch (err) {
      showToast({ message: 'Gagal menyimpan jadwal.', tone: 'error' });
      throw err;
    }
  };

  const handleDeleteAll = async (eventId: string) => {
    try {
      await deleteFirestoreCalendarEvent(eventId);
      if (selectedOccurrence?.eventId === eventId) setSelectedOccurrence(null);
      const nextEvents = events.filter((e) => e.id !== eventId);
      void syncFirestoreReminderIndex(nextEvents).catch(() => {});
      showToast({ message: 'Jadwal dihapus', tone: 'default' });
    } catch (err) {
      showToast({ message: 'Gagal menghapus jadwal.', tone: 'error' });
      throw err;
    }
  };

  const handleSkipSingle = async (event: CalendarEventItem, occurrenceDate: string) => {
    try {
      await skipRecurringOccurrence(event, occurrenceDate);
      if (selectedOccurrence?.occurrenceKey === `${event.id}::${occurrenceDate}`) {
        setSelectedOccurrence(null);
      }
      const nextEvents =
        !event.recurrence || event.recurrence.freq === 'none'
          ? events.filter((e) => e.id !== event.id)
          : events.map((e) =>
              e.id === event.id && e.recurrence
                ? {
                    ...e,
                    recurrence: {
                      ...e.recurrence,
                      exdates: Array.from(
                        new Set([...(e.recurrence.exdates ?? []), occurrenceDate]),
                      ).sort(),
                    },
                  }
                : e,
            );
      void syncFirestoreReminderIndex(nextEvents).catch(() => {});
      showToast({ message: 'Tanggal dilewati', tone: 'default' });
    } catch (err) {
      showToast({ message: 'Gagal melewati tanggal.', tone: 'error' });
      throw err;
    }
  };

  const handleCreateTag = async (tag: CalendarTagItem) => {
    try {
      await saveFirestoreCalendarTag(tag);
      showToast({ message: `Tag #${tag.name} dibuat`, tone: 'success' });
    } catch (err) {
      showToast({ message: 'Gagal membuat tag.', tone: 'error' });
      throw err;
    }
  };

  const handleUpdateTag = async (
    existing: CalendarTagItem,
    nextName: string,
    nextColor: CalendarColorKey,
    options?: { isPrivate?: boolean },
  ) => {
    try {
      await updateFirestoreCalendarTag(existing, nextName, nextColor, events, options);
      showToast({ message: `Tag #${nextName} diperbarui`, tone: 'success' });
    } catch (err) {
      showToast({ message: 'Gagal memperbarui tag.', tone: 'error' });
      throw err;
    }
  };

  const handleDeleteTag = async (tagId: string) => {
    try {
      await deleteFirestoreCalendarTag(tagId, events);
      setHiddenTagIds((prev) => {
        if (!prev.has(tagId)) return prev;
        const next = new Set(prev);
        next.delete(tagId);
        return next;
      });
      showToast({ message: `Tag #${tagId} dihapus`, tone: 'default' });
    } catch (err) {
      showToast({ message: 'Gagal menghapus tag.', tone: 'error' });
      throw err;
    }
  };

  const handleImportHolidays = async () => {
    try {
      const count = await importFixedIndonesianHolidays(events, tags);
      showToast({
        message:
          count > 0
            ? `${count} Libur Nasional ditambahkan`
            : 'Semua Libur Nasional sudah tersedia',
        tone: 'success',
      });
      return count;
    } catch (err) {
      showToast({ message: 'Gagal mengimpor libur nasional.', tone: 'error' });
      throw err;
    }
  };

  const desktopTitle =
    desktopView === 'week'
      ? formatWeekRangeId(weekDates)
      : desktopView === 'day'
        ? formatFullDateId(anchorDate)
        : formatMonthYearId(anchorParts.year, anchorParts.month);

  const mobileTitle = formatMonthYearId(anchorParts.year, anchorParts.month);

  return (
    <section className="flex flex-col gap-3.5 pb-12 animate-fade-in">
      {syncError && (
        <div role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-200">
          Firestore Kalender error: {syncError}
        </div>
      )}

      {/* ── TOP ACTION BAR: Add Event (far left) + Edge-to-Edge Search Bar ── */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            haptic(8);
            handleCreateAtDate(selectedDate);
          }}
          aria-label="Tambah jadwal baru"
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-2xl bg-lumos-accent px-4 text-xs font-semibold text-lumos-accent-ink shadow-sm transition-colors hover:bg-lumos-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/60 active:scale-95 sm:text-[13px]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          <span>Jadwal</span>
        </button>

        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            id="calendar-search-input"
            type="text"
            placeholder="Cari jadwal, lokasi, atau #tag…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="min-h-11 w-full rounded-2xl border border-lumos-line/80 bg-lumos-surface/85 pl-10 pr-10 text-base text-zinc-100 placeholder-zinc-500 shadow-panel backdrop-blur-xl transition-colors focus:border-lumos-accent focus:outline-none sm:text-sm"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Hapus pencarian"
              className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            haptic(8);
            setExportOpen(true);
          }}
          aria-label="Export jadwal"
          title="Export jadwal (.ics, Excel, CSV, Markdown, Teks WA, JSON)"
          className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-2xl border border-lumos-line/80 bg-lumos-surface/85 px-3.5 text-xs font-medium text-zinc-200 shadow-panel backdrop-blur-xl transition-colors hover:border-lumos-accent/45 hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95"
        >
          <Download className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Export</span>
        </button>
      </div>

      {/* Active Filter Summary Bar */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-lumos-accent/25 bg-lumos-accent/[0.06] px-3.5 py-2 text-xs text-zinc-300">
          <span className="tabular-nums">
            Menampilkan <strong className="font-semibold text-zinc-100">{visibleEvents.length}</strong> jadwal
            {searchQuery.trim() ? ` untuk "${searchQuery.trim()}"` : ''}
            {hiddenTagIds.size > 0 ? ` · ${hiddenTagIds.size} tag disembunyikan` : ''}
          </span>
          <button
            type="button"
            onClick={handleResetFilters}
            className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-lumos-accent/35 bg-lumos-accent/15 px-2.5 text-[11px] font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
          >
            <span>Reset</span>
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* ── DESKTOP APPLE CALENDAR NAVIGATION & VIEW BAR (`>= 1024px`) ──── */}
      <div className="hidden items-center justify-between gap-3 rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 px-4 py-2.5 shadow-panel backdrop-blur-xl lg:flex">
        {/* Left: Sidebar Toggle + Unified Month Navigation & Today */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              haptic(6);
              setSidebarOpen((v) => !v);
            }}
            aria-label="Toggle sidebar"
            title={sidebarOpen ? 'Sembunyikan sidebar' : 'Tampilkan sidebar'}
            className={cn(
              'grid h-10 w-10 shrink-0 place-items-center rounded-xl border transition-colors',
              sidebarOpen
                ? 'border-lumos-accent/35 bg-lumos-accent/10 text-lumos-accent'
                : 'border-lumos-line bg-lumos-elevated/60 text-zinc-400 hover:text-zinc-200',
            )}
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          {desktopView === 'timeline' ? (
            <h2 className="truncate text-xl font-bold tracking-tight text-zinc-50">
              Timeline Agenda
            </h2>
          ) : (
            <div className="flex min-w-0 items-center gap-2 rounded-xl border border-lumos-line/70 bg-lumos-elevated/45 p-1">
              <button
                type="button"
                onClick={() => handleNavigate(-1, false)}
                aria-label="Periode sebelumnya"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-lumos-surface hover:text-zinc-50 active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <h2 className="min-w-[175px] truncate px-1 text-center text-lg font-bold tracking-tight text-zinc-50 xl:text-xl">
                {desktopTitle}
              </h2>

              <button
                type="button"
                onClick={() => handleNavigate(1, false)}
                aria-label="Periode berikutnya"
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-zinc-300 transition-colors hover:bg-lumos-surface hover:text-zinc-50 active:scale-95"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <span className="h-5 w-px bg-lumos-line/80" aria-hidden="true" />

              <button
                type="button"
                onClick={handleJumpToday}
                className="min-h-9 shrink-0 rounded-lg px-3 text-xs font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/15 active:scale-95"
              >
                Hari Ini
              </button>
            </div>
          )}
        </div>

        {/* Right: Apple Segmented View Switcher */}
        <div
          role="tablist"
          aria-label="Mode tampilan kalender desktop"
          className="flex shrink-0 rounded-xl border border-lumos-line/80 bg-lumos-elevated/70 p-1 text-xs"
        >
          {(
            [
              { id: 'month', label: 'Bulan' },
              { id: 'week', label: 'Minggu' },
              { id: 'day', label: 'Hari' },
              { id: 'timeline', label: 'Timeline' },
            ] as const
          ).map((tab) => {
            const active = desktopView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  haptic(6);
                  setDesktopView(tab.id);
                }}
                className={cn(
                  'min-h-9 rounded-lg px-4 font-medium transition-all',
                  active
                    ? 'bg-lumos-accent/20 text-lumos-accent shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── MOBILE iOS APPLE CALENDAR HEADER (`< 1024px`) ────────────── */}
      <div className="flex flex-col gap-2.5 lg:hidden">
        {/* Unified Month Navigation + Hari Ini in 1 spacious div */}
        {mobileView !== 'timeline' && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 p-1.5 shadow-panel backdrop-blur-xl">
            <div className="flex min-w-0 flex-1 items-center gap-1">
              <button
                type="button"
                onClick={() => handleNavigate(-1, true)}
                aria-label="Bulan sebelumnya"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-lumos-line/80 bg-lumos-elevated/60 text-zinc-200 active:scale-95"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <h2 className="min-w-0 flex-1 truncate px-1 text-center text-lg font-bold tracking-tight text-zinc-50">
                {mobileTitle}
              </h2>

              <button
                type="button"
                onClick={() => handleNavigate(1, true)}
                aria-label="Bulan berikutnya"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-lumos-line/80 bg-lumos-elevated/60 text-zinc-200 active:scale-95"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <span className="h-6 w-px shrink-0 bg-lumos-line/70" aria-hidden="true" />

            <button
              type="button"
              onClick={handleJumpToday}
              className="min-h-10 shrink-0 rounded-xl border border-lumos-accent/35 bg-lumos-accent/[0.12] px-3 text-xs font-semibold text-lumos-accent active:scale-95"
            >
              Hari Ini
            </button>
          </div>
        )}

        {/* 40px Segmented Switcher (`Bulan | Agenda | Timeline`) */}
        <div
          role="tablist"
          aria-label="Mode tampilan kalender mobile"
          className="grid grid-cols-3 gap-1 rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-1"
        >
          {(
            [
              { id: 'month', label: 'Bulan' },
              { id: 'agenda', label: 'Agenda' },
              { id: 'timeline', label: 'Timeline' },
            ] as const
          ).map((tab) => {
            const active = mobileView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  haptic(8);
                  setMobileView(tab.id);
                }}
                className={cn(
                  'min-h-10 rounded-xl text-[13px] font-medium transition-all active:scale-[0.97]',
                  active
                    ? 'bg-lumos-accent/[0.18] text-lumos-accent shadow-sm ring-1 ring-inset ring-lumos-accent/30'
                    : 'text-zinc-400',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 1 Single Collapsible Mobile Tag Element (synced with desktop `hiddenTagIds`) */}
        {mobileView !== 'timeline' && (() => {
          const activeMobileSw = singleFocusedTag ? getSwatch(singleFocusedTag.color) : null;
          const isAllVisible = hiddenTagIds.size === 0;
          return (
            <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/80 p-1.5">
              <button
                type="button"
                aria-expanded={mobileTagsOpen}
                onClick={() => {
                  haptic(6);
                  setMobileTagsOpen((v) => !v);
                }}
                className={cn(
                  'flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50',
                  singleFocusedTag && activeMobileSw
                    ? activeMobileSw.chipActive
                    : !isAllVisible
                      ? 'border border-lumos-accent/35 bg-lumos-accent/10 text-lumos-accent'
                      : 'text-zinc-300 hover:bg-lumos-elevated/60',
                )}
              >
                <span className="flex items-center gap-2 truncate">
                  {singleFocusedTag && activeMobileSw ? (
                    <>
                      <span className={cn('h-2 w-2 shrink-0 rounded-full', activeMobileSw.dot)} />
                      <span className="font-semibold">Tag: #{singleFocusedTag.name}</span>
                    </>
                  ) : (
                    <>
                      <Tag className="h-3.5 w-3.5 shrink-0 text-lumos-accent" />
                      <span>Tags</span>
                      <span className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-300">
                        {visibleTags.length}/{tags.length}
                      </span>
                    </>
                  )}
                </span>
                <ChevronDown
                  className={cn(
                    'h-4 w-4 shrink-0 opacity-75 transition-transform duration-150',
                    mobileTagsOpen && 'rotate-180',
                  )}
                />
              </button>

              {mobileTagsOpen && (
                <div className="mt-2 space-y-2.5 border-t border-lumos-line/50 px-1.5 pb-1.5 pt-2.5 animate-fade-in">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        haptic(6);
                        setHiddenTagIds(new Set());
                        setMobileTagsOpen(false);
                      }}
                      className={cn(
                        'flex min-h-9 items-center rounded-full border px-3.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95',
                        isAllVisible
                          ? 'border-lumos-accent/40 bg-lumos-accent/15 text-lumos-accent'
                          : 'border-lumos-line bg-lumos-elevated/60 text-zinc-400',
                      )}
                    >
                      Semua
                    </button>

                    {tags.map((tag) => {
                      const sw = getSwatch(tag.color);
                      const isVisible = !hiddenTagIds.has(tag.id);
                      const isSoleFocused = singleFocusedTag?.id === tag.id;
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => {
                            haptic(6);
                            if (isSoleFocused) {
                              setHiddenTagIds(new Set());
                            } else {
                              setHiddenTagIds(
                                new Set(tags.filter((t) => t.id !== tag.id).map((t) => t.id)),
                              );
                            }
                            setMobileTagsOpen(false);
                          }}
                          className={cn(
                            'flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95',
                            isSoleFocused
                              ? sw.chipActive
                              : isVisible && !isAllVisible
                                ? 'border-lumos-accent/35 bg-lumos-surface text-zinc-200'
                                : isVisible
                                  ? 'border-lumos-line bg-lumos-elevated/50 text-zinc-300'
                                  : 'border-lumos-line/50 bg-lumos-surface/40 text-zinc-500 line-through opacity-70',
                          )}
                        >
                          <span className={cn('h-2 w-2 rounded-full', sw.dot)} />
                          <span>#{tag.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      haptic(8);
                      setMobileTagsOpen(false);
                      setTagManagerState({ open: true });
                    }}
                    className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-lumos-line-strong bg-lumos-elevated/40 text-xs font-medium text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-[0.98]"
                  >
                    <Settings2 className="h-3.5 w-3.5 text-lumos-accent" />
                    <span>Kelola Tag &amp; Libur RI</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* ── DESKTOP 3-PANE WORKSPACE (`>= 1024px`) ───────────────────── */}
      <div className="hidden items-start gap-4 lg:flex">
        {sidebarOpen && (
          <CalendarSidebar
            todayStr={todayStr}
            selectedDate={selectedDate}
            anchorDate={anchorDate}
            tags={tags}
            tagMap={tagMap}
            events={events}
            hiddenTagIds={hiddenTagIds}
            busyDates={busyDates}
            upcoming={upcomingOccurrences}
            onSelectDate={handleSelectDate}
            onToggleTagVisibility={handleToggleTagVisibility}
            onShowAllTags={() => setHiddenTagIds(new Set())}
            onOpenTagManager={(editTagId) => setTagManagerState({ open: true, editTagId })}
            onSelectOccurrence={handleSelectOccurrence}
          />
        )}

        <div className="min-w-0 flex-1">
          {desktopView === 'month' && (
            <MonthGrid
              year={anchorParts.year}
              month={anchorParts.month}
              todayStr={todayStr}
              selectedDate={selectedDate}
              occurrences={windowOccurrences}
              tagMap={tagMap}
              nearestMatchDate={nearestSearchMatchDate}
              onJumpToDate={handleSelectDate}
              onSelectDate={handleSelectDate}
              onSelectOccurrence={handleSelectOccurrence}
              onCreateAtDate={(d) => handleCreateAtDate(d)}
            />
          )}

          {desktopView === 'week' && (
            <TimeGrid
              dates={weekDates}
              todayStr={todayStr}
              occurrences={windowOccurrences}
              tagMap={tagMap}
              onSelectOccurrence={handleSelectOccurrence}
              onCreateAtSlot={(d, t) => handleCreateAtDate(d, t)}
            />
          )}

          {desktopView === 'day' && (
            <TimeGrid
              dates={[anchorDate]}
              todayStr={todayStr}
              occurrences={windowOccurrences}
              tagMap={tagMap}
              onSelectOccurrence={handleSelectOccurrence}
              onCreateAtSlot={(d, t) => handleCreateAtDate(d, t)}
            />
          )}

          {desktopView === 'timeline' && (
            <TimelineView
              todayStr={todayStr}
              events={events}
              tags={tags}
              tagMap={tagMap}
              hiddenTagIds={hiddenTagIds}
              searchQuery={searchQuery}
              hasActiveFilters={hasActiveFilters}
              onResetFilters={handleResetFilters}
              onSelectOccurrence={handleSelectOccurrence}
              onEditEvent={(ev) => setSheetState({ kind: 'edit', event: ev })}
              onCreateEvent={(defaultTagId) =>
                setSheetState({
                  kind: 'create',
                  draft: { date: todayStr, allDay: true, defaultTagId },
                })
              }
              onOpenTagManager={() => setTagManagerState({ open: true })}
            />
          )}
        </div>

        {/* Right Inspector Panel (shown in Month/Week/Day, or when inspecting from Timeline) */}
        {(desktopView !== 'timeline' || selectedOccurrence !== null) && (
          <DesktopDayInspector
            selectedDate={selectedDate}
            dayOccurrences={selectedDayOccurrences}
            selectedOccurrence={selectedOccurrence}
            tagMap={tagMap}
            onSelectOccurrence={setSelectedOccurrence}
            onCreateAtDate={(d) => handleCreateAtDate(d)}
            onEditEvent={(ev) => setSheetState({ kind: 'edit', event: ev })}
            onDeleteAll={handleDeleteAll}
            onSkipSingle={handleSkipSingle}
          />
        )}
      </div>

      {/* ── MOBILE SINGLE-COLUMN WORKSPACE (`< 1024px`) ──────────────── */}
      <div className="lg:hidden">
        {mobileView === 'month' && (
          <MonthGrid
            year={anchorParts.year}
            month={anchorParts.month}
            todayStr={todayStr}
            selectedDate={selectedDate}
            occurrences={windowOccurrences}
            tagMap={tagMap}
            nearestMatchDate={nearestSearchMatchDate}
            onJumpToDate={handleSelectDate}
            onSelectDate={handleSelectDate}
            onSelectOccurrence={handleSelectOccurrence}
            onCreateAtDate={(d) => handleCreateAtDate(d)}
          />
        )}

        {mobileView === 'agenda' && (
          <AgendaView
            startDate={anchorDate}
            todayStr={todayStr}
            occurrences={windowOccurrences}
            tagMap={tagMap}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={handleResetFilters}
            onSelectOccurrence={handleSelectOccurrence}
            onCreateAtDate={(d) => handleCreateAtDate(d)}
          />
        )}

        {mobileView === 'timeline' && (
          <TimelineView
            todayStr={todayStr}
            events={events}
            tags={tags}
            tagMap={tagMap}
            hiddenTagIds={hiddenTagIds}
            searchQuery={searchQuery}
            hasActiveFilters={hasActiveFilters}
            onResetFilters={handleResetFilters}
            onSelectOccurrence={handleSelectOccurrence}
            onEditEvent={(ev) => setSheetState({ kind: 'edit', event: ev })}
            onCreateEvent={(defaultTagId) =>
              setSheetState({
                kind: 'create',
                draft: { date: todayStr, allDay: true, defaultTagId },
              })
            }
            onOpenTagManager={() => setTagManagerState({ open: true })}
          />
        )}
      </div>

      {/* ── EVENT VIEW / CREATE / EDIT SHEET ─────────────────────────── */}
      {sheetState.kind !== 'closed' && (
        <EventModalSheet
          key={
            sheetState.kind === 'edit'
              ? `edit-${sheetState.event.id}`
              : sheetState.kind === 'view'
                ? `view-${sheetState.occurrence.occurrenceKey}`
                : `create-${sheetState.draft.date}-${sheetState.draft.startTime ?? 'allday'}`
          }
          mode={sheetState.kind}
          occurrence={sheetState.kind === 'view' ? sheetState.occurrence : null}
          editingEvent={sheetState.kind === 'edit' ? sheetState.event : null}
          draftInitial={sheetState.kind === 'create' ? sheetState.draft : null}
          tags={tags}
          tagMap={tagMap}
          onClose={() => setSheetState({ kind: 'closed' })}
          onSwitchToEdit={(ev) => setSheetState({ kind: 'edit', event: ev })}
          onOpenTagManager={() => setTagManagerState({ open: true })}
          onSave={handleSaveEvent}
          onDeleteAll={handleDeleteAll}
          onSkipSingle={handleSkipSingle}
        />
      )}

      {/* ── MANUAL TAG CRUD SHEET ────────────────────────────────────── */}
      {tagManagerState.open && (
        <TagManagerSheet
          tags={tags}
          events={events}
          initialEditTagId={tagManagerState.editTagId}
          onClose={() => setTagManagerState({ open: false })}
          onCreateTag={handleCreateTag}
          onUpdateTag={handleUpdateTag}
          onDeleteTag={handleDeleteTag}
          onImportHolidays={handleImportHolidays}
        />
      )}

      {/* ── SELECTIVE MULTI-FORMAT EXPORT SHEET ──────────────────────── */}
      {exportOpen && (
        <ExportScheduleSheet
          events={events}
          tags={tags}
          tagsHydrated={tagsHydrated}
          activeCalendarTagIds={visibleTags.map((t) => t.id)}
          onClose={() => setExportOpen(false)}
        />
      )}
    </section>
  );
}
