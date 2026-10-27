"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/app/components/ToastContext";

export default function LoginPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      if (res.ok) {
        const data = await res.json();
        localStorage.setItem("token", data.access_token);
        showToast("로그인되었습니다.", "success");
        window.location.href = "/";
      } else {
        // 🌟 500 에러 등으로 JSON 파싱이 실패해도 앱이 뻗지 않도록 방어
        const errorData = await res.json().catch(() => null);
        if (res.status >= 500) {
          showToast("서버 내부 오류가 발생했습니다. (DB/백엔드 상태를 확인해주세요)", "error");
        } else {
          showToast(errorData?.message || (typeof errorData?.detail === "string" ? errorData.detail : "이메일 또는 비밀번호를 확인해주세요."), "error");
        }
      }
    } catch (error) {
      showToast("백엔드 서버(8000번 포트)가 꺼져 있거나 연결할 수 없습니다.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleOAuthLogin = (provider: string) => {
    const endpoint = provider === '카카오' ? '/auth/kakao/login' : '/auth/naver/login';
    window.location.href = `${process.env.NEXT_PUBLIC_API_URL}${endpoint}`;
  };
  
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const code = params.get("code");
    if (!code) return;
    // Remove the single-use code before loading other pages or assets.
    window.history.replaceState({}, "", window.location.pathname);
    setLoading(true);
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/social/exchange`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    }).then(async (res) => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "소셜 로그인을 다시 진행해 주세요.");
      localStorage.setItem("token", data.access_token);
      showToast("소셜 계정으로 로그인되었습니다.", "success");
      window.location.href = "/";
    }).catch((error) => showToast(error.message || "소셜 로그인에 실패했습니다.", "error"))
      .finally(() => setLoading(false));
  }, [showToast]);

  return (
    <div className="min-h-screen bg-white md:bg-[#F4F6F8] flex items-center justify-center font-sans">
      <main className="w-full max-w-5xl mx-auto flex overflow-hidden md:rounded-3xl md:shadow-xl md:h-[650px] bg-white">
        
        {/* 🟦 PC 화면 전용: 좌측 서비스 소개 영역 */}
        <div className="hidden md:flex md:w-1/2 bg-gradient-to-br from-green-500 to-blue-600 text-white p-12 flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-6">
              <img src="/MoyeoYong.png" alt="모여용 로고" className="h-24 w-auto object-contain" />
              <h1 className="text-3xl font-black">모여용</h1>
            </div>
            <h2 className="text-2xl font-bold mb-6 leading-snug">
              우리 동네를 더 가깝게,<br />
              이웃과 함께하는 그린 커뮤니티
            </h2>
            <p className="text-green-50 opacity-90 leading-relaxed mb-8">
              지역 소식과 생활 의견, 우리 동네 활동을 한 곳에서 만나보세요.
            </p>
            <ul className="space-y-4 font-medium opacity-95">
              <li className="flex items-center gap-3"><span className="bg-white/20 p-2 rounded-lg">📰</span> 실시간 동네 소식</li>
              <li className="flex items-center gap-3"><span className="bg-white/20 p-2 rounded-lg">💡</span> 주민 참여 생활 의견</li>
              <li className="flex items-center gap-3"><span className="bg-white/20 p-2 rounded-lg">🤝</span> 의미 있는 지역 활동</li>
              <li className="flex items-center gap-3"><span className="bg-white/20 p-2 rounded-lg">🎯</span> 데일리 미션과 보상</li>
            </ul>
          </div>
          <div className="text-sm opacity-70">
            © 2026 모여용. All rights reserved.
          </div>
        </div>

        {/* ⬜ 우측/모바일: 인증 화면 영역 */}
        <div className="w-full md:w-1/2 p-6 sm:p-10 lg:p-12 flex flex-col overflow-y-auto">
          
          <div className="md:hidden text-center mb-8 mt-4">
            <div className="flex justify-center items-center gap-2 mb-2">
              <img src="/MoyeoYong.png" alt="모여용 로고" className="h-16 w-auto object-contain" />
              <h1 className="text-2xl font-black text-green-600">모여용</h1>
            </div>
            <p className="text-gray-500 text-sm font-medium">우리 동네를 더 가깝게</p>
          </div>

          <div className="flex-1 flex flex-col justify-center max-w-sm mx-auto w-full">
            <h2 className="text-2xl font-bold text-gray-900 mb-6 text-center md:text-left hidden md:block">
              로그인
            </h2>

            {/* 소셜 로그인 버튼 */}
            <div className="space-y-3 mb-6">
              <button 
                type="button" 
                onClick={() => handleOAuthLogin('네이버')}
                className="w-full flex items-center justify-center gap-2 bg-[#03C75A] hover:bg-[#02b351] text-white py-3.5 rounded-xl font-bold transition-colors"
              >
                <span className="font-extrabold text-lg">N</span> 네이버로 로그인
              </button>
              <button 
                type="button" 
                onClick={() => handleOAuthLogin('카카오')}
                className="w-full flex items-center justify-center gap-2 bg-[#FEE500] hover:bg-[#F4DC00] text-[#000000] py-3.5 rounded-xl font-bold transition-colors"
              >
                <span className="font-extrabold text-lg opacity-80">K</span> 카카오로 로그인
              </button>
            </div>

            {/* 구분선 */}
            <div className="flex items-center gap-3 mb-6">
              <div className="flex-1 h-px bg-gray-200"></div>
              <span className="text-xs text-gray-400 font-medium">또는 이메일로 로그인</span>
              <div className="flex-1 h-px bg-gray-200"></div>
            </div>

            {/* 이메일 폼 */}
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <input
                  type="email"
                  required
                  placeholder="이메일 주소"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors"
                />
              </div>
              <div>
                <input
                  type="password"
                  required
                  placeholder="비밀번호"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors"
                />
              </div>
              
              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gray-900 text-white py-3.5 rounded-xl text-sm font-bold hover:bg-gray-800 transition-colors mt-2 shadow-sm disabled:opacity-50"
              >
                {loading ? "로그인 중..." : "로그인"}
              </button>
            </form>

            {/* 하단 링크 */}
            <div className="mt-6 text-center space-y-4">
              <div className="text-xs text-gray-500 font-medium flex justify-center gap-3">
                <button type="button" className="hover:text-gray-800">이메일 찾기</button>
                <span className="text-gray-300">|</span>
                <button type="button" className="hover:text-gray-800">비밀번호 찾기</button>
              </div>
              
              <div className="pt-4 border-t border-gray-100 space-y-3">
                <p className="text-sm text-gray-600 font-medium">
                  아직 회원이 아니신가요?{" "}
                  <Link href="/signup" className="text-green-600 font-bold hover:underline">
                    회원가입
                  </Link>
                </p>
                <div>
                  <Link href="/" className="inline-block text-xs font-bold text-gray-400 hover:text-gray-700 transition">
                    로그인 없이 동네 구경하기 →
                  </Link>
                </div>
              </div>
            </div>

          </div>
        </div>
      </main>
    </div>
  );
}