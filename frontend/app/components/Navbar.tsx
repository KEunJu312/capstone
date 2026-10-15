"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useRef, useCallback } from "react";
import { useToast } from '@/app/components/ToastContext';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNoti, setShowNoti] = useState(false);

  const bellRef = useRef<HTMLButtonElement>(null);
  const [dropdownClass, setDropdownClass] = useState("right-0");

  const { showToast } = useToast();

  const clearAuthState = useCallback(() => {
    localStorage.removeItem("token");
    setIsLoggedIn(false);
    setIsAdmin(false);
    setNotifications([]);
    setShowNoti(false);
  }, []);

  const fetchNotifications = useCallback(async (token: string) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 401) {
        clearAuthState();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setNotifications(Array.isArray(data) ? data : []);
      }
    } catch (e) {
      // 서버 재시작 중이거나 일시적 네트워크 오류일 때는 콘솔 에러 도배 방지
    }
  }, [clearAuthState]);

  useEffect(() => {
    const verifyAuth = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        setIsLoggedIn(false);
        setIsAdmin(false);
        setNotifications([]);
        return;
      }

      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });

        // 🌟 만료되거나 잘못된 토큰(401)인 경우: 즉시 토큰 삭제 후 비회원 상태로 전환 (홈 화면 유지)
        if (res.status === 401) {
          clearAuthState();
          return;
        }

        if (res.ok) {
          const data = await res.json();
          setIsLoggedIn(true);
          setIsAdmin(data?.is_admin === true);
          await fetchNotifications(token);
        }
      } catch (e) {
        // 백엔드 서버가 꺼져 있을 때 콘솔 빨간줄 에러 방지
        setIsLoggedIn(false);
        setIsAdmin(false);
      }
    };

    verifyAuth();
  }, [pathname, clearAuthState, fetchNotifications]);

  useEffect(() => {
    const updatePosition = () => {
      if (showNoti && bellRef.current) {
        const rect = bellRef.current.getBoundingClientRect();
        if (rect.left < window.innerWidth / 2) {
          setDropdownClass("left-0");
        } else {
          setDropdownClass("right-0");
        }
      }
    };

    updatePosition(); 
    window.addEventListener("resize", updatePosition); 
    return () => window.removeEventListener("resize", updatePosition);
  }, [showNoti]);

  const getNotiStyle = (message: string) => {
    if (message.includes("댓글")) return { icon: "💬", bg: "bg-blue-50 text-blue-700" };
    if (message.includes("공감")) return { icon: "❤", bg: "bg-pink-50 text-pink-700" };
    if (message.includes("삭제")) return { icon: "🗑", bg: "bg-red-50 text-red-700" };
    if (message.includes("신고") || message.includes("반려")) return { icon: "🚨", bg: "bg-orange-50 text-orange-700" };
    if (message.includes("상태가")) return { icon: "📢", bg: "bg-purple-50 text-purple-700" };
    if (message.includes("포인트") || message.includes("지급")) return { icon: "🎁", bg: "bg-green-50 text-green-700" };
    return { icon: "🔔", bg: "bg-gray-100 text-gray-700" };
  };

  const handleNotificationClick = async (noti: any) => {
    const token = localStorage.getItem("token");
    if (!token) return;
    
    if (!noti.is_read) {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications/${noti.id}/read`, {
          method: "PATCH", headers: { Authorization: `Bearer ${token}` }
        });
        if (res.status === 401) {
          clearAuthState();
          router.push("/login");
          return;
        }
        fetchNotifications(token);
      } catch (e) {}
    }
    
    setShowNoti(false);
    
    let targetLink = noti.link;
    if (targetLink && targetLink.match(/^\/posts\/\d+$/)) {
      const id = targetLink.split("/").pop();
      targetLink = `/posts/detail?id=${id}`;
    }

    if (targetLink && targetLink !== "/") {
      router.push(targetLink);
    } else {
      router.push("/notifications");
    }
  };

  const handleLogout = () => {
    if (confirm("로그아웃 하시겠습니까?")) {
      clearAuthState();
      showToast("로그아웃되었습니다.", "info");
      router.push("/");
    }
  };

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (showNoti && !target.closest('.notification-container')) {
        setShowNoti(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showNoti]);
  
  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <header className="bg-white shadow-sm border-b sticky top-0 z-40">
      <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap justify-between items-center gap-y-4">
        <div className="flex items-center gap-4 sm:gap-6 w-full sm:w-auto justify-between sm:justify-start">
          <Link href="/" className="text-xl font-bold text-blue-600 flex-shrink-0 flex items-center gap-2">
            <img src="/MoyeoYong.png" alt="모여용 로고" className="h-12 w-auto object-contain" />
          </Link>
          <nav className="flex gap-4 overflow-x-auto pb-1 sm:pb-0">
            <Link href="/" className={`text-sm font-bold whitespace-nowrap ${pathname === '/' ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>홈</Link>
            <Link href="/posts" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/posts') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>동네 소식</Link>
            <Link href="/volunteers" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/volunteers') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>지역 참여</Link>
            <Link href="/missions" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/missions') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>데일리 미션</Link>
            {isAdmin && (
              <Link href="/admin" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/admin') ? 'text-red-600 border-b-2 border-red-600 pb-1' : 'text-red-500 hover:text-red-700'}`}>👑 관리자</Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-start sm:justify-end">
          {isLoggedIn ? (
            <>
              <div className="relative mr-2 notification-container">
                <button 
                  ref={bellRef}
                  onClick={() => {
                    const nextOpen = !showNoti;
                    setShowNoti(nextOpen);
                    if (nextOpen) {
                      const token = localStorage.getItem("token");
                      if (token) fetchNotifications(token);
                    }
                  }} 
                  className="relative p-2.5 rounded-full hover:bg-gray-100 transition-colors flex items-center justify-center"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" className="w-[22px] h-[22px] text-gray-700">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75v-.7V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" />
                  </svg>
                  {unreadCount > 0 && (
                    <span className="absolute top-1.5 right-1.5 bg-red-500 text-white text-[9px] font-extrabold w-4 h-4 rounded-full flex items-center justify-center border-2 border-white shadow-sm">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>
                
                {showNoti && (
                  <div className={`absolute mt-2 w-80 bg-white border border-gray-200 rounded-2xl shadow-xl z-50 overflow-hidden ${dropdownClass}`}>
                    <div className="flex justify-between items-center px-4 py-3 bg-gray-50/80 border-b border-gray-100 backdrop-blur-sm">
                      <h4 className="text-sm font-black text-gray-900">새로운 알림</h4>
                      <span className="text-[10px] font-bold bg-blue-100 text-blue-600 px-2 py-0.5 rounded-full">{unreadCount}개 안 읽음</span>
                    </div>
                    
                    <div className="max-h-72 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <div className="p-8 text-center flex flex-col items-center">
                          <span className="text-3xl mb-2 opacity-50">📭</span>
                          <p className="text-xs font-bold text-gray-400">도착한 알림이 없습니다.</p>
                        </div>
                      ) : (
                        <div className="divide-y divide-gray-50">
                          {notifications.map(n => {
                            const style = getNotiStyle(n.message);
                            return (
                              <div 
                                key={n.id} 
                                onClick={() => handleNotificationClick(n)} 
                                className={`p-4 text-sm cursor-pointer transition-colors flex gap-3 hover:bg-gray-50 ${n.is_read ? 'bg-white opacity-75' : 'bg-blue-50/30'}`}
                              >
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-sm ${style.bg}`}>
                                  {style.icon}
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className={`line-clamp-2 leading-snug ${n.is_read ? 'text-gray-600 font-medium' : 'text-gray-900 font-bold'}`}>
                                    {n.message}
                                  </p>
                                  <span className="text-[10px] font-semibold text-gray-400 mt-1.5 block">
                                    {new Date(n.created_at + 'Z').toLocaleString('ko-KR')}
                                  </span>
                                </div>
                              </div>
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
              <Link href="/shop" className={`text-sm px-3 py-1.5 rounded-md font-bold transition flex items-center gap-1 ${pathname.startsWith('/shop') ? 'text-blue-600 bg-blue-50' : 'text-blue-600 hover:text-blue-800'}`}>🎁 포인트 상점</Link>
              <Link href="/mypage" className={`text-sm px-3 py-1.5 rounded-md font-semibold transition ${pathname.startsWith('/mypage') ? 'text-blue-600 bg-blue-50' : 'text-gray-600 hover:text-blue-600'}`}>마이페이지</Link>
              <button onClick={handleLogout} className="text-sm bg-gray-200 text-gray-700 px-3 py-1.5 rounded-md hover:bg-gray-300 transition">로그아웃</button>
            </>
          ) : (
            <>
              <Link href="/login" className="text-sm bg-blue-600 text-white px-4 py-1.5 rounded-md hover:bg-blue-700 font-semibold transition">로그인</Link>
              <Link href="/signup" className="text-sm border border-gray-300 bg-white px-4 py-1.5 rounded-md hover:bg-gray-50 font-semibold transition">회원가입</Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}