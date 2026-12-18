export type ToastTone = 'default' | 'success' | 'error';

export interface ToastOptions {
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  durationMs?: number;
}

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

const MAX_TOASTS = 3;
const DEFAULT_DURATION_MS = 3500;
const ACTION_DURATION_MS = 5000;

let nextId = 0;
let toasts: ToastItem[] = [];
const timers = new Map<string, number>();
const listeners = new Set<() => void>();

function notifyListeners() {
  for (const listener of listeners) {
    listener();
  }
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getToastSnapshot(): ToastItem[] {
  return toasts;
}

export function dismissToast(id: string): void {
  const timer = timers.get(id);
  if (timer !== undefined) {
    if (typeof window !== 'undefined') window.clearTimeout(timer);
    timers.delete(id);
  }
  const next = toasts.filter((t) => t.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    notifyListeners();
  }
}

export function showToast(options: ToastOptions): string {
  const id = `toast-${++nextId}`;
  const item: ToastItem = {
    id,
    message: options.message,
    tone: options.tone ?? 'default',
    actionLabel: options.actionLabel,
    onAction: options.onAction,
  };

  let next = [...toasts, item];
  if (next.length > MAX_TOASTS) {
    const evicted = next.slice(0, next.length - MAX_TOASTS);
    for (const old of evicted) {
      const t = timers.get(old.id);
      if (t !== undefined && typeof window !== 'undefined') {
        window.clearTimeout(t);
      }
      timers.delete(old.id);
    }
    next = next.slice(-MAX_TOASTS);
  }
  toasts = next;
  notifyListeners();

  const duration =
    options.durationMs ?? (options.actionLabel ? ACTION_DURATION_MS : DEFAULT_DURATION_MS);
  if (duration > 0 && typeof window !== 'undefined') {
    const timer = window.setTimeout(() => {
      dismissToast(id);
    }, duration);
    timers.set(id, timer);
  }

  return id;
}
