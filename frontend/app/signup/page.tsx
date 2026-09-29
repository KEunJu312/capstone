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

  // 🌟 소셜 로그인 정보 저장용 상태
  const [socialData, setSocialData] = useState<{ provider: string; social_id: string } | null>(null);

  // 폼 상태
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [nickname, setNickname] = useState("");
  
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);

  // 지역 설정 상태
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegionId, setSelectedRegionId] = useState<number | "">("");
  const [selectedRegionName, setSelectedRegionName] = useState("");

  useEffect(() => {
    // 1. 지역 목록 로드
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`)
      .then((res) => res.json())
      .then((data) => setRegions(data))
      .catch((err) => console.error("지역 로딩 실패", err));

    // 🌟 2. URL에서 소셜 로그인 파라미터 감지 (예: ?provider=KAKAO&social_id=12345)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const provider = params.get("provider");
      const social_id = params.get("social_id");

      if (provider && social_id) {
        setSocialData({ provider, social_id });
        // 소셜 가입자는 이메일 입력(STEP 1)을 건너뛰고 바로 동네 설정(STEP 2)으로 직행
        setStep(2);
      }
    }
  }, []);

  const handleNextToStep2 = () => {
    if (!email || !password || !passwordConfirm || !nickname) return showToast("모든 정보를 입력해주세요.", "error");
    if (password !== passwordConfirm) return showToast("비밀번호가 일치하지 않습니다.", "error");
    if (!agreeTerms || !agreePrivacy) return showToast("필수 약관에 동의해야 합니다.", "error");
    setStep(2);
  };

  const handleSignupSubmit = async () => {
    if (!selectedRegionId) return showToast("우리 동네(지역)를 선택해주세요.", "error");

    setLoading(true);
    try {
      // 🌟 소셜 가입인지 이메일 가입인지에 따라 다르게 Payload 구성
      const payload = socialData 
        ? {
            login_provider: socialData.provider,
            social_id: socialData.social_id,
            region_id: Number(selectedRegionId)
          }
        : {
            email,
            password,
            region_id: Number(selectedRegionId)
          };

      // 🌟 호출할 엔드포인트도 분리 가능 (백엔드 설계에 맞춤)
      const endpoint = socialData ? "/auth/social/signup" : "/auth/signup";

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json();
        // 소셜 로그인의 경우 가입 성공 즉시 토큰을 내려받아 저장하도록 구현 추천
        if (data.access_token) {
          localStorage.setItem("token", data.access_token);
        }

        const region = regions.find((r) => r.id === Number(selectedRegionId));
        if (region) setSelectedRegionName(region.name);
        
        setStep(3); // 가입 완료 화면으로 이동
      } else {
        const errorData = await res.json();
        showToast(errorData.detail || "회원가입에 실패했습니다.", "error");
      }
    } catch (error) {
      showToast("서버와 연결할 수 없습니다.", "error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white md:bg-[#F4F6F8] flex flex-col font-sans">
      
      {/* 공통 인증 헤더 & 프로그레스 바 */}
      <header className="bg-white border-b border-gray-100 py-4 px-4 sticky top-0 z-10 md:hidden">
        <h1 className="text-lg font-black text-center text-green-600">우리동네 ON</h1>
      </header>

      <main className="flex-1 w-full max-w-md mx-auto flex flex-col p-6 sm:p-10 md:my-10 md:bg-white md:rounded-3xl md:shadow-lg relative">
        
        {/* 진행률 표시기 (Progress Bar) */}
        <div className="mb-8">
          <div className="flex justify-between items-center relative z-10 px-2">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step >= 1 ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-400'}`}>1</div>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step >= 2 ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-400'}`}>2</div>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm transition-colors ${step === 3 ? 'bg-green-600 text-white' : 'bg-gray-200 text-gray-400'}`}>3</div>
          </div>
          <div className="absolute top-10 left-10 right-10 h-1 bg-gray-100 -z-0 hidden sm:block">
            <div className="h-full bg-green-600 transition-all duration-300" style={{ width: step === 1 ? '0%' : step === 2 ? '50%' : '100%' }}></div>
          </div>
          <div className="flex justify-between mt-2 px-1">
            <span className={`text-xs font-bold ${step >= 1 ? 'text-green-700' : 'text-gray-400'}`}>계정</span>
            <span className={`text-xs font-bold ${step >= 2 ? 'text-green-700' : 'text-gray-400'}`}>우리동네</span>
            <span className={`text-xs font-bold ${step === 3 ? 'text-green-700' : 'text-gray-400'}`}>완료</span>
          </div>
        </div>

        {/* ================= STEP 1: 계정 정보 (일반 가입자만 노출) ================= */}
        {step === 1 && !socialData && (
          <div className="flex-1 flex flex-col animate-fadeIn">
            <div className="mb-6">
              <span className="text-green-600 font-extrabold text-sm mb-1 block">STEP 1. 계정 정보</span>
              <h2 className="text-2xl font-black text-gray-900 mb-2">우리동네 ON 시작하기</h2>
              <p className="text-gray-500 text-sm">서비스 이용을 위한 기본 정보를 입력해주세요.</p>
            </div>

            <div className="space-y-4 flex-1">
              <input type="email" placeholder="이메일 주소" value={email} onChange={e => setEmail(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
              <input type="text" placeholder="닉네임 (활동명)" value={nickname} onChange={e => setNickname(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
              <input type="password" placeholder="비밀번호" value={password} onChange={e => setPassword(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
              <input type="password" placeholder="비밀번호 확인" value={passwordConfirm} onChange={e => setPasswordConfirm(e.target.value)} className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
              
              <div className="pt-4 space-y-2">
                <label className="flex items-center gap-3 cursor-pointer p-2 rounded hover:bg-gray-50">
                  <input type="checkbox" checked={agreeTerms} onChange={e => setAgreeTerms(e.target.value === 'on')} className="w-5 h-5 text-green-600 rounded border-gray-300 focus:ring-green-500" />
                  <span className="text-sm text-gray-700 font-medium">[필수] 서비스 이용약관 동의</span>
                </label>
                <label className="flex items-center gap-3 cursor-pointer p-2 rounded hover:bg-gray-50">
                  <input type="checkbox" checked={agreePrivacy} onChange={e => setAgreePrivacy(e.target.value === 'on')} className="w-5 h-5 text-green-600 rounded border-gray-300 focus:ring-green-500" />
                  <span className="text-sm text-gray-700 font-medium">[필수] 개인정보 수집 및 이용 동의</span>
                </label>
              </div>
            </div>

            <button onClick={handleNextToStep2} className="w-full bg-gray-900 text-white py-4 rounded-xl text-sm font-bold hover:bg-gray-800 transition-colors mt-8 shadow-sm">
              다음 단계로
            </button>
          </div>
        )}

        {/* ================= STEP 2: 지역 설정 ================= */}
        {step === 2 && (
          <div className="flex-1 flex flex-col animate-fadeIn">
            <div className="mb-6">
              <span className="text-green-600 font-extrabold text-sm mb-1 block">STEP 2. 지역 설정</span>
              <h2 className="text-2xl font-black text-gray-900 mb-2">우리동네를 설정해주세요.</h2>
              <p className="text-gray-500 text-sm leading-relaxed">
                선택한 지역을 기준으로<br/>동네 소식과 생활 의견을 보여드려요.
              </p>
            </div>

            <div className="flex-1 bg-green-50/50 p-6 rounded-2xl border border-green-100 flex flex-col items-center justify-center gap-6 mb-8">
              <div className="w-16 h-16 bg-white rounded-full flex items-center justify-center text-3xl shadow-sm">📍</div>
              
              <div className="w-full space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-600 mb-1 ml-1">거주 시/군</label>
                  <select disabled className="w-full border border-gray-200 rounded-xl px-4 py-3.5 text-sm bg-gray-100 text-gray-500 font-bold appearance-none">
                    <option>용인시</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-green-700 mb-1 ml-1">관심 구/동 선택</label>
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
            </div>

            <div className="flex gap-3 mt-auto">
              {!socialData && (
                <button onClick={() => setStep(1)} className="w-1/3 bg-gray-100 text-gray-600 py-4 rounded-xl text-sm font-bold hover:bg-gray-200 transition-colors">
                  이전
                </button>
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
            <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center text-4xl mb-6">
              🎉
            </div>
            
            <h2 className="text-3xl font-black text-gray-900 mb-4">가입이 완료됐어요!</h2>
            <p className="text-gray-500 leading-relaxed mb-8">
              이제 우리동네 ON에서<br/>내 동네의 이야기를 만나보세요.
            </p>

            <div className="bg-gray-50 border border-gray-100 py-3 px-8 rounded-full mb-10 inline-flex items-center gap-2">
              <span className="text-lg">📍</span>
              <span className="font-bold text-gray-800">{selectedRegionName} 주민</span>
            </div>

            {/* 🌟 소셜 가입자(또는 토큰이 이미 있는 경우)는 로그인 화면을 거치지 않고 바로 홈으로 진입 */}
            <Link 
              href={socialData || typeof window !== 'undefined' && localStorage.getItem('token') ? "/" : "/login"} 
              className="w-full bg-green-600 text-white py-4 rounded-xl text-sm font-bold hover:bg-green-700 transition-colors shadow-sm"
            >
              {socialData || (typeof window !== 'undefined' && localStorage.getItem('token')) ? "우리동네 ON 시작하기" : "로그인하고 시작하기"}
            </Link>
          </div>
        )}

      </main>
    </div>
  );
}