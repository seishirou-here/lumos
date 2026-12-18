import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  CloudOff,
  Copy,
  Hash,
  ListChecks,
  Loader2,
  Pencil,
  Pin,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';

import {
  continueChecklistOnEnter,
  getSubChecklistStats,
  hasSubChecklist,
  parseMemoLines,
  toggleMemoChecklistLine,
} from '@shared/memoChecklist';
import { detectMemoScheduleHint } from '@shared/memoDateParser';
import { formatDateDDMMYYYY } from '@shared/recurrence';
import type { AgyStatus, MemoItem, MemoSyncStatus } from '@shared/types';

import { showToast } from '../lib/toast';
import { useCurrentDate } from '../lib/useCurrentDate';
import { cn, copyText, formatMemoTime, haptic } from '../lib/utils';

interface MemoCardProps {
  memo: MemoItem;
  index?: number;
  onEdit?: (id: string, nextContent: string, memo: MemoItem) => Promise<void> | void;
  onTogglePin?: (id: string, pinned: boolean) => void;
  onToggleComplete?: (id: string, completed: boolean) => void;
  onArchive?: (id: string, archived: boolean) => void;
  onDelete?: (id: string) => void;
  onRestore?: (id: string) => void;
  onPermanentDelete?: (id: string) => void;
  onSelectTag?: (tag: string) => void;
  onPromoteToCalendar?: (memo: MemoItem) => void;
  activeTag?: string;
}

const COPY_FEEDBACK_MS = 1600;
const DELETE_CONFIRM_MS = 2600;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const MEMO_TRUNCATE_THRESHOLD = 400;
const MEMO_PREVIEW_MIN = 300;
const MEMO_PREVIEW_MAX = 380;

/**
 * Truncate long memos cleanly around 300-380 chars without slicing a word or `#hashtag` in half.
 */
function buildTruncatedPreview(content: string): { isTruncated: boolean; preview: string } {
  if (content.length <= MEMO_TRUNCATE_THRESHOLD) {
    return { isTruncated: false, preview: content };
  }

  const slice = content.slice(0, MEMO_PREVIEW_MAX);
  // Prefer snapping to the last whitespace/newline inside [300, 380]
  const lastBreak = Math.max(slice.lastIndexOf('\n'), slice.lastIndexOf(' '));
  const cutIndex = lastBreak >= MEMO_PREVIEW_MIN ? lastBreak : 360;
  return {
    isTruncated: true,
    preview: `${content.slice(0, cutIndex).trimEnd()}…`,
  };
}

const STATUS_META: Record<
  MemoSyncStatus,
  {
    label: string;
    hint: string;
    pill: string;
    Icon: typeof Check;
    spin?: boolean;
  }
> = {
  pending: {
    label: 'Offline',
    hint: 'Tersimpan lokal di perangkat, menunggu koneksi untuk sync ke cloud.',
    pill: 'border-amber-500/20 bg-amber-500/10 text-amber-300',
    Icon: CloudOff,
  },
  syncing: {
    label: 'Syncing',
    hint: 'Sedang dikirim ke Cloud Firestore.',
    pill: 'border-sky-500/20 bg-sky-500/10 text-sky-300',
    Icon: Loader2,
    spin: true,
  },
  synced: {
    label: 'Cloud',
    hint: 'Sudah tersinkronisasi aman di Cloud Firestore.',
    pill: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
    Icon: Check,
  },
  failed: {
    label: 'Failed',
    hint: 'Sinkronisasi terakhir gagal. Akan dicoba lagi.',
    pill: 'border-red-500/25 bg-red-500/10 text-red-300',
    Icon: AlertTriangle,
  },
};

const AGY_META: Record<AgyStatus, { label: string; hint: string; pill: string }> = {
  pending: {
    label: 'AGY · Pending',
    hint: 'Menunggu laptop menyala & approval Papa di Antigravity (agy).',
    pill: 'border-violet-500/35 bg-violet-500/15 text-violet-300',
  },
  done: {
    label: 'AGY · Done',
    hint: 'Sudah direview & dieksekusi setelah approval Papa di AGY.',
    pill: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-300',
  },
  dismissed: {
    label: 'AGY · Dismissed',
    hint: 'Dibatalkan / dilewati saat review di AGY.',
    pill: 'border-zinc-600/40 bg-zinc-700/25 text-zinc-400',
  },
};

