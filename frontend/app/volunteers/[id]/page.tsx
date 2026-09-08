"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";

interface Volunteer {
  id: number;
  title: string;
  content: string;
  location: string;
  capacity: number;
  activity_type: string;
  reward_point: number;
  status: string;
  user_id: number;
  created_at: string;
}

export default function VolunteerDetailPage() {
  const router = useRouter();
  const params = useParams();
  const volunteerId = params.id;

  const [volunteer, setVolunteer] = useState<Volunteer | null>(null);
  const [appCount, setAppCount] = useState(0);
  const [isApplied, setIsApplied] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  const fetchData = useCallback(async (userId: number) => {
    try {
      // 1. 상세 내용 조회
      const volRes = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}`);
      if (!volRes.ok) throw new Error("활동을 찾을 수 없습니다.");
      setVolunteer(await volRes.json());

      // 2. 신청 현황(인원수, 신청여부) 조회
      const statusRes = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/status?user_id=${userId}`);
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        setAppCount(statusData.app_count);
        setIsApplied(statusData.is_applied);
      }
    } catch (err: any) {
      alert(err.message);
      router.push("/volunteers");
    }
  }, [volunteerId, router]);

  useEffect(() => {
    if (!volunteerId) return;
    
    let userId = 0;
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = Number(payload.sub);
        setCurrentUserId(userId);
        setIsAdmin(userId === 1);
      } catch (e) { console.error(e); }
    }
    
    fetchData(userId);
  }, [volunteerId, fetchData]);

  // 참여 신청
  const handleApply = async () => {
    const token = localStorage.getItem("token");
    if (!token) return alert("로그인이 필요합니다.");
    if (!confirm("이 활동에 참여 신청하시겠습니까?")) return;

    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/apply`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok) {
      alert("신청이 완료되었습니다!");
      fetchData(currentUserId); // 현황 새로고침
    } else {
      const errorData = await res.json();
      alert(errorData.detail || "신청에 실패했습니다.");
    }
  };

  // 활동 삭제
  const handleDelete = async () => {
    if (!confirm("정말 이 활동을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    
    const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok || res.status === 204) {
      alert("삭제되었습니다.");
      router.push("/volunteers");
    }
  };

  if (!volunteer) return <div className="p-8 text-center">로딩 중...</div>;

  const isAuthor = currentUserId === volunteer.user_id;
  const isFull = appCount >= volunteer.capacity;
  const isOfficial = volunteer.activity_type === "OFFICIAL";

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-4">
          <Link href="/volunteers" className="text-gray-500 hover:text-gray-800">← 목록으로</Link>
          <h1 className="text-lg font-bold text-green-600">지역 참여 상세</h1>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 mt-6 space-y-6">
        <article className={`bg-white p-8 rounded-xl shadow-sm border ${isOfficial ? 'border-yellow-200' : 'border-green-100'}`}>
          {/* 상단 뱃지 및 삭제 버튼 */}
          <div className="flex justify-between items-start mb-6">
            <div className="flex gap-2">
              {isOfficial ? (
                <span className="bg-yellow-400 text-yellow-900 text-sm font-extrabold px-3 py-1 rounded">공식 활동</span>
              ) : (
                <span className="bg-gray-100 text-gray-700 text-sm font-bold px-3 py-1 rounded">주민 제안 활동</span>
              )}
              <span className={`text-sm font-bold px-3 py-1 rounded ${volunteer.status === "RECRUITING" && !isFull ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-500"}`}>
                {volunteer.status === "RECRUITING" && !isFull ? "모집중" : "모집 마감"}
              </span>
            </div>
            
            {(isAuthor || isAdmin) && (
              <button onClick={handleDelete} className="text-sm bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-md hover:bg-red-100">
                삭제
              </button>
            )}
          </div>
          
          <h1 className="text-2xl font-bold text-gray-900 mb-4">{volunteer.title}</h1>
          
          <div className="bg-gray-50 p-4 rounded-lg mb-6 space-y-2 text-sm text-gray-700">
            <p className="flex justify-between border-b pb-2">
              <span className="text-gray-500">📍 활동 장소</span> 
              <span className="font-semibold">{volunteer.location}</span>
            </p>
            <p className="flex justify-between border-b pb-2 pt-2">
              <span className="text-gray-500">👥 모집 인원</span> 
              <span className="font-semibold">{appCount}명 / {volunteer.capacity}명 {isFull && <span className="text-red-500 text-xs ml-1">(정원 초과)</span>}</span>
            </p>
            <p className="flex justify-between pt-2">
              <span className="text-gray-500">🎁 참여 혜택</span> 
              <span className={`font-semibold ${isOfficial ? 'text-yellow-600' : 'text-gray-500'}`}>
                {isOfficial ? `${volunteer.reward_point} P 지급` : '포인트 없음 (자율 참여)'}
              </span>
            </p>
          </div>

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px]">
            {volunteer.content}
          </div>

          <div className="mt-8 text-xs text-gray-400 text-right">
            등록일: {new Date(volunteer.created_at).toLocaleString()}
          </div>
        </article>

        {/* 하단 플로팅 신청 버튼 영역 */}
        <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex justify-between items-center sticky bottom-4">
          <div>
            <p className="text-sm font-semibold text-gray-800">
              현재 <span className="text-green-600">{appCount}명</span> 참여 중!
            </p>
            <p className="text-xs text-gray-500">
              {volunteer.status === "COMPLETED" ? "종료된 활동입니다." : (volunteer.capacity - appCount > 0 ? `${volunteer.capacity - appCount}자리 남음` : '정원 마감')}
            </p>
          </div>
          
          <div className="flex gap-2">
            {/* 관리자: 공식활동이면서 모집중일 때만 '완료 및 포인트 지급' 버튼 노출 */}
            {isAdmin && isOfficial && volunteer.status === "RECRUITING" && (
              <button 
                onClick={async () => {
                  if (!confirm(`참여한 ${appCount}명에게 ${volunteer.reward_point}P를 지급하고 활동을 종료할까요?`)) return;
                  const res = await fetch(`http://127.0.0.1:8000/volunteers/${volunteerId}/complete`, {
                    method: "POST",
                    headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }
                  });
                  if (res.ok) {
                    alert("포인트 지급 및 활동 종료가 완료되었습니다!");
                    fetchData(currentUserId);
                  }
                }}
                className="bg-yellow-500 hover:bg-yellow-600 text-white px-6 py-3 rounded-lg font-bold shadow-md"
              >
                활동 종료 & 포인트 지급
              </button>
            )}

            {/* 일반 유저: 상태에 따른 버튼 */}
            {currentUserId === 0 ? (
              <Link href="/login" className="bg-green-600 text-white px-6 py-3 rounded-lg font-bold text-sm">로그인 후 참여하기</Link>
            ) : volunteer.status === "COMPLETED" ? (
              <button disabled className="bg-gray-800 text-gray-200 px-6 py-3 rounded-lg font-bold text-sm">활동 종료됨</button>
            ) : isAuthor ? (
              <button disabled className="bg-gray-200 text-gray-500 px-6 py-3 rounded-lg font-bold text-sm">내가 등록한 활동</button>
            ) : isApplied ? (
              <button disabled className="bg-indigo-100 text-indigo-700 px-6 py-3 rounded-lg font-bold text-sm">✓ 참여 신청 완료</button>
            ) : isFull ? (
              <button disabled className="bg-gray-300 text-gray-600 px-6 py-3 rounded-lg font-bold text-sm">정원 마감</button>
            ) : (
              <button onClick={handleApply} className="bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-lg font-bold shadow-md">
                참여 신청하기
              </button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}