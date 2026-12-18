import { AlertTriangle, Check, Info, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';

import {
  dismissToast,
  getToastSnapshot,
  showToast,
  subscribeToasts,
  type ToastItem,
} from '../lib/toast';
import { cn, haptic } from '../lib/utils';

interface ToastViewportProps {
  isComposerDocked?: boolean;
}

function ToastRow({ toast }: { toast: ToastItem }) {
  const [runningAction, setRunningAction] = useState(false);

  const Icon =
    toast.tone === 'success' ? Check : toast.tone === 'error' ? AlertTriangle : Info;

  const handleAction = async () => {
    if (!toast.onAction || runningAction) return;
    haptic(8);
    setRunningAction(true);
    dismissToast(toast.id);
    try {
      await toast.onAction();
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal membatalkan aksi.',
        tone: 'error',
      });
    } finally {
      setRunningAction(false);
    }
  };

  return (
    <div
      role="status"
      className={cn(
        'pointer-events-auto flex w-full items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs shadow-panel-raised backdrop-blur-xl animate-sheet-up',
        toast.tone === 'success'
          ? 'border-emerald-500/35 bg-lumos-elevated/95 text-emerald-100'
          : toast.tone === 'error'
            ? 'border-red-500/40 bg-lumos-elevated/95 text-red-100'
            : 'border-lumos-line-strong bg-lumos-elevated/95 text-zinc-100',
      )}
    >
      <Icon
        aria-hidden="true"
        className={cn(
          'h-4 w-4 shrink-0',
          toast.tone === 'success'
            ? 'text-emerald-400'
            : toast.tone === 'error'
              ? 'text-red-400'
              : 'text-lumos-accent',
        )}
      />

      <span className="min-w-0 flex-1 font-medium leading-snug">{toast.message}</span>

      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          disabled={runningAction}
          onClick={() => void handleAction()}
          className="min-h-8 shrink-0 rounded-lg border border-lumos-accent/40 bg-lumos-accent/15 px-2.5 text-[11px] font-semibold text-lumos-accent transition-colors hover:bg-lumos-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50 active:scale-95 disabled:opacity-60"
        >
          {toast.actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={() => {
          haptic(6);
          dismissToast(toast.id);
        }}
        aria-label="Tutup notifikasi"
        className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-lumos-surface hover:text-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastViewport({ isComposerDocked = false }: ToastViewportProps) {
  const items = useSyncExternalStore(subscribeToasts, getToastSnapshot, getToastSnapshot);

  if (items.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifikasi aksi"
      className={cn(
        'pointer-events-none fixed inset-x-0 z-40 mx-auto flex w-full max-w-md flex-col gap-2 px-4 sm:inset-x-auto sm:right-6 sm:w-96 sm:px-0',
        isComposerDocked
          ? 'bottom-[calc(var(--composer-height)+var(--keyboard-inset)+0.75rem)] sm:bottom-6'
          : 'bottom-[max(1.25rem,var(--safe-bottom))] sm:bottom-6',
      )}
    >
      {items.map((toast) => (
        <ToastRow key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
