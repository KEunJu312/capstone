"use client";
import Image from "next/image";
import { useState, type ReactNode } from "react";
import ServiceIcon from "./ServiceIcon";

export default function AuthorProfile({ nickname, photo, label = "작성자", details }: {
  nickname?: string | null; photo?: string | null; label?: string; details?: ReactNode;
}) {
  const [failedSrc, setFailedSrc] = useState("");
  const name = nickname?.trim() || "동네 이웃";
  const path = photo && /^\/uploads\/profile_[a-f0-9]{32}\.(jpg|png)$/.test(photo) ? photo : "";
  const src = path ? `${(process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "")}${path}` : "";
  return <div className="detail-author-profile" role="group" aria-label={label}>
    <span className="mypage-avatar detail-author-avatar">
      {src && src !== failedSrc
        ? <Image unoptimized src={src} alt="프로필 사진" width={40} height={40} onError={() => setFailedSrc(src)} />
        : <ServiceIcon name="profile" />}
    </span>
    <span className="detail-author-copy">{label === "주최자" && <span className="detail-author-label">주최자</span>}
      <span className="detail-author-name">{name}</span>
      {details && <span className="detail-author-meta">{details}</span>}
    </span>
  </div>;
}
