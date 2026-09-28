"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/app/components/ToastContext"; // 🌟 추가

interface Region {
  id: number;
  name: string;
}

export default function SignupPage() {
  const router = useRouter();
  const { showToast } = useToast(); // 🌟 추가
  const [regions, setRegions] = useState<Region[]>([]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [regionId, setRegionId] = useState<number | "">("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`)
      .then((res) => res.json())
      .then((data) => {
        setRegions(data);
        if (data.length > 0) setRegionId(data[0].id);
      })
      .catch((err) => console.error("지역 로딩 실패:", err));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!regionId) {
      showToast("내 동네를 선택해주세요.", 'error'); // 🌟 수정
      return;
    }

    setLoading(true);

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, region_id: Number(regionId) }),
      });

      if (res.ok) {
        showToast("회원가입이 완료되었습니다! 로그인 페이지로 이동합니다.", 'success'); // 🌟 수정
        router.push("/login");
      } else {
        const errorData = await res.json();
        showToast(`가입 실패: ${errorData.detail || "오류가 발생했습니다."}`, 'error'); // 🌟 수정
      }
    } catch (err) {
      console.error("회원가입 요청 실패:", err);
      showToast("서버에 연결할 수 없습니다. 백엔드 서버가 실행 중인지 확인해주세요.", 'error'); // 🌟 수정
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <div className="max-w-md w-full bg-white rounded-xl shadow-md p-8">
        <h2 className="text-2xl font-bold text-center text-gray-800 mb-6">우리동네 ON 회원가입</h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700">이메일</label>
            <input type="email" required className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="example@email.com" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">비밀번호</label>
            <input type="password" required className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700">내 동네 선택</label>
            <select className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500" value={regionId} onChange={(e) => setRegionId(Number(e.target.value))}>
              {regions.map((reg) => (<option key={reg.id} value={reg.id}>{reg.name}</option>))}
            </select>
          </div>

          <button type="submit" disabled={loading} className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 rounded-md text-sm transition">
            {loading ? "가입 중..." : "가입하기"}
          </button>
          <div className="text-center mt-4">
            <span className="text-sm text-gray-500">이미 계정이 있으신가요? </span>
            <Link href="/login" className="text-sm font-semibold text-blue-600 hover:underline">로그인하기</Link>
          </div>
        </form>
      </div>
    </div>
  );
}