function InlineHashtagText({
  text,
  isTrash,
  onSelectTag,
}: {
  text: string;
  isTrash?: boolean;
  onSelectTag?: (tag: string) => void;
}) {
  const parts = text.split(/(#[\p{L}\p{N}_-]+)/gu);
  return (
    <>
      {parts.map((part, index) => {
        if (part.startsWith('#')) {
          const tag = part.slice(1).toLowerCase();
          return (
            <button
              type="button"
              key={index}
              onClick={(e) => {
                e.stopPropagation();
                if (!isTrash) onSelectTag?.(tag);
              }}
              className="memo-hashtag rounded hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
            >
              {part}
            </button>
          );
        }
        return <Fragment key={index}>{part}</Fragment>;
      })}
    </>
  );
}

function MemoContent({
  content,
  isCompleted,
  isTrash,
  onSelectTag,
  onToggleLine,
}: {
  content: string;
  isCompleted?: boolean;
  isTrash?: boolean;
  onSelectTag?: (tag: string) => void;
  onToggleLine?: (lineIndex: number) => void;
}) {
  const hasChecklist = useMemo(() => hasSubChecklist(content), [content]);

  if (!hasChecklist) {
    return (
      <p
        className={cn(
          'whitespace-pre-wrap break-words text-[15px] leading-relaxed transition-all duration-200 [text-wrap:pretty] sm:text-[14.5px]',
          isTrash
            ? 'text-zinc-400 opacity-75'
            : isCompleted
              ? 'text-zinc-400 line-through decoration-zinc-500/70 opacity-80'
              : 'text-zinc-100',
        )}
      >
        <InlineHashtagText text={content} isTrash={isTrash} onSelectTag={onSelectTag} />
      </p>
    );
  }

  const lines = parseMemoLines(content);
  return (
    <div
      className={cn(
        'space-y-1.5 break-words text-[15px] leading-relaxed transition-all duration-200 sm:text-[14.5px]',
        isTrash
          ? 'text-zinc-400 opacity-75'
          : isCompleted
            ? 'text-zinc-400 line-through decoration-zinc-500/70 opacity-80'
            : 'text-zinc-100',
      )}
    >
      {lines.map((seg) => {
        if (seg.kind === 'checklist') {
          const checked = Boolean(seg.checked);
          const canToggle = !isTrash && Boolean(onToggleLine);
          return (
            <div
              key={seg.lineIndex}
              onClick={canToggle ? () => onToggleLine?.(seg.lineIndex) : undefined}
              className={cn(
                '-mx-1 flex items-start gap-2.5 rounded-lg px-1 py-1 transition-colors',
                canToggle && 'cursor-pointer hover:bg-lumos-elevated/50',
              )}
            >
              <button
                type="button"
                disabled={!canToggle}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLine?.(seg.lineIndex);
                }}
                aria-label={checked ? 'Tandai item belum selesai' : 'Tandai item selesai'}
                className={cn(
                  'mt-[2px] grid h-5 w-5 shrink-0 place-items-center rounded-[5px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-90',
                  checked
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-300'
                    : 'border-zinc-600 bg-lumos-elevated/80 text-transparent hover:border-lumos-accent/60',
                  !canToggle && 'cursor-default opacity-60',
                )}
              >
                <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
              </button>
              <span
                className={cn(
                  'min-w-0 flex-1 whitespace-pre-wrap',
                  checked && 'text-zinc-400 line-through decoration-zinc-500/70',
                )}
              >
                <InlineHashtagText text={seg.text} isTrash={isTrash} onSelectTag={onSelectTag} />
              </span>
            </div>
          );
        }

        if (seg.text === '') {
          return <div key={seg.lineIndex} className="h-1.5" />;
        }

        return (
          <p key={seg.lineIndex} className="whitespace-pre-wrap">
            <InlineHashtagText text={seg.text} isTrash={isTrash} onSelectTag={onSelectTag} />
          </p>
        );
      })}
    </div>
  );
}

