"use client";
import Image from "next/image";
import { useState } from "react";
import { accountRequest } from "../lib/api";
import SeedIcon from "./SeedIcon";

export default function ProfilePhoto({ src, onUpdate }: { src: string; onUpdate: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  async function save(file?: File) {
    setError(""); setMessage("");
    if (file && (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError("JPG·PNG 사진을 최대 5MB까지 업로드할 수 있습니다."); return;
    }
    setBusy(true);
    try {
      const body = new FormData();
      if (file) body.set("file", file);
      const data = await accountRequest<{ message: string }>("/account/profile-photo", { method: file ? "POST" : "DELETE", ...(file ? { body } : {}) });
      setMessage(data.message); onUpdate();
    } catch (error) { setError((error as Error).message); } finally { setBusy(false); }
  }
  return <section className="profile-photo-editor" aria-label="프로필 사진">
    <span className="mypage-avatar">{src ? <Image unoptimized width={64} height={64} src={src} alt="내 프로필" /> : <SeedIcon name="profile" />}</span>
    <div className="min-w-0"><h4 className="font-bold">프로필 사진</h4><p className="seed-description">JPG·PNG · 최대 5MB</p>
      <div className="flex flex-wrap gap-2 mt-3"><label className="seed-button seed-button-secondary profile-photo-upload" aria-disabled={busy}>
        {busy ? "저장 중…" : "사진 선택"}<input type="file" className="profile-photo-input" aria-label="프로필 사진 선택" accept="image/jpeg,image/png" disabled={busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void save(file); }} />
      </label>{src && <button type="button" className="seed-button seed-button-secondary" disabled={busy} onClick={() => void save()}>사진 삭제</button>}</div>
      {error && <p role="alert" className="seed-callout seed-callout-danger">{error}</p>}
      {message && <p role="status" className="seed-description mt-2">{message}</p>}
    </div>
  </section>;
}
