import {
  Archive,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronDown,
  Filter,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { addDays, formatDateDDMMYYYY, formatLocalDate } from '@shared/recurrence';
import type { MemoItem } from '@shared/types';

import { useCurrentDate } from '../lib/useCurrentDate';
import { cn, haptic } from '../lib/utils';
import { MemoCard } from './MemoCard';

export type StreamTab = 'active' | 'completed' | 'all' | 'archived' | 'trash';
export type DateFilterPreset = 'all' | 'today' | '7d' | 'month' | 'custom';

export interface MemoStreamFilterState {
  tab: StreamTab;
  searchQuery: string;
  datePreset: DateFilterPreset;
  dateFrom: string;
  dateTo: string;
  tagsExpanded: boolean;
}

export const DEFAULT_MEMO_FILTER_STATE: MemoStreamFilterState = {
  tab: 'active',
  searchQuery: '',
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  tagsExpanded: false,
};

interface MemoStreamProps {
  memos: MemoItem[];
  isLoading?: boolean;
  selectedTag?: string;
  onSelectTag?: (tag: string | undefined) => void;
  filterState?: MemoStreamFilterState;
  onFilterStateChange?: (next: MemoStreamFilterState) => void;
  onEdit?: (id: string, nextContent: string, memo: MemoItem) => Promise<void> | void;
  onTogglePin?: (id: string, pinned: boolean) => void;
  onToggleComplete?: (id: string, completed: boolean) => void;
  onArchive?: (id: string, archived: boolean) => void;
  onDelete?: (id: string) => void;
  onRestore?: (id: string) => void;
  onPermanentDelete?: (id: string) => void;
  onEmptyTrash?: (trashIds: string[]) => Promise<void> | void;
  onPromoteToCalendar?: (memo: MemoItem) => void;
}

function StreamSkeleton() {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      {[0, 1].map((item) => (
        <div
          key={item}
          className="animate-soft-pulse rounded-2xl border border-lumos-line/70 bg-lumos-surface/50 p-4"
        >
          <div className="mb-3 flex items-center justify-between">
            <div className="h-2.5 w-16 rounded-full bg-lumos-line/60" />
            <div className="h-4 w-16 rounded-full bg-lumos-line/40" />
          </div>
          <div className="h-3 w-11/12 rounded-full bg-lumos-line/60" />
          <div className="mt-2 h-3 w-2/3 rounded-full bg-lumos-line/40" />
        </div>
      ))}
    </div>
  );
}

function EmptyStream({
  tab,
  hasAnyMemo,
  hasTagFilter,
  hasSearchOrDateFilter,
  onResetAllFilters,
}: {
  tab: StreamTab;
  hasAnyMemo: boolean;
  hasTagFilter: boolean;
  hasSearchOrDateFilter: boolean;
  onResetAllFilters?: () => void;
}) {
  let title = 'Belum ada memo';
  let desc = 'Tulis ide atau catatan di atas. Offline-first · tersinkronisasi ke Cloud Firestore.';

  if (hasSearchOrDateFilter) {
    title = 'Tidak ada memo yang cocok';
    desc = 'Coba ubah kata kunci pencarian atau rentang tanggal filter di atas.';
  } else if (hasTagFilter) {
    title = 'Tidak ada memo untuk tag ini';
    desc = 'Coba pilih tag lain atau bersihkan filter tag di atas.';
  } else if (tab === 'trash') {
    title = 'Sampah kosong';
    desc = 'Memo yang kamu hapus akan disimpan di sini selama 30 hari sebelum dihapus permanen secara otomatis.';
  } else if (tab === 'completed') {
    title = 'Belum ada memo yang selesai';
    desc = 'Checklist memo yang sudah selesai untuk melacak kemajuan tugasmu.';
  } else if (tab === 'archived') {
    title = 'Arsip masih kosong';
    desc = 'Memo yang kamu arsipkan akan tersimpan rapi di sini.';
  } else if (tab === 'active' && hasAnyMemo) {
    title = 'Semua tugas telah diselesaikan!';
    desc = 'Tidak ada memo aktif yang tertunda saat ini. Bagus sekali!';
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-lumos-line/90 px-6 py-12 text-center">
      <div className="mb-3 grid h-11 w-11 place-items-center rounded-full bg-lumos-accent/5 text-lumos-accent/80 ring-1 ring-inset ring-lumos-accent/15">
        {tab === 'trash' ? (
          <Trash2 className="h-5 w-5 text-red-400" aria-hidden="true" />
        ) : tab === 'archived' ? (
          <Archive className="h-5 w-5" aria-hidden="true" />
        ) : tab === 'completed' ? (
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Sparkles className="h-5 w-5" aria-hidden="true" />
        )}
      </div>
      <p className="text-sm font-medium text-zinc-200">{title}</p>
      <p className="mt-1 max-w-[34ch] text-xs leading-relaxed text-zinc-400">{desc}</p>
      {(hasTagFilter || hasSearchOrDateFilter) && onResetAllFilters && (
        <button
          type="button"
          onClick={() => {
            haptic(6);
            onResetAllFilters();
          }}
          className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-lumos-accent/35 bg-lumos-accent/15 px-3.5 text-xs font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
          Reset semua filter
        </button>
      )}
    </div>
  );
}

