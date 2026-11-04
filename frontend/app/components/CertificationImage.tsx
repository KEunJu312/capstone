"use client";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { useEffect, useState, type ImgHTMLAttributes } from "react";

// Keep credentials in request headers, never in an image URL or query string.
export default function CertificationImage({ src, alt = "인증 사진", ...props }: ImgHTMLAttributes<HTMLImageElement>) {
  const [image, setImage] = useState<{ source: string; url: string } | null>(null);
  const [failedSource, setFailedSource] = useState<string | null>(null);
  useEffect(() => {
    if (typeof src !== "string") return;
    const abort = new AbortController();
    let objectUrl: string | undefined;
    async function load() {
      try {
        const base = new URL(process.env.NEXT_PUBLIC_API_URL || window.location.origin);
        const url = new URL(src as string, base);
        if (url.origin !== base.origin || !url.pathname.startsWith("/uploads/")) throw new Error("Invalid image URL");
        const token = localStorage.getItem("token");
        const response = await fetch(url.href, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: abort.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Image unavailable");
        const blob = await response.blob();
        if (abort.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setFailedSource(null);
        setImage({ source: src as string, url: objectUrl });
      } catch { if (!abort.signal.aborted) setFailedSource(src as string); }
    }
    void load();
    return () => { abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [src]);
  if (failedSource === src) return <span role="status">사진을 불러오지 못했습니다.</span>;
  // Authenticated blob URLs must be rendered locally, without a server image optimizer.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} alt={alt} src={image && image.source === src ? image.url : undefined} />;
}
