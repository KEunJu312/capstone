"use client";
import ActionButton from "@/app/components/ActionButton";

import { browserFetch as fetch } from "@/app/lib/browser-request";
import { internalLink } from "../lib/safe-links";
import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "../components/ToastContext";
import Callout from "../components/Callout";
import ServiceTitle from "../components/ServiceTitle";

type Notification = { id: number; message: string; link: string | null; is_read: boolean; created_at: string };
export default function NotificationsPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [notifications, setNotifications] = useState<Notification[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState("");
  const [opening, setOpening] = useState<number | null>(null);
  const fetchNotifications = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) { showToast("로그인이 필요합니다.", "info"); router.replace("/login"); return; }
    return fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }).then(async response => {
      if (response.status === 401) { localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); router.replace("/login"); return; }
      if (!response.ok) throw new Error();
      const rows = await response.json();
      if (!Array.isArray(rows)) throw new Error("알림 응답 오류");
      setError(""); setNotifications(rows.filter((row: Notification) => !row.link?.startsWith("/messages?")));
    }).catch(() => { setError("알림을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요."); }).finally(() => { setLoading(false); });
  }, [router, showToast]);
  useEffect(() => { void fetchNotifications(); }, [fetchNotifications]);
  async function openNotification(notification: Notification) {
    const token = localStorage.getItem("token");
    if (!token || opening !== null) return;
    setOpening(notification.id);
    try {
      if (!notification.is_read) {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications/${notification.id}/read`, { method: "PATCH", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
        if (response.status === 401) { localStorage.removeItem("token"); window.dispatchEvent(new Event("auth-changed")); router.replace("/login"); return; }
        if (!response.ok) throw new Error();
        setNotifications(rows => rows.map(row => row.id === notification.id ? { ...row, is_read: true } : row));
      }
    } catch { showToast("읽음 상태를 저장하지 못했습니다. 알림 내용은 확인할 수 있습니다.", "info"); }
    finally { setOpening(null); }
    let target = notification.link;
    if (target && /^\/posts\/\d+$/.test(target)) target = `/posts/detail?id=${target.split("/").pop()}`;
    const safeTarget = internalLink(target);
    if (safeTarget && safeTarget !== "/") router.push(safeTarget);
    else { void fetchNotifications(); showToast("게시물이 삭제되었거나 이동할 수 없는 알림입니다.", "info"); }
  }
  const unreadCount = notifications.filter(row => !row.is_read).length;
  return <main className="ui-page notifications-page"><header className="board-heading"><ServiceTitle icon="alert">내 알림 보관함</ServiceTitle>{!loading && !error && <span className="ui-chip">안 읽은 알림 {unreadCount}개</span>}</header>
    {error && <Callout tone="error" action={<ActionButton type="button" className="ui-button ui-button-secondary" onClick={() => { setLoading(true); setError(""); void fetchNotifications(); }} variant="secondary" label="다시 불러오기" />}>{error}</Callout>}
    <section className="notification-list" aria-label="알림 목록">
      {loading ? <p role="status" className="notification-empty">알림을 불러오고 있습니다.</p> : !notifications.length && !error ? <div className="notification-empty"><strong>도착한 알림이 없습니다</strong><p>활동과 계정에 관한 새로운 소식을 이곳에서 확인할 수 있습니다.</p></div> : notifications.map(row => <button type="button" key={row.id} className={`notification-row${row.is_read ? "" : " notification-unread"}`} disabled={opening === row.id} onClick={() => void openNotification(row)}>
      <span className="notification-read-dot" aria-label={row.is_read ? "읽음" : "읽지 않음"} /><span className="notification-copy"><strong>{row.message}</strong><time dateTime={row.created_at}>{new Date(/Z$|[+-]\d{2}:\d{2}$/.test(row.created_at) ? row.created_at : row.created_at + "Z").toLocaleString("ko-KR")}</time></span>
      </button>)}
    </section>
  </main>;
}