export function MemoStream({
  memos,
  isLoading = false,
  selectedTag,
  onSelectTag,
  filterState,
  onFilterStateChange,
  onEdit,
  onTogglePin,
  onToggleComplete,
  onArchive,
  onDelete,
  onRestore,
  onPermanentDelete,
  onEmptyTrash,
  onPromoteToCalendar,
}: MemoStreamProps) {
  const [localFilter, setLocalFilter] = useState<MemoStreamFilterState>(DEFAULT_MEMO_FILTER_STATE);
  const currentFilter = filterState ?? localFilter;
  const updateFilter = (patch: Partial<MemoStreamFilterState>) => {
    const next = { ...currentFilter, ...patch };
    if (onFilterStateChange) onFilterStateChange(next);
    else setLocalFilter(next);
  };

  const { tab, tagsExpanded, searchQuery, datePreset, dateFrom, dateTo } = currentFilter;
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const emptyTrashTimerRef = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(emptyTrashTimerRef.current), []);

  const { todayWib } = useCurrentDate();

  const hasDateFilter =
    datePreset === 'today' ||
    datePreset === '7d' ||
    datePreset === 'month' ||
    (datePreset === 'custom' && Boolean(dateFrom || dateTo));

  const dateFilterLabel = useMemo(() => {
    if (datePreset === 'today') return 'Hari ini';
    if (datePreset === '7d') return '7 hari';
    if (datePreset === 'month') return 'Bulan ini';
    if (datePreset === 'custom') {
      if (dateFrom && dateTo && dateFrom !== dateTo) {
        return `${formatDateDDMMYYYY(dateFrom)} – ${formatDateDDMMYYYY(dateTo)}`;
      }
      if (dateFrom) return formatDateDDMMYYYY(dateFrom);
      if (dateTo) return `s/d ${formatDateDDMMYYYY(dateTo)}`;
    }
    return null;
  }, [datePreset, dateFrom, dateTo]);

  const resetDateFilter = () => {
    updateFilter({ datePreset: 'all', dateFrom: '', dateTo: '' });
  };

  const resetAllFilters = () => {
    onSelectTag?.(undefined);
    updateFilter({
      searchQuery: '',
      datePreset: 'all',
      dateFrom: '',
      dateTo: '',
    });
  };

  // Compute tag tracker metrics from current scope (include archived memos only when viewing Arsip)
  const tagStats = useMemo(() => {
    const map = new Map<string, { total: number; completed: number; active: number }>();

    for (const memo of memos) {
      if (memo.deletedAt) continue;
      if (tab === 'archived') {
        if (!memo.archived) continue;
      } else if (memo.archived) {
        continue;
      }
      const inline = (memo.content.match(/#[\p{L}\p{N}_-]+/gu) ?? []).map((t) =>
        t.slice(1).toLowerCase(),
      );
      const allTags = new Set([...inline, ...(memo.tags ?? []).map((t) => t.toLowerCase())]);

      for (const tag of allTags) {
        if (!tag) continue;
        let stat = map.get(tag);
        if (!stat) {
          stat = { total: 0, completed: 0, active: 0 };
          map.set(tag, stat);
        }
        stat.total += 1;
        if (memo.completed) {
          stat.completed += 1;
        } else {
          stat.active += 1;
        }
      }
    }

    return Array.from(map.entries())
      .map(([tag, stat]) => ({ tag, ...stat }))
      .sort((a, b) => b.total - a.total || a.tag.localeCompare(b.tag));
  }, [memos, tab]);

  // Filter memos by selected status tab, tag, search text/DD/MM/YYYY, and date filter
  const filteredMemos = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();
    const weekStart = addDays(todayWib, -6);
    const monthPrefix = todayWib.slice(0, 7); // YYYY-MM

    const matched = memos.filter((memo) => {
      // 1. Trash tab check
      if (tab === 'trash') {
        if (!memo.deletedAt) return false;
      } else {
        // Non-trash tabs never show deleted memos
        if (memo.deletedAt) return false;

        if (tab === 'archived') {
          if (!memo.archived) return false;
        } else {
          if (memo.archived) return false;
          if (tab === 'active' && memo.completed) return false;
          if (tab === 'completed' && !memo.completed) return false;
        }
      }

      // 2. Metadata tag filter
      if (selectedTag && tab !== 'trash') {
        const cleanSelected = selectedTag.toLowerCase();
        const inline = (memo.content.match(/#[\p{L}\p{N}_-]+/gu) ?? []).map((t) =>
          t.slice(1).toLowerCase(),
        );
        const hasTag =
          inline.includes(cleanSelected) ||
          (memo.tags ?? []).some((t) => t.toLowerCase() === cleanSelected);
        if (!hasTag) return false;
      }

      // 3. Date filter (WIB creation date)
      const memoYmd = formatLocalDate(new Date(memo.createdAt), 'Asia/Jakarta');
      if (datePreset === 'today' && memoYmd !== todayWib) return false;
      if (datePreset === '7d' && memoYmd < weekStart) return false;
      if (datePreset === 'month' && !memoYmd.startsWith(monthPrefix)) return false;
      if (datePreset === 'custom') {
        if (dateFrom && dateTo) {
          const start = dateFrom <= dateTo ? dateFrom : dateTo;
          const end = dateFrom <= dateTo ? dateTo : dateFrom;
          if (memoYmd < start || memoYmd > end) return false;
        } else if (dateFrom) {
          if (memoYmd !== dateFrom) return false;
        } else if (dateTo) {
          if (memoYmd > dateTo) return false;
        }
      }

      // 4. Text / #tag / DD/MM/YYYY search
      if (normalizedQuery) {
        const dmy = formatDateDDMMYYYY(memo.createdAt, 'Asia/Jakarta');
        const haystack = `${memo.content} ${(memo.tags ?? []).map((t) => `#${t}`).join(' ')} ${dmy} ${memoYmd}`.toLowerCase();
        if (!haystack.includes(normalizedQuery)) return false;
      }

      return true;
    });

    if (tab === 'trash') return matched;

    // Pinned memos float to the top cleanly while keeping newest-first ordering
    return [...matched].sort((a, b) => {
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return b.createdAt - a.createdAt;
    });
  }, [memos, tab, selectedTag, searchQuery, datePreset, dateFrom, dateTo, todayWib]);

  // Counts for tabs
  const aliveMemos = memos.filter((m) => !m.deletedAt);
  const nonArchived = aliveMemos.filter((m) => !m.archived);
  const activeCount = nonArchived.filter((m) => !m.completed).length;
  const completedCount = nonArchived.filter((m) => m.completed).length;
  const archivedCount = aliveMemos.filter((m) => m.archived).length;
  const trashMemos = memos.filter((m) => Boolean(m.deletedAt));
  const trashCount = trashMemos.length;

  const handleEmptyTrashClick = () => {
    if (!onEmptyTrash || trashCount === 0) return;
    if (!confirmEmptyTrash) {
      haptic(10);
      setConfirmEmptyTrash(true);
      window.clearTimeout(emptyTrashTimerRef.current);
      emptyTrashTimerRef.current = window.setTimeout(() => setConfirmEmptyTrash(false), 3200);
      return;
    }
    window.clearTimeout(emptyTrashTimerRef.current);
    setConfirmEmptyTrash(false);
    haptic([12, 35, 12]);
    void onEmptyTrash(trashMemos.map((m) => m.id));
  };

  const handleTabChange = (newTab: StreamTab) => {
    haptic(8);
    updateFilter({ tab: newTab });
  };

  const handleTagClick = (tag: string) => {
    haptic(8);
    if (selectedTag === tag) {
      onSelectTag?.(undefined);
    } else {
      onSelectTag?.(tag);
    }
  };

  return (
    <section aria-labelledby="stream-heading" className="pb-8">
      {/* Collapsible Tag Tracker Bar (Hidden in Trash tab) */}
      {tab !== 'trash' && tagStats.length > 0 && (
        <div className="mb-4 rounded-2xl border border-lumos-line/60 bg-lumos-surface/50 p-2.5 backdrop-blur-sm">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              aria-expanded={tagsExpanded}
              onClick={() => {
                haptic(6);
                updateFilter({ tagsExpanded: !tagsExpanded });
              }}
              className="flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-xl px-2 text-left text-[11px] font-semibold text-zinc-300 transition-colors hover:bg-lumos-elevated/60"
            >
              <Tag className="h-3.5 w-3.5 shrink-0 text-lumos-accent" />
              <span className="uppercase tracking-wider text-zinc-400">Tag Tracker</span>
              <span className="rounded-full bg-zinc-800/90 px-1.5 py-0.5 text-[10px] tabular-nums text-zinc-400">
                {tagStats.length}
              </span>
              {selectedTag && !tagsExpanded && (
                <span className="truncate rounded-md border border-lumos-accent/35 bg-lumos-accent/15 px-1.5 py-0.5 text-[10.5px] font-semibold text-lumos-accent">
                  #{selectedTag}
                </span>
              )}
              <ChevronDown
                className={cn(
                  'ml-auto h-4 w-4 shrink-0 text-zinc-500 transition-transform duration-150',
                  tagsExpanded && 'rotate-180',
                )}
              />
            </button>

            {selectedTag && (
              <button
                type="button"
                onClick={() => {
                  haptic(8);
                  onSelectTag?.(undefined);
                }}
                className="flex min-h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-lumos-accent hover:bg-lumos-accent/10"
              >
                Reset
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {tagsExpanded && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-lumos-line/50 pt-2.5 animate-fade-in">
              {tagStats.map((stat) => {
                const isSelected = selectedTag === stat.tag;
                const allDone = stat.total > 0 && stat.completed === stat.total;
                return (
                  <button
                    type="button"
                    key={stat.tag}
                    onClick={() => handleTagClick(stat.tag)}
                    className={cn(
                      'group flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition-all duration-150 active:scale-95',
                      isSelected
                        ? 'border-lumos-accent bg-lumos-accent/20 text-lumos-accent shadow-sm shadow-lumos-accent/20 ring-1 ring-lumos-accent/30'
                        : 'border-lumos-line/70 bg-lumos-surface/80 text-zinc-300 hover:border-lumos-line-strong hover:bg-lumos-elevated hover:text-zinc-100',
                    )}
                  >
                    <span>#{stat.tag}</span>
                    <span
                      className={cn(
                        'rounded-md px-1 py-0.5 text-[10px] tabular-nums font-semibold',
                        isSelected
                          ? 'bg-lumos-accent/30 text-lumos-accent'
                          : allDone
                            ? 'bg-emerald-500/15 text-emerald-400'
                            : 'bg-zinc-800 text-zinc-400',
                      )}
                    >
                      {stat.completed}/{stat.total}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Search + Date Filter Bar */}
      {!isLoading && (
        <div className="mb-3 space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                id="memo-search-input"
                type="text"
                value={searchQuery}
                onChange={(e) => updateFilter({ searchQuery: e.target.value })}
                placeholder="Cari memo, #tag, atau tgl DD/MM/YYYY…"
                aria-label="Cari memo atau tanggal"
                className="min-h-10 w-full rounded-xl border border-lumos-line/80 bg-lumos-surface/75 pl-9 pr-8 text-base text-zinc-100 placeholder-zinc-500 caret-lumos-accent transition-colors focus:border-lumos-accent/55 focus:outline-none sm:text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => updateFilter({ searchQuery: '' })}
                  aria-label="Bersihkan pencarian"
                  className="absolute right-2 top-1/2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                haptic(6);
                setDateFilterOpen((v) => !v);
              }}
              aria-expanded={dateFilterOpen}
              aria-label="Filter tanggal memo"
              title="Filter berdasarkan tanggal"
              className={cn(
                'flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors active:scale-95',
                hasDateFilter || dateFilterOpen
                  ? 'border-lumos-accent/45 bg-lumos-accent/15 text-lumos-accent'
                  : 'border-lumos-line/80 bg-lumos-surface/75 text-zinc-400 hover:border-lumos-line-strong hover:text-zinc-200',
              )}
            >
              <CalendarIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span
                className={cn(
                  dateFilterLabel ? 'inline max-w-[88px] truncate text-[11px]' : 'hidden sm:inline',
                )}
              >
                {dateFilterLabel ?? 'Tanggal'}
              </span>
            </button>
          </div>

          {dateFilterOpen && (
            <div className="rounded-2xl border border-lumos-line/70 bg-lumos-surface/70 p-3 space-y-2.5 animate-fade-in">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Semua' },
                    { id: 'today', label: 'Hari ini' },
                    { id: '7d', label: '7 Hari' },
                    { id: 'month', label: 'Bulan ini' },
                    { id: 'custom', label: 'Pilih Tanggal' },
                  ] as const
                ).map((item) => {
                  const active = datePreset === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        haptic(6);
                        if (item.id === 'custom' && !dateFrom) {
                          updateFilter({ datePreset: item.id, dateFrom: todayWib });
                        } else {
                          updateFilter({ datePreset: item.id });
                        }
                      }}
                      className={cn(
                        'min-h-8 rounded-lg border px-2.5 text-[11.5px] font-medium transition-colors active:scale-95',
                        active
                          ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent'
                          : 'border-lumos-line bg-lumos-elevated/60 text-zinc-400 hover:text-zinc-200',
                      )}
                    >
                      {item.label}
                    </button>
                  );
                })}
                {hasDateFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic(6);
                      resetDateFilter();
                    }}
                    className="ml-auto inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-zinc-400 hover:text-lumos-accent"
                  >
                    Reset
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              {datePreset === 'custom' && (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <div>
                    <label htmlFor="memo-date-from" className="block text-[10.5px] text-zinc-400">
                      Tanggal / Dari
                    </label>
                    <input
                      id="memo-date-from"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => updateFilter({ dateFrom: e.target.value })}
                      className="mt-1 min-h-9 w-full rounded-xl border border-lumos-line bg-lumos-elevated px-2.5 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="memo-date-to" className="block text-[10.5px] text-zinc-400">
                      Sampai (Opsional)
                    </label>
                    <input
                      id="memo-date-to"
                      type="date"
                      min={dateFrom || undefined}
                      value={dateTo}
                      onChange={(e) => updateFilter({ dateTo: e.target.value })}
                      className="mt-1 min-h-9 w-full rounded-xl border border-lumos-line bg-lumos-elevated px-2.5 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Filter Header and View Tabs */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="stream-heading"
            className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500"
          >
            {tab === 'trash' ? 'Kotak Sampah (30 Hari)' : 'Memos'}
          </h2>
          {selectedTag && tab !== 'trash' && (
            <button
              type="button"
              onClick={() => {
                haptic(6);
                onSelectTag?.(undefined);
              }}
              title="Klik untuk hapus filter tag"
              aria-label={`Hapus filter tag #${selectedTag}`}
              className="flex items-center gap-1 rounded-full border border-lumos-accent/35 bg-lumos-accent/15 px-2 py-0.5 text-[10px] font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
            >
              <Filter className="h-2.5 w-2.5" aria-hidden="true" />
              <span>#{selectedTag}</span>
              <X className="h-2.5 w-2.5" aria-hidden="true" />
            </button>
          )}
          {dateFilterLabel && (
            <button
              type="button"
              onClick={resetDateFilter}
              title="Klik untuk hapus filter tanggal"
              className="flex items-center gap-1 rounded-full border border-lumos-accent/30 bg-lumos-accent/10 px-2 py-0.5 text-[10px] font-semibold text-lumos-accent hover:bg-lumos-accent/20"
            >
              <CalendarIcon className="h-2.5 w-2.5" />
              {dateFilterLabel}
              <X className="h-2.5 w-2.5" />
            </button>
          )}
        </div>

        {tab === 'trash' && trashCount > 0 && onEmptyTrash && (
          <button
            type="button"
            onClick={handleEmptyTrashClick}
            className={cn(
              'flex min-h-8 items-center gap-1.5 rounded-xl border px-3 text-[11px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 active:scale-95',
              confirmEmptyTrash
                ? 'border-red-500/60 bg-red-500/20 text-red-200'
                : 'border-red-500/35 bg-red-500/10 text-red-300 hover:bg-red-500/15',
            )}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>
              {confirmEmptyTrash ? `Yakin hapus semua (${trashCount})?` : 'Kosongkan Sampah'}
            </span>
          </button>
        )}
      </div>

      {/* Status tabs: horizontally scrollable chips with 40px touch targets */}
      {!isLoading && (
        <div
          role="tablist"
          aria-label="Filter memo"
          className="scrollbar-none -mx-4 mb-3 flex snap-x gap-1.5 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0"
        >
          {(
            [
              { id: 'active', label: 'Aktif', count: activeCount, Icon: Sparkles },
              { id: 'completed', label: 'Selesai', count: completedCount, Icon: CheckCircle2 },
              { id: 'all', label: 'Semua', count: nonArchived.length, Icon: null },
              { id: 'archived', label: 'Arsip', count: archivedCount, Icon: Archive },
              { id: 'trash', label: 'Sampah', count: trashCount, Icon: Trash2 },
            ] as const
          ).map(({ id, label, count, Icon }) => {
            const isActive = tab === id;
            const activeTone =
              id === 'completed'
                ? 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300'
                : id === 'trash'
                  ? 'border-red-500/35 bg-red-500/15 text-red-300'
                  : 'border-lumos-accent/35 bg-lumos-accent/15 text-lumos-accent';
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleTabChange(id)}
                className={cn(
                  'flex min-h-10 shrink-0 snap-start items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-[background-color,border-color,color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95',
                  isActive
                    ? activeTone
                    : 'border-lumos-line bg-lumos-surface/80 text-zinc-400 hover:text-zinc-200 active:bg-lumos-elevated',
                )}
              >
                {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{label}</span>
                <span
                  className={cn(
                    'min-w-[1.25rem] rounded-full px-1.5 text-center text-[11px] font-semibold tabular-nums',
                    isActive ? 'bg-black/25' : 'bg-zinc-800/80 text-zinc-400',
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {isLoading ? (
        <StreamSkeleton />
      ) : filteredMemos.length === 0 ? (
        <EmptyStream
          tab={tab}
          hasAnyMemo={aliveMemos.length > 0}
          hasTagFilter={Boolean(selectedTag)}
          hasSearchOrDateFilter={Boolean(searchQuery.trim() || hasDateFilter)}
          onResetAllFilters={resetAllFilters}
        />
      ) : (
        <div className="space-y-2.5">
          {filteredMemos.map((memo, index) => (
            <MemoCard
              key={memo.id}
              memo={memo}
              index={index}
              onEdit={onEdit}
              onTogglePin={onTogglePin}
              onToggleComplete={onToggleComplete}
              onArchive={onArchive}
              onDelete={onDelete}
              onRestore={onRestore}
              onPermanentDelete={onPermanentDelete}
              onSelectTag={(tag) => onSelectTag?.(tag)}
              onPromoteToCalendar={onPromoteToCalendar}
              activeTag={selectedTag}
            />
          ))}
        </div>
      )}
    </section>
  );
}
