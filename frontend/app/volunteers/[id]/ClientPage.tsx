"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Script from "next/script"; // 🌟 Next.js 공식 Script 컴포넌트 추가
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

  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [promotePoint, setPromotePoint] = useState<number>(30);
  
  const [mapError, setMapError] = useState<string | null>(null);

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

      if (userId > 0) {
        const statusRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/status?user_id=${userId}`);
        if (statusRes.ok) {
          const statusData = await statusRes.json();
          setAppCount(statusData.app_count);
          setIsApplied(statusData.is_applied);
        }
      }
    } catch (err: any) {
      showToast(err.message, 'error'); 
      router.push("/volunteers");
    }
  }, [volunteerId, router, showToast]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      showToast("활동 상세 내용을 보려면 로그인이 필요합니다.", "info");
      router.push("/login");
      return;
    }

    if (!volunteerId) return;

    let userId = 0;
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
    } catch (e) { 
      console.error(e); 
    }

    fetchData(userId);
  }, [volunteerId, fetchData, router, showToast]);

  // 🌟 [수정됨] 지도를 그리는 핵심 함수 분리
  const initMap = useCallback(() => {
    if (!volunteer || !volunteer.location) return;

    const { kakao } = window as any;
    if (!kakao || !kakao.maps) {
      setMapError("🚨 카카오 지도를 불러오지 못했습니다. 카카오 플랫폼 주소 등록을 확인해주세요.");
      return;
    }

    kakao.maps.load(() => {
      const container = document.getElementById('kakao-map');
      if (!container) return;

      const options = { center: new kakao.maps.LatLng(37.566826, 126.978656), level: 3 };
      const map = new kakao.maps.Map(container, options);
      const ps = new kakao.maps.services.Places();

      ps.keywordSearch(volunteer.location, (data: any, status: any) => {
        if (status === kakao.maps.services.Status.OK) {
          const coords = new kakao.maps.LatLng(data[0].y, data[0].x);
          new kakao.maps.Marker({ map: map, position: coords });
          map.setCenter(coords);
          setMapError(null); 
        } else {
          setMapError(`'${volunteer.location}' 장소를 지도에서 찾을 수 없습니다.`);
        }
      });
    });
  }, [volunteer]);

  // 🌟 volunteer 데이터가 변경될 때마다 지도 렌더링 시도
  useEffect(() => {
    if ((window as any).kakao && (window as any).kakao.maps) {
      initMap();
    }
  }, [volunteer, initMap]);

  const handleApply = async () => { /* 기존 코드 유지 */
    const token = localStorage.getItem("token");
    if (!token) return showToast("로그인이 필요합니다.", 'error'); 
    if (!confirm("이 활동에 참여 신청하시겠습니까?")) return;
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("신청이 완료되었습니다!", 'success'); fetchData(currentUserId); } 
    else { const errorData = await res.json(); showToast(errorData.detail || "신청에 실패했습니다.", 'error'); }
  };

  const handleDelete = async () => { /* 기존 코드 유지 */
    if (!confirm("정말 이 활동을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok || res.status === 204) { showToast("삭제되었습니다.", 'success'); router.push("/volunteers"); }
  };

  const handleUpdate = async () => { /* 기존 코드 유지 */
    if (new Date(editForm.start_date) > new Date(editForm.end_date)) return showToast("종료일이 시작일보다 빠를 수 없습니다.", 'error'); 
    const token = localStorage.getItem("token");
    const payload = { ...editForm, start_date: new Date(`${editForm.start_date}T00:00:00`).toISOString(), end_date: new Date(`${editForm.end_date}T23:59:59`).toISOString() };
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
    if (res.ok) { showToast("수정되었습니다.", 'success'); setIsEditing(false); fetchData(currentUserId); } 
    else { showToast("수정에 실패했습니다.", 'error'); }
  };

  const executePromote = async () => { /* 기존 코드 유지 */
    if (promotePoint < 0) return showToast("올바른 포인트를 입력해주세요.", 'error');
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/promote`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ reward_point: promotePoint }) });
    if (res.ok) { showToast("공식 활동으로 전환되었습니다!", 'success'); setIsPromoteModalOpen(false); fetchData(currentUserId); } 
    else { showToast("전환 처리에 실패했습니다.", 'error'); }
  };

  if (!volunteer) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-green-600 mb-4"></div>
      <p className="text-gray-500 font-bold">참여 활동을 불러오는 중입니다...</p>
    </div>
  );

  const isAuthor = currentUserId === volunteer.user_id;
  const isFull = appCount >= volunteer.capacity;
  const isOfficial = volunteer.activity_type === "OFFICIAL";
  const now = new Date();
  const start = new Date(volunteer.start_date + 'Z');
  const end = new Date(volunteer.end_date + 'Z');
  
  let statusText = "모집중";
  let statusClass = "bg-green-100 text-green-700";
  let canApply = true;

  if (volunteer.status === "COMPLETED" || now > end) { statusText = "활동 종료"; statusClass = "bg-gray-100 text-gray-500"; canApply = false; } 
  else if (now < start) { statusText = "모집 예정"; statusClass = "bg-blue-100 text-blue-700"; canApply = false; } 
  else if (isFull) { statusText = "정원 마감"; statusClass = "bg-red-100 text-red-600"; canApply = false; }

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-gray-800 pb-28 relative font-sans">
      
      {/* 🌟 Next.js 공식 카카오맵 스크립트 로드 */}
      {process.env.NEXT_PUBLIC_KAKAO_MAP_KEY && (
        <Script
          src={`//dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_MAP_KEY}&libraries=services&autoload=false`}
          strategy="afterInteractive"
          onLoad={() => initMap()}
          onError={() => setMapError("🚨 브라우저의 광고 차단 기능 때문에 지도를 불러올 수 없습니다.")}
        />
      )}

      {isPromoteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl max-w-sm w-full p-8 transform transition-all">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-2xl">⚙️</span>
              <h3 className="text-xl font-black text-gray-900">공식 활동으로 전환</h3>
            </div>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              이 주민 활동을 지역 사회에 기여하는 <strong className="text-indigo-600 font-extrabold">공식 활동</strong>으로 전환하시겠습니까?
            </p>
            
            <div className="space-y-4 bg-gray-50 p-5 rounded-2xl border border-gray-100">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2">보상 포인트 설정</label>
                <div className="relative">
                  <input type="number" value={promotePoint} onChange={e => setPromotePoint(Number(e.target.value))} className="w-full border border-gray-200 rounded-xl pl-4 pr-10 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-bold bg-white" />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold">P</span>
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button onClick={() => setIsPromoteModalOpen(false)} className="flex-1 bg-gray-100 text-gray-600 font-bold py-3.5 rounded-xl hover:bg-gray-200 transition">취소</button>
              <button onClick={executePromote} className="flex-1 bg-indigo-600 text-white font-bold py-3.5 rounded-xl hover:bg-indigo-700 shadow-md transition">전환하기</button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-[800px] mx-auto p-4 sm:p-6 mt-6 space-y-6">
        <div>
          <Link href="/volunteers" className="inline-flex items-center text-xs font-bold text-gray-500 hover:text-gray-900 bg-white px-4 py-2.5 rounded-xl border border-gray-200 shadow-sm transition">
            ← 목록으로 돌아가기
          </Link>
        </div>

        <article className={`bg-white p-8 sm:p-10 rounded-3xl shadow-sm border ${isOfficial ? 'border-yellow-200' : 'border-gray-100'}`}>
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-6 border-b border-gray-100 pb-6">
            <div className="flex gap-2 flex-wrap">
              {isOfficial ? (
                <span className="bg-yellow-400 text-yellow-900 text-xs font-black px-3 py-1.5 rounded-lg shadow-sm">👑 공식 활동</span>
              ) : (
                <span className="bg-gray-100 text-gray-700 text-xs font-black px-3 py-1.5 rounded-lg">🏘 주민 활동</span>
              )}
              <span className={`text-xs font-black px-3 py-1.5 rounded-lg ${statusClass}`}>
                {statusText}
              </span>
            </div>
            
            {(isAuthor || isAdmin) && (
              <div className="flex gap-2 flex-shrink-0">
                {isAdmin && !isOfficial && (
                  <button onClick={() => setIsPromoteModalOpen(true)} className="text-xs bg-indigo-50 text-indigo-700 font-extrabold border border-indigo-200 px-3.5 py-2 rounded-xl hover:bg-indigo-100 transition shadow-sm">⚙️ 공식 전환</button>
                )}
                
                {isEditing ? (
                  <>
                    <button onClick={handleUpdate} className="text-xs bg-blue-600 text-white font-bold px-4 py-2 rounded-xl hover:bg-blue-700 transition">저장</button>
                    <button onClick={() => setIsEditing(false)} className="text-xs bg-gray-100 text-gray-600 font-bold px-4 py-2 rounded-xl hover:bg-gray-200 transition">취소</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setIsEditing(true)} className="text-xs bg-gray-50 text-gray-600 font-bold border border-gray-200 px-4 py-2 rounded-xl hover:bg-gray-100 transition">수정</button>
                    <button onClick={handleDelete} className="text-xs bg-white text-red-600 font-bold border border-red-200 px-4 py-2 rounded-xl hover:bg-red-50 transition">삭제</button>
                  </>
                )}
              </div>
            )}
          </div>
          
          {isEditing ? (
            <input type="text" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full text-2xl font-black border border-gray-200 rounded-xl px-4 py-3 mb-6 focus:ring-2 focus:ring-green-500 outline-none" />
          ) : (
            <h1 className="text-2xl sm:text-3xl font-black text-gray-900 mb-6 leading-snug">{volunteer.title}</h1>
          )}
          
          <div className="bg-gray-50 p-6 rounded-2xl mb-8 space-y-3 text-sm font-medium text-gray-700 border border-gray-100">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-gray-200/60 pb-3 gap-2">
              <span className="text-gray-400 font-bold">📅 모집 기간</span> 
              {isEditing ? (
                <div className="flex gap-2 items-center">
                  <input type="date" value={editForm.start_date} onChange={e => setEditForm({...editForm, start_date: e.target.value})} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs bg-white font-bold" />
                  <span>~</span>
                  <input type="date" value={editForm.end_date} onChange={e => setEditForm({...editForm, end_date: e.target.value})} className="border border-gray-200 rounded-lg px-3 py-1.5 text-xs bg-white font-bold" />
                </div>
              ) : (
                <span className="font-extrabold text-gray-900">{start.toLocaleDateString('ko-KR')} ~ {end.toLocaleDateString('ko-KR')}</span>
              )}
            </div>
            
            <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-gray-200/60 pb-3 pt-1 gap-2">
              <span className="text-gray-400 font-bold">📍 활동 장소</span> 
              {isEditing ? (
                <input type="text" value={editForm.location} onChange={e => setEditForm({...editForm, location: e.target.value})} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white w-full sm:w-1/2 font-bold" />
              ) : (
                <span className="font-extrabold text-gray-900">{volunteer.location}</span>
              )}
            </div>

            {/* 🌟 지도 영역 */}
            {!isEditing && volunteer.location && (
              <div className="mt-4 mb-4 border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                <div id="kakao-map" className="w-full h-64 bg-gray-100 flex items-center justify-center text-gray-400 font-bold p-4 text-center">
                  {mapError ? (
                    <span className="text-red-500">{mapError}</span>
                  ) : (
                    "지도를 불러오는 중입니다..."
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-gray-200/60 pb-3 pt-1 gap-2">
              <span className="text-gray-400 font-bold">👥 모집 인원</span> 
              {isEditing ? (
                <input type="number" value={editForm.capacity} onChange={e => setEditForm({...editForm, capacity: Number(e.target.value)})} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white w-28 font-bold" />
              ) : (
                <span className="font-extrabold text-gray-900">{appCount}명 / {volunteer.capacity}명 {isFull && <span className="text-red-500 text-xs ml-1 font-bold">(정원 마감)</span>}</span>
              )}
            </div>
            <div className="flex justify-between pt-1 items-center">
              <span className="text-gray-400 font-bold">🎁 참여 혜택</span> 
              <span className={`font-black ${isOfficial ? 'text-yellow-700 bg-yellow-100/70 px-3 py-1 rounded-lg text-xs' : 'text-gray-400 text-xs'}`}>
                {isOfficial ? `${volunteer.reward_point} P 지급` : '포인트 없음 (자율 참여)'}
              </span>
            </div>
          </div>

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px] text-[15px]">
            {isEditing ? (
              <textarea rows={8} value={editForm.content} onChange={e => setEditForm({...editForm, content: e.target.value})} className="w-full border border-gray-200 rounded-2xl px-4 py-3 focus:ring-2 focus:ring-green-500 outline-none resize-none" />
            ) : (
              volunteer.content
            )}
          </div>
        </article>

        {!isAdmin && (
          <div className="bg-white p-5 rounded-3xl shadow-lg border border-gray-100 flex justify-between items-center fixed bottom-6 left-4 right-4 max-w-[800px] mx-auto z-40 backdrop-blur-md bg-white/95">
            <div>
              <p className="text-xs text-gray-400 font-bold">참여 현황</p>
              <p className="text-sm font-black text-gray-900">현재 <span className="text-green-600 font-black">{appCount}명</span> 참여 중</p>
            </div>
            <div>
              {currentUserId === 0 ? (
                <Link href="/login" className="bg-green-600 text-white px-7 py-3 rounded-2xl font-black text-sm shadow-md block hover:bg-green-700 transition">로그인 후 참여하기</Link>
              ) : isAuthor ? (
                <button disabled className="bg-gray-100 text-gray-400 px-7 py-3 rounded-2xl font-bold text-sm cursor-not-allowed">내가 등록한 활동</button>
              ) : isApplied ? (
                now < end ? (
                  <button onClick={async () => {
                      if(!confirm("신청을 취소하시겠습니까?")) return;
                      const token = localStorage.getItem("token");
                      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
                      if(res.ok) { showToast("신청이 취소되었습니다.", 'success'); fetchData(currentUserId); } else { const err = await res.json(); showToast(err.detail, 'error'); }
                    }} className="bg-red-50 hover:bg-red-100 text-red-600 px-7 py-3 rounded-2xl font-black text-sm border border-red-200 transition"
                  >참여 취소하기</button>
                ) : (
                  <button disabled className="bg-green-50 text-green-700 px-7 py-3 rounded-2xl font-black text-sm border border-green-200">✓ 참여 완료</button>
                )
              ) : !canApply ? (
                <button disabled className="bg-gray-100 text-gray-400 px-7 py-3 rounded-2xl font-bold text-sm cursor-not-allowed">{statusText}</button>
              ) : (
                <button onClick={handleApply} className="bg-green-600 hover:bg-green-700 text-white px-9 py-3 rounded-2xl font-black text-sm shadow-md transition-all">참여 신청하기 ➔</button>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}