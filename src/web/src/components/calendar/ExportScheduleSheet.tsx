import {
  AlertTriangle,
  Calendar as CalendarIcon,
  Check,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  MessageSquareText,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import {
  filterEventsForExport,
  generateCsvExport,
  generateIcsExport,
  generateJsonExport,
  generateMarkdownExport,
  generatePlainTextExport,
  generateXlsxBytes,
  hasPrivateTagSelected,
  isTagPrivate,
  resolveExportRange,
  type ExportFormatId,
  type ExportPresetId,
  type ExportRangeId,
  type MarkdownStyle,
} from '@shared/exportSchedule';
import { expandAllEvents } from '@shared/recurrence';
import type { CalendarEventItem, CalendarTagItem } from '@shared/types';

import { getSwatch } from '../../lib/calendarColors';
import { showToast } from '../../lib/toast';
import { useCurrentDate } from '../../lib/useCurrentDate';
import { useModalDialog } from '../../lib/useModalDialog';
import { cn, copyText, haptic } from '../../lib/utils';

interface ExportScheduleSheetProps {
  events: CalendarEventItem[];
  tags: CalendarTagItem[];
  /** Currently active/visible tag IDs in CalendarView (used for "Ikuti Kalender" preset). */
  activeCalendarTagIds: string[];
  /** True once Firestore `calendarTags` has delivered its initial snapshot (prevents custom private tag race). */
  tagsHydrated?: boolean;
  onClose: () => void;
}

const FORMAT_OPTIONS: Array<{
  id: ExportFormatId;
  label: string;
  ext: string;
  hint: string;
  copyable: boolean;
  Icon: typeof FileText;
}> = [
  {
    id: 'ics',
    label: 'Kalender (.ics)',
    ext: 'ics',
    hint: 'Google / Apple / Notion Calendar + VALARM',
    copyable: true,
    Icon: CalendarIcon,
  },
  {
    id: 'xlsx',
    label: 'Excel (.xlsx)',
    ext: 'xlsx',
    hint: 'Microsoft Excel / LibreOffice (kolom rapi)',
    copyable: false,
    Icon: FileSpreadsheet,
  },
  {
    id: 'csv',
    label: 'Sheets / Notion (.csv)',
    ext: 'csv',
    hint: 'Google Sheets, Notion DB, Airtable',
    copyable: true,
    Icon: Table2,
  },
  {
    id: 'md',
    label: 'Markdown (.md)',
    ext: 'md',
    hint: 'Obsidian, Notion, GitHub, Logseq',
    copyable: true,
    Icon: FileText,
  },
  {
    id: 'text',
    label: 'Teks WA (.txt)',
    ext: 'txt',
    hint: 'WhatsApp, Telegram, Discord, grup kelas',
    copyable: true,
    Icon: MessageSquareText,
  },
  {
    id: 'json',
    label: 'JSON (.json)',
    ext: 'json',
    hint: 'Backup struktur penuh & automasi',
    copyable: true,
    Icon: Code2,
  },
];

const RANGE_OPTIONS: Array<{ id: ExportRangeId; label: string }> = [
  { id: 'week', label: 'Minggu Ini' },
  { id: 'month', label: 'Bulan Ini' },
  { id: 'semester', label: 'Semester (6 Bln)' },
  { id: 'all', label: 'Semua Jadwal' },
];

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportScheduleSheet({
  events,
  tags,
  activeCalendarTagIds,
  tagsHydrated = true,
  onClose,
}: ExportScheduleSheetProps) {
  const { todayWib } = useCurrentDate();
  const nonPrivateTagIds = useMemo(
    () => tags.filter((t) => !isTagPrivate(t)).map((t) => t.id),
    [tags],
  );
  const allTagIds = useMemo(() => tags.map((t) => t.id), [tags]);

  // Default: Safe Share preset ("Semua kecuali Privat")
  const [preset, setPreset] = useState<ExportPresetId>('safe');
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>(nonPrivateTagIds);
  const [excludePrivateTags, setExcludePrivateTags] = useState(true);
  const [includeUntagged, setIncludeUntagged] = useState(false);
  const [includeDescription, setIncludeDescription] = useState(false);

  const [rangeId, setRangeId] = useState<ExportRangeId>('month');
  const [formatId, setFormatId] = useState<ExportFormatId>('ics');
  const [mdStyle, setMdStyle] = useState<MarkdownStyle>('checklist');
  const [copiedState, setCopiedState] = useState<'idle' | 'copied'>('idle');
  const didSyncHydratedRef = useRef(false);

  // Once Firestore tags finish hydrating, re-sync the safe preset so any custom private tags are excluded
  useEffect(() => {
    if (!tagsHydrated || didSyncHydratedRef.current) return;
    didSyncHydratedRef.current = true;
    if (preset === 'safe') {
      setSelectedTagIds(nonPrivateTagIds);
      setExcludePrivateTags(true);
    }
  }, [tagsHydrated, preset, nonPrivateTagIds]);

  useModalDialog({ open: true, onClose });

  const applyPreset = (nextPreset: ExportPresetId) => {
    haptic(6);
    setPreset(nextPreset);
    if (nextPreset === 'safe') {
      setSelectedTagIds(nonPrivateTagIds);
      setExcludePrivateTags(true);
      setIncludeUntagged(false);
      setIncludeDescription(false);
    } else if (nextPreset === 'active') {
      const nextIds =
        activeCalendarTagIds.length > 0 ? activeCalendarTagIds : nonPrivateTagIds;
      setSelectedTagIds(nextIds);
      setExcludePrivateTags(!hasPrivateTagSelected(nextIds, tags));
      setIncludeUntagged(false);
      setIncludeDescription(false);
    } else if (nextPreset === 'custom') {
      setSelectedTagIds([]);
      setExcludePrivateTags(true);
      setIncludeUntagged(false);
      setIncludeDescription(false);
    } else if (nextPreset === 'backup') {
      setSelectedTagIds(allTagIds);
      setExcludePrivateTags(false);
      setIncludeUntagged(true);
      setIncludeDescription(true);
    }
  };

  const toggleTagSelection = (tag: CalendarTagItem) => {
    haptic(6);
    const exists = selectedTagIds.includes(tag.id);
    const next = exists
      ? selectedTagIds.filter((id) => id !== tag.id)
      : [...selectedTagIds, tag.id];
    setSelectedTagIds(next);
    setPreset('custom');
    // Keep private-tag exclusion automatically enforced whenever no private tag is selected
    setExcludePrivateTags(!hasPrivateTagSelected(next, tags));
  };

  const selectOnlyTag = (tag: CalendarTagItem) => {
    haptic(8);
    setSelectedTagIds([tag.id]);
    setPreset('custom');
    setIncludeUntagged(false);
    setExcludePrivateTags(!isTagPrivate(tag));
  };

  const rangeInfo = useMemo(() => resolveExportRange(rangeId, todayWib), [rangeId, todayWib]);

  // 1. Filter base events by tags & privacy guardrails
  const tagFilteredEvents = useMemo(
    () =>
      filterEventsForExport(events, tags, {
        selectedTagIds,
        excludePrivateTags,
        includeUntagged,
      }),
    [events, tags, selectedTagIds, excludePrivateTags, includeUntagged],
  );

  // 2. Materialize occurrences within selected range
  const occurrences = useMemo(
    () => expandAllEvents(tagFilteredEvents, rangeInfo.start, rangeInfo.end),
    [tagFilteredEvents, rangeInfo],
  );

  // 3. Events participating in selected range (for .ics / .json)
  const rangedEvents = useMemo(() => {
    if (rangeId === 'all') return tagFilteredEvents;
    const idsInWindow = new Set(occurrences.map((o) => o.eventId));
    return tagFilteredEvents.filter((ev) => idsInWindow.has(ev.id));
  }, [rangeId, tagFilteredEvents, occurrences]);

  const exportTitle = useMemo(() => {
    if (selectedTagIds.length === 1) {
      const onlyTag = tags.find((t) => t.id === selectedTagIds[0]);
      return `Jadwal #${onlyTag?.name ?? selectedTagIds[0]} · ${rangeInfo.label}`;
    }
    if (preset === 'safe') return `Jadwal Lumos · ${rangeInfo.label}`;
    if (preset === 'backup') return `Backup Penuh Lumos · ${rangeInfo.label}`;
    return `Jadwal Pilihan Lumos · ${rangeInfo.label}`;
  }, [selectedTagIds, tags, preset, rangeInfo.label]);

  const textOutput = useMemo(() => {
    if (formatId === 'xlsx') return '';
    if (formatId === 'ics') {
      return generateIcsExport(rangedEvents, tags, {
        includeDescription,
        title: exportTitle,
      });
    }
    if (formatId === 'csv') {
      return generateCsvExport(occurrences, tags, { includeDescription });
    }
    if (formatId === 'md') {
      return generateMarkdownExport(occurrences, tags, {
        includeDescription,
        markdownStyle: mdStyle,
        title: exportTitle,
      });
    }
    if (formatId === 'text') {
      return generatePlainTextExport(occurrences, tags, {
        includeDescription,
        title: exportTitle,
      });
    }
    return generateJsonExport(rangedEvents, tags, {
      includeDescription,
      title: exportTitle,
      rangeStart: rangeInfo.start,
      rangeEnd: rangeInfo.end,
    });
  }, [
    formatId,
    rangedEvents,
    occurrences,
    tags,
    includeDescription,
    mdStyle,
    exportTitle,
    rangeInfo,
  ]);

  const previewSnippet = useMemo(() => {
    if (!textOutput) return '';
    const cleaned = textOutput.replace(/^\uFEFF/, '');
    const lines = cleaned.split(/\r?\n/).slice(0, 7);
    return lines.join('\n') + (cleaned.split(/\r?\n/).length > 7 ? '\n…' : '');
  }, [textOutput]);

  const activeFormat = FORMAT_OPTIONS.find((f) => f.id === formatId) ?? FORMAT_OPTIONS[0];
  const itemCount =
    formatId === 'ics' || formatId === 'json' ? rangedEvents.length : occurrences.length;

  const buildFilename = () => {
    const tagSlug =
      selectedTagIds.length === 1
        ? selectedTagIds[0]
        : preset === 'safe'
          ? 'share'
          : preset === 'backup'
            ? 'backup'
            : 'custom';
    return `lumos-${tagSlug}-${rangeId}-${todayWib}.${activeFormat.ext}`;
  };

  const handleDownload = () => {
    if (itemCount === 0) return;
    haptic(10);
    const filename = buildFilename();

    if (formatId === 'xlsx') {
      const bytes = generateXlsxBytes(occurrences, tags, { includeDescription });
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      triggerBrowserDownload(blob, filename);
      showToast({ message: `File .${activeFormat.ext} diunduh`, tone: 'success' });
      return;
    }

    const mimeMap: Record<Exclude<ExportFormatId, 'xlsx'>, string> = {
      ics: 'text/calendar;charset=utf-8',
      csv: 'text/csv;charset=utf-8',
      md: 'text/markdown;charset=utf-8',
      text: 'text/plain;charset=utf-8',
      json: 'application/json;charset=utf-8',
    };
    const blob = new Blob([textOutput], { type: mimeMap[formatId] });
    triggerBrowserDownload(blob, filename);
    showToast({ message: `File .${activeFormat.ext} diunduh`, tone: 'success' });
  };

  const handleCopy = async () => {
    if (!activeFormat.copyable || itemCount === 0) return;
    const ok = await copyText(textOutput.replace(/^\uFEFF/, ''));
    haptic(ok ? 10 : [12, 40, 12]);
    if (ok) {
      setCopiedState('copied');
      showToast({ message: 'Tersalin ke clipboard', tone: 'success', durationMs: 2400 });
      window.setTimeout(() => setCopiedState('idle'), 1800);
    } else {
      showToast({ message: 'Gagal menyalin ke clipboard.', tone: 'error' });
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Jadwal Kalender"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/65 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up flex max-h-[90dvh] w-full flex-col rounded-t-3xl border border-lumos-line bg-lumos-surface shadow-panel-raised sm:max-w-xl sm:rounded-2xl"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-lumos-line-strong sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between border-b border-lumos-line/60 px-5 py-3.5">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Download className="h-4 w-4 text-lumos-accent" />
              <span>Export &amp; Bagikan Jadwal</span>
            </h3>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Pilih 1 tag, beberapa tag, atau semua kecuali tag privat
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="grid h-9 w-9 place-items-center rounded-full text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 text-xs">
          {/* 1. 4 Dynamic Presets */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              1. Preset Cepat
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'safe',
                    label: 'Aman di-Share',
                    sub: 'Semua kecuali Privat',
                    Icon: ShieldCheck,
                    badge: null,
                  },
                  {
                    id: 'active',
                    label: 'Ikuti Kalender',
                    sub: 'Sesuai filter aktif',
                    Icon: Filter,
                    badge: null,
                  },
                  {
                    id: 'custom',
                    label: 'Pilih 1–2+ Tag',
                    sub: 'Reset & pilih bebas',
                    Icon: SlidersHorizontal,
                    badge: null,
                  },
                  {
                    id: 'backup',
                    label: 'Backup Penuh',
                    sub: 'Semua + catatan',
                    Icon: Lock,
                    badge: 'Privat',
                  },
                ] as const
              ).map(({ id, label, sub, Icon, badge }) => {
                const active = preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => applyPreset(id)}
                    className={cn(
                      'flex flex-col items-start rounded-xl border p-2.5 text-left transition-all active:scale-[0.98]',
                      active
                        ? 'border-lumos-accent/55 bg-lumos-accent/[0.12] text-zinc-100 ring-1 ring-lumos-accent/20'
                        : 'border-lumos-line bg-lumos-elevated/45 text-zinc-300 hover:border-lumos-line-strong',
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5 font-semibold">
                        <Icon
                          className={cn(
                            'h-3.5 w-3.5 shrink-0',
                            active ? 'text-lumos-accent' : 'text-zinc-400',
                          )}
                        />
                        {label}
                      </span>
                      {badge && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-300">
                          {badge}
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 text-[10.5px] text-zinc-400">{sub}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tag Checklist + Privacy Switches */}
          <div className="rounded-2xl border border-lumos-line/70 bg-lumos-elevated/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-300">
                Tag yang di-export ({selectedTagIds.length}/{tags.length})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setSelectedTagIds(allTagIds);
                    setPreset('custom');
                    setExcludePrivateTags(!hasPrivateTagSelected(allTagIds, tags));
                  }}
                  className="min-h-7 rounded-lg border border-lumos-line bg-lumos-surface/80 px-2.5 text-[10.5px] font-medium text-zinc-300 transition-colors hover:border-lumos-accent/40 hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                >
                  Pilih semua
                </button>
                <button
                  type="button"
                  onClick={() => {
                    haptic(6);
                    setSelectedTagIds([]);
                    setPreset('custom');
                    setExcludePrivateTags(true);
                  }}
                  className="min-h-7 rounded-lg border border-lumos-line bg-lumos-surface/80 px-2.5 text-[10.5px] font-medium text-zinc-400 transition-colors hover:border-lumos-line-strong hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                >
                  Bersihkan
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const sw = getSwatch(tag.color);
                const selected = selectedTagIds.includes(tag.id);
                const priv = isTagPrivate(tag);
                return (
                  <div
                    key={tag.id}
                    className={cn(
                      'inline-flex min-h-9 items-stretch overflow-hidden rounded-xl border transition-all',
                      selected
                        ? sw.chipActive
                        : 'border-lumos-line bg-lumos-surface/80 text-zinc-400',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => toggleTagSelection(tag)}
                      aria-pressed={selected}
                      className="flex items-center gap-1.5 px-2.5 text-xs font-medium transition-colors hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lumos-accent/60 active:scale-95"
                    >
                      <span className={cn('h-2 w-2 rounded-full', sw.dot)} />
                      <span>#{tag.name}</span>
                      {priv && <Lock className="h-3 w-3 text-amber-300/90" aria-label="Privat" />}
                    </button>
                    {tags.length > 1 && (
                      <button
                        type="button"
                        onClick={() => selectOnlyTag(tag)}
                        aria-label={`Pilih hanya #${tag.name}`}
                        title={`Pilih hanya #${tag.name}`}
                        className="border-l border-current/20 px-2 text-[10px] font-semibold opacity-75 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-lumos-accent/60 active:scale-95"
                      >
                        Hanya ini
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-2 border-t border-lumos-line/50 pt-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-lumos-line/60 bg-lumos-surface/60 px-3 py-2">
                <span className="text-[11px] text-zinc-300">Sertakan catatan / deskripsi</span>
                <input
                  type="checkbox"
                  checked={includeDescription}
                  onChange={(e) => setIncludeDescription(e.target.checked)}
                  className="h-4 w-4 accent-[rgb(var(--lumos-accent))]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-lumos-line/60 bg-lumos-surface/60 px-3 py-2">
                <span className="text-[11px] text-zinc-300">Sertakan jadwal tanpa tag</span>
                <input
                  type="checkbox"
                  checked={includeUntagged}
                  onChange={(e) => setIncludeUntagged(e.target.checked)}
                  className="h-4 w-4 accent-[rgb(var(--lumos-accent))]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-lumos-line/60 bg-lumos-surface/60 px-3 py-2 sm:col-span-2">
                <span className="text-[11px] text-zinc-300">
                  Kecualikan jadwal bertag Privat (termasuk tag ganda)
                </span>
                <input
                  type="checkbox"
                  checked={excludePrivateTags}
                  onChange={(e) => setExcludePrivateTags(e.target.checked)}
                  className="h-4 w-4 accent-[rgb(var(--lumos-accent))]"
                />
              </label>
            </div>

            {excludePrivateTags ? (
              <p className="flex items-center gap-1.5 text-[10.5px] text-emerald-300/90">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                Proteksi aktif: event bertag ganda yang memuat tag Privat tetap dikecualikan.
              </p>
            ) : (
              <p className="flex items-center gap-1.5 text-[10.5px] text-amber-300/90">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Perhatian: jadwal bertag Privat dapat ikut terekspor. Aktifkan proteksi di atas sebelum dibagikan ke orang lain.
              </p>
            )}
          </div>

          {/* 2. Date Range */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              2. Rentang Waktu
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {RANGE_OPTIONS.map((opt) => {
                const active = rangeId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      setRangeId(opt.id);
                    }}
                    className={cn(
                      'min-h-9 rounded-xl border px-2 text-[11.5px] font-medium transition-colors active:scale-95',
                      active
                        ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent'
                        : 'border-lumos-line bg-lumos-elevated/50 text-zinc-400 hover:text-zinc-200',
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Format Selector (6 Modern Formats) */}
          <div className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
              3. Format Export
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {FORMAT_OPTIONS.map(({ id, label, Icon }) => {
                const active = formatId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      haptic(6);
                      setFormatId(id);
                    }}
                    className={cn(
                      'flex min-h-10 items-center gap-2 rounded-xl border px-3 text-[11.5px] font-medium transition-colors active:scale-95',
                      active
                        ? 'border-lumos-accent/50 bg-lumos-accent/15 text-lumos-accent'
                        : 'border-lumos-line bg-lumos-elevated/50 text-zinc-300 hover:border-lumos-line-strong',
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[10.5px] text-zinc-500">{activeFormat.hint}</p>

            {formatId === 'md' && (
              <div className="flex items-center gap-1.5 pt-1">
                <span className="text-[11px] text-zinc-400">Gaya Markdown:</span>
                {(
                  [
                    { id: 'checklist', label: 'Checklist (Obsidian)' },
                    { id: 'table', label: 'Tabel (Notion)' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMdStyle(opt.id)}
                    className={cn(
                      'min-h-8 rounded-lg border px-2.5 text-[11px] font-medium',
                      mdStyle === opt.id
                        ? 'border-lumos-accent/45 bg-lumos-accent/15 text-lumos-accent'
                        : 'border-lumos-line bg-lumos-elevated/40 text-zinc-400',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {/* Compact Live Preview */}
            {formatId === 'xlsx' ? (
              <div className="rounded-xl border border-lumos-line/70 bg-lumos-elevated/45 px-3 py-2.5 text-[11px] text-zinc-400">
                Workbook Excel asli (<code className="text-zinc-200">.xlsx</code>) dengan header
                tebal &amp; lebar kolom otomatis — berisi{' '}
                <strong className="text-zinc-200">{occurrences.length} baris</strong> jadwal.
              </div>
            ) : (
              <pre className="max-h-32 overflow-auto rounded-xl border border-lumos-line/70 bg-black/35 p-3 font-mono text-[10.5px] leading-relaxed text-zinc-300 whitespace-pre-wrap break-words">
                {itemCount === 0
                  ? 'Tidak ada jadwal yang cocok dengan filter tag & rentang waktu ini.'
                  : previewSnippet}
              </pre>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-lumos-line/60 px-5 py-3.5 pb-safe sm:pb-3.5">
          <span className="text-xs font-medium tabular-nums text-zinc-400">
            {!tagsHydrated
              ? 'Memuat daftar tag privat...'
              : `${itemCount} ${formatId === 'ics' || formatId === 'json' ? 'jadwal' : 'entri'} siap`}
          </span>

          <div className="flex items-center gap-2">
            {activeFormat.copyable && (
              <button
                type="button"
                disabled={!tagsHydrated || itemCount === 0}
                onClick={() => void handleCopy()}
                className="flex min-h-10 items-center gap-1.5 rounded-xl border border-lumos-line bg-lumos-elevated px-3.5 text-xs font-medium text-zinc-200 transition-colors hover:border-lumos-line-strong active:scale-95 disabled:opacity-45"
              >
                {copiedState === 'copied' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Tersalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Salin</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={!tagsHydrated || itemCount === 0}
              onClick={handleDownload}
              className="flex min-h-10 items-center gap-1.5 rounded-xl bg-lumos-accent px-4 text-xs font-semibold text-lumos-accent-ink shadow-md shadow-lumos-accent/20 transition-colors hover:bg-lumos-accent-soft active:scale-95 disabled:opacity-45"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download .{activeFormat.ext}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
