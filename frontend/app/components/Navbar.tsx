"use client";
import Image from "next/image";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { internalLink } from "../lib/safe-links";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useCallback, useRef, useContext } from "react";
import { DragonContext } from "./DragonProvider";
import { fetchCurrentUser } from "../lib/api";
import MessageIcon from "./MessageIcon";
interface Notification {
  id: number;
  message: string;
  link?: string;
  is_read: boolean;
  created_at: string;
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminHref, setAdminHref] = useState("/admin");

  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [showNoti, setShowNoti] = useState(false);
  const [notificationError, setNotificationError] = useState("");
  const notificationRequest = useRef(0);
  const updateDragonNotice = useContext(DragonContext)?.updateNotice;

  const clearAuthState = useCallback(() => {
    localStorage.removeItem("token");
    setIsLoggedIn(false);
    setIsAdmin(false);
    setNotifications([]);
    updateDragonNotice?.(null);
    setShowNoti(false);
  }, [updateDragonNotice]);

  const fetchNotifications = useCallback(async (token: string) => {
    const sequence = ++notificationRequest.current;
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications`, {
        headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000)
      });
      if (localStorage.getItem("token") !== token || sequence !== notificationRequest.current) return;
      if (res.status === 401) {
        clearAuthState();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (localStorage.getItem("token") !== token || sequence !== notificationRequest.current) return;
        setNotifications(Array.isArray(data) ? data : []); setNotificationError("");
        updateDragonNotice?.(data);
      } else {
        setNotificationError("알림을 불러오지 못했습니다.");
        updateDragonNotice?.(null);
      }
    } catch {
      if (localStorage.getItem("token") === token && sequence === notificationRequest.current) { setNotificationError("알림을 불러오지 못했습니다."); updateDragonNotice?.(null); }
    }
  }, [clearAuthState, updateDragonNotice]);

  useEffect(() => {
    const verifyAuth = async () => {
      ++notificationRequest.current;
      updateDragonNotice?.(null);
      const token = localStorage.getItem("token");
      if (!token) {
        setIsLoggedIn(false);
        setIsAdmin(false);
        setNotifications([]);
        return;
      }

      try {
        const res = await fetchCurrentUser(token);
        if (localStorage.getItem("token") !== token) return;

        //  만료되거나 잘못된 토큰(401)인 경우: 즉시 토큰 삭제 후 비회원 상태로 전환 (홈 화면 유지)
        if (res.status === 401) {
          clearAuthState();
          return;
        }

        if (res.ok) {
          const data = await res.json();
          if (localStorage.getItem("token") !== token) return;
          setIsLoggedIn(true);
          setIsAdmin(data?.is_admin === true || Boolean(data?.permissions?.length));
          setAdminHref(data?.is_admin ? "/admin" : "/admin/tools");
          await fetchNotifications(token);
        }
      } catch {
        // 백엔드 서버가 꺼져 있을 때 콘솔 빨간줄 에러 방지
        if (localStorage.getItem("token") === token) {
          setIsLoggedIn(false);
          setIsAdmin(false);
        }
      }
    };

    verifyAuth();
    window.addEventListener('auth-changed', verifyAuth);
    return () => window.removeEventListener('auth-changed', verifyAuth);
  }, [pathname, clearAuthState, fetchNotifications, updateDragonNotice]);



  useEffect(() => {
    const refresh = () => {
      const token = localStorage.getItem("token");
      if (token && document.visibilityState !== "hidden") void fetchNotifications(token);
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("notifications-changed", refresh);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("notifications-changed", refresh); window.removeEventListener("focus", refresh); };
  }, [fetchNotifications]);

  const handleNotificationClick = async (noti: Notification) => {
    const token = localStorage.getItem("token");
    if (!token) return;
    
    if (!noti.is_read) {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications/${noti.id}/read`, {
          method: "PATCH", headers: { Authorization: `Bearer ${token}` }
        });
        if (localStorage.getItem("token") !== token) return;
        if (res.status === 401) {
          clearAuthState();
          router.replace("/login");
          return;
        }
        fetchNotifications(token);
      } catch {}
    }
    
    if (localStorage.getItem("token") !== token) return;
    setShowNoti(false);
    
    let targetLink = noti.link;
    if (targetLink && targetLink.match(/^\/posts\/\d+$/)) {
      const id = targetLink.split("/").pop();
      targetLink = `/posts/detail?id=${id}`;
    }

    const safeTarget = internalLink(targetLink);
    if (safeTarget && safeTarget !== "/") {
      router.push(safeTarget);
    } else {
      router.push("/notifications");
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (showNoti && !target.closest('.notification-container')) {
        setShowNoti(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (showNoti && event.key === "Escape") { setShowNoti(false); document.querySelector<HTMLButtonElement>(".notification-container > button")?.focus(); }
    };
    document.addEventListener("mousedown", handleClickOutside); document.addEventListener("keydown", handleEscape);
    return () => { document.removeEventListener("mousedown", handleClickOutside); document.removeEventListener("keydown", handleEscape); };
  }, [showNoti]);
  
  const regularNotifications = notifications.filter(n => !n.link?.startsWith("/messages?"));
  const unreadCount = regularNotifications.filter(n => !n.is_read).length;
  const unreadMessages = notifications.filter(n => n.link?.startsWith("/messages?") && !n.is_read).length;

  const isHome = pathname === "/";
  const links = [
    { href: "/posts", label: "동네 소식" },
    { href: "/volunteers", label: "지역 참여" },
    { href: "/missions", label: "데일리 미션" },
    { href: "/shop", label: "포인트 상점" },
    ...(isAdmin ? [{ href: adminHref, label: "관리자" }] : []),
  ];

  return (
    <header className={`site-header ${isHome ? "site-header-home" : "site-header-page"}`}>
      <div className="nav-shell">
        <Link href="/" className="nav-brand" aria-label="모여용 홈">
          <Image className="nav-brand-mascot" src="/brand/moyeoyong-mascot.png" alt="" width={60} height={44} sizes="(max-width: 360px) 48px, 60px" loading="eager" />
          <Image className="nav-brand-wordmark" src="/brand/moyeoyong-wordmark.png" alt="" width={88} height={44} sizes="(max-width: 360px) 72px, 88px" loading="eager" />
        </Link>
        {isHome ? (
          <form action="/search" method="get" role="search" className="nav-search">
            <label htmlFor="global-search" className="sr-only">통합 검색</label>
            <input id="global-search" name="q" type="search" maxLength={100} required
              placeholder="동네 소식, 지역 참여, 포인트 상품 검색" />
            <button type="submit" aria-label="검색">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" />
              </svg>
            </button>
          </form>
        ) : (
          <nav className="nav-links" aria-label="주요 메뉴">
            {links.map(({ href, label }) => (
              <Link key={href} href={href} aria-current={pathname.startsWith(href) ? "page" : undefined}>
                {label}
              </Link>
            ))}
          </nav>
        )}
        <div className="nav-account">
          {isLoggedIn ? (
            <>
              <Link href="/messages" className="nav-icon" aria-label="쪽지함" title="쪽지함"><MessageIcon />{unreadMessages > 0 && <span className="nav-unread-badge" aria-label={`안 읽은 쪽지 ${unreadMessages}개`}>{unreadMessages > 9 ? "9+" : unreadMessages}</span>}</Link>
              <div className="notification-container">
                <button 
                  type="button"
                  aria-label="알림"
                  aria-expanded={showNoti}
                  aria-controls="nav-notifications"
                  onClick={() => {
                    const nextOpen = !showNoti;
                    setShowNoti(nextOpen);
                    if (nextOpen) {
                      const token = localStorage.getItem("token");
                      if (token) fetchNotifications(token);
                    }
                  }} 
                  className="nav-icon"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" className="w-[22px] h-[22px] text-gray-700">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75v-.7V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="nav-unread-badge">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
                
                {showNoti && (
                  <div id="nav-notifications" className="nav-notifications" role="region" aria-label="새로운 알림">
                    <div className="flex justify-between items-center px-4 py-3 bg-gray-50/80 border-b border-gray-100 backdrop-blur-sm">
                      <h4 className="text-sm font-black text-gray-900">새로운 알림</h4>
                      <span className="text-[10px] font-bold bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full">{unreadCount}개 안 읽음</span>
                    </div>
                    
                    {notificationError && <p role="status" className="seed-callout seed-callout-danger m-3">{notificationError} <button type="button" className="account-text-link" onClick={() => { const token = localStorage.getItem("token"); if (token) void fetchNotifications(token); }}>다시 불러오기</button></p>}
                    <div className="max-h-72 overflow-y-auto">
                      {regularNotifications.length === 0 ? (
                        <div className="p-8 text-center flex flex-col items-center">

                          <p className="text-xs font-bold text-gray-400">도착한 알림이 없습니다.</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-gray-50">
                          {regularNotifications.map(n => {
                            return (
                              <button type="button"
                                key={n.id} 
                                onClick={() => handleNotificationClick(n)} 
                                className={`w-full text-left p-4 text-sm cursor-pointer transition-colors flex gap-3 hover:bg-gray-50 ${n.is_read ? 'bg-white opacity-75' : 'bg-blue-50/30'}`}
                              >

                                <div className="flex-1 min-w-0">
                                  <p className={`line-clamp-2 leading-snug ${n.is_read ? 'text-gray-600 font-medium' : 'text-gray-900 font-bold'}`}>
                                    {n.message}
                                  </p>
                                  <span className="text-[10px] font-semibold text-gray-400 mt-1.5 block">
                                    {new Date(/Z$|[+-]\d{2}:\d{2}$/.test(n.created_at) ? n.created_at : n.created_at + 'Z').toLocaleString('ko-KR')}
                                  </span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-gray-100 p-2 bg-gray-50">
                      <button 
                        onClick={() => { setShowNoti(false); router.push("/notifications"); }} 
                        className="w-full text-center py-2 text-xs font-extrabold text-gray-500 hover:text-gray-800 transition-colors rounded-xl hover:bg-gray-200"
                      >
                        전체 알림 보기 →
                      </button>
                    </div>
                  </div>
                )}
              </div>
              <Link href="/mypage" className="nav-icon" aria-label="내 계정" title="마이페이지">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <circle cx="12" cy="8" r="3.5" /><path d="M4.5 21v-2a7.5 7.5 0 0 1 15 0v2" />
                </svg>
              </Link>
            </>
          ) : (
            <>
              <Link href="/login" className="nav-auth nav-auth-primary">로그인</Link>
              <Link href="/signup" className="nav-auth">회원가입</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
