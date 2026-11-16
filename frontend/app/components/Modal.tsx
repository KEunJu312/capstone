"use client";
import { useLayoutEffect, useId, useRef, type ReactNode } from "react";

export default function Modal({ title, description, children, footer, onClose, wide = false, dismissOnBackdrop = true, alert = false, busy = false, className = "" }: {
  title: string; description?: string; children?: ReactNode; footer?: ReactNode; onClose: () => void;
  wide?: boolean; dismissOnBackdrop?: boolean; alert?: boolean; busy?: boolean; className?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement as HTMLElement | null;
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    element?.showModal();
    element?.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
    return () => { element?.close(); document.documentElement.style.overflow = previous; if (trigger?.isConnected) trigger.focus({ preventScroll: true }); };
  }, []);
  return <dialog ref={dialog} className={`ui-dialog${wide ? " ui-dialog-wide" : ""} ${className}`} role={alert ? "alertdialog" : "dialog"}
    aria-labelledby={`${id}-title`} aria-describedby={description ? `${id}-description` : undefined}
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}
    onClick={event => {
      if (busy || !dismissOnBackdrop || event.target !== event.currentTarget) return;
      const box = event.currentTarget.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) onClose();
    }}>
    <header className="ui-dialog-header"><h2 id={`${id}-title`}>{title}</h2><button type="button" disabled={busy} className="feedback-close" aria-label="닫기" onClick={onClose}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></header>
    <div className="ui-dialog-body">{description && <p id={`${id}-description`} className="ui-dialog-description">{description}</p>}{children}</div>
    {footer && <footer className="ui-dialog-footer">{footer}</footer>}
  </dialog>;
}
