import { useEffect, useRef } from 'react';

interface ModalStackEntry {
  id: symbol;
  onClose: () => void;
  disabled: boolean;
}

const modalStack: ModalStackEntry[] = [];
let scrollLockCount = 0;
let savedBodyOverflow: string | null = null;
let keyListenerAttached = false;

function handleGlobalKeyDown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  const top = modalStack[modalStack.length - 1];
  if (!top || top.disabled) return;
  event.preventDefault();
  event.stopPropagation();
  top.onClose();
}

function lockBodyScroll() {
  if (typeof document === 'undefined') return;
  if (scrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  scrollLockCount += 1;
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') return;
  scrollLockCount = Math.max(0, scrollLockCount - 1);
  if (scrollLockCount === 0 && savedBodyOverflow !== null) {
    document.body.style.overflow = savedBodyOverflow;
    savedBodyOverflow = null;
  }
}

export function isAnyModalOpen(): boolean {
  return modalStack.length > 0;
}

export interface UseModalDialogOptions {
  open: boolean;
  onClose: () => void;
  /** Disable Escape dismissal (e.g., while saving or deleting). */
  disabled?: boolean;
}

/**
 * Coordinates stacked modal dialogs:
 * - Reference-counted body scroll lock (never unlocks early when nested modals close)
 * - LIFO Escape stack (closes only the topmost open modal)
 * - Restores focus to the triggering element on close
 */
export function useModalDialog({ open, onClose, disabled = false }: UseModalDialogOptions): void {
  const onCloseRef = useRef(onClose);
  const disabledRef = useRef(disabled);
  const entryIdRef = useRef<symbol | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
    disabledRef.current = disabled;
    const id = entryIdRef.current;
    if (!id) return;
    const entry = modalStack.find((e) => e.id === id);
    if (entry) {
      entry.disabled = disabled;
    }
  }, [onClose, disabled]);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const id = Symbol('modal-dialog');
    entryIdRef.current = id;
    const entry: ModalStackEntry = {
      id,
      onClose: () => onCloseRef.current(),
      disabled: disabledRef.current,
    };
    modalStack.push(entry);

    if (!keyListenerAttached) {
      document.addEventListener('keydown', handleGlobalKeyDown);
      keyListenerAttached = true;
    }

    lockBodyScroll();

    return () => {
      const idx = modalStack.findIndex((e) => e.id === id);
      if (idx !== -1) modalStack.splice(idx, 1);
      entryIdRef.current = null;

      if (modalStack.length === 0 && keyListenerAttached) {
        document.removeEventListener('keydown', handleGlobalKeyDown);
        keyListenerAttached = false;
      }

      unlockBodyScroll();

      if (previouslyFocused && previouslyFocused.isConnected) {
        window.requestAnimationFrame(() => {
          previouslyFocused.focus({ preventScroll: true });
        });
      }
    };
  }, [open]);
}
