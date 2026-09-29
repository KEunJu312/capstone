"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/app/components/ToastContext"; 

interface Volunteer {
  id: number;
  title: string;
  content: string;
  location: string;
  capacity: number;
  activity_type: string;
  reward_point: number;
  status: string;
  start_date: string;
  end_date: string;
  user_id: number;
  created_at: string;
}

export default function VolunteerDetailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const volunteerId = searchParams.get("id");
  const { showToast } = useToast(); 

  const [volunteer, setVolunteer] = useState<Volunteer | null>(null);
  const [appCount, setAppCount] = useState(0);
  const [isApplied, setIsApplied] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", content: "", location: "", capacity: 0, start_date: "", end_date: "" });

  // 🌟 전환 모달용 상태 관리
  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [promotePoint, setPromotePoint] = useState<number>(30);

  const fetchData = useCallback(async (userId: number) => {
    try {
      const volRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`);
      if (!volRes.ok) throw new Error("활동을 찾을 수 없습니다.");
      const volData = await volRes.json();
      setVolunteer(volData);
      
      setEditForm({ 
        title: volData.title, content: volData.content, location: volData.location, capacity: volData.capacity,
        start_date: volData.start_date.split('T')[0], end_date: volData.end_date.split('T')[0]
      });

      const statusRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/status?user_id=${userId}`);
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        setAppCount(statusData.app_count);
        setIsApplied(statusData.is_applied);
      }
    } catch (err: any) {
      showToast(err.message, 'error'); 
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
        
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data) setIsAdmin(data.is_admin === true);
        });
      } catch (e) { console.error(e); }
    }
    fetchData(userId);
  }, [volunteerId, fetchData]);

  const handleApply = async () => {
    const token = localStorage.getItem("token");
    if (!token) return showToast("로그인이 필요합니다.", 'error'); 
    if (!confirm("이 활동에 참여 신청하시겠습니까?")) return;

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok) {
      showToast("신청이 완료되었습니다!", 'success'); 
      fetchData(currentUserId);
    } else {
      const errorData = await res.json();
      showToast(errorData.detail || "신청에 실패했습니다.", 'error'); 
    }
  };

  const handleDelete = async () => {
    if (!confirm("정말 이 활동을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok || res.status === 204) {
      showToast("삭제되었습니다.", 'success'); 
      router.push("/volunteers");
    }
  };

  const handleUpdate = async () => {
    if (new Date(editForm.start_date) > new Date(editForm.end_date)) return showToast("종료일이 시작일보다 빠를 수 없습니다.", 'error'); 
    
    const token = localStorage.getItem("token");
    const payload = {
      ...editForm,
      start_date: new Date(`${editForm.start_date}T00:00:00`).toISOString(),
      end_date: new Date(`${editForm.end_date}T23:59:59`).toISOString()
    };

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      showToast("수정되었습니다.", 'success'); 
      setIsEditing(false);
      fetchData(currentUserId);
    } else {
      showToast("수정에 실패했습니다.", 'error'); 
    }
  };

  // 🌟 [수정됨] 모달에서 호출되는 실제 전환 실행 함수
  const executePromote = async () => {
    if (promotePoint < 0) return showToast("올바른 포인트를 입력해주세요.", 'error');
    
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/promote`, {
      method: "PATCH", 
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, 
      body: JSON.stringify({ reward_point: promotePoint })
    });
    
    if (res.ok) { 
      showToast("공식 활동으로 전환되었습니다!", 'success'); 
      setIsPromoteModalOpen(false);
      fetchData(currentUserId); 
    } else {
      showToast("전환 처리에 실패했습니다.", 'error');
    }
  };

  if (!volunteer) return <div className="p-8 text-center">로딩 중...</div>;

  const isAuthor = currentUserId === volunteer.user_id;
  const isFull = appCount >= volunteer.capacity;
  const isOfficial = volunteer.activity_type === "OFFICIAL";

  const now = new Date();
  const start = new Date(volunteer.start_date + 'Z');
  const end = new Date(volunteer.end_date + 'Z');
  
  let statusText = "모집중";
  let statusClass = "bg-green-100 text-green-800";
  let canApply = true;

  if (volunteer.status === "COMPLETED" || now > end) {
    statusText = "활동 종료";
    statusClass = "bg-gray-200 text-gray-500";
    canApply = false;
  } else if (now < start) {
    statusText = "모집 예정";
    statusClass = "bg-blue-100 text-blue-800";
    canApply = false;
  } else if (isFull) {
    statusText = "정원 마감";
    statusClass = "bg-red-100 text-red-800";
    canApply = false;
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 relative">
      
      {/* 🌟 공식 활동 전환 모달 (관리자 전용) */}
      {isPromoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 transform transition-all">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xl">⚙️</span>
              <h3 className="text-lg font-extrabold text-gray-900">공식 활동으로 전환</h3>
            </div>
            <p className="text-sm text-gray-500 mb-5 leading-relaxed">
              이 주민 활동을 지역 사회에 기여하는 <strong className="text-indigo-600">공식 활동</strong>으로 전환하시겠습니까?
            </p>
            
            <div className="space-y-4 bg-gray-50 p-4 rounded-xl border border-gray-100">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">보상 포인트</label>
                <div className="relative">
                  <input type="number" value={promotePoint} onChange={e => setPromotePoint(Number(e.target.value))} className="w-full border border-gray-300 rounded-lg pl-3 pr-8 py-2 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-bold" />
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold">P</span>
                </div>
              </div>
             
            </div>

            <div className="flex gap-2 mt-6">
              <button onClick={() => setIsPromoteModalOpen(false)} className="flex-1 bg-white border border-gray-200 text-gray-700 font-bold py-2.5 rounded-xl hover:bg-gray-50 transition">취소</button>
              <button onClick={executePromote} className="flex-1 bg-indigo-600 text-white font-bold py-2.5 rounded-xl hover:bg-indigo-700 shadow-sm transition">전환하기</button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-3xl mx-auto p-4 mt-6 space-y-4">
        <div>
          <Link href="/volunteers" className="inline-flex items-center text-sm font-semibold text-gray-500 hover:text-gray-800 bg-white px-3 py-1.5 rounded-lg border border-gray-200 shadow-sm transition">
            ← 목록으로 돌아가기
          </Link>
        </div>

        <article className={`bg-white p-8 rounded-xl shadow-sm border ${isOfficial ? 'border-yellow-200' : 'border-green-100'}`}>
          <div className="flex justify-between items-start mb-6">
            <div className="flex gap-2">
              {isOfficial ? (
                <span className="bg-yellow-400 text-yellow-900 text-sm font-extrabold px-3 py-1 rounded shadow-sm">공식 활동</span>
              ) : (
                <span className="bg-gray-100 text-gray-600 border border-gray-200 text-sm font-bold px-3 py-1 rounded">🏘 주민 활동</span>
              )}
              <span className={`text-sm font-bold px-3 py-1 rounded ${statusClass}`}>
                {statusText}
              </span>
            </div>
            
            {(isAuthor || isAdmin) && (
              <div className="flex gap-2">
                {/* 🌟 [수정됨] 텍스트 및 모달 호출로 변경 */}
                {isAdmin && !isOfficial && (
                  <button 
                    onClick={() => setIsPromoteModalOpen(true)} 
                    className="text-sm bg-indigo-50 text-indigo-700 font-bold border border-indigo-200 px-3 py-1.5 rounded-md hover:bg-indigo-100 mr-1 shadow-sm transition flex items-center gap-1"
                  >
                    ⚙️ 공식 활동으로 전환
                  </button>
                )}
                
                {isEditing ? (
                  <>
                    <button onClick={handleUpdate} className="text-sm bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1.5 rounded-md hover:bg-blue-100">저장</button>
                    <button onClick={() => setIsEditing(false)} className="text-sm bg-gray-50 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-md hover:bg-gray-100">취소</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setIsEditing(true)} className="text-sm bg-gray-50 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-md hover:bg-gray-100">수정</button>
                    <button onClick={handleDelete} className="text-sm bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-md hover:bg-red-100">삭제</button>
                  </>
                )}
              </div>
            )}
          </div>
          
          {isEditing ? (
            <input type="text" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full text-2xl font-bold border rounded-md px-3 py-2 mb-4" />
          ) : (
            <h1 className="text-2xl font-bold text-gray-900 mb-4">{volunteer.title}</h1>
          )}
          
          <div className="bg-gray-50 p-4 rounded-lg mb-6 space-y-2 text-sm text-gray-700 border border-gray-100">
            <div className="flex justify-between border-b pb-2 items-center">
              <span className="text-gray-500">📅 모집 기간</span> 
              {isEditing ? (
                <div className="flex gap-2">
                  <input type="date" value={editForm.start_date} onChange={e => setEditForm({...editForm, start_date: e.target.value})} className="border rounded px-2 py-1 text-xs" />
                  <span>~</span>
                  <input type="date" value={editForm.end_date} onChange={e => setEditForm({...editForm, end_date: e.target.value})} className="border rounded px-2 py-1 text-xs" />
                </div>
              ) : (
                <span className="font-semibold">{start.toLocaleDateString('ko-KR')} ~ {end.toLocaleDateString('ko-KR')}</span>
              )}
            </div>
            <p className="flex justify-between border-b pb-2 pt-2 items-center">
              <span className="text-gray-500">📍 활동 장소</span> 
              {isEditing ? (
                <input type="text" value={editForm.location} onChange={e => setEditForm({...editForm, location: e.target.value})} className="border rounded-md px-2 py-1 text-right w-1/2" />
              ) : (
                <span className="font-semibold">{volunteer.location}</span>
              )}
            </p>
            <p className="flex justify-between border-b pb-2 pt-2 items-center">
              <span className="text-gray-500">👥 모집 인원</span> 
              {isEditing ? (
                <input type="number" value={editForm.capacity} onChange={e => setEditForm({...editForm, capacity: Number(e.target.value)})} className="border rounded-md px-2 py-1 text-right w-24" />
              ) : (
                <span className="font-semibold">{appCount}명 / {volunteer.capacity}명 {isFull && <span className="text-red-500 text-xs ml-1">(정원 초과)</span>}</span>
              )}
            </p>
            <p className="flex justify-between pt-2 items-center">
              <span className="text-gray-500">🎁 참여 혜택</span> 
              <span className={`font-bold ${isOfficial ? 'text-yellow-600 bg-yellow-50 px-2 py-0.5 rounded' : 'text-gray-400'}`}>
                {isOfficial ? `${volunteer.reward_point} P 지급` : '포인트 없음 (자율 참여)'}
              </span>
            </p>
          </div>

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px]">
            {isEditing ? (
              <textarea rows={6} value={editForm.content} onChange={e => setEditForm({...editForm, content: e.target.value})} className="w-full border rounded-md px-3 py-2" />
            ) : (
              volunteer.content
            )}
          </div>
        </article>

        {!isAdmin && (
          <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex justify-between items-center sticky bottom-4">
            <div>
              <p className="text-sm font-semibold text-gray-800">현재 <span className="text-green-600">{appCount}명</span> 참여 중!</p>
            </div>
            <div className="flex gap-2">
              {currentUserId === 0 ? (
                <Link href="/login" className="bg-green-600 text-white px-6 py-3 rounded-lg font-bold text-sm">로그인 후 참여하기</Link>
              ) : isAuthor ? (
                <button disabled className="bg-gray-200 text-gray-500 px-6 py-3 rounded-lg font-bold text-sm">내가 등록한 활동</button>
              ) : isApplied ? (
                now < end ? (
                  <button 
                    onClick={async () => {
                      if(!confirm("신청을 취소하시겠습니까?")) return;
                      const token = localStorage.getItem("token");
                      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { 
                        method: "DELETE", 
                        headers: { Authorization: `Bearer ${token}` } 
                      });
                      if(res.ok) { 
                        showToast("신청이 취소되었습니다.", 'success'); 
                        fetchData(currentUserId); 
                      }
                      else { 
                        const err = await res.json(); 
                        showToast(err.detail, 'error'); 
                      }
                    }} 
                    className="bg-red-100 hover:bg-red-200 text-red-700 px-6 py-3 rounded-lg font-bold text-sm transition"
                  >
                    참여 취소하기
                  </button>
                ) : (
                  <button disabled className="bg-indigo-100 text-indigo-700 px-6 py-3 rounded-lg font-bold text-sm">✓ 참여 신청 완료</button>
                )
              ) : !canApply ? (
                <button disabled className="bg-gray-300 text-gray-600 px-6 py-3 rounded-lg font-bold text-sm">{statusText}</button>
              ) : (
                <button onClick={handleApply} className="bg-green-600 hover:bg-green-700 text-white px-8 py-3 rounded-lg font-bold shadow-md">참여 신청하기</button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}