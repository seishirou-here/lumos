import {
  AlertTriangle,
  Check,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import { isTagPrivate } from '@shared/exportSchedule';
import type { CalendarColorKey, CalendarEventItem, CalendarTagItem } from '@shared/types';

import {
  CALENDAR_SWATCH_LIST,
  getSwatch,
  normalizeTagSlug,
} from '../../lib/calendarColors';
import { useModalDialog } from '../../lib/useModalDialog';
import { cn, haptic } from '../../lib/utils';

interface TagManagerSheetProps {
  tags: CalendarTagItem[];
  events: CalendarEventItem[];
  initialEditTagId?: string;
  onClose: () => void;
  onCreateTag: (tag: CalendarTagItem) => Promise<void>;
  onUpdateTag: (
    existing: CalendarTagItem,
    nextName: string,
    nextColor: CalendarColorKey,
    options?: { isPrivate?: boolean },
  ) => Promise<void>;
  onDeleteTag: (tagId: string) => Promise<void>;
  onImportHolidays: () => Promise<number>;
}

export function TagManagerSheet({
  tags,
  events,
  initialEditTagId,
  onClose,
  onCreateTag,
  onUpdateTag,
  onDeleteTag,
  onImportHolidays,
}: TagManagerSheetProps) {
  const initialEditTag = initialEditTagId
    ? tags.find((t) => t.id === initialEditTagId) ?? null
    : null;

  const [editingTag, setEditingTag] = useState<CalendarTagItem | null>(initialEditTag);
  const [nameInput, setNameInput] = useState(initialEditTag?.name ?? '');
  const [colorInput, setColorInput] = useState<CalendarColorKey>(
    initialEditTag?.color ?? 'sky',
  );
  const [isPrivateInput, setIsPrivateInput] = useState<boolean>(
    initialEditTag ? isTagPrivate(initialEditTag) : false,
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  useModalDialog({ open: true, onClose, disabled: busy });

  const usageCount = useMemo(() => {
    const map = new Map<string, number>();
    for (const ev of events) {
      for (const tid of ev.tags ?? []) {
        map.set(tid, (map.get(tid) ?? 0) + 1);
      }
    }
    return map;
  }, [events]);

  const slugPreview = normalizeTagSlug(nameInput);

  const resetForm = () => {
    setEditingTag(null);
    setNameInput('');
    setColorInput('sky');
    setIsPrivateInput(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const clean = normalizeTagSlug(nameInput);
    if (!clean) {
      setFeedback({ tone: 'error', text: 'Nama tag minimal 1 huruf/angka.' });
      return;
    }

    const duplicate = tags.find(
      (t) => t.id === clean && (!editingTag || t.id !== editingTag.id),
    );
    if (duplicate) {
      setFeedback({ tone: 'error', text: `Tag #${clean} sudah ada.` });
      return;
    }

    haptic(8);
    setBusy(true);
    try {
      if (editingTag) {
        await onUpdateTag(editingTag, clean, colorInput, { isPrivate: isPrivateInput });
        setFeedback({ tone: 'ok', text: `Tag #${clean} diperbarui.` });
      } else {
        await onCreateTag({
          id: clean,
          name: clean,
          color: colorInput,
          isPrivate: isPrivateInput,
          sortOrder: tags.length,
          createdAt: Date.now(),
        });
        setFeedback({ tone: 'ok', text: `Tag #${clean} berhasil dibuat.` });
      }
      resetForm();
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan tag.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async (tagId: string) => {
    haptic(10);
    setBusy(true);
    setFeedback(null);
    try {
      await onDeleteTag(tagId);
      if (editingTag?.id === tagId) resetForm();
      setConfirmDeleteId(null);
      setFeedback({ tone: 'ok', text: `Tag #${tagId} dihapus.` });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus tag.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleImportHolidaysClick = async () => {
    haptic(8);
    setBusy(true);
    setFeedback(null);
    try {
      const count = await onImportHolidays();
      setFeedback({
        tone: 'ok',
        text:
          count > 0
            ? `${count} Libur Nasional tetap (tahunan) berhasil ditambahkan di #libur.`
            : 'Semua Libur Nasional tetap sudah ada di kalender.',
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengimpor libur nasional.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tag-manager-title"
      onClick={onClose}
      className="fixed inset-0 z-[60] flex items-end justify-center overscroll-contain bg-black/65 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up flex max-h-[88dvh] w-full flex-col rounded-t-3xl border border-lumos-line bg-lumos-surface shadow-panel-raised sm:max-w-md sm:rounded-2xl"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-lumos-line-strong sm:hidden" />

        <div className="flex items-center justify-between border-b border-lumos-line/60 px-5 py-3.5">
          <h3 id="tag-manager-title" className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
            <Tag className="h-4 w-4 text-lumos-accent" />
            <span>Kelola Tag Kalender</span>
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

        <div
          ref={scrollContainerRef}
          className="flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4 pb-safe sm:pb-5"
        >
          {/* Create / Edit Tag Form */}
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-2xl border border-lumos-line/70 bg-lumos-elevated/45 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-zinc-200">
                {editingTag ? `Edit Tag #${editingTag.name}` : 'Tambah Tag Baru'}
              </span>
              {editingTag && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[11px] font-medium text-zinc-400 hover:text-zinc-200"
                >
                  Batal edit
                </button>
              )}
            </div>

            <div>
              <label htmlFor="tag-name-input" className="sr-only">
                Nama tag
              </label>
              <input
                id="tag-name-input"
                ref={nameInputRef}
                type="text"
                placeholder="Nama tag (misal: libur, organisasi, project)"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="min-h-10 w-full rounded-xl border border-lumos-line bg-lumos-surface px-3 text-base text-zinc-100 placeholder-zinc-500 focus:border-lumos-accent focus:outline-none sm:text-xs"
              />
              {slugPreview && (
                <p className="mt-1 text-[10.5px] text-zinc-400">
                  Preview: <span className="font-semibold text-zinc-200">#{slugPreview}</span>
                </p>
              )}
            </div>

            <div>
              <p className="mb-2 text-[11px] font-medium text-zinc-400">
                Warna (harmonis di Kuro Sakura &amp; Kuro Midori)
              </p>
              <div className="grid grid-cols-4 gap-2">
                {CALENDAR_SWATCH_LIST.map((sw) => {
                  const selected = colorInput === sw.key;
                  return (
                    <button
                      key={sw.key}
                      type="button"
                      onClick={() => {
                        haptic(6);
                        setColorInput(sw.key);
                      }}
                      className={cn(
                        'flex min-h-10 items-center gap-1.5 rounded-xl border px-2 text-[11px] font-medium transition-all active:scale-95',
                        selected
                          ? sw.chipActive
                          : 'border-lumos-line bg-lumos-surface/80 text-zinc-400 hover:text-zinc-200',
                      )}
                    >
                      <span
                        className={cn(
                          'grid h-4 w-4 shrink-0 place-items-center rounded-full',
                          sw.dot,
                        )}
                      >
                        {selected && <Check className="h-2.5 w-2.5 text-zinc-950 stroke-[3]" />}
                      </span>
                      <span className="truncate">{sw.label.split(' ')[0]}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-lumos-line/70 bg-lumos-surface/70 px-3 py-2">
              <div className="min-w-0">
                <p id="tag-private-label" className="flex items-center gap-1.5 text-[11.5px] font-medium text-zinc-200">
                  <Lock className="h-3 w-3 text-amber-300" />
                  Tag Privat
                </p>
                <p className="text-[10px] text-zinc-400">
                  Otomatis dikecualikan pada preset Export &ldquo;Aman di-Share&rdquo;
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isPrivateInput}
                aria-labelledby="tag-private-label"
                onClick={() => {
                  haptic(6);
                  setIsPrivateInput((v) => !v);
                }}
                className={cn(
                  'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                  isPrivateInput ? 'bg-amber-400' : 'bg-zinc-700',
                )}
              >
                <span
                  className={cn(
                    'absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform',
                    isPrivateInput ? 'translate-x-5' : 'translate-x-0',
                  )}
                />
              </button>
            </div>

            <button
              type="submit"
              disabled={busy || !slugPreview}
              className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-lumos-accent px-4 text-xs font-semibold text-lumos-accent-ink transition-colors hover:bg-lumos-accent-soft active:scale-95 disabled:opacity-50"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {editingTag ? 'Simpan Perubahan Tag' : 'Tambah Tag'}
            </button>
          </form>

          {feedback && (
            <p
              role="status"
              className={cn(
                'rounded-xl border px-3 py-2 text-xs',
                feedback.tone === 'ok'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                  : 'border-red-500/35 bg-red-500/10 text-red-300',
              )}
            >
              {feedback.text}
            </p>
          )}

          {/* Existing Tags List */}
          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              Daftar Tag ({tags.length})
            </h4>
            <div className="space-y-1.5">
              {tags.map((tag) => {
                const sw = getSwatch(tag.color);
                const count = usageCount.get(tag.id) ?? 0;
                const isConfirming = confirmDeleteId === tag.id;

                return (
                  <div
                    key={tag.id}
                    className="rounded-xl border border-lumos-line/70 bg-lumos-elevated/45 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={cn('h-3 w-3 shrink-0 rounded-full', sw.dot)} />
                        <span className="truncate text-xs font-semibold text-zinc-100">
                          #{tag.name}
                        </span>
                        {isTagPrivate(tag) && (
                          <span className="inline-flex items-center gap-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-amber-300">
                            <Lock className="h-2.5 w-2.5" />
                            Privat
                          </span>
                        )}
                        <span className="rounded-md bg-zinc-800/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-400">
                          {count} jadwal
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            haptic(6);
                            setEditingTag(tag);
                            setNameInput(tag.name);
                            setColorInput(tag.color);
                            setIsPrivateInput(isTagPrivate(tag));
                            setConfirmDeleteId(null);
                            scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                            window.requestAnimationFrame(() => {
                              nameInputRef.current?.focus({ preventScroll: true });
                            });
                          }}
                          aria-label={`Edit #${tag.name}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-zinc-400 hover:bg-lumos-surface hover:text-lumos-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            haptic(6);
                            setConfirmDeleteId(isConfirming ? null : tag.id);
                          }}
                          aria-label={`Hapus #${tag.name}`}
                          className="grid h-8 w-8 place-items-center rounded-lg text-zinc-400 hover:bg-red-500/15 hover:text-red-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {isConfirming && (
                      <div className="mt-2.5 rounded-lg border border-red-500/35 bg-red-500/10 p-2.5">
                        <p className="flex items-start gap-1.5 text-[11px] text-red-200">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                          <span>
                            {count > 0
                              ? `Tag #${tag.name} dipakai di ${count} jadwal. Menghapus tag akan melepas label ini dari jadwal terkait.`
                              : `Hapus tag #${tag.name}?`}
                          </span>
                        </p>
                        <div className="mt-2 flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-8 rounded-lg px-2.5 text-[11px] text-zinc-300 hover:bg-lumos-surface"
                          >
                            Batal
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleConfirmDelete(tag.id)}
                            className="min-h-8 rounded-lg bg-red-500 px-3 text-[11px] font-semibold text-white hover:bg-red-400"
                          >
                            Ya, Hapus
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 1-Click Fixed Annual Indonesian Holidays Importer */}
          <div className="rounded-2xl border border-dashed border-lumos-line bg-lumos-elevated/30 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                  <Sparkles className="h-3.5 w-3.5 text-lumos-accent" />
                  Libur Nasional Tetap RI (Tahunan)
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-zinc-400">
                  Tambahkan Tahun Baru, Hari Buruh, Pancasila, Kemerdekaan 17 Agu, &amp; Natal sebagai jadwal berulang tahunan di <span className="text-rose-300">#libur</span>.
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleImportHolidaysClick()}
              className="mt-2.5 flex min-h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-lumos-line bg-lumos-surface px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-lumos-accent/40 hover:text-lumos-accent active:scale-95 disabled:opacity-50"
            >
              Impor Libur Tetap (1-Klik)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
