import {
  AlertTriangle,
  Bell,
  Calendar as CalendarIcon,
  Clock,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Repeat,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import type {
  CalendarEventItem,
  CalendarOccurrence,
  CalendarRecurrence,
  CalendarTagItem,
  RecurrenceFreq,
} from '@shared/types';
import {
  MAX_REMINDER_OFFSETS,
  formatLocalDate,
  formatMultiReminderSummary,
  formatRecurrenceSummary,
  getEffectiveReminderOffsets,
  getWeekday,
  isEventRecurring,
  parseEventDateTime,
  shiftEndTimePreservingDuration,
} from '@shared/recurrence';

import { getSwatch, resolveEventSwatch } from '../../lib/calendarColors';
import { useModalDialog } from '../../lib/useModalDialog';
import { cn, haptic } from '../../lib/utils';
import {
  WEEKDAY_ORDER_MON_FIRST,
  formatFullDateId,
  formatOccurrenceTime,
} from './calendarDates';

export interface EventDraftInitial {
  date: string;
  startTime?: string;
  allDay?: boolean;
  defaultTagId?: string;
  title?: string;
  description?: string;
  tags?: string[];
}

const REMINDER_OPTIONS_TIMED: Array<{ offset: number; label: string }> = [
  { offset: 1440, label: 'H-1' },
  { offset: 60, label: '1 jam' },
  { offset: 30, label: '30 mnt' },
  { offset: 15, label: '15 mnt' },
  { offset: 0, label: 'Tepat waktu' },
];

const REMINDER_OPTIONS_ALLDAY: Array<{ offset: number; label: string }> = [
  { offset: 1440, label: 'H-1 (pagi)' },
  { offset: 0, label: 'Hari H (pagi)' },
];

interface DesktopDayInspectorProps {
  selectedDate: string;
  dayOccurrences: CalendarOccurrence[];
  selectedOccurrence: CalendarOccurrence | null;
  tagMap: Map<string, CalendarTagItem>;
  onSelectOccurrence: (occ: CalendarOccurrence | null) => void;
  onCreateAtDate: (dateStr: string) => void;
  onEditEvent: (event: CalendarEventItem) => void;
  onDeleteAll: (eventId: string) => Promise<void>;
  onSkipSingle: (event: CalendarEventItem, occurrenceDate: string) => Promise<void>;
}

/** Apple macOS-style right inspector panel for desktop viewports (`lg:flex`). */
export function DesktopDayInspector({
  selectedDate,
  dayOccurrences,
  selectedOccurrence,
  tagMap,
  onSelectOccurrence,
  onCreateAtDate,
  onEditEvent,
  onDeleteAll,
  onSkipSingle,
}: DesktopDayInspectorProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    setConfirmDelete(false);
    setDeleting(false);
    setActionError(null);
  }, [selectedOccurrence?.occurrenceKey, selectedDate]);

  if (selectedOccurrence) {
    const ev = selectedOccurrence.event;
    const swatch = resolveEventSwatch(ev, tagMap);
    const recurring = isEventRecurring(ev);

    const runDeleteAll = async () => {
      setDeleting(true);
      setActionError(null);
      try {
        await onDeleteAll(ev.id);
        onSelectOccurrence(null);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Gagal menghapus jadwal.');
      } finally {
        setDeleting(false);
      }
    };

    const runSkipSingle = async () => {
      setDeleting(true);
      setActionError(null);
      try {
        await onSkipSingle(ev, selectedOccurrence.occurrenceDate);
        onSelectOccurrence(null);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Gagal melewati tanggal jadwal.');
      } finally {
        setDeleting(false);
      }
    };

    return (
      <aside className="hidden w-72 shrink-0 flex-col rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 p-4 shadow-panel backdrop-blur-xl lg:flex">
        <div className="mb-3 flex items-center justify-between border-b border-lumos-line/55 pb-3">
          <button
            type="button"
            onClick={() => {
              haptic(6);
              onSelectOccurrence(null);
            }}
            className="text-[11px] font-medium text-zinc-400 hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 rounded"
          >
            ← Daftar jadwal
          </button>
          <button
            type="button"
            onClick={() => onSelectOccurrence(null)}
            aria-label="Tutup detail"
            className="grid h-7 w-7 place-items-center rounded-lg text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-start gap-2.5">
          <span className={cn('mt-1 h-6 w-1.5 shrink-0 rounded-full', swatch.bar)} />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold leading-snug text-zinc-100">{ev.title}</h3>
            <p className="mt-1 text-xs text-zinc-400">
              {formatFullDateId(selectedOccurrence.occurrenceDate)}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2.5 text-zinc-300">
            <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <span className="tabular-nums">{formatOccurrenceTime(selectedOccurrence)}</span>
          </div>

          {ev.location && (
            <div className="flex items-center gap-2.5 text-zinc-300">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span>{ev.location}</span>
            </div>
          )}

          {recurring && (
            <div className="flex items-center gap-2.5 text-zinc-300">
              <Repeat className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
              <span>
                {formatRecurrenceSummary(ev.recurrence, ev.start)}
                {ev.recurrence?.until ? ` · s/d ${ev.recurrence.until}` : ''}
              </span>
            </div>
          )}

          <div className="flex items-center gap-2.5 text-zinc-300">
            <Bell
              className={cn(
                'h-3.5 w-3.5 shrink-0',
                getEffectiveReminderOffsets(ev).length > 0
                  ? 'text-lumos-accent'
                  : 'text-zinc-500',
              )}
            />
            <span>
              Pengingat:{' '}
              <strong className="font-medium text-zinc-200">
                {formatMultiReminderSummary(
                  getEffectiveReminderOffsets(ev),
                  selectedOccurrence.allDay,
                  ev.reminderTime,
                )}
              </strong>
            </span>
          </div>

          {ev.tags && ev.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {ev.tags.map((tagId) => {
                const tag = tagMap.get(tagId);
                const sw = tag ? getSwatch(tag.color) : swatch;
                return (
                  <span
                    key={tagId}
                    className={cn(
                      'rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                      sw.pillBg,
                      sw.pillBorder,
                      sw.pillText,
                    )}
                  >
                    #{tag?.name ?? tagId}
                  </span>
                );
              })}
            </div>
          )}

          {ev.description && (
            <div className="rounded-xl border border-lumos-line/60 bg-lumos-elevated/60 p-3 text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap">
              {ev.description}
            </div>
          )}
        </div>

        <div className="mt-auto pt-5">
          {actionError && (
            <p
              role="alert"
              className="mb-2.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-[11px] text-red-200"
            >
              {actionError}
            </p>
          )}
          {!confirmDelete ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  haptic(8);
                  onEditEvent(ev);
                }}
                className="flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-lumos-accent/40 bg-lumos-accent/15 px-3 text-xs font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/25 active:scale-95"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Edit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  haptic(8);
                  setConfirmDelete(true);
                }}
                className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3 text-xs font-medium text-red-300 transition-colors hover:bg-red-500/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 active:scale-95"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Hapus</span>
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-red-200">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-400" />
                {recurring ? 'Hapus jadwal berulang?' : 'Hapus jadwal ini?'}
              </p>
              <div className="mt-2.5 flex flex-col gap-1.5">
                {recurring && (
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void runSkipSingle()}
                    className="flex min-h-9 w-full items-center justify-center rounded-lg border border-lumos-line bg-lumos-surface px-3 text-xs font-medium text-zinc-200 hover:bg-lumos-elevated disabled:opacity-60"
                  >
                    Lewati tgl {selectedOccurrence.occurrenceDate} saja
                  </button>
                )}
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void runDeleteAll()}
                  className="flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-red-500 px-3 text-xs font-semibold text-white hover:bg-red-400 disabled:opacity-60"
                >
                  {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {recurring ? 'Hapus semua rangkaian' : 'Ya, hapus permanen'}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setConfirmDelete(false);
                    setActionError(null);
                  }}
                  className="min-h-8 w-full rounded-lg text-xs text-zinc-400 hover:text-zinc-200"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  }

  // Default: Selected Day Summary
  return (
    <aside className="hidden w-72 shrink-0 flex-col rounded-2xl border border-lumos-line/70 bg-lumos-surface/85 p-4 shadow-panel backdrop-blur-xl lg:flex">
      <div className="mb-3 flex items-start justify-between gap-2 border-b border-lumos-line/55 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-zinc-100">
            {formatFullDateId(selectedDate)}
          </h3>
          <p className="mt-0.5 text-[11px] text-zinc-400">
            {dayOccurrences.length === 0
              ? 'Tidak ada jadwal'
              : `${dayOccurrences.length} jadwal di hari ini`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            haptic(8);
            onCreateAtDate(selectedDate);
          }}
          title="Tambah jadwal di tanggal ini"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-lumos-accent/35 bg-lumos-accent/15 text-lumos-accent transition-colors hover:bg-lumos-accent/25 active:scale-95"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      {dayOccurrences.length === 0 ? (
        <div className="my-auto py-10 text-center">
          <p className="text-xs text-zinc-500">Belum ada jadwal pada tanggal ini.</p>
          <button
            type="button"
            onClick={() => {
              haptic(8);
              onCreateAtDate(selectedDate);
            }}
            className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-lumos-line bg-lumos-elevated/70 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-lumos-accent/40 hover:text-lumos-accent"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah di tanggal ini
          </button>
        </div>
      ) : (
        <div className="space-y-2 overflow-y-auto pr-0.5">
          {dayOccurrences.map((occ) => {
            const swatch = resolveEventSwatch(occ.event, tagMap);
            const hasReminder = getEffectiveReminderOffsets(occ.event).length > 0;

            return (
              <button
                key={occ.occurrenceKey}
                type="button"
                onClick={() => {
                  haptic(6);
                  onSelectOccurrence(occ);
                }}
                className="flex w-full items-stretch gap-2.5 rounded-xl border border-lumos-line/65 bg-lumos-elevated/55 p-3 text-left transition-all hover:border-lumos-line-strong hover:bg-lumos-elevated active:scale-[0.99]"
              >
                <span className={cn('w-1 shrink-0 rounded-full', swatch.bar)} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-medium text-zinc-400 tabular-nums">
                      {formatOccurrenceTime(occ)}
                    </span>
                    <div className="flex items-center gap-1 text-zinc-400">
                      {occ.isRecurring && <Repeat className="h-3 w-3" />}
                      {hasReminder && <Bell className="h-3 w-3 text-lumos-accent" />}
                    </div>
                  </div>
                  <p className="mt-0.5 truncate text-xs font-semibold text-zinc-100">
                    {occ.event.title}
                  </p>
                  {occ.event.location && (
                    <p className="mt-0.5 truncate text-[11px] text-zinc-400">
                      {occ.event.location}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </aside>
  );
}

interface EventModalSheetProps {
  mode: 'view' | 'create' | 'edit';
  occurrence?: CalendarOccurrence | null;
  editingEvent?: CalendarEventItem | null;
  draftInitial?: EventDraftInitial | null;
  tags: CalendarTagItem[];
  tagMap: Map<string, CalendarTagItem>;
  onClose: () => void;
  onSwitchToEdit: (event: CalendarEventItem) => void;
  onOpenTagManager: () => void;
  onSave: (event: CalendarEventItem) => Promise<void>;
  onDeleteAll: (eventId: string) => Promise<void>;
  onSkipSingle: (event: CalendarEventItem, occurrenceDate: string) => Promise<void>;
}

/**
 * Unified iOS Bottom Sheet (mobile) + Apple Modal (desktop) for Event View, Create & Edit.
 */
export function EventModalSheet({
  mode,
  occurrence,
  editingEvent,
  draftInitial,
  tags,
  tagMap,
  onClose,
  onSwitchToEdit,
  onOpenTagManager,
  onSave,
  onDeleteAll,
  onSkipSingle,
}: EventModalSheetProps) {
  const sourceEvent = mode === 'edit' ? editingEvent : occurrence?.event ?? null;
  const parsedStart = sourceEvent ? parseEventDateTime(sourceEvent.start) : null;
  const parsedEnd = sourceEvent?.end ? parseEventDateTime(sourceEvent.end) : null;

  const [title, setTitle] = useState(sourceEvent?.title ?? draftInitial?.title ?? '');
  const initialSnapshot = useMemo(() => {
    const initAllDay = sourceEvent
      ? sourceEvent.allDay !== false
      : draftInitial?.allDay ?? (draftInitial?.startTime ? false : true);
    const initStartDate =
      parsedStart?.date ?? draftInitial?.date ?? formatLocalDate(new Date(), 'Asia/Jakarta');
    const initEndDate = parsedEnd?.date ?? '';
    const initStartTime = parsedStart?.time ?? draftInitial?.startTime ?? '09:00';
    const initEndTime =
      parsedEnd?.time ??
      shiftEndTimePreservingDuration('', '', parsedStart?.time ?? draftInitial?.startTime ?? '09:00');
    const initTags =
      sourceEvent?.tags && sourceEvent.tags.length > 0
        ? sourceEvent.tags
        : draftInitial?.tags && draftInitial.tags.length > 0
          ? draftInitial.tags
          : draftInitial?.defaultTagId
            ? [draftInitial.defaultTagId]
            : sourceEvent
              ? []
              : tags[0]
                ? [tags[0].id]
                : ['kuliah'];
    const initFreq: RecurrenceFreq = sourceEvent?.recurrence?.freq ?? 'none';
    const initInterval = sourceEvent?.recurrence?.interval ?? 1;
    const initByWeekday =
      sourceEvent?.recurrence?.byWeekday && sourceEvent.recurrence.byWeekday.length > 0
        ? sourceEvent.recurrence.byWeekday
        : [getWeekday(initStartDate)];
    const initUntil = sourceEvent?.recurrence?.until ?? '';
    const initReminders = sourceEvent
      ? getEffectiveReminderOffsets(sourceEvent)
      : initAllDay
        ? []
        : [30];
    const initReminderTime = sourceEvent?.reminderTime ?? '07:00';
    const initLocation = sourceEvent?.location ?? '';
    const initDescription = sourceEvent?.description ?? draftInitial?.description ?? '';

    return {
      title: sourceEvent?.title ?? draftInitial?.title ?? '',
      allDay: initAllDay,
      startDate: initStartDate,
      endDate: initEndDate,
      startTime: initStartTime,
      endTime: initEndTime,
      selectedTags: initTags,
      freq: initFreq,
      interval: initInterval,
      byWeekday: initByWeekday,
      until: initUntil,
      reminderOffsets: initReminders,
      reminderTime: initReminderTime,
      location: initLocation,
      description: initDescription,
    };
    // Snapshot captured once on mount (parent keys EventModalSheet per session)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [allDay, setAllDay] = useState(initialSnapshot.allDay);
  const [startDate, setStartDate] = useState(initialSnapshot.startDate);
  const [endDate, setEndDate] = useState(initialSnapshot.endDate);
  const [startTime, setStartTime] = useState(initialSnapshot.startTime);
  const [endTime, setEndTime] = useState(initialSnapshot.endTime);
  const [selectedTags, setSelectedTags] = useState<string[]>(initialSnapshot.selectedTags);
  const [freq, setFreq] = useState<RecurrenceFreq>(initialSnapshot.freq);
  const [interval, setIntervalVal] = useState<number>(initialSnapshot.interval);
  const [byWeekday, setByWeekday] = useState<number[]>(initialSnapshot.byWeekday);
  const [until, setUntil] = useState(initialSnapshot.until);
  const [reminderOffsets, setReminderOffsets] = useState<number[]>(initialSnapshot.reminderOffsets);
  const [reminderTime, setReminderTime] = useState(initialSnapshot.reminderTime);
  const [location, setLocation] = useState(initialSnapshot.location);
  const [description, setDescription] = useState(initialSnapshot.description);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const formBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (errorMsg && formBodyRef.current) {
      formBodyRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [errorMsg]);

  const isDirty = useMemo(() => {
    if (mode === 'view') return false;
    const sameList = (a: (string | number)[], b: (string | number)[]) =>
      a.length === b.length && a.every((v, idx) => v === b[idx]);
    return (
      title !== initialSnapshot.title ||
      allDay !== initialSnapshot.allDay ||
      startDate !== initialSnapshot.startDate ||
      endDate !== initialSnapshot.endDate ||
      startTime !== initialSnapshot.startTime ||
      endTime !== initialSnapshot.endTime ||
      !sameList(selectedTags, initialSnapshot.selectedTags) ||
      freq !== initialSnapshot.freq ||
      interval !== initialSnapshot.interval ||
      !sameList(byWeekday, initialSnapshot.byWeekday) ||
      until !== initialSnapshot.until ||
      !sameList(reminderOffsets, initialSnapshot.reminderOffsets) ||
      reminderTime !== initialSnapshot.reminderTime ||
      location !== initialSnapshot.location ||
      description !== initialSnapshot.description
    );
  }, [
    mode,
    title,
    allDay,
    startDate,
    endDate,
    startTime,
    endTime,
    selectedTags,
    freq,
    interval,
    byWeekday,
    until,
    reminderOffsets,
    reminderTime,
    location,
    description,
    initialSnapshot,
  ]);

  const handleBackdropClose = () => {
    if (saving) return;
    if ((mode === 'create' || mode === 'edit') && isDirty) {
      setErrorMsg('Ada perubahan belum disimpan — klik Simpan atau Batal.');
      return;
    }
    onClose();
  };

  useModalDialog({ open: true, onClose: handleBackdropClose, disabled: saving });

  const toggleTag = (tagId: string) => {
    haptic(6);
    setSelectedTags((prev) =>
      prev.includes(tagId) ? prev.filter((id) => id !== tagId) : [...prev, tagId],
    );
  };

  const toggleWeekday = (wd: number) => {
    haptic(6);
    setByWeekday((prev) => {
      if (prev.includes(wd)) {
        return prev.length > 1 ? prev.filter((d) => d !== wd) : prev;
      }
      return [...prev, wd].sort((a, b) => a - b);
    });
  };

  const toggleReminderOffset = (offset: number) => {
    haptic(6);
    setReminderOffsets((prev) => {
      if (prev.includes(offset)) {
        return prev.filter((v) => v !== offset);
      }
      if (prev.length >= MAX_REMINDER_OFFSETS) {
        return [...prev.slice(1), offset].sort((a, b) => b - a);
      }
      return [...prev, offset].sort((a, b) => b - a);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Judul kegiatan wajib diisi.');
      return;
    }
    if (!startDate) {
      setErrorMsg('Tanggal mulai wajib dipilih.');
      return;
    }
    if (allDay && endDate && endDate < startDate) {
      setErrorMsg('Tanggal selesai tidak boleh lebih awal dari tanggal mulai.');
      return;
    }
    if (!allDay && endTime && startTime && endTime <= startTime) {
      setErrorMsg('Jam selesai harus lebih lambat dari jam mulai.');
      return;
    }
    if (freq !== 'none' && until && until < startDate) {
      setErrorMsg('Batas akhir pengulangan tidak boleh sebelum tanggal mulai.');
      return;
    }

    haptic(10);
    setSaving(true);

    try {
      const recurrence: CalendarRecurrence | undefined =
        freq === 'none'
          ? undefined
          : {
              freq,
              interval: Math.max(1, interval),
              ...(freq === 'weekly' && byWeekday.length > 0 ? { byWeekday } : {}),
              ...(until ? { until } : {}),
              ...(sourceEvent?.recurrence?.exdates ? { exdates: sourceEvent.recurrence.exdates } : {}),
            };

      const startValue = allDay ? startDate : `${startDate}T${startTime || '09:00'}`;
      let endValue: string | undefined;
      if (allDay) {
        if (endDate && endDate > startDate) endValue = endDate;
      } else if (endTime) {
        endValue = `${startDate}T${endTime}`;
      }

      const sortedOffsets = [...reminderOffsets].sort((a, b) => b - a).slice(0, MAX_REMINDER_OFFSETS);
      const reminderMinutes = sortedOffsets.length > 0 ? sortedOffsets[0] : null;

      const nextEvent: CalendarEventItem = {
        id:
          mode === 'edit' && sourceEvent
            ? sourceEvent.id
            : `event-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: trimmedTitle,
        start: startValue,
        end: endValue,
        allDay,
        tags: selectedTags.length > 0 ? selectedTags : undefined,
        location: location.trim() || undefined,
        description: description.trim() || undefined,
        recurrence,
        reminderMinutes,
        reminderOffsets: sortedOffsets.length > 0 ? sortedOffsets : undefined,
        reminderTime: allDay && sortedOffsets.length > 0 ? reminderTime || '07:00' : undefined,
        createdAt: sourceEvent?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
      };

      await onSave(nextEvent);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan jadwal.');
    } finally {
      setSaving(false);
    }
  };

  // ── VIEW MODE (Mobile Event Detail Bottom Sheet) ────────────────────
  if (mode === 'view' && occurrence) {
    const ev = occurrence.event;
    const swatch = resolveEventSwatch(ev, tagMap);
    const recurring = isEventRecurring(ev);

    const handleDeleteAllClick = async () => {
      setSaving(true);
      setErrorMsg(null);
      try {
        await onDeleteAll(ev.id);
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus jadwal.');
      } finally {
        setSaving(false);
      }
    };

    const handleSkipSingleClick = async () => {
      setSaving(true);
      setErrorMsg(null);
      try {
        await onSkipSingle(ev, occurrence.occurrenceDate);
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal melewati tanggal jadwal.');
      } finally {
        setSaving(false);
      }
    };

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="event-view-title"
        onClick={handleBackdropClose}
        className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/65 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="animate-sheet-up max-h-[88dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-lumos-line bg-lumos-surface p-5 pb-safe shadow-panel-raised sm:max-w-md sm:rounded-2xl sm:pb-5"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-lumos-line-strong sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <span className={cn('mt-1 h-7 w-1.5 shrink-0 rounded-full', swatch.bar)} />
              <div>
                <h3 id="event-view-title" className="text-base font-semibold text-zinc-100">
                  {ev.title}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {formatFullDateId(occurrence.occurrenceDate)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4 space-y-2.5 text-xs text-zinc-300">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 shrink-0 text-zinc-500" />
              <span className="tabular-nums">{formatOccurrenceTime(occurrence)}</span>
            </div>

            {ev.location && (
              <div className="flex items-center gap-2.5">
                <MapPin className="h-4 w-4 shrink-0 text-zinc-500" />
                <span>{ev.location}</span>
              </div>
            )}

            {recurring && (
              <div className="flex items-center gap-2.5">
                <Repeat className="h-4 w-4 shrink-0 text-zinc-500" />
                <span>
                  {formatRecurrenceSummary(ev.recurrence, ev.start)}
                  {ev.recurrence?.until ? ` · s/d ${ev.recurrence.until}` : ''}
                </span>
              </div>
            )}

            <div className="flex items-center gap-2.5">
              <Bell
                className={cn(
                  'h-4 w-4 shrink-0',
                  getEffectiveReminderOffsets(ev).length > 0
                    ? 'text-lumos-accent'
                    : 'text-zinc-500',
                )}
              />
              <span>
                Pengingat:{' '}
                <strong className="font-medium text-zinc-100">
                  {formatMultiReminderSummary(
                    getEffectiveReminderOffsets(ev),
                    occurrence.allDay,
                    ev.reminderTime,
                  )}
                </strong>
              </span>
            </div>

            {ev.tags && ev.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {ev.tags.map((tagId) => {
                  const tag = tagMap.get(tagId);
                  const sw = tag ? getSwatch(tag.color) : swatch;
                  return (
                    <span
                      key={tagId}
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                        sw.pillBg,
                        sw.pillBorder,
                        sw.pillText,
                      )}
                    >
                      #{tag?.name ?? tagId}
                    </span>
                  );
                })}
              </div>
            )}

            {ev.description && (
              <p className="rounded-xl border border-lumos-line/60 bg-lumos-elevated/60 p-3 text-xs leading-relaxed text-zinc-300 whitespace-pre-wrap">
                {ev.description}
              </p>
            )}
          </div>

          <div className="mt-5">
            {errorMsg && (
              <div
                role="alert"
                className="mb-3 rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200"
              >
                {errorMsg}
              </div>
            )}
            {!confirmDelete ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    haptic(8);
                    onSwitchToEdit(ev);
                  }}
                  className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-lumos-accent px-4 text-sm font-semibold text-lumos-accent-ink transition-colors hover:bg-lumos-accent-soft active:scale-95"
                >
                  <Pencil className="h-4 w-4" />
                  Edit Jadwal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptic(8);
                    setConfirmDelete(true);
                  }}
                  className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 text-sm font-medium text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 active:scale-95"
                >
                  <Trash2 className="h-4 w-4" />
                  Hapus
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-red-500/35 bg-red-500/10 p-3.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-red-200">
                  <AlertTriangle className="h-4 w-4 text-red-400" />
                  {recurring ? 'Hapus jadwal berulang ini?' : 'Yakin hapus jadwal ini?'}
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  {recurring && (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSkipSingleClick()}
                      className="flex min-h-11 w-full items-center justify-center rounded-xl border border-lumos-line bg-lumos-surface px-3 text-xs font-semibold text-zinc-100"
                    >
                      Lewati tgl {occurrence.occurrenceDate} saja
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDeleteAllClick()}
                    className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-red-500 px-3 text-xs font-semibold text-white hover:bg-red-400"
                  >
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    {recurring ? 'Hapus semua rangkaian' : 'Ya, hapus jadwal'}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setConfirmDelete(false);
                      setErrorMsg(null);
                    }}
                    className="min-h-10 w-full rounded-xl text-xs font-medium text-zinc-400"
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── CREATE / EDIT MODE ──────────────────────────────────────────────
  const reminderOptions = allDay ? REMINDER_OPTIONS_ALLDAY : REMINDER_OPTIONS_TIMED;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-form-title"
      onClick={handleBackdropClose}
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/65 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up flex max-h-[90dvh] w-full flex-col rounded-t-3xl border border-lumos-line bg-lumos-surface shadow-panel-raised sm:max-w-lg sm:rounded-2xl"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-lumos-line-strong sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-lumos-line/60 px-5 py-3.5">
          <h3 id="event-form-title" className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <CalendarIcon className="h-4 w-4 text-lumos-accent" />
            <span>{mode === 'edit' ? 'Edit Jadwal' : 'Jadwal Baru'}</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="grid h-9 w-9 place-items-center rounded-full text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div
          ref={formBodyRef}
          className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 text-xs"
        >
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-200"
            >
              {errorMsg}
            </div>
          )}

          {/* Title */}
          <div>
            <label htmlFor="event-title-input" className="block text-[11px] font-medium text-zinc-400">
              Judul Kegiatan
            </label>
            <input
              id="event-title-input"
              type="text"
              required
              autoFocus
              placeholder="Misal: Kuliah Pemrograman C++, Libur Nasional..."
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1.5 min-h-11 w-full rounded-xl border border-lumos-line bg-lumos-elevated/70 px-3.5 text-base text-zinc-100 placeholder-zinc-500 focus:border-lumos-accent focus:outline-none sm:text-sm"
            />
          </div>

          {/* All-day Toggle & Date/Time Inputs */}
          <div className="rounded-2xl border border-lumos-line/70 bg-lumos-elevated/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span id="event-allday-label" className="text-xs font-medium text-zinc-200">
                Seharian penuh
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={allDay}
                aria-labelledby="event-allday-label"
                onClick={() => {
                  haptic(6);
                  const next = !allDay;
                  setAllDay(next);
                  if (next) {
                    // Keep only all-day compatible offsets (H-1 & Hari H)
                    setReminderOffsets((prev) =>
                      prev.filter((v) => v === 0 || v === 1440),
                    );
                  } else if (reminderOffsets.length === 0 && mode === 'create') {
                    setReminderOffsets([30]);
                  }
                }}
                className={cn(
                  'relative h-7 w-12 rounded-full transition-colors',
                  allDay ? 'bg-lumos-accent' : 'bg-zinc-700',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform',
                    allDay ? 'translate-x-5 left-0.5' : 'translate-x-0 left-0.5',
                  )}
                />
              </button>
            </div>

            {allDay ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div>
                  <label htmlFor="event-start-date-allday" className="block text-[11px] text-zinc-400">
                    Tanggal Mulai
                  </label>
                  <input
                    id="event-start-date-allday"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="event-end-date-allday" className="block text-[11px] text-zinc-400">
                    Tanggal Selesai (Opsional)
                  </label>
                  <input
                    id="event-end-date-allday"
                    type="date"
                    min={startDate}
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="event-start-date-timed" className="block text-[11px] text-zinc-400">
                    Tanggal
                  </label>
                  <input
                    id="event-start-date-timed"
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="event-start-time" className="block text-[11px] text-zinc-400">
                    Jam Mulai
                  </label>
                  <input
                    id="event-start-time"
                    type="time"
                    required
                    value={startTime}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      if (nextStart) {
                        setEndTime((prevEnd) =>
                          shiftEndTimePreservingDuration(startTime, prevEnd, nextStart),
                        );
                      }
                      setStartTime(nextStart);
                    }}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="event-end-time" className="block text-[11px] text-zinc-400">
                    Jam Selesai
                  </label>
                  <input
                    id="event-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Multi-Tag Selector */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
                <Tag className="h-3 w-3" />
                Kategori Tag
              </label>
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  onOpenTagManager();
                }}
                className="text-[11px] font-medium text-lumos-accent hover:underline"
              >
                + Kelola Tag
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const sw = getSwatch(tag.color);
                const active = selectedTags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={cn(
                      'flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-all active:scale-95',
                      active
                        ? sw.chipActive
                        : 'border-lumos-line bg-lumos-elevated/50 text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    <span className={cn('h-2 w-2 rounded-full', sw.dot)} />
                    <span>#{tag.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Recurrence (Mingguan / Bulanan / Tahunan) */}
          <div className="rounded-2xl border border-lumos-line/70 bg-lumos-elevated/40 p-3.5 space-y-3">
            <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
              <Repeat className="h-3.5 w-3.5 text-lumos-accent" />
              Pengulangan Jadwal
            </label>

            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'none', label: 'Sekali' },
                  { id: 'weekly', label: 'Mingguan' },
                  { id: 'monthly', label: 'Bulanan' },
                  { id: 'yearly', label: 'Tahunan' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setFreq(opt.id);
                    if (opt.id === 'weekly' && byWeekday.length === 0) {
                      setByWeekday([getWeekday(startDate)]);
                    }
                  }}
                  className={cn(
                    'min-h-9 rounded-xl border text-[11.5px] font-medium transition-colors active:scale-95',
                    freq === opt.id
                      ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent'
                      : 'border-lumos-line bg-lumos-surface text-zinc-400 hover:text-zinc-200',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {freq === 'weekly' && (
              <div>
                <p className="mb-1.5 text-[11px] text-zinc-400">Ulangi di hari:</p>
                <div className="grid grid-cols-7 gap-1">
                  {WEEKDAY_ORDER_MON_FIRST.map(({ index, short }) => {
                    const active = byWeekday.includes(index);
                    return (
                      <button
                        key={index}
                        type="button"
                        onClick={() => toggleWeekday(index)}
                        className={cn(
                          'min-h-9 rounded-xl border text-[11px] font-semibold transition-colors active:scale-95',
                          active
                            ? 'border-lumos-accent bg-lumos-accent text-lumos-accent-ink'
                            : 'border-lumos-line bg-lumos-surface text-zinc-400 hover:text-zinc-200',
                        )}
                      >
                        {short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {freq !== 'none' && (
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="event-interval-input" className="block text-[11px] text-zinc-400">
                    Interval (tiap N {freq === 'weekly' ? 'minggu' : freq === 'monthly' ? 'bulan' : 'tahun'})
                  </label>
                  <input
                    id="event-interval-input"
                    type="number"
                    min={1}
                    max={12}
                    value={interval}
                    onChange={(e) => setIntervalVal(Math.max(1, Number(e.target.value) || 1))}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="event-until-input" className="block text-[11px] text-zinc-400">
                    Berakhir Tgl (Opsional)
                  </label>
                  <input
                    id="event-until-input"
                    type="date"
                    min={startDate}
                    value={until}
                    onChange={(e) => setUntil(e.target.value)}
                    className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Multi-Reminder HP + Laptop Toast (up to 3 offsets) */}
          <div className="rounded-2xl border border-lumos-line/70 bg-lumos-elevated/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
                <Bell className="h-3.5 w-3.5 text-lumos-accent" />
                Pengingat HP &amp; Laptop (maks. {MAX_REMINDER_OFFSETS})
              </label>
              {reminderOffsets.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setReminderOffsets([]);
                  }}
                  className="text-[10.5px] font-medium text-zinc-400 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 rounded"
                >
                  Matikan
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  haptic(6);
                  setReminderOffsets([]);
                }}
                className={cn(
                  'min-h-9 rounded-xl border px-3 text-[11.5px] font-medium transition-colors active:scale-95',
                  reminderOffsets.length === 0
                    ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent'
                    : 'border-lumos-line bg-lumos-surface text-zinc-400 hover:text-zinc-200',
                )}
              >
                Mati
              </button>
              {reminderOptions.map((opt) => {
                const active = reminderOffsets.includes(opt.offset);
                return (
                  <button
                    key={opt.offset}
                    type="button"
                    onClick={() => toggleReminderOffset(opt.offset)}
                    className={cn(
                      'min-h-9 rounded-xl border px-3 text-[11.5px] font-medium transition-colors active:scale-95',
                      active
                        ? 'border-lumos-accent/55 bg-lumos-accent/[0.18] text-lumos-accent shadow-sm'
                        : 'border-lumos-line bg-lumos-surface text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {allDay && reminderOffsets.length > 0 && (
              <div className="flex items-center gap-2 pt-0.5">
                <label htmlFor="event-reminder-time" className="shrink-0 text-[11px] text-zinc-400">
                  Jam WIB:
                </label>
                <input
                  id="event-reminder-time"
                  type="time"
                  value={reminderTime}
                  onChange={(e) => setReminderTime(e.target.value)}
                  className="min-h-9 w-36 rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 focus:border-lumos-accent focus:outline-none sm:text-xs"
                />
              </div>
            )}
          </div>

          {/* Location & Description */}
          <div className="space-y-3">
            <div>
              <label htmlFor="event-location-input" className="block text-[11px] font-medium text-zinc-400">
                Lokasi (Opsional)
              </label>
              <input
                id="event-location-input"
                type="text"
                placeholder="Misal: Ruang B204, Zoom, Lab Komputer..."
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="mt-1 min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-elevated/70 px-3 text-base text-zinc-100 placeholder-zinc-500 focus:border-lumos-accent focus:outline-none sm:text-xs"
              />
            </div>

            <div>
              <label htmlFor="event-desc-input" className="block text-[11px] font-medium text-zinc-400">
                Catatan / Deskripsi (Opsional)
              </label>
              <textarea
                id="event-desc-input"
                rows={2}
                placeholder="Detail materi, link rapat, atau pengingat tambahan..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-xl border border-lumos-line bg-lumos-elevated/70 px-3 py-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:border-lumos-accent focus:outline-none sm:text-xs"
              />
            </div>
          </div>
        </div>

        {/* Sticky Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-lumos-line/60 px-5 py-3.5 pb-safe sm:pb-3.5">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="min-h-11 rounded-xl border border-lumos-line px-4 text-xs font-medium text-zinc-300 hover:bg-lumos-elevated"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={saving}
            className="flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-lumos-accent px-5 text-xs font-semibold text-lumos-accent-ink shadow-sm transition-colors hover:bg-lumos-accent-soft active:scale-95 disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {mode === 'edit' ? 'Simpan Perubahan' : 'Simpan Jadwal'}
          </button>
        </div>
      </form>
    </div>
  );
}