function CopyButton({ content }: { content: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const handleCopy = async () => {
    const ok = await copyText(content);
    haptic(ok ? 10 : [12, 40, 12]);
    setState(ok ? 'copied' : 'failed');

    window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setState('idle'), COPY_FEEDBACK_MS);
  };

  const copied = state === 'copied';
  const label = copied ? 'Tersalin' : state === 'failed' ? 'Gagal menyalin' : 'Salin isi memo';

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={label}
      title={label}
      className={cn(
        'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-transparent transition-[color,background-color,border-color,transform] duration-150 ease-glide',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/45',
        'active:scale-90',
        copied
          ? 'border-lumos-accent/30 bg-lumos-accent/10 text-lumos-accent'
          : state === 'failed'
            ? 'text-red-300'
            : 'text-zinc-500 hover:border-lumos-line hover:bg-lumos-elevated hover:text-zinc-100',
      )}
    >
      <span className="relative h-4 w-4" aria-hidden="true">
        <Copy
          className={cn(
            'absolute inset-0 h-4 w-4 transition-[opacity,transform] duration-200 ease-glide',
            copied ? 'scale-50 opacity-0' : 'scale-100 opacity-100',
          )}
        />
        <Check
          strokeWidth={2.75}
          className={cn(
            'absolute inset-0 h-4 w-4 transition-[opacity,transform] duration-200 ease-glide',
            copied ? 'scale-100 opacity-100' : 'scale-50 opacity-0',
          )}
        />
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Isi memo tersalin ke clipboard' : ''}
      </span>
    </button>
  );
}

