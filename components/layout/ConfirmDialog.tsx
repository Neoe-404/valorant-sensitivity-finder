"use client";

import { useEffect, useRef } from "react";

/**
 * In-app replacement for window.confirm(): same two-button choice, but styled
 * with the existing panel/btn tokens and usable while pointer lock is active
 * (a native confirm would be hidden behind the locked arena).
 *
 * Focus: the cancel button is focused on open (safe default) and focus is
 * restored to the element that opened the dialog when it closes. Escape
 * cancels; clicking the backdrop cancels. The Escape handler stops
 * propagation so AimArena's global Escape-to-pause listener does not also
 * fire while the dialog is open.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = "取消",
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<Element | null>(null);
  // Keep the latest onCancel in a ref so the open/close effect does not
  // re-run (and steal focus back) on every parent render.
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  });

  useEffect(() => {
    if (!open) return;
    previouslyFocusedRef.current = document.activeElement;
    cancelRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCancelRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const el = previouslyFocusedRef.current;
      if (el instanceof HTMLElement) el.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
      onClick={onCancel}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-message"
        className="panel w-full max-w-sm p-6 text-center"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="confirm-dialog-title" className="text-lg font-bold">{title}</h2>
        <p id="confirm-dialog-message" className="mt-2 text-sm leading-relaxed text-dim">{message}</p>
        <div className="mt-6 grid gap-2.5">
          <button type="button" className="btn-primary" onClick={onConfirm}>{confirmLabel}</button>
          <button type="button" ref={cancelRef} className="btn-ghost" onClick={onCancel}>{cancelLabel}</button>
        </div>
      </div>
    </div>
  );
}
