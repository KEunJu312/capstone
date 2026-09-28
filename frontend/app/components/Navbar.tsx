"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";
import { useToast } from '@/app/components/ToastContext';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNoti, setShowNoti] = useState(false);

  // 🌟 [추가] 종 아이콘의 위치를 파악하기 위한 Ref와 알림창 방향 상태
  const bellRef = useRef<HTMLButtonElement>(null);
  const [dropdownClass, setDropdownClass] = useState("right-0");

  const { showToast } = useToast();

  const fetchNotifications = async (token: string) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data);
      }
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      setIsLoggedIn(true);
      
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (payload.email === "admin@test.com") { 
          setIsAdmin(true);
        } else {
          setIsAdmin(false);
        }
      } catch (e) {
        console.error("토큰 파싱 에러:", e);
        setIsAdmin(false);
      }

      fetchNotifications(token);
      
    } else {
      setIsLoggedIn(false);
      setIsAdmin(false);
    }
  }, [pathname]);

  // 🌟 [추가] 화면 크기가 변하거나 알림창을 열 때 위치를 실시간으로 계산하는 로직
  useEffect(() => {
    const updatePosition = () => {
      if (showNoti && bellRef.current) {
        const rect = bellRef.current.getBoundingClientRect();
        // 종 아이콘이 화면 왼쪽 절반(가운데 기준 왼쪽)에 있으면 알림창을 오른쪽으로 펼치고 (left-0)
        // 화면 오른쪽 절반에 있으면 왼쪽으로 펼칩니다 (right-0)
        if (rect.left < window.innerWidth / 2) {
          setDropdownClass("left-0");
        } else {
          setDropdownClass("right-0");
        }
      }
    };

    updatePosition(); // 열릴 때 위치 1회 계산
    window.addEventListener("resize", updatePosition); // 창 크기 조절 시 실시간 반응
    return () => window.removeEventListener("resize", updatePosition);
  }, [showNoti]);

  const handleNotificationClick = async (noti: any) => {
    const token = localStorage.getItem("token");
    if (!token) return;
    
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications/${noti.id}/read`, {
      method: "PATCH", headers: { Authorization: `Bearer ${token}` }
    });
    
    fetchNotifications(token); 
    setShowNoti(false);        
    
    if (noti.link) {
      router.push(noti.link);
    }
  };

  const handleLogout = () => {
    if (confirm("로그아웃 하시겠습니까?")) {
      localStorage.removeItem("token");
      setIsLoggedIn(false);
      setIsAdmin(false);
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
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [showNoti]);
  
  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <header className="bg-white shadow-sm border-b sticky top-0 z-50">
      <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap justify-between items-center gap-y-4">
        
        <div className="flex items-center gap-4 sm:gap-6 w-full sm:w-auto justify-between sm:justify-start">
          <Link href="/" className="text-xl font-bold text-blue-600 flex-shrink-0">
            우리동네 ON
          </Link>
          
          <nav className="flex gap-4 overflow-x-auto pb-1 sm:pb-0">
            <Link href="/" className={`text-sm font-bold whitespace-nowrap ${pathname === '/' ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>홈</Link>
            <Link href="/posts" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/posts') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>동네 소식</Link>
            <Link href="/volunteers" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/volunteers') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>지역 참여</Link>
            <Link href="/missions" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/missions') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>
              미션 🎯
            </Link>

            {isAdmin && (
              <Link href="/admin" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/admin') ? 'text-red-600 border-b-2 border-red-600 pb-1' : 'text-red-500 hover:text-red-700'}`}>
                👑 관리자
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-start sm:justify-end">
          {isLoggedIn ? (
            <>
              <div className="relative mr-2 notification-container">
                {/* 🌟 [수정] ref={bellRef} 를 추가하여 종 아이콘의 실시간 위치를 추적합니다 */}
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
                  className="text-xl relative p-2"
                >
                  🔔
                  {unreadCount > 0 && (
                    <span className="absolute top-0 right-0 bg-red-500 text-white text-[10px] font-bold w-4 h-4 rounded-full flex items-center justify-center">
                      {unreadCount}
                    </span>
                  )}
                </button>
                
                {showNoti && (
                  /* 🌟 [수정] 위에서 계산한 dropdownClass(left-0 또는 right-0)를 적용합니다 */
                  <div className={`absolute mt-2 w-72 bg-white border border-gray-200 rounded-xl shadow-lg z-50 p-2 ${dropdownClass}`}>
                    <h4 className="text-sm font-bold border-b pb-2 mb-2 px-2">새로운 알림</h4>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {notifications.length === 0 ? (
                        <p className="text-xs text-gray-500 p-4 text-center">알림이 없습니다.</p>
                      ) : (
                        notifications.map(n => (
                          <div 
                            key={n.id} 
                            onClick={() => handleNotificationClick(n)} 
                            className={`p-3 rounded-lg text-sm cursor-pointer transition ${n.is_read ? 'bg-white text-gray-500' : 'bg-blue-50 text-gray-900 font-medium hover:bg-blue-100'}`}
                          >
                            <p>{n.message}</p>
                            <span className="text-[10px] text-gray-400 mt-1 block">{new Date(n.created_at + 'Z').toLocaleString('ko-KR')}</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Link href="/shop" className={`text-sm px-3 py-1.5 rounded-md font-bold transition flex items-center gap-1 ${pathname.startsWith('/shop') ? 'text-blue-600 bg-blue-50' : 'text-blue-600 hover:text-blue-800'}`}>
                🎁 포인트 상점
              </Link>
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