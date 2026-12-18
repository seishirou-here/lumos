import { LogOut, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { THEME_META, useTheme } from '../lib/theme';
import { cn, haptic } from '../lib/utils';
import { NotificationButton } from './NotificationButton';

export type ConnectionStatus = 'checking' | 'online' | 'offline';

interface HeaderProps {
  status: ConnectionStatus;
  pendingCount?: number;
  agyPendingCount?: number;
  /** True while cloud writes are still flushing. */
  isSyncing?: boolean;
  onSelectAgyTag?: () => void;
  onSignOut?: () => void;
}

const STATUS_META: Record<
  ConnectionStatus,
  { label: string; title: string; pill: string; dot: string }
> = {
  checking: {
    label: 'Connecting',
    title: 'Menghubungkan ke Cloud Firestore...',
    pill: 'border-lumos-line bg-lumos-surface/80 text-zinc-400',
    dot: 'bg-zinc-500 text-zinc-500',
  },
  online: {
    label: 'Cloud',
    title: 'Tersinkronisasi real-time dengan Cloud Firestore.',
    pill: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300 shadow-[0_0_14px_-6px_rgb(52_211_153/0.55)]',
    dot: 'bg-emerald-400 text-emerald-400',
  },
  offline: {
    label: 'Offline',
    title: 'Offline. Memo & jadwal tersimpan lokal dan akan sync otomatis ke cloud.',
    pill: 'border-amber-500/25 bg-amber-500/10 text-amber-300',
    dot: 'bg-amber-400 text-amber-400',
  },
};

const SYNCING_META = {
  label: 'Syncing',
  title: 'Mengirim perubahan ke Cloud Firestore...',
  pill: 'border-sky-500/25 bg-sky-500/10 text-sky-300 shadow-[0_0_14px_-6px_rgb(56_189_248/0.55)]',
  dot: 'bg-sky-400 text-sky-400',
};

export function Header({
  status,
  pendingCount = 0,
  agyPendingCount = 0,
  isSyncing = false,
  onSelectAgyTag,
  onSignOut,
}: HeaderProps) {
  const { theme, toggleTheme } = useTheme();
  const themeMeta = THEME_META[theme];
  const nextTheme = theme === 'sakura' ? 'forest' : 'sakura';
  const nextMeta = THEME_META[nextTheme];

  const syncing = isSyncing && status !== 'offline';
  const meta = syncing ? SYNCING_META : STATUS_META[status];
  const waiting = status === 'offline' && pendingCount > 0;
  const label = waiting ? `Offline · ${pendingCount}` : meta.label;
  const title = waiting ? `${pendingCount} memo menunggu koneksi untuk sync ke cloud.` : meta.title;
  const breathing = syncing || status === 'online';

  const [signOutOpen, setSignOutOpen] = useState(false);
  const signOutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!signOutOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!signOutRef.current?.contains(event.target as Node)) setSignOutOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSignOutOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [signOutOpen]);

  const handleThemeToggle = () => {
    haptic();
    toggleTheme();
  };

  return (
    <header className="sticky top-0 z-30 -mx-4 mb-6 flex items-center justify-between gap-2 border-b border-lumos-line/60 bg-lumos-bg/80 px-4 pb-3.5 pt-[calc(var(--safe-top)+0.875rem)] backdrop-blur-xl transition-colors duration-300 sm:-mx-6 sm:px-6">
      <div className="min-w-0">
        <h1 className="flex items-center text-[17px] font-semibold leading-none tracking-[0.16em] text-zinc-50">
          <span className="brand-mark mr-2 inline-flex" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none">
              <path
                d="M12 3.5c.5 4.1 1.5 5.6 5 6.5-3.5.9-4.5 2.4-5 6.5-.5-4.1-1.5-5.6-5-6.5 3.5-.9 4.5-2.4 5-6.5Z"
                fill="currentColor"
              />
              <path
                d="M18.5 15.5c.2 1.6.6 2.2 2 2.5-1.4.3-1.8.9-2 2.5-.2-1.6-.6-2.2-2-2.5 1.4-.3 1.8-.9 2-2.5Z"
                fill="currentColor"
                opacity="0.6"
              />
            </svg>
          </span>
          LUMOS
        </h1>
        <p className="mt-1.5 truncate text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-500">
          Cloud Memos &amp; #agy Inbox
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
        {agyPendingCount > 0 && (
          <button
            type="button"
            onClick={() => {
              haptic(8);
              onSelectAgyTag?.();
            }}
            title={`${agyPendingCount} memo #agy menunggu review & approval di laptop`}
            className="flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 text-[11px] font-semibold text-violet-300 transition-colors hover:bg-violet-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400/50 active:scale-95"
          >
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{agyPendingCount}</span>
          </button>
        )}

        <div className="group relative">
          <button
            type="button"
            onClick={handleThemeToggle}
            aria-label={`Tema ${themeMeta.label}. Ganti ke ${nextMeta.label}.`}
            className="flex h-10 min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-lumos-line bg-lumos-surface/70 px-2.5 text-[11px] font-medium text-zinc-300 shadow-sm shadow-black/40 transition-[border-color,background-color,color,transform,box-shadow] duration-150 ease-glide hover:border-lumos-accent/45 hover:bg-lumos-elevated hover:text-zinc-100 hover:shadow-glow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/45 focus-visible:ring-offset-2 focus-visible:ring-offset-lumos-bg active:scale-95 active:border-lumos-accent/60 active:bg-lumos-elevated sm:px-3"
          >
            <span
              key={`${theme}-emoji`}
              aria-hidden="true"
              className="animate-theme-pop text-[12px] leading-none"
            >
              {themeMeta.emoji}
            </span>
            <span key={`${theme}-label`} className="hidden animate-theme-pop capitalize sm:inline">
              {themeMeta.label}
            </span>
          </button>
          <span role="tooltip" className="lumos-tooltip">
            {themeMeta.hint}
            <span className="mt-0.5 block text-[10px] font-normal text-zinc-500">
              Klik untuk {nextMeta.emoji} {nextMeta.label}
            </span>
          </span>
        </div>

        <div
          role="status"
          aria-live="polite"
          aria-label={`${label} — ${title}`}
          title={title}
          className={cn(
            'flex min-h-10 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-medium transition-[color,background-color,border-color,box-shadow] duration-300 sm:gap-2 sm:px-3',
            meta.pill,
          )}
        >
          <span
            aria-hidden="true"
            data-tempo={syncing ? 'fast' : undefined}
            className={cn(
              'h-1.5 w-1.5 shrink-0 rounded-full',
              meta.dot,
              breathing && 'status-breathe',
              status === 'checking' && !syncing && 'animate-soft-pulse',
            )}
          />
          <span>{label}</span>
        </div>

        <NotificationButton />

        {onSignOut && (
          <div ref={signOutRef} className="relative">
            <button
              type="button"
              onClick={() => {
                haptic(8);
                setSignOutOpen((prev) => !prev);
              }}
              aria-label="Keluar akun Google"
              aria-expanded={signOutOpen}
              aria-haspopup="dialog"
              title="Keluar akun Google"
              className={cn(
                'grid h-10 w-10 min-h-10 min-w-10 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/50 active:scale-95',
                signOutOpen
                  ? 'border-red-500/45 bg-red-500/15 text-red-300'
                  : 'border-lumos-line bg-lumos-surface/70 text-zinc-400 hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-300',
              )}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>

            {signOutOpen && (
              <div
                role="dialog"
                aria-label="Konfirmasi keluar akun"
                className="fixed right-4 top-[calc(var(--safe-top)+4rem)] z-40 w-[min(16rem,calc(100vw-2rem))] rounded-2xl border border-lumos-line bg-lumos-elevated p-3.5 text-left shadow-panel-raised animate-fade-in sm:absolute sm:right-0 sm:top-full sm:mt-2"
              >
                <p className="text-sm font-semibold text-zinc-100">Keluar dari akun?</p>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Token notifikasi &amp; cache lokal di perangkat ini akan dibersihkan.
                </p>
                <div className="mt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSignOutOpen(false)}
                    className="min-h-9 rounded-xl border border-lumos-line px-3 text-xs font-medium text-zinc-300 transition-colors hover:bg-lumos-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lumos-accent/50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      haptic(10);
                      setSignOutOpen(false);
                      onSignOut();
                    }}
                    className="min-h-9 rounded-xl bg-red-500 px-3.5 text-xs font-semibold text-white transition-colors hover:bg-red-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/60 active:scale-95"
                  >
                    Keluar
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
