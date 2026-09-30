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
      
      // 🌟 프론트엔드에서 토큰을 뜯어 이메일을 검사하지 않고, 백엔드 API에 진짜 권한(is_admin)을 묻습니다.
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      .then(res => res.ok ? res.json() : null)
      .then(data => {
        if (data) setIsAdmin(data.is_admin === true);
      })
      .catch(e => console.error("권한 확인 에러:", e));

      fetchNotifications(token);
      
    } else {
      setIsLoggedIn(false);
      setIsAdmin(false);
    }
  }, [pathname]);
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
          {/* 🌟 로고 적용 및 이름 변경 부분 */}
          <Link href="/" className="text-xl font-bold text-blue-600 flex-shrink-0 flex items-center gap-2">
            <img src="/MoyeoYong.png" alt="모여용 로고" className="h-12 w-auto object-contain" />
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