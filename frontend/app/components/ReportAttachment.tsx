"use client";
import { useState } from "react";
import CertificationImage from "./CertificationImage";
import { browserFetch } from "../lib/browser-request";
import { readApiError } from "../lib/api";
import { useToast } from "./ToastContext";

export default function ReportAttachment({ src, onPreview }: { src: string; onPreview?: () => void }) {
  const [busy, setBusy] = useState(false);
  const { showToast } = useToast();
  const extension = src.split(".").at(-1)?.toLowerCase();
  if (!["pdf", "docx", "hwp", "hwpx"].includes(extension || "")) return <CertificationImage src={src} onClick={onPreview} className="w-24 h-24 object-cover rounded-xl border border-gray-200 shrink-0" />;
  async function download() {
    if (busy) return;
    setBusy(true);
    try {
      const base = new URL(process.env.NEXT_PUBLIC_API_URL || window.location.origin);
      const url = new URL(src, base);
      if (url.origin !== base.origin || !url.pathname.startsWith("/uploads/reports/")) throw new Error("올바른 첨부파일 주소가 아닙니다.");
      const token = localStorage.getItem("token");
      const response = await browserFetch(url.href, { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store", signal: AbortSignal.timeout(60000) });
      if (!response.ok) throw new Error(await readApiError(response));
      const objectUrl = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = objectUrl; anchor.download = `활동보고서.${extension}`;
      document.body.append(anchor); anchor.click(); anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) { showToast((error as Error).message, "error"); }
    finally { setBusy(false); }
  }
  return <button type="button" className="ui-button ui-button-secondary report-download" disabled={busy} onClick={() => void download()}>{busy ? "다운로드 중…" : `보고서 다운로드 (${extension?.toUpperCase()})`}</button>;
}
