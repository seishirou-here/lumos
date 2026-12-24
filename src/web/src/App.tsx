import { Calendar as CalendarIcon, MessageSquareText, Sun } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { buildScheduleDraftFromMemo } from '@shared/memoDateParser';
import { formatLocalDate } from '@shared/recurrence';
import { isValidIsoDate } from '@shared/safeUrl';
import {
  isAgyTag,
  parseShareTargetFromLocation,
  type SharedPayload,
} from '@shared/shareTarget';
import type {
  CalendarEventItem,
  CalendarOccurrence,
  CalendarTagItem,
  MemoItem,
} from '@shared/types';

import { AuthGate } from './components/AuthGate';
import {
  CalendarView,
  createInitialCalendarViewState,
  type CalendarViewState,
} from './components/CalendarView';
import type { EventDraftInitial } from './components/calendar/EventModalSheet';
import { Composer } from './components/Composer';
import { Header, type ConnectionStatus } from './components/Header';
import {
  DEFAULT_MEMO_FILTER_STATE,
  MemoStream,
  type MemoStreamFilterState,
} from './components/MemoStream';
import { ShareTargetSheet } from './components/ShareTargetSheet';
import { ToastViewport } from './components/ToastViewport';
import { TodayView } from './components/TodayView';
import { DEFAULT_CALENDAR_TAGS } from './lib/calendarColors';
import {
  subscribeCalendarEvents,
  subscribeCalendarTags,
} from './lib/firestoreCalendar';
import {
  createFirestoreMemo,
  emptyFirestoreTrash,
  permanentDeleteFirestoreMemo,
  restoreFirestoreMemo,
  setFirestoreMemoArchived,
  softDeleteFirestoreMemo,
  subscribeMemos,
  toggleFirestoreMemoComplete,
  toggleFirestoreMemoPin,
  updateFirestoreMemoContent,
} from './lib/firestoreMemos';
import {
  clearPendingShare,
  readPendingShare,
  savePendingShare,
} from './lib/shareTargetStorage';
import { showToast } from './lib/toast';
import { isAnyModalOpen } from './lib/useModalDialog';
import { cn, createMemoId, extractTags, haptic } from './lib/utils';

type WorkspaceTab = 'today' | 'stream' | 'calendar';

function parseDeepLink(): {
  tab: WorkspaceTab | null;
  eventId: string | null;
  date: string | null;
} {
  try {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');
    const tab: WorkspaceTab | null =
      tabParam === 'calendar'
        ? 'calendar'
        : tabParam === 'stream' || tabParam === 'memos'
          ? 'stream'
          : tabParam === 'today'
            ? 'today'
            : null;
    const rawDate = params.get('date');
    return {
      tab,
      eventId: params.get('event'),
      date: isValidIsoDate(rawDate) ? rawDate : null,
    };
  } catch {
    return { tab: null, eventId: null, date: null };
  }
}

function readInitialShareTarget(): SharedPayload | null {
  try {
    const parsed = parseShareTargetFromLocation(
      window.location.pathname,
      window.location.search,
    );
    if (parsed.isShareRoute) {
      return parsed.payload;
    }
    return readPendingShare();
  } catch {
    return null;
  }
}

interface LumosWorkspaceProps {
  onSignOut: () => Promise<void>;
  pendingShare: SharedPayload | null;
  onClearPendingShare: () => void;
}

