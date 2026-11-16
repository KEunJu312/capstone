"use client";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { accountRequest } from "../lib/api";
import { can, StaffInfo } from "../lib/permissions";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [allowedPath, setAllowedPath] = useState("");
  const [failure, setFailure] = useState({ path: "", message: "" });
  const error = failure.path === path ? failure.message : "";
  const [previousPath, setPreviousPath] = useState(path);
  if (previousPath !== path) { setPreviousPath(path); setAllowedPath(""); setFailure({ path: "", message: "" }); }
  useEffect(() => {
    let active = true;
    let sequence = 0;
    const verify = (event?: Event) => {
      const request = ++sequence;
      if (event?.type !== "focus") setAllowedPath("");
      setFailure({ path: "", message: "" });
      if (!localStorage.getItem("token")) { setAllowedPath(""); router.replace("/login"); return; }
      accountRequest<StaffInfo>("/users/me", { cache: "no-store" }).then(user => {
      const permission = path.startsWith("/admin/certifications") ? "activities.manage" : path.startsWith("/admin/missions") ? "missions.manage" : path.startsWith("/admin/support") ? "support.manage" : "posts.moderate";
      const allowed = path.startsWith("/admin/users") ? user.is_admin === true : path === "/admin" || path === "/admin/tools" ? user.is_admin || Boolean(user.permissions?.length) : can(user, permission) || (path.startsWith("/admin/support") && can(user, "notices.manage"));
      if (active && request === sequence) { if (allowed) setAllowedPath(path); else { setAllowedPath(""); setFailure({ path, message: "이 관리 화면에 접근할 권한이 없습니다." }); router.replace("/"); } }
      }).catch(e => { if (active && request === sequence) { setAllowedPath(""); setFailure({ path, message: e.message }); } });
    };
    const storage = (event: StorageEvent) => { if (!event.key || event.key === "token") verify(); };
    verify();
    window.addEventListener("auth-changed", verify);
    window.addEventListener("storage", storage);
    window.addEventListener("focus", verify);
    return () => { active = false; sequence++; window.removeEventListener("auth-changed", verify); window.removeEventListener("storage", storage); window.removeEventListener("focus", verify); };
  }, [path, router]);
  if (allowedPath !== path) return <main className="support-page"><section className="ui-panel"><p role={error ? "alert" : "status"}>{error || "접근 권한을 확인하고 있습니다."}</p><Link href="/">홈으로</Link></section></main>;
  return <div className="admin-area">{path !== "/admin" && path !== "/admin/tools" && <nav className="admin-return" aria-label="관리자 화면 이동"><Link href="/admin" className="account-back"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>관리자 메인</Link></nav>}{children}</div>;
}
