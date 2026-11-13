"use client";
import ActionButton from "@/app/components/ActionButton";

import { createContext, useContext, useState, useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Modal from "./Modal";
import FeedbackIcon from "./FeedbackIcon";

type ToastType = "success" | "error" | "info";
type Toast = { message: string; type: ToastType; id: number };
type DialogOptions = { title?: string; confirmLabel?: string; danger?: boolean; required?: boolean };
type Question = DialogOptions & { message: string; input: boolean; initial: string };
interface ToastContextType {
  showToast: (message: string, type?: ToastType) => void;
  confirmAction: (message: string, options?: DialogOptions) => Promise<boolean>;
  requestText: (message: string, initial?: string, options?: DialogOptions) => Promise<string | null>;
}
const ToastContext = createContext<ToastContextType | undefined>(undefined);

function Snackbar({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const remaining = useRef(toast.type === "error" ? 6000 : 4000), started = useRef(0);
  const resume = useCallback(() => {
    if (timer.current !== undefined) return;
    started.current = Date.now(); timer.current = setTimeout(onClose, remaining.current);
  }, [onClose]);
  const pause = useCallback(() => {
    if (timer.current === undefined) return;
    clearTimeout(timer.current); timer.current = undefined;
    remaining.current = Math.max(0, remaining.current - (Date.now() - started.current));
  }, []);
  useEffect(() => {
    // Native modal dialogs live above body portals; keep feedback in the active dialog.
    const update = () => setHost(Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).at(-1) || document.body);
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open"] });
    resume();
    return () => { observer.disconnect(); clearTimeout(timer.current); timer.current = undefined; };
  }, [resume]);
  return host ? createPortal(<div className={`ui-snackbar feedback-${toast.type}`} role={toast.type === "error" ? "alert" : "status"} aria-atomic="true"
    onPointerEnter={pause} onPointerLeave={event => { if (!event.currentTarget.contains(document.activeElement)) resume(); }}
    onFocusCapture={pause} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) resume(); }}>
    <FeedbackIcon tone={toast.type} /><p>{toast.message}</p><button type="button" className="feedback-close" onClick={onClose} aria-label="알림 닫기"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
  </div>, host) : null;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null), [question, setQuestion] = useState<Question | null>(null), [value, setValue] = useState("");
  const sequence = useRef(0), resolve = useRef<((value: string | null) => void) | null>(null);
  const formId = useId();
  const closeToast = useCallback(() => setToast(null), []);
  const showToast = useCallback((message: string, type: ToastType = "success") => setToast({ message: typeof message === "string" ? message : "요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.", type, id: ++sequence.current }), []);
  const ask = useCallback((next: Question) => {
    if (resolve.current) return Promise.resolve(null);
    return new Promise<string | null>(done => { resolve.current = done; setValue(next.initial); setQuestion(next); });
  }, []);
  const confirmAction = useCallback((message: string, options: DialogOptions = {}) => ask({ ...options, message, input: false, initial: "" }).then(value => value !== null), [ask]);
  const requestText = useCallback((message: string, initial = "", options: DialogOptions = {}) => ask({ ...options, message, input: true, initial }), [ask]);
  const finish = useCallback((value: string | null) => { const done = resolve.current; resolve.current = null; setQuestion(null); done?.(value); }, []);
  useEffect(() => () => { resolve.current?.(null); }, []);
  return <ToastContext.Provider value={{ showToast, confirmAction, requestText }}>
    {children}
    {question && <Modal title={question.title || (question.input ? "사유를 입력해 주세요" : "확인해 주세요")} description={question.message} onClose={() => finish(null)} alert dismissOnBackdrop={false}
      footer={<><ActionButton type="button" className="ui-button ui-button-secondary" onClick={() => finish(null)} data-dialog-focus={!question.input || undefined} variant="secondary" label="취소" />
        <button type={question.input ? "submit" : "button"} form={question.input ? formId : undefined} className={`ui-button ${question.danger ? "ui-button-danger" : "ui-button-primary"}`} onClick={question.input ? undefined : () => finish("")}>{question.confirmLabel || "확인"}</button></>}>
      {question.input && <form id={formId} onSubmit={event => { event.preventDefault(); finish(value); }}><label className="feedback-input-label">사유{!question.required && <span>선택</span>}<textarea autoFocus data-dialog-focus required={question.required} maxLength={2000} rows={4} value={value} onChange={event => setValue(event.target.value)} /></label></form>}
    </Modal>}
    {toast && <Snackbar key={toast.id} toast={toast} onClose={closeToast} />}
  </ToastContext.Provider>;
}

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within a ToastProvider");
  return context;
};
