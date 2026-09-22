"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  // 알림 관련 상태
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNoti, setShowNoti] = useState(false);

  // 알림 불러오는 함수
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
      
      // 관리자 체크 로직
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        // ✅ 백엔드와 동일하게 이메일로 관리자 여부를 확인합니다.
        if (payload.email === "admin@test.com") { 
          setIsAdmin(true);
        } else {
          setIsAdmin(false);
        }
      } catch (e) {
        console.error("토큰 파싱 에러:", e);
        setIsAdmin(false);
      }

      // 로그인 성공 시 알림 목록 호출
      fetchNotifications(token);
      
    } else {
      setIsLoggedIn(false);
      setIsAdmin(false);
    }
  }, [pathname]);

  // 알림 클릭 시 읽음 처리 및 페이지 이동
  const handleNotificationClick = async (noti: any) => {
    const token = localStorage.getItem("token");
    if (!token) return;
    
    // 백엔드에 읽음 처리 요청
    await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/my/notifications/${noti.id}/read`, {
      method: "PATCH", headers: { Authorization: `Bearer ${token}` }
    });
    
    fetchNotifications(token); // 읽음 표시 반영을 위해 목록 갱신
    setShowNoti(false);        // 알림 드롭다운 창 닫기
    
    // 해당 알림에 저장된 링크가 있다면 그 페이지로 이동
    if (noti.link) {
      router.push(noti.link);
    }
  };

  const handleLogout = () => {
    if (confirm("로그아웃 하시겠습니까?")) {
      localStorage.removeItem("token");
      setIsLoggedIn(false);
      setIsAdmin(false);
      alert("로그아웃되었습니다.");
      router.push("/");
    }
  };

  // 🌟 [추가] 알림창 외의 다른 곳을 누르면 드롭다운이 닫히도록 하는 외부 클릭 감지 로직
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      // 만약 알림창이 열려 있는 상태에서, 클릭한 위치가 알림 버튼이나 드롭다운 내부가 아니라면 창을 닫습니다.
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
  

  // 읽지 않은 알림 개수 계산
  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <header className="bg-white shadow-sm border-b sticky top-0 z-50">
      <div className="max-w-5xl mx-auto px-4 py-4 flex flex-wrap justify-between items-center gap-y-4">
        
        {/* 좌측: 로고 및 메인 메뉴 */}
        <div className="flex items-center gap-4 sm:gap-6 w-full sm:w-auto justify-between sm:justify-start">
          <Link href="/" className="text-xl font-bold text-blue-600 flex-shrink-0">
            우리동네 ON
          </Link>
          
          <nav className="flex gap-4 overflow-x-auto pb-1 sm:pb-0">
            <Link href="/" className={`text-sm font-bold whitespace-nowrap ${pathname === '/' ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>홈</Link>
            <Link href="/posts" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/posts') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>동네 소식</Link>
            <Link href="/volunteers" className={`text-sm font-bold whitespace-nowrap ${pathname.startsWith('/volunteers') ? 'text-blue-600 border-b-2 border-blue-600 pb-1' : 'text-gray-500 hover:text-gray-900'}`}>지역 참여</Link>
            
            {/* 🌟 여기에 추가! (지역 참여 바로 옆) */}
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

        {/* 우측: 로그인/로그아웃 및 마이페이지 */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          {isLoggedIn ? (
            <>
              {/* 알림 종 모양 버튼 */}
              <div className="relative mr-2 notification-container">
                <button 
                  onClick={() => {
                    const nextOpen = !showNoti;
                    setShowNoti(nextOpen);
                    // 🌟 알림창을 여는 순간(!showNoti가 true가 될 때) 최신 알림 목록을 즉시 새로고침합니다!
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
                  <div className="absolute right-0 mt-2 w-72 bg-white border border-gray-200 rounded-xl shadow-lg z-50 p-2">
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