"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface MyInfo {
  id: number;
  email: string;
  total_point: number;
}

interface PointHistory {
  id: number;
  amount: number;
  description: string;
  created_at: string;
}

export default function MyPage() {
  const router = useRouter();
  const [myInfo, setMyInfo] = useState<MyInfo | null>(null);
  const [myPoints, setMyPoints] = useState<PointHistory[]>([]);
  const [activeTab, setActiveTab] = useState<"POINTS" | "APPLICATIONS">("POINTS");

  useEffect(() => {
    const fetchMyData = async () => {
      const token = localStorage.getItem("token");
      if (!token) {
        alert("로그인이 필요합니다.");
        router.push("/login");
        return;
      }

      const headers = { Authorization: `Bearer ${token}` };

      try {
        const [infoRes, pointsRes] = await Promise.all([
          fetch("http://127.0.0.1:8000/users/me", { headers }),
          fetch("http://127.0.0.1:8000/users/me/points", { headers })
        ]);

        if (infoRes.ok) setMyInfo(await infoRes.json());
        if (pointsRes.ok) setMyPoints(await pointsRes.json());
      } catch (err) {
        console.error(err);
      }
    };

    fetchMyData();
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem("token");
    router.push("/");
  };

  if (!myInfo) return <div className="p-8 text-center">로딩 중...</div>;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-blue-600">우리동네 ON</h1>
          <button onClick={handleLogout} className="text-sm bg-gray-200 hover:bg-gray-300 px-3 py-1.5 rounded-md">로그아웃</button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 mt-6 space-y-6">
        {/* 프로필 및 포인트 카드 */}
        <section className="bg-gradient-to-r from-blue-600 to-green-500 p-8 rounded-xl shadow-md text-white flex justify-between items-center">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold">{myInfo.email.split('@')[0]} 님</h2>
              {myInfo.id === 1 && <span className="bg-red-500 text-white text-xs font-bold px-2 py-1 rounded">관리자</span>}
            </div>
            <p className="text-sm opacity-80 mt-1">{myInfo.email}</p>
          </div>
          <div className="text-right">
            <p className="text-sm font-medium opacity-90">사용 가능한 포인트</p>
            <p className="text-4xl font-extrabold mt-1">{(myInfo?.total_point ?? 0).toLocaleString()} <span className="text-xl">P</span></p>
          </div>
        </section>

        {/* 탭 네비게이션 */}
        <div className="flex gap-2 border-b border-gray-200">
          <button
            onClick={() => setActiveTab("POINTS")}
            className={`px-4 py-2 font-semibold ${activeTab === "POINTS" ? "border-b-2 border-blue-600 text-blue-600" : "text-gray-500"}`}
          >
            포인트 적립 내역
          </button>
        </div>

        {/* 탭 내용 영역 */}
        <section className="space-y-4">
          {activeTab === "POINTS" && (
            myPoints.length === 0 ? (
              <p className="text-gray-500 text-sm py-12 text-center bg-white rounded-lg border">아직 적립된 포인트가 없습니다.</p>
            ) : (
              <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
                {myPoints.map((point, idx) => (
                  <div key={point.id} className={`p-5 flex justify-between items-center ${idx !== myPoints.length - 1 ? 'border-b border-gray-100' : ''}`}>
                    <div>
                      <p className="font-bold text-gray-800">{point.description}</p>
                      <p className="text-xs text-gray-400 mt-1">{new Date(point.created_at + 'Z').toLocaleString()}</p>
                    </div>
                    <span className="font-extrabold text-blue-600 text-lg">+{point.amount} P</span>
                  </div>
                ))}
              </div>
            )
          )}
        </section>
      </main>
    </div>
  );
}