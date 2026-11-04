"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { can, StaffInfo } from "../lib/permissions";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [allowedPath, setAllowedPath] = useState("");
  const [failure, setFailure] = useState({ path: "", message: "" });
  const error = failure.path === path ? failure.message : "";
  const [previousPath, setPreviousPath] = useState(path);
  if (previousPath !== path) { setPreviousPath(path); setAllowedPath(""); setFailure({ path: "", message: "" }); }
  useEffect(() => {
    let active = true;
    accountRequest<StaffInfo>("/users/me").then(user => {
      const permission = path.startsWith("/admin/missions") ? "missions.manage" : path.startsWith("/admin/support") ? "support.manage" : "posts.moderate";
      const allowed = path === "/admin/tools" ? user.is_admin || Boolean(user.permissions?.length) : can(user, permission) || (path.startsWith("/admin/support") && can(user, "notices.manage"));
      if (active) { if (allowed) setAllowedPath(path); else { setAllowedPath(""); setFailure({ path, message: "이 관리 화면에 접근할 권한이 없습니다." }); } }
    }).catch(e => { if (active) { setAllowedPath(""); setFailure({ path, message: e.message }); } });
    return () => { active = false; };
  }, [path]);
  if (allowedPath !== path) return <main className="support-page"><section className="seed-panel"><p role={error ? "alert" : "status"}>{error || "접근 권한을 확인하고 있어요."}</p><Link href="/">홈으로</Link></section></main>;
  return <>{children}</>;
}
