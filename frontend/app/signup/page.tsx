"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/app/components/ToastContext";

interface Region {
  id: number;
  name: string;
}

export default function SignupPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [loading, setLoading] = useState(false);

  const [socialData, setSocialData] = useState<{ provider: string; social_id: string } | null>(null);

  // 폼 상태
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [nickname, setNickname] = useState(""); 
  
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);

  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<number | "">("");
  const [selectedRegionName, setSelectedRegionName] = useState("");

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`)
      .then((res) => res.json())
      .then((data) => setRegions(data))
      .catch((err) => console.error("지역 로딩 실패", err));

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const provider = params.get("provider");
      const social_id = params.get("social_id");
      const urlNickname = params.get("nickname");

      if (provider && social_id) {
        setSocialData({ provider, social_id });
        if (urlNickname) setNickname(urlNickname); 
        setStep(2); 
      }
    }
  }, []);

  const handleNextToStep2 = () => {
    if (!email || !password || !passwordConfirm) return showToast("모든 정보를 입력해주세요.", "error");
    if (password !== passwordConfirm) return showToast("비밀번호가 일치하지 않습니다.", "error");
    if (!agreeTerms || !agreePrivacy) return showToast("필수 약관 동의해야 합니다.", "error");
    setStep(2);
  };

  const handleSignupSubmit = async () => {
    if (socialData && (!agreeTerms || !agreePrivacy)) {
      return showToast("필수 약관에 동의해야 합니다.", "error");
    }
    
    if (!nickname.trim()) return showToast("활동하실 닉네임을 입력해주세요.", "error");
    if (!selectedRegionId) return showToast("우리 동네(지역)를 선택해주세요.", "error");

    setLoading(true);
    try {
      const payload = socialData 
        ? {
            login_provider: socialData.provider,
            social_id: socialData.social_id,
            region_id: Number(selectedRegionId),
            nickname: nickname
          }
        : {
            email,
            password,
            region_id: Number(selectedRegionId),
            nickname: nickname
          };

      const endpoint = socialData ? "/auth/social/signup" : "/auth/signup";

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${endpoint}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.access_token) localStorage.setItem("token", data.access_token);
        
        const region = regions.find((r) => r.id === Number(selectedRegionId));
        if (region) setSelectedRegionName(region.name);
        
        setStep(3);
      } else {
        const errorData = await res.json();
        showToast(errorData.message || (typeof errorData.detail === "string" ? errorData.detail : "입력값을 확인해 주세요."), "error");
      }
    } catch (error) {
      showToast("서버와 연결할 수 없습니다.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white md:bg-[#F4F6F8] flex flex-col font-sans">
      {/* 🌟 수정된 회원가입 모바일 상단 헤더 영역 */}
      <header className="bg-white border-b border-gray-100 py-4 px-4 sticky top-0 z-10 md:hidden flex justify-center">
        <h1 className="text-lg font-black text-green-600 flex items-center justify-center gap-2">
          <img src="/MoyeoYong.png" alt="모여용 로고" className="h-10 w-auto object-contain" />
          모여용
        </h1>
      </header>

      <main className="flex-1 w-full max-w-md mx-auto flex flex-col p-6 sm:p-10 md:my-10 md:bg-white md:rounded-3xl md:shadow-lg relative">
        
        {/* 진행률 표시기 */}
        <div className="mb-8">
          <div className="flex justify-between items-center relative z-10 px-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step >= 1 ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-400'}`}>1</div>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step >= 2 ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-400'}`}>2</div>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step === 3 ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-400'}`}>3</div>
          </div>
          <div className="absolute top-10 left-10 right-10 h-1 bg-gray-100 -z-0 hidden sm:block">
            <div className="h-full bg-green-600 transition-all duration-300" style={{ width: step === 1 ? '0%' : step === 2 ? '50%' : '100%' }}></div>
          </div>
        </div>

        {/* ================= STEP 1: 계정 정보 (일반) ================= */}
        {step === 1 && !socialData && (
          <div className="flex-1 flex flex-col animate-fadeIn">
            <div className="mb-6">
              <span className="text-green-600 font-extrabold text-sm mb-1 block">STEP 1. 계정 정보</span>
              {/* 🌟 텍스트 변경 */}
              <h2 className="text-2xl font-black text-gray-900 mb-2">모여용 시작하기</h2>
            </div>

            <div className="space-y-4 flex-1">
              <input type="email" placeholder="이메일 주소" value={email} onChange={e => setEmail(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white" />
              <input type="password" placeholder="비밀번호" value={password} onChange={e => setPassword(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white" />
              <input type="password" placeholder="비밀번호 확인" value={passwordConfirm} onChange={e => setPasswordConfirm(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white" />
              
              <div className="pt-4 space-y-2">
                <label className="flex items-center gap-3 cursor-pointer p-2 rounded hover:bg-gray-50">
                  <input type="checkbox" checked={agreeTerms} onChange={e => setAgreeTerms(e.target.checked)} className="w-5 h-5 text-green-600 rounded border-gray-300 focus:ring-green-500" />
                  <span className="text-sm text-gray-700 font-medium">[필수] 서비스 이용약관 동의</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer p-2 rounded hover:bg-gray-50">
                  <input type="checkbox" checked={agreePrivacy} onChange={e => setAgreePrivacy(e.target.checked)} className="w-5 h-5 text-green-600 rounded border-gray-300 focus:ring-green-500" />
                  <span className="text-sm text-gray-700 font-medium">[필수] 개인정보 수집 및 이용 동의</span>
                </label>
              </div>
            </div>

            <button onClick={handleNextToStep2} className="w-full bg-gray-900 text-white py-4 rounded-xl text-sm font-bold hover:bg-gray-800 transition-colors mt-8 shadow-sm">다음 단계로</button>
          </div>
        )}

        {/* ================= STEP 2: 프로필 & 동네 설정 ================= */}
        {step === 2 && (
          <div className="flex-1 flex flex-col animate-fadeIn">
            <div className="mb-6">
              <span className="text-green-600 font-extrabold text-sm mb-1 block">STEP 2. 프로필 및 동네 설정</span>
              <h2 className="text-2xl font-black text-gray-900 mb-2">거의 다 왔어요!</h2>
            </div>

            <div className="flex-1 space-y-6">
              <div>
                {/* 🌟 텍스트 변경 */}
                <label className="block text-xs font-bold text-gray-700 mb-2 ml-1">모여용에서 사용할 닉네임</label>
                <input 
                  type="text" 
                  placeholder="예: 기흥구보안관" 
                  value={nickname} 
                  onChange={e => setNickname(e.target.value)} 
                  className="w-full border-2 border-green-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:border-green-500 bg-white font-bold text-gray-800 shadow-sm"
                />
                {socialData && <p className="text-xs text-gray-400 mt-2 ml-1">※ {socialData.provider === 'KAKAO' ? '카카오' : '네이버'}에서 가져온 닉네임입니다. 원하시면 수정할 수 있습니다.</p>}
              </div>

              <div className="bg-green-50/50 p-6 rounded-2xl border border-green-100 flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-bold text-green-700 mb-2 ml-1">관심 구/동 선택</label>
                  <select 
                    value={selectedRegionId} 
                    onChange={e => setSelectedRegionId(Number(e.target.value))}
                    className="w-full border-2 border-green-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:border-green-500 bg-white font-bold text-gray-800 shadow-sm"
                  >
                    <option value="" disabled>-- 동네를 선택해주세요 --</option>
                    {regions.map(r => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              
              {socialData && (
                <div className="pt-2 space-y-2 mt-4 bg-gray-50 p-4 rounded-xl border border-gray-200">
                  <p className="text-xs font-bold text-gray-500 mb-2">원활한 서비스 이용을 위해 약관 동의가 필요합니다.</p>
                  <label className="flex items-center gap-3 cursor-pointer p-2 rounded hover:bg-gray-100">
                    <input type="checkbox" checked={agreeTerms} onChange={e => setAgreeTerms(e.target.checked)} className="w-5 h-5 text-green-600 rounded border-gray-300 focus:ring-green-500" />
                    <span className="text-sm text-gray-700 font-medium">[필수] 서비스 이용약관 동의</span>
                  </label>
                  <label className="flex items-center gap-3 cursor-pointer p-2 rounded hover:bg-gray-100">
                    <input type="checkbox" checked={agreePrivacy} onChange={e => setAgreePrivacy(e.target.checked)} className="w-5 h-5 text-green-600 rounded border-gray-300 focus:ring-green-500" />
                    <span className="text-sm text-gray-700 font-medium">[필수] 개인정보 수집 및 이용 동의</span>
                  </label>
                </div>
              )}
            </div>

            <div className="flex gap-3 mt-8">
              {!socialData && (
                <button onClick={() => setStep(1)} className="w-1/3 bg-gray-100 text-gray-600 py-4 rounded-xl text-sm font-bold hover:bg-gray-200 transition-colors">이전</button>
              )}
              <button onClick={handleSignupSubmit} disabled={loading} className={`${socialData ? 'w-full' : 'w-2/3'} bg-green-600 text-white py-4 rounded-xl text-sm font-bold hover:bg-green-700 transition-colors shadow-sm`}>
                {loading ? "처리 중..." : "가입 완료"}
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 3: 가입 완료 ================= */}
        {step === 3 && (
          <div className="flex-1 flex flex-col items-center justify-center text-center animate-fadeIn py-10">
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center text-4xl mb-6">🎉</div>
            <h2 className="text-3xl font-black text-gray-900 mb-4">{nickname} 님, 환영합니다!</h2>
            {/* 🌟 텍스트 변경 */}
            <p className="text-gray-500 leading-relaxed mb-8">이제 모여용에서<br/>내 동네의 이야기를 만나보세요.</p>
            <div className="bg-gray-50 border border-gray-100 py-3 px-8 rounded-full mb-10 inline-flex items-center gap-2">
              <span className="text-lg">📍</span>
              <span className="font-bold text-gray-800">{selectedRegionName} 주민</span>
            </div>
            {/* 🌟 텍스트 변경 */}
            <Link href={socialData || typeof window !== 'undefined' && localStorage.getItem('token') ? "/" : "/login"} className="w-full bg-green-600 text-white py-4 rounded-xl text-sm font-bold hover:bg-green-700 transition-colors shadow-sm">
              {socialData || (typeof window !== 'undefined' && localStorage.getItem('token')) ? "모여용 시작하기" : "로그인하고 시작하기"}
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}