function LumosWorkspace({
  onSignOut,
  pendingShare,
  onClearPendingShare,
}: LumosWorkspaceProps) {
  const initialLink = parseDeepLink();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialLink.tab ?? 'today');
  const [deepLinkEventId, setDeepLinkEventId] = useState<string | null>(initialLink.eventId);
  const [deepLinkDate, setDeepLinkDate] = useState<string | null>(initialLink.date);
  const [pendingCalendarDraft, setPendingCalendarDraft] = useState<EventDraftInitial | null>(null);

  const [memos, setMemos] = useState<MemoItem[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [calendarTags, setCalendarTags] = useState<CalendarTagItem[]>(DEFAULT_CALENDAR_TAGS);
  const [calendarTagsHydrated, setCalendarTagsHydrated] = useState(false);
  const [calendarSyncError, setCalendarSyncError] = useState<string | null>(null);

  const [selectedTag, setSelectedTag] = useState<string | undefined>(undefined);
  const [memoFilterState, setMemoFilterState] = useState<MemoStreamFilterState>(
    DEFAULT_MEMO_FILTER_STATE,
  );
  const [calendarViewState, setCalendarViewState] = useState<CalendarViewState>(() =>
    createInitialCalendarViewState(formatLocalDate(new Date(), 'Asia/Jakarta')),
  );
  const [isHydrating, setIsHydrating] = useState(true);
  const [hasPendingWrites, setHasPendingWrites] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    const syncFromUrl = () => {
      const parsed = parseDeepLink();
      if (parsed.tab) setActiveTab(parsed.tab);
      if (parsed.eventId) setDeepLinkEventId(parsed.eventId);
      if (parsed.date) setDeepLinkDate(parsed.date);
    };
    window.addEventListener('popstate', syncFromUrl);
    return () => window.removeEventListener('popstate', syncFromUrl);
  }, []);

  const handleConsumeDeepLink = useCallback(() => {
    setDeepLinkEventId(null);
    setDeepLinkDate(null);
    if (window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleConsumeCalendarDraft = useCallback(() => {
    setPendingCalendarDraft(null);
  }, []);

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const isPermissionError = (err: Error): boolean => {
      const code = (err as Error & { code?: string }).code ?? '';
      return (
        code === 'permission-denied' ||
        code === 'unauthenticated' ||
        /permission|insufficient/i.test(err.message)
      );
    };

    const unsubMemos = subscribeMemos(
      (cloudMemos, pendingWrites) => {
        setMemos(cloudMemos);
        setHasPendingWrites(pendingWrites);
        setIsHydrating(false);
        setSyncError(null);
      },
      (error) => {
        console.error('Lumos: Firestore subscription failed.', error);
        if (isPermissionError(error)) {
          setMemos([]);
        }
        setSyncError(error.message);
        setIsHydrating(false);
      },
    );

    const unsubEvents = subscribeCalendarEvents(
      (cloudEvents) => {
        setCalendarEvents(cloudEvents);
        setCalendarSyncError(null);
      },
      (error) => {
        console.error('Lumos Calendar: failed to subscribe to events.', error);
        if (isPermissionError(error)) {
          setCalendarEvents([]);
        }
        setCalendarSyncError(error.message);
      },
    );

    const unsubTags = subscribeCalendarTags(
      (cloudTags) => {
        setCalendarTags(cloudTags);
        setCalendarTagsHydrated(true);
      },
      (error) => {
        console.error('Lumos Calendar: failed to subscribe to tags.', error);
        if (isPermissionError(error)) {
          setCalendarTags(DEFAULT_CALENDAR_TAGS);
        }
      },
    );

    return () => {
      unsubMemos();
      unsubEvents();
      unsubTags();
    };
  }, []);

  const handleDump = useCallback(
    async (
      content: string,
      options?: { fromToday?: boolean; silentSuccessToast?: boolean },
    ) => {
      const tags = extractTags(content);
      const hasAgyTag = tags.some(isAgyTag);
      const now = Date.now();

      const memo: MemoItem = {
        id: createMemoId(),
        content,
        createdAt: now,
        status: 'pending',
        completed: false,
        archived: false,
        ...(tags.length > 0 ? { tags } : {}),
        ...(hasAgyTag ? { agyStatus: 'pending' as const, agyUpdatedAt: now } : {}),
      };

      try {
        await createFirestoreMemo(memo);
        if (!options?.silentSuccessToast && (options?.fromToday || window.scrollY > 120)) {
          showToast({ message: 'Memo tersimpan', tone: 'success', durationMs: 2400 });
        }
      } catch (error) {
        console.error('Lumos: failed to write memo to Firestore.', error);
        showToast({ message: 'Gagal menyimpan memo. Coba lagi.', tone: 'error' });
        throw error;
      }
    },
    [],
  );

  const handleSaveSharedMemo = useCallback(
    async (content: string, isAgy: boolean) => {
      await handleDump(content, { silentSuccessToast: true });
      onClearPendingShare();
      setSelectedTag(isAgy ? 'agy' : undefined);
      setActiveTab('stream');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast({
        message: isAgy ? 'Tersimpan ke inbox #agy' : 'Share tersimpan ke Memos',
        tone: 'success',
        durationMs: 2800,
      });
    },
    [handleDump, onClearPendingShare],
  );

  const handleEditMemo = useCallback(async (id: string, nextContent: string, memo: MemoItem) => {
    await updateFirestoreMemoContent(id, nextContent, memo);
  }, []);

  const handleTogglePin = useCallback(async (id: string, pinned: boolean) => {
    try {
      await toggleFirestoreMemoPin(id, pinned);
      showToast({
        message: pinned ? 'Memo disematkan' : 'Sematan dilepas',
        tone: 'default',
        durationMs: 2400,
      });
    } catch (error) {
      console.error('Lumos: failed to update pin state.', error);
      showToast({ message: 'Gagal mengubah sematan memo.', tone: 'error' });
    }
  }, []);

  const handleToggleComplete = useCallback(async (id: string, completed: boolean) => {
    try {
      await toggleFirestoreMemoComplete(id, completed);
      showToast({
        message: completed ? 'Memo ditandai selesai' : 'Memo dibuka kembali',
        tone: 'success',
        actionLabel: 'Urungkan',
        onAction: async () => {
          await toggleFirestoreMemoComplete(id, !completed);
        },
      });
    } catch (error) {
      console.error('Lumos: failed to update completed state.', error);
      showToast({ message: 'Gagal mengubah status memo.', tone: 'error' });
    }
  }, []);

  const handleArchiveMemo = useCallback(async (id: string, archived: boolean) => {
    try {
      await setFirestoreMemoArchived(id, archived);
      showToast({
        message: archived ? 'Memo diarsipkan' : 'Memo dikembalikan dari arsip',
        tone: 'default',
        actionLabel: 'Urungkan',
        onAction: async () => {
          await setFirestoreMemoArchived(id, !archived);
        },
      });
    } catch (error) {
      console.error('Lumos: failed to update archive state.', error);
      showToast({ message: 'Gagal mengubah status arsip.', tone: 'error' });
    }
  }, []);

  const handleDeleteMemo = useCallback(async (id: string) => {
    try {
      await softDeleteFirestoreMemo(id);
      showToast({
        message: 'Dipindahkan ke Sampah',
        tone: 'default',
        actionLabel: 'Urungkan',
        onAction: async () => {
          await restoreFirestoreMemo(id);
        },
      });
    } catch (error) {
      console.error('Lumos: failed to move memo to trash.', error);
      showToast({ message: 'Gagal memindahkan ke Sampah.', tone: 'error' });
    }
  }, []);

  const handleRestoreMemo = useCallback(async (id: string) => {
    try {
      await restoreFirestoreMemo(id);
      showToast({ message: 'Memo dipulihkan', tone: 'success' });
    } catch (error) {
      console.error('Lumos: failed to restore memo from trash.', error);
      showToast({ message: 'Gagal memulihkan memo.', tone: 'error' });
    }
  }, []);

  const handlePermanentDeleteMemo = useCallback(async (id: string) => {
    try {
      await permanentDeleteFirestoreMemo(id);
      showToast({ message: 'Memo dihapus permanen', tone: 'default' });
    } catch (error) {
      console.error('Lumos: failed to permanently delete memo.', error);
      showToast({ message: 'Gagal menghapus memo permanen.', tone: 'error' });
    }
  }, []);

  const handleEmptyTrash = useCallback(async (trashIds: string[]) => {
    try {
      await emptyFirestoreTrash(trashIds);
      showToast({
        message: `${trashIds.length} memo di Sampah dikosongkan`,
        tone: 'default',
      });
    } catch (error) {
      console.error('Lumos: failed to empty trash.', error);
      showToast({ message: 'Gagal mengosongkan Sampah.', tone: 'error' });
    }
  }, []);

  const handlePromoteMemoToCalendar = useCallback(
    (memo: MemoItem) => {
      const todayWib = formatLocalDate(new Date(), 'Asia/Jakarta');
      const draft = buildScheduleDraftFromMemo(
        memo,
        todayWib,
        calendarTags.map((t) => t.id),
      );
      setPendingCalendarDraft({
        date: draft.startDate,
        startTime: draft.startTime ?? undefined,
        allDay: draft.allDay,
        title: draft.title,
        description: draft.description,
        tags: draft.tags,
      });
      setActiveTab('calendar');
    },
    [calendarTags],
  );

  const handleOpenNewEventForDate = useCallback((dateStr: string) => {
    setPendingCalendarDraft({ date: dateStr, allDay: false, startTime: '09:00' });
    setActiveTab('calendar');
  }, []);

  const handleOpenCalendarEvent = useCallback((occ: CalendarOccurrence) => {
    setDeepLinkEventId(occ.eventId);
    setDeepLinkDate(occ.occurrenceDate);
    setActiveTab('calendar');
  }, []);

  const switchTab = useCallback((nextTab: WorkspaceTab) => {
    setActiveTab(nextTab);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Global keyboard shortcuts (ignored inside inputs or while a modal dialog is open)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isAnyModalOpen()) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
          return;
        }
      }

      if (event.key === '1') {
        event.preventDefault();
        switchTab('today');
      } else if (event.key === '2') {
        event.preventDefault();
        switchTab('stream');
      } else if (event.key === '3') {
        event.preventDefault();
        switchTab('calendar');
      } else if (event.key === '/') {
        event.preventDefault();
        if (activeTab === 'calendar') {
          document.getElementById('calendar-search-input')?.focus();
        } else if (activeTab === 'stream') {
          document.getElementById('memo-search-input')?.focus();
        } else {
          switchTab('stream');
          window.setTimeout(() => {
            document.getElementById('memo-search-input')?.focus();
          }, 60);
        }
      } else if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        if (activeTab === 'today') {
          document.getElementById('today-quick-dump')?.focus();
        } else if (activeTab === 'stream') {
          document.getElementById('memo-composer')?.focus();
        } else {
          setPendingCalendarDraft({
            date: calendarViewState.selectedDate,
            allDay: true,
          });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, switchTab, calendarViewState.selectedDate]);

  const availableComposerTags = useMemo(() => {
    const tagSet = new Set<string>(['agy']);
    for (const memo of memos) {
      if (memo.deletedAt) continue;
      for (const tag of memo.tags ?? []) {
        if (tag) tagSet.add(tag.toLowerCase());
      }
    }
    for (const calTag of calendarTags) {
      if (calTag.id) tagSet.add(calTag.id.toLowerCase());
    }
    return Array.from(tagSet).sort((a, b) => (a === 'agy' ? -1 : b === 'agy' ? 1 : a.localeCompare(b)));
  }, [memos, calendarTags]);

  const pendingCount = memos.reduce(
    (count, memo) => (memo.status === 'synced' ? count : count + 1),
    0,
  );

  const agyPendingCount = memos.reduce(
    (count, memo) =>
      !memo.deletedAt && !memo.archived && memo.agyStatus === 'pending' ? count + 1 : count,
    0,
  );

  const connection: ConnectionStatus = isHydrating
    ? 'checking'
    : !isOnline
      ? 'offline'
      : 'online';

  return (
    <div className="relative min-h-dvh overflow-x-hidden bg-lumos-bg transition-colors duration-300">
      <div
        aria-hidden="true"
        className="ambient-glow pointer-events-none fixed inset-x-0 top-0 h-[420px]"
      />
      <div aria-hidden="true" className="grain pointer-events-none fixed inset-0" />

      <div
        className={cn(
          'relative z-10 mx-auto flex min-h-dvh w-full flex-col px-4 transition-[max-width] duration-300 sm:px-6',
          activeTab === 'calendar'
            ? 'max-w-xl lg:max-w-[1380px]'
            : activeTab === 'today'
              ? 'max-w-xl lg:max-w-4xl'
              : 'max-w-xl',
        )}
      >
        <Header
          status={connection}
          pendingCount={pendingCount}
          agyPendingCount={agyPendingCount}
          isSyncing={isOnline && hasPendingWrites}
          onSelectAgyTag={() => {
            setSelectedTag((prev) => (prev === 'agy' ? undefined : 'agy'));
            switchTab('stream');
          }}
          onSignOut={() => void onSignOut()}
        />

        {syncError && (
          <div role="alert" className="mb-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            Firestore error: {syncError}
          </div>
        )}

        {/* Primary 3-Tab Switcher: Hari Ini | Memos | Kalender (44px touch targets) */}
        <div
          role="tablist"
          aria-label="Tampilan"
          className="mb-4 grid grid-cols-3 gap-1 rounded-2xl border border-lumos-line/60 bg-lumos-surface/80 p-1 shadow-sm backdrop-blur-md sm:mx-auto sm:w-[420px]"
        >
          {(
            [
              { id: 'today', label: 'Hari Ini', Icon: Sun },
              { id: 'stream', label: 'Memos', Icon: MessageSquareText },
              { id: 'calendar', label: 'Kalender', Icon: CalendarIcon },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  haptic(8);
                  switchTab(id);
                }}
                className={cn(
                  'flex min-h-11 items-center justify-center gap-1.5 rounded-xl border text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-[0.97] sm:text-sm',
                  isActive
                    ? 'border-lumos-accent/30 bg-lumos-accent/15 text-lumos-accent shadow-sm'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200 active:bg-lumos-elevated',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <main className="flex-1">
          {activeTab === 'today' ? (
            <TodayView
              memos={memos}
              events={calendarEvents}
              tags={calendarTags}
              agyPendingCount={agyPendingCount}
              isHydrating={isHydrating}
              onQuickDump={(content) => handleDump(content, { fromToday: true })}
              onEditMemo={handleEditMemo}
              onTogglePin={handleTogglePin}
              onToggleComplete={handleToggleComplete}
              onArchiveMemo={handleArchiveMemo}
              onDeleteMemo={handleDeleteMemo}
              onPromoteToCalendar={handlePromoteMemoToCalendar}
              onOpenNewEvent={handleOpenNewEventForDate}
              onOpenCalendarEvent={handleOpenCalendarEvent}
              onGoToMemos={(tag) => {
                setSelectedTag(tag);
                switchTab('stream');
              }}
              onGoToCalendar={() => switchTab('calendar')}
            />
          ) : activeTab === 'stream' ? (
            <>
              <Composer
                onSubmit={(content) => handleDump(content)}
                availableTags={availableComposerTags}
              />
              <MemoStream
                memos={memos}
                isLoading={isHydrating}
                selectedTag={selectedTag}
                onSelectTag={setSelectedTag}
                filterState={memoFilterState}
                onFilterStateChange={setMemoFilterState}
                onEdit={handleEditMemo}
                onTogglePin={handleTogglePin}
                onToggleComplete={handleToggleComplete}
                onArchive={handleArchiveMemo}
                onDelete={handleDeleteMemo}
                onRestore={handleRestoreMemo}
                onPermanentDelete={handlePermanentDeleteMemo}
                onEmptyTrash={handleEmptyTrash}
                onPromoteToCalendar={handlePromoteMemoToCalendar}
              />
            </>
          ) : (
            <CalendarView
              sharedEvents={calendarEvents}
              sharedTags={calendarTags}
              sharedTagsHydrated={calendarTagsHydrated}
              sharedSyncError={calendarSyncError}
              viewState={calendarViewState}
              onViewStateChange={setCalendarViewState}
              deepLinkEventId={deepLinkEventId}
              deepLinkDate={deepLinkDate}
              onConsumeDeepLink={handleConsumeDeepLink}
              pendingDraft={pendingCalendarDraft}
              onConsumeDraft={handleConsumeCalendarDraft}
            />
          )}
        </main>

        <footer
          className={cn(
            'pt-2 text-center text-[10px] tracking-wide text-zinc-500',
            activeTab === 'stream' ? 'pb-dock' : 'pb-safe',
          )}
        >
          Cloud Firestore · Offline-first · #agy inbox · 30 hari sampah
        </footer>
      </div>

      <ToastViewport isComposerDocked={activeTab === 'stream'} />

      {pendingShare && (
        <ShareTargetSheet
          payload={pendingShare}
          onSave={handleSaveSharedMemo}
          onDismiss={onClearPendingShare}
        />
      )}
    </div>
  );
}

export default function App() {
  const [pendingShare, setPendingShare] = useState<SharedPayload | null>(() =>
    readInitialShareTarget(),
  );

  useEffect(() => {
    const syncShareFromLocation = () => {
      const parsed = parseShareTargetFromLocation(
        window.location.pathname,
        window.location.search,
      );
      if (!parsed.isShareRoute) return;
      window.history.replaceState({}, '', '/');
      if (parsed.payload) {
        savePendingShare(parsed.payload);
        setPendingShare(parsed.payload);
      }
    };

    syncShareFromLocation();
    window.addEventListener('popstate', syncShareFromLocation);
    return () => window.removeEventListener('popstate', syncShareFromLocation);
  }, []);

  const handleClearPendingShare = useCallback(() => {
    clearPendingShare();
    setPendingShare(null);
  }, []);

  return (
    <AuthGate
      hasPendingShare={pendingShare !== null}
      pendingShareSource={pendingShare?.sourceLabel ?? null}
    >
      {(_user, onSignOut) => (
        <LumosWorkspace
          onSignOut={onSignOut}
          pendingShare={pendingShare}
          onClearPendingShare={handleClearPendingShare}
        />
      )}
    </AuthGate>
  );
}