export function MemoCard({
  memo,
  index = 0,
  onEdit,
  onTogglePin,
  onToggleComplete,
  onArchive,
  onDelete,
  onRestore,
  onPermanentDelete,
  onSelectTag,
  onPromoteToCalendar,
  activeTag,
}: MemoCardProps) {
  const { todayWib, nowMs } = useCurrentDate();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftContent, setDraftContent] = useState(memo.content);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const confirmTimerRef = useRef<number | undefined>(undefined);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => window.clearTimeout(confirmTimerRef.current), []);

  useEffect(() => {
    if (!isEditing) {
      setDraftContent(memo.content);
      setEditError(null);
    }
  }, [memo.content, isEditing]);

  useEffect(() => {
    if (!isEditing) return;
    const el = editTextareaRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 360)}px`;
  }, [isEditing]);

  const { isTruncated, preview } = useMemo(
    () => buildTruncatedPreview(memo.content),
    [memo.content],
  );
  const visibleContent = isTruncated && !isExpanded ? preview : memo.content;

  const meta = STATUS_META[memo.status];
  const inlineTags = new Set(
    (visibleContent.match(/#[\p{L}\p{N}_-]+/gu) ?? []).map((tag) => tag.slice(1).toLowerCase()),
  );
  const extraTags = (memo.tags ?? []).filter((tag) => !inlineTags.has(tag.toLowerCase()));
  const isArchived = Boolean(memo.archived);
  const isCompleted = Boolean(memo.completed);
  const isPinned = Boolean(memo.pinned);
  const isTrash = typeof memo.deletedAt === 'number';
  const checklistStats = useMemo(() => getSubChecklistStats(memo.content), [memo.content]);
  const createdDateStr = useMemo(
    () => formatDateDDMMYYYY(memo.createdAt, 'Asia/Jakarta'),
    [memo.createdAt],
  );
  const scheduleHint = useMemo(() => {
    if (isTrash || isCompleted || isArchived || !onPromoteToCalendar) return null;
    return detectMemoScheduleHint(memo.content, todayWib);
  }, [memo.content, isTrash, isCompleted, isArchived, onPromoteToCalendar, todayWib]);

  const handleToggleChecklistLine = async (lineIndex: number) => {
    if (!onEdit || isTrash) return;
    const next = toggleMemoChecklistLine(memo.content, lineIndex);
    if (next === memo.content) return;
    haptic(8);
    try {
      await onEdit(memo.id, next, memo);
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal memperbarui checklist.',
        tone: 'error',
      });
    }
  };

  const insertEditToken = (kind: 'tag' | 'checklist') => {
    const el = editTextareaRef.current;
    if (!el) return;
    haptic(6);
    const start = el.selectionStart ?? draftContent.length;
    const end = el.selectionEnd ?? start;
    const before = draftContent.slice(0, start);
    const prefix =
      kind === 'tag'
        ? start > 0 && !/\s$/.test(before)
          ? ' #'
          : '#'
        : before.length > 0 && !before.endsWith('\n')
          ? '\n- [ ] '
          : '- [ ] ';
    const next = `${before}${prefix}${draftContent.slice(end)}`;
    setDraftContent(next);
    window.requestAnimationFrame(() => {
      el.focus({ preventScroll: true });
      const cursor = start + prefix.length;
      el.setSelectionRange(cursor, cursor);
      el.style.height = 'auto';
      el.style.height = `${Math.min(el.scrollHeight, 360)}px`;
    });
  };

  const handleTogglePinClick = () => {
    if (!onTogglePin || isTrash) return;
    haptic(8);
    onTogglePin(memo.id, !isPinned);
  };

  const handleStartEdit = () => {
    if (!onEdit || isTrash) return;
    haptic(8);
    setDraftContent(memo.content);
    setEditError(null);
    setConfirmDelete(false);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    haptic(6);
    setDraftContent(memo.content);
    setEditError(null);
    setIsEditing(false);
  };

  const handleSaveEdit = async () => {
    if (!onEdit) return;
    const trimmed = draftContent.trim();
    if (!trimmed) {
      setEditError('Isi memo tidak boleh kosong.');
      return;
    }
    if (trimmed === memo.content.trim()) {
      setIsEditing(false);
      return;
    }

    haptic(10);
    setIsSavingEdit(true);
    setEditError(null);
    try {
      await onEdit(memo.id, trimmed, memo);
      setIsEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Gagal menyimpan perubahan memo.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Calculate days left in 30-day retention
  const daysLeft = isTrash
    ? Math.max(0, Math.ceil((THIRTY_DAYS_MS - (nowMs - memo.deletedAt!)) / (24 * 60 * 60 * 1000)))
    : 30;

  const handleToggleComplete = () => {
    if (!onToggleComplete || isTrash) return;
    haptic(isCompleted ? 8 : [12, 30]);
    onToggleComplete(memo.id, !isCompleted);
  };

  const handleToggleArchive = () => {
    if (!onArchive || isTrash) return;
    haptic(10);
    onArchive(memo.id, !isArchived);
  };

  const handleRestoreClick = () => {
    if (!onRestore) return;
    haptic(12);
    onRestore(memo.id);
  };

  const handleDeleteClick = () => {
    if (isTrash) {
      if (!onPermanentDelete) return;
      if (!confirmDelete) {
        haptic(10);
        setConfirmDelete(true);
        window.clearTimeout(confirmTimerRef.current);
        confirmTimerRef.current = window.setTimeout(() => setConfirmDelete(false), DELETE_CONFIRM_MS);
        return;
      }

      window.clearTimeout(confirmTimerRef.current);
      haptic([12, 35, 12]);
      onPermanentDelete(memo.id);
      return;
    }

    if (!onDelete) return;
    if (!confirmDelete) {
      haptic(10);
      setConfirmDelete(true);
      window.clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = window.setTimeout(() => setConfirmDelete(false), DELETE_CONFIRM_MS);
      return;
    }

    window.clearTimeout(confirmTimerRef.current);
    haptic([12, 35, 12]);
    onDelete(memo.id);
  };

  return (
    <article
      className={cn(
        'group animate-rise-in overflow-hidden rounded-2xl border p-4 shadow-panel transition-all duration-150 ease-glide',
        isEditing
          ? 'border-lumos-accent/45 bg-lumos-surface/95 ring-1 ring-lumos-accent/20'
          : isTrash
            ? 'border-red-500/25 bg-lumos-surface/40 hover:border-red-500/35'
            : isCompleted
              ? 'border-emerald-500/20 bg-lumos-surface/40 hover:border-emerald-500/30'
              : isPinned
                ? 'border-lumos-accent/35 bg-lumos-surface/85 ring-1 ring-lumos-accent/10 hover:border-lumos-accent/55'
                : 'border-lumos-line/80 bg-lumos-surface/70 hover:border-lumos-line-strong hover:bg-lumos-surface/90',
      )}
      style={{ animationDelay: `${Math.min(index, 6) * 40}ms` }}
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        {/* Left header: Checklist (if not trash), timestamp, tags/status */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {!isTrash && onToggleComplete && (
            <button
              type="button"
              onClick={handleToggleComplete}
              aria-label={isCompleted ? 'Tandai memo belum selesai' : 'Tandai memo selesai'}
              title={isCompleted ? 'Selesai (klik untuk batal)' : 'Checklist saat selesai'}
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-[color,background-color,border-color,transform] duration-150 ease-glide',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/45 active:scale-90',
                isCompleted
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                  : 'border-transparent text-zinc-500 hover:border-zinc-700 hover:bg-lumos-elevated hover:text-zinc-300',
              )}
            >
              {isCompleted ? (
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Circle className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          )}

          <time
            dateTime={new Date(memo.createdAt).toISOString()}
            className="text-[11px] font-medium tracking-wide text-zinc-400"
          >
            {formatMemoTime(memo.createdAt, nowMs)}
            {memo.updatedAt && (
              <span className="ml-1 text-[10px] text-zinc-500" title="Memo pernah diedit">
                · diedit
              </span>
            )}
          </time>

          {isTrash ? (
            <span
              title="Memo akan terhapus otomatis selamanya setelah 30 hari di Sampah"
              className="rounded-full border border-red-500/35 bg-red-500/10 px-2 py-0.5 text-[9.5px] font-semibold text-red-300"
            >
              Sampah · {daysLeft} hari lagi
            </span>
          ) : isCompleted ? (
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[9.5px] font-semibold text-emerald-400">
              Selesai
            </span>
          ) : isPinned ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-lumos-accent/30 bg-lumos-accent/10 px-2 py-0.5 text-[9.5px] font-semibold text-lumos-accent">
              <Pin className="h-2.5 w-2.5" aria-hidden="true" />
              Disematkan
            </span>
          ) : null}

          {!isTrash && checklistStats.total > 0 && (
            <span className="rounded-full border border-lumos-line/70 bg-lumos-elevated/80 px-2 py-0.5 text-[9.5px] font-semibold tabular-nums text-zinc-400">
              {checklistStats.done}/{checklistStats.total}
            </span>
          )}

          {!isTrash && memo.agyStatus && (
            <span
              title={AGY_META[memo.agyStatus].hint}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9.5px] font-semibold',
                AGY_META[memo.agyStatus].pill,
              )}
            >
              <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
              {AGY_META[memo.agyStatus].label}
            </span>
          )}
        </div>

        {/* Right header: Action buttons */}
        <div className="flex shrink-0 items-center gap-0.5">
          <span
            title={meta.hint}
            className={cn(
              'mr-1 flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium',
              meta.pill,
            )}
          >
            <meta.Icon
              aria-hidden="true"
              className={cn('h-3 w-3', meta.spin && 'animate-spin')}
            />
            {meta.label}
          </span>

          <CopyButton content={memo.content} />

          {/* If in trash, show Restore and Permanent Delete */}
          {isTrash ? (
            <>
              {onRestore && (
                <button
                  type="button"
                  onClick={handleRestoreClick}
                  aria-label="Pulihkan memo dari sampah"
                  title="Pulihkan memo kembali ke daftar aktif"
                  className={cn(
                    'flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border border-transparent px-2 text-[10.5px] font-medium text-emerald-400 transition-[color,background-color,border-color,transform] duration-150 ease-glide',
                    'hover:border-emerald-500/30 hover:bg-emerald-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/45 active:scale-90',
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pulihkan</span>
                </button>
              )}
              {onPermanentDelete && (
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  aria-label={confirmDelete ? 'Konfirmasi hapus permanen' : 'Hapus permanen sekarang'}
                  title={confirmDelete ? 'Ketuk lagi untuk menghapus selamanya' : 'Hapus permanen sekarang'}
                  className={cn(
                    'flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border transition-[color,background-color,border-color,transform,padding] duration-150 ease-glide',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/45 active:scale-90',
                    confirmDelete
                      ? 'border-red-500/50 bg-red-500/20 px-2 text-[10px] font-semibold text-red-200'
                      : 'w-9 border-transparent text-zinc-500 hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300',
                  )}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {confirmDelete && <span>Hapus Permanen?</span>}
                </button>
              )}
            </>
          ) : (
            <>
              {onEdit && (
                <button
                  type="button"
                  onClick={isEditing ? handleCancelEdit : handleStartEdit}
                  aria-label={isEditing ? 'Batal edit memo' : 'Edit memo'}
                  title={isEditing ? 'Batal edit' : 'Edit isi memo'}
                  className={cn(
                    'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-transparent transition-[color,background-color,border-color,transform] duration-150 ease-glide',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/45 active:scale-90',
                    isEditing
                      ? 'border-lumos-accent/40 bg-lumos-accent/15 text-lumos-accent'
                      : 'text-zinc-500 hover:border-lumos-line hover:bg-lumos-elevated hover:text-zinc-100',
                  )}
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              {onArchive && (
                <button
                  type="button"
                  onClick={handleToggleArchive}
                  aria-label={isArchived ? 'Kembalikan memo dari arsip' : 'Arsipkan memo'}
                  title={isArchived ? 'Kembalikan dari arsip' : 'Arsipkan memo'}
                  className={cn(
                    'grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-transparent transition-[color,background-color,border-color,transform] duration-150 ease-glide',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/45 active:scale-90',
                    isArchived
                      ? 'border-lumos-accent/30 bg-lumos-accent/10 text-lumos-accent'
                      : 'text-zinc-500 hover:border-lumos-line hover:bg-lumos-elevated hover:text-zinc-100',
                  )}
                >
                  {isArchived ? (
                    <ArchiveRestore className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Archive className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  onClick={handleDeleteClick}
                  aria-label={confirmDelete ? 'Konfirmasi pindah ke sampah' : 'Pindahkan ke sampah (30 hari)'}
                  title={confirmDelete ? 'Ketuk lagi untuk memindahkan ke sampah (tersimpan 30 hari)' : 'Pindahkan ke sampah (tersimpan 30 hari)'}
                  className={cn(
                    'flex h-9 shrink-0 items-center justify-center gap-1 rounded-lg border transition-[color,background-color,border-color,transform,padding] duration-150 ease-glide',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/45 active:scale-90',
                    confirmDelete
                      ? 'border-red-500/40 bg-red-500/15 px-2 text-[10px] font-semibold text-red-300'
                      : 'w-9 border-transparent text-zinc-500 hover:border-red-500/30 hover:bg-red-500/10 hover:text-red-300',
                  )}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {confirmDelete && <span>Ke Sampah?</span>}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {isEditing ? (
        <div className="space-y-2.5">
          <textarea
            ref={editTextareaRef}
            value={draftContent}
            onChange={(e) => {
              setDraftContent(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 360)}px`;
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSaveEdit();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                handleCancelEdit();
              } else if (e.key === 'Enter' && !e.shiftKey) {
                const el = e.currentTarget;
                const result = continueChecklistOnEnter(
                  draftContent,
                  el.selectionStart ?? draftContent.length,
                  el.selectionEnd ?? draftContent.length,
                );
                if (result) {
                  e.preventDefault();
                  setDraftContent(result.nextValue);
                  window.requestAnimationFrame(() => {
                    el.setSelectionRange(result.nextCursor, result.nextCursor);
                    el.style.height = 'auto';
                    el.style.height = `${Math.min(el.scrollHeight, 360)}px`;
                  });
                }
              }
            }}
            rows={4}
            placeholder="Tulis perubahan memo…"
            className="w-full resize-none rounded-xl border border-lumos-line bg-lumos-elevated/80 px-3.5 py-2.5 text-base leading-relaxed text-zinc-100 placeholder-zinc-500 caret-lumos-accent focus:border-lumos-accent/60 focus:outline-none sm:text-[14.5px]"
          />

          {editError && (
            <p role="alert" className="text-xs text-red-300">{editError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertEditToken('tag')}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-lumos-line/70 bg-lumos-elevated/50 px-2.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-lumos-accent/35 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95"
              >
                <Hash className="h-3 w-3" aria-hidden="true" />
                Tag
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insertEditToken('checklist')}
                className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-lumos-line/70 bg-lumos-elevated/50 px-2.5 text-[11px] font-medium text-zinc-300 transition-colors hover:border-lumos-accent/35 hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95"
              >
                <ListChecks className="h-3 w-3" aria-hidden="true" />
                List
              </button>
              <span className="hidden pl-1 text-[10.5px] text-zinc-400 sm:inline">
                Ctrl/⌘+Enter simpan
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={handleCancelEdit}
                className="min-h-10 rounded-xl border border-lumos-line px-3.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-lumos-elevated active:scale-95"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isSavingEdit || !draftContent.trim()}
                onClick={() => void handleSaveEdit()}
                className="flex min-h-10 items-center gap-1.5 rounded-xl bg-lumos-accent px-4 text-xs font-semibold text-lumos-accent-ink transition-colors hover:bg-lumos-accent-soft active:scale-95 disabled:opacity-50"
              >
                {isSavingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Simpan
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <MemoContent
            content={visibleContent}
            isCompleted={isCompleted}
            isTrash={isTrash}
            onSelectTag={onSelectTag}
            onToggleLine={onEdit && !isTrash ? (lineIdx) => void handleToggleChecklistLine(lineIdx) : undefined}
          />

          {isTruncated && (
            <button
              type="button"
              onClick={() => {
                haptic(6);
                setIsExpanded((prev) => !prev);
              }}
              className="mt-1.5 inline-flex min-h-9 items-center gap-1 rounded-lg px-2 -ml-2 text-xs font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/10 active:scale-95"
            >
              {isExpanded ? (
                <>
                  <span>Tampilkan lebih sedikit</span>
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              ) : (
                <>
                  <span>Baca selengkapnya</span>
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                </>
              )}
            </button>
          )}
        </>
      )}

      {memo.agyNote && (
        <div className="mt-2.5 rounded-xl border border-violet-500/20 bg-violet-500/5 px-3 py-2 text-xs leading-relaxed text-zinc-300">
          <span className="mr-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
            Lumi / AGY:
          </span>
          {memo.agyNote}
        </div>
      )}

      {/* Footer: left = quick chips (tags, pin, calendar bridge), right = DD/MM/YYYY */}
      <div className="mt-3 flex flex-wrap items-end justify-between gap-2 pt-0.5">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {extraTags.map((tag) => {
            const isTagActive = activeTag === tag.toLowerCase();
            return (
              <button
                type="button"
                key={tag}
                onClick={() => !isTrash && onSelectTag?.(tag.toLowerCase())}
                disabled={isTrash}
                className={cn(
                  'rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50',
                  isTrash
                    ? 'border-lumos-line/50 bg-lumos-surface/40 text-zinc-500 cursor-default'
                    : isTagActive
                      ? 'border-lumos-accent bg-lumos-accent/20 text-lumos-accent'
                      : 'border-lumos-line/80 bg-lumos-elevated/80 text-zinc-300 hover:border-lumos-accent/30 hover:text-zinc-100',
                )}
              >
                #{tag}
              </button>
            );
          })}

          {!isTrash && onTogglePin && (
            <button
              type="button"
              onClick={handleTogglePinClick}
              aria-label={isPinned ? 'Lepas sematan memo' : 'Sematkan memo ke atas'}
              title={isPinned ? 'Lepas pin' : 'Pin ke atas'}
              className={cn(
                'inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95',
                isPinned
                  ? 'border-lumos-accent/35 bg-lumos-accent/15 text-lumos-accent'
                  : 'border-lumos-line/60 bg-lumos-elevated/40 text-zinc-400 hover:border-lumos-line-strong hover:text-zinc-200',
              )}
            >
              <Pin className="h-3 w-3" aria-hidden="true" />
              <span>{isPinned ? 'Dipin' : 'Pin'}</span>
            </button>
          )}

          {!isTrash && onPromoteToCalendar && (
            <button
              type="button"
              onClick={() => {
                haptic(8);
                onPromoteToCalendar(memo);
              }}
              title={
                scheduleHint
                  ? `Terdeteksi "${scheduleHint.matchedText}" — klik untuk buat jadwal di Kalender`
                  : 'Jadikan jadwal di Kalender'
              }
              className={cn(
                'inline-flex min-h-8 items-center gap-1 rounded-lg border px-2.5 text-[10.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95',
                scheduleHint
                  ? 'border-lumos-accent/40 bg-lumos-accent/[0.12] text-lumos-accent hover:bg-lumos-accent/20'
                  : 'border-lumos-line/60 bg-lumos-elevated/40 text-zinc-400 hover:border-lumos-line-strong hover:text-zinc-200',
              )}
            >
              <CalendarPlus className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{scheduleHint ? `+ Jadwal · ${scheduleHint.label}` : 'Jadwal'}</span>
            </button>
          )}
        </div>

        <time
          dateTime={new Date(memo.createdAt).toISOString()}
          title={`Dibuat pada ${createdDateStr}`}
          className="ml-auto shrink-0 text-[10.5px] font-medium tabular-nums tracking-wide text-zinc-500"
        >
          {createdDateStr}
        </time>
      </div>
    </article>
  );
}
