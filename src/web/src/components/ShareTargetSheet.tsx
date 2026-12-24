import {
  ExternalLink,
  Link2,
  Loader2,
  SendHorizontal,
  Share2,
  Sparkles,
  X,
} from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';

import {
  AGY_PRESETS,
  formatDisplayUrl,
  formatSharedMemoContent,
  getAgyTagFromContent,
  hasAgyHashtag,
  setAgyTagInContent,
  type AgyPresetTag,
  type SharedPayload,
} from '@shared/shareTarget';

import { useModalDialog } from '../lib/useModalDialog';
import { cn, haptic } from '../lib/utils';

const MAX_LENGTH = 4000;

interface ShareTargetSheetProps {
  payload: SharedPayload;
  onSave: (content: string, isAgy: boolean) => Promise<void>;
  onDismiss: () => void;
}

export function ShareTargetSheet({
  payload,
  onSave,
  onDismiss,
}: ShareTargetSheetProps) {
  const [content, setContent] = useState(() =>
    formatSharedMemoContent(payload, { includeAgyTag: true, maxLength: MAX_LENGTH }),
  );
  const [isSaving, setIsSaving] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setContent(
      formatSharedMemoContent(payload, { includeAgyTag: true, maxLength: MAX_LENGTH }),
    );
  }, [payload]);

  useModalDialog({ open: true, onClose: onDismiss, disabled: isSaving });

  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
  }, [content]);

  const isAgy = useMemo(() => hasAgyHashtag(content), [content]);
  const activeAgyTag = useMemo(() => getAgyTagFromContent(content), [content]);
  const displayUrl = useMemo(
    () => (payload.url ? formatDisplayUrl(payload.url) : null),
    [payload.url],
  );
  const canSave = content.trim().length > 0 && !isSaving;

  const handleSelectPreset = (tag: AgyPresetTag) => {
    haptic(6);
    setContent((prev) => setAgyTagInContent(prev, activeAgyTag === tag ? null : tag));
  };

  const handleSubmit = async () => {
    const trimmed = content.trim();
    if (!trimmed || isSaving) return;

    haptic(10);
    setIsSaving(true);
    try {
      await onSave(trimmed, hasAgyHashtag(trimmed));
    } catch {
      // Error toast is surfaced by parent; keep sheet open so Papa doesn't lose text.
      setIsSaving(false);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
      event.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simpan Konten yang Dibagikan"
      onClick={() => {
        if (!isSaving) onDismiss();
      }}
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-black/65 backdrop-blur-sm animate-fade-in sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet-up flex max-h-[90dvh] w-full flex-col rounded-t-3xl border border-lumos-line bg-lumos-surface shadow-panel-raised sm:max-w-lg sm:rounded-2xl"
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-lumos-line-strong sm:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-lumos-line/60 px-5 py-3.5">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
              <Share2 className="h-4 w-4 shrink-0 text-lumos-accent" aria-hidden="true" />
              <span>{isAgy ? 'Simpan ke #agy Inbox' : 'Simpan ke Lumos'}</span>
              {payload.sourceLabel && (
                <span className="rounded-full border border-lumos-accent/30 bg-lumos-accent/10 px-2 py-0.5 text-[10.5px] font-medium text-lumos-accent">
                  {payload.sourceLabel}
                </span>
              )}
            </h3>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Tap simpan langsung, atau tambah catatan singkat dulu
            </p>
          </div>

          <button
            type="button"
            disabled={isSaving}
            onClick={onDismiss}
            aria-label="Tutup"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-zinc-400 hover:bg-lumos-elevated hover:text-zinc-200 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-5 py-4">
          {payload.url && displayUrl && (
            <a
              href={payload.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 rounded-xl border border-lumos-line/80 bg-lumos-elevated/60 px-3 py-2 text-xs text-zinc-300 transition-colors hover:border-lumos-accent/40 hover:text-zinc-100"
            >
              <Link2 className="h-3.5 w-3.5 shrink-0 text-lumos-accent" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{displayUrl}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-500" aria-hidden="true" />
            </a>
          )}

          <div className="overflow-hidden rounded-2xl border border-lumos-line bg-lumos-bg/60 focus-within:border-lumos-accent/45 focus-within:ring-1 focus-within:ring-lumos-accent/20">
            <label htmlFor="share-target-memo" className="sr-only">
              Isi memo dari share
            </label>
            <textarea
              id="share-target-memo"
              ref={textareaRef}
              value={content}
              onChange={(event) => setContent(event.target.value)}
              onKeyDown={handleKeyDown}
              maxLength={MAX_LENGTH}
              rows={4}
              spellCheck
              aria-keyshortcuts="Control+Enter Meta+Enter"
              placeholder="Tulis catatan singkat atau langsung simpan..."
              className="block min-h-[108px] w-full resize-none overscroll-contain bg-transparent px-3.5 py-3 text-base leading-relaxed text-zinc-100 caret-lumos-accent placeholder:text-zinc-500 focus:outline-none sm:text-[14.5px]"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-lumos-line/60 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {AGY_PRESETS.map((preset) => {
                  const selected = activeAgyTag === preset.tag;
                  return (
                    <button
                      key={preset.tag}
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSelectPreset(preset.tag)}
                      aria-pressed={selected}
                      title={preset.hint}
                      className={cn(
                        'inline-flex min-h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors active:scale-95 disabled:opacity-50',
                        selected
                          ? 'border-violet-500/40 bg-violet-500/20 text-violet-200 hover:bg-violet-500/30'
                          : 'border-lumos-line bg-lumos-surface text-zinc-400 hover:border-lumos-line-strong hover:text-zinc-200',
                      )}
                    >
                      {selected && <Sparkles className="h-3 w-3 shrink-0" aria-hidden="true" />}
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] tabular-nums text-zinc-500">
                {content.length}/{MAX_LENGTH}
              </span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-lumos-line/60 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={isSaving}
            onClick={onDismiss}
            className="min-h-11 rounded-xl border border-lumos-line px-4 text-xs font-medium text-zinc-300 transition-colors hover:bg-lumos-elevated hover:text-zinc-100 active:scale-[0.98] disabled:opacity-50"
          >
            Batal
          </button>

          <button
            type="button"
            disabled={!canSave}
            onClick={() => void handleSubmit()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-lumos-accent px-5 text-xs font-semibold text-lumos-accent-ink shadow-lg shadow-lumos-accent/25 transition-[background-color,transform] hover:bg-lumos-accent-soft active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-lumos-elevated disabled:text-zinc-500 disabled:shadow-none"
          >
            {isSaving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <SendHorizontal className="h-4 w-4" aria-hidden="true" />
            )}
            <span>
              {isSaving
                ? 'Menyimpan...'
                : isAgy
                  ? 'Simpan ke #agy'
                  : 'Simpan Memo'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
