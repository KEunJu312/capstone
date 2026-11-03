"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { can, StaffInfo } from "../lib/permissions";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [allowedPath, setAllowedPath] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true; setAllowedPath(""); setError("");
    accountRequest<StaffInfo>("/users/me").then(user => {
      const permission = path.startsWith("/admin/missions") ? "missions.manage" : path.startsWith("/admin/support") ? "support.manage" : "posts.moderate";
      const allowed = path === "/admin/tools" ? user.is_admin || Boolean(user.permissions?.length) : can(user, permission) || (path.startsWith("/admin/support") && can(user, "notices.manage"));
      if (active) { if (allowed) setAllowedPath(path); else setError("이 관리 화면에 접근할 권한이 없습니다."); }
    }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [path]);
  if (allowedPath !== path) return <main className="support-page"><section className="seed-panel"><p role={error ? "alert" : "status"}>{error || "접근 권한을 확인하고 있어요."}</p><Link href="/">홈으로</Link></section></main>;
  return <><nav className="max-w-[900px] mx-auto px-5 pt-4"><Link href="/admin/tools">내 운영 도구</Link></nav>{children}</>;
}
