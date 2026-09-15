"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  
  // 🌟 관리자 여부를 확인하는 상태 추가
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (token) {
      setIsLoggedIn(true);
      // 🌟 토큰을 해독하여 1번 유저(관리자)인지 확인
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        if (Number(payload.sub) === 1) {
          setIsAdmin(true);
        } else {
          setIsAdmin(false);
        }
      } catch (e) {
        console.error("토큰 파싱 에러:", e);
        setIsAdmin(false);
      }
    } else {
      setIsLoggedIn(false);
      setIsAdmin(false);
    }
  }, [pathname]);

  const handleLogout = () => {
    if (confirm("로그아웃 하시겠습니까?")) {
      localStorage.removeItem("token");
      setIsLoggedIn(false);
      setIsAdmin(false);
      alert("로그아웃되었습니다.");
      router.push("/");
    }
  };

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
            
            {/* 🌟 관리자일 경우에만 노출되는 대시보드 탭 */}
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
              {/* 팀원분이 추가하신 포인트 상점 버튼 유지 */}
              <Link href="/shop" className={`text-sm px-3 py-1.5 rounded-md font-bold transition flex items-center gap-1 ${pathname.startsWith('/shop') ? 'text-blue-600 bg-blue-50' : 'text-blue-600 hover:text-blue-800'}`}>
                🎁 포인트 상점
              </Link>
              
              {/* 기존 마이페이지 및 로그아웃 버튼 유지 */}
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