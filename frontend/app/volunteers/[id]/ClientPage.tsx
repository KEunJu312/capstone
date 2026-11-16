"use client";
import ActionButton from "@/app/components/ActionButton";

import type {} from "../../lib/kakao-map";
import CommentThread from "../../components/CommentThread";
import { can } from "@/app/lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { readApiError } from "@/app/lib/api";
import { kstDateInput, activityDateUpdate } from "../../lib/activity";
import Modal from "../../components/Modal";
import VerificationNotice from "../../components/VerificationNotice";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import Script from "next/script"; //  Next.js 공식 Script 컴포넌트 추가
import { useToast } from "@/app/components/ToastContext";
import { ActivityCategorySelect, ActivityTypeIcon } from "../../components/ActivityCategory";
import ActivityPlacePicker from "../../components/ActivityPlacePicker";
import AuthorProfile from "../../components/AuthorProfile";
import MessageButton from "../../components/MessageButton";
import { activityCategory, emptyPlace, type ServiceCategory, type ActivityPlace } from "../../lib/activity";

interface Volunteer {
  id: number;
  title: string;
  content: string;
  location: string;
  service_category: ServiceCategory;
  location_address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  capacity: number;
  activity_type: string;
  reward_point: number;
  status: string;
  start_date: string;
  end_date: string;
  user_id: number;
  created_at: string;
  author_nickname?: string | null;
  author_profile_image_url?: string | null;
}

export default function VolunteerDetailPage({ params }: { params?: { id: string } } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const volunteerId = searchParams.get("id") || params?.id;
  const { showToast, confirmAction } = useToast();

  const [volunteer, setVolunteer] = useState<Volunteer | null>(null);
  const [appCount, setAppCount] = useState(0);
  const [isApplied, setIsApplied] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [requestError, setDetailError] = useState("");
  const detailError = !volunteerId || !/^\d+$/.test(volunteerId) ? "유효하지 않은 상세 주소입니다." : requestError;

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", content: "", location: "", capacity: 0, start_date: "", end_date: "" });
  const [editCategory, setEditCategory] = useState<ServiceCategory>("OTHER");
  const [editPlace, setEditPlace] = useState<ActivityPlace>(emptyPlace);

  const [isPromoteModalOpen, setIsPromoteModalOpen] = useState(false);
  const [promotePoint, setPromotePoint] = useState<number>(30);

  const [mapError, setMapError] = useState<string | null>(null);

  const fetchData = useCallback(async (userId: number) => {
    setDetailError("");
    try {
      const volRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, { signal: AbortSignal.timeout(8000) });
      if (!volRes.ok) throw new Error("활동을 찾을 수 없습니다.");
      const volData = await volRes.json();
      setVolunteer(volData);
      setEditCategory(volData.service_category || "OTHER");
      setEditPlace({ location_address: volData.location_address || "", latitude: volData.latitude ?? null, longitude: volData.longitude ?? null });

      setEditForm({
        title: volData.title, content: volData.content, location: volData.location, capacity: volData.capacity,
        start_date: kstDateInput(volData.start_date), end_date: kstDateInput(volData.end_date)
      });

      if (userId > 0) {
        try {
          const statusRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/status`, { headers: { Authorization: `Bearer ${localStorage.getItem("token")}` }, signal: AbortSignal.timeout(8000) });
          if (!statusRes.ok) throw new Error("신청 현황을 불러오지 못했습니다.");
          const statusData = await statusRes.json();
          setAppCount(statusData.app_count);
          setIsApplied(statusData.is_applied);
        } catch { showToast("신청 현황을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.", "info"); }
      }
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "활동을 불러오지 못했습니다.");
    }
  }, [volunteerId, showToast]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    if (!token) {
      showToast("활동 상세 내용을 보려면 로그인이 필요합니다.", "info");
      router.replace("/login");
      return;
    }

    if (!volunteerId || !/^\d+$/.test(volunteerId)) {
      return;
    }

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { signal: AbortSignal.timeout(8000) })
      .then(async res => {
        if (!res.ok) throw new Error("Session unavailable");
        const data = await res.json();
        setCurrentUserId(data.id);
        setIsAdmin(can(data, "activities.manage"));
        await fetchData(data.id);
      }).catch(() => { setIsAdmin(false); void fetchData(0); });
  }, [volunteerId, fetchData, router, showToast]);

  //  [수정됨] 지도를 그리는 핵심 함수 분리
  const initMap = useCallback(() => {
    if (!volunteer || isEditing) return;

    const { kakao } = window;
    if (!kakao || !kakao.maps) {
      return;
    }

    kakao.maps.load(() => {
      const container = document.getElementById('kakao-map');
      if (!container) return;

      const options = { center: new kakao.maps.LatLng(37.566826, 126.978656), level: 3 };
      const map = new kakao.maps.Map(container, options);
      if (volunteer.latitude != null && volunteer.longitude != null) {
        const coords = new kakao.maps.LatLng(volunteer.latitude, volunteer.longitude);
        new kakao.maps.Marker({ map, position: coords });
        map.setCenter(coords); setMapError(null);
        return;
      }
      const ps = new kakao.maps.services.Places();

      ps.keywordSearch(volunteer.location_address || volunteer.location, (data, status) => {
        if (status === kakao.maps.services.Status.OK) {
          const coords = new kakao.maps.LatLng(Number(data[0].y), Number(data[0].x));
          new kakao.maps.Marker({ map: map, position: coords });
          map.setCenter(coords);
          setMapError(null);
        } else {
          setMapError(`'${volunteer.location}' 장소를 지도에서 찾을 수 없습니다.`);
        }
      });
    });
  }, [volunteer, isEditing]);

  //  volunteer 데이터가 변경될 때마다 지도 렌더링 시도
  useEffect(() => {
    if (window.kakao?.maps) {
      initMap();
    }
  }, [volunteer, initMap]);

  const handleApply = async () => {
    try {
      const token = localStorage.getItem("token");
      if (!token) return showToast("로그인이 필요합니다.", 'error');
      if (!(await confirmAction("이 활동에 참여 신청하시겠습니까?"))) return;
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { showToast("신청이 완료되었습니다!", 'success'); fetchData(currentUserId); }
      else { showToast(await readApiError(res, "참여 신청을 완료하지 못했습니다."), 'error'); }
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  const handleDelete = async () => {
    try {
      if (!(await confirmAction("이 활동을 삭제하시겠습니까?", { title: "활동 삭제", confirmLabel: "삭제", danger: true }))) return;
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
      if (res.ok || res.status === 204) { showToast("삭제되었습니다.", 'success'); router.push("/volunteers"); }
      else showToast(await readApiError(res, "활동을 삭제하지 못했습니다."), "error");
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  const handleUpdate = async () => {
    try {
      if ((editPlace.latitude === null) !== (editPlace.longitude === null)) return showToast("위도와 경도를 함께 지정해 주세요.", "error");
      if (new Date(editForm.start_date) > new Date(editForm.end_date)) return showToast("종료일이 시작일보다 빠를 수 없습니다.", 'error');
      const token = localStorage.getItem("token");
      const payload = { ...editForm, ...editPlace, service_category: editCategory, start_date: activityDateUpdate(editForm.start_date, volunteer!.start_date), end_date: activityDateUpdate(editForm.end_date, volunteer!.end_date, true) };
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      if (res.ok) { showToast("수정되었습니다.", 'success'); setIsEditing(false); fetchData(currentUserId); }
      else { showToast(await readApiError(res, "활동을 수정하지 못했습니다."), 'error'); }
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  const executePromote = async () => {
    try {
      if (promotePoint < 0) return showToast("올바른 포인트를 입력해주세요.", 'error');
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/promote`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ reward_point: promotePoint }) });
      if (res.ok) { showToast("공식 활동으로 전환되었습니다!", 'success'); setIsPromoteModalOpen(false); fetchData(currentUserId); }
      else { showToast(await readApiError(res, "공식 활동으로 전환하지 못했습니다."), 'error'); }
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  if (detailError) return (
    <div className="home-blue"><section className="home-shell home-card" role="alert">
      <h1>활동을 불러오지 못했습니다.</h1><p>{detailError}</p>
      <button type="button" className="nav-auth mt-4" onClick={() => fetchData(currentUserId)}>다시 시도</button>
      <Link href="/volunteers" className="nav-auth ml-2">목록으로</Link>
    </section></div>
  );

  if (!volunteer) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#1D52C9] mb-4"></div>
      <p className="text-gray-500 font-bold">활동을 불러오는 중입니다...</p>
    </div>
  );

  const isAuthor = currentUserId === volunteer.user_id;
  const isFull = appCount >= volunteer.capacity;
  const isOfficial = volunteer.activity_type === "OFFICIAL";
  const now = new Date();
  const activityDate = (value: string) => new Date(/Z$|[+-]\d{2}:\d{2}$/.test(value) ? value : value + "Z");
  const start = activityDate(volunteer.start_date);
  const end = activityDate(volunteer.end_date);
  const closed = volunteer.status === "COMPLETED" || now > end || isFull;
  const theme = closed ? "activity-card-closed" : isOfficial ? "activity-card-official" : "activity-card-community";

  let statusText = "모집중";
  let statusClass = "activity-label activity-status";
  let canApply = true;

  if (volunteer.status === "COMPLETED" || now > end) { statusText = "활동 종료"; statusClass = "bg-gray-100 text-gray-500"; canApply = false; }
  else if (now < start) { statusText = "모집 예정"; canApply = false; }
  else if (isFull) { statusText = "정원 마감"; statusClass = "bg-red-100 text-red-600"; canApply = false; }

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-gray-800 pb-28 relative font-sans">

      {/*  Next.js 공식 카카오맵 스크립트 로드 */}
      {process.env.NEXT_PUBLIC_KAKAO_MAP_KEY && (
        <Script
          id="kakao-maps-sdk"
          src={`https://dapi.kakao.com/v2/maps/sdk.js?appkey=${process.env.NEXT_PUBLIC_KAKAO_MAP_KEY}&libraries=services&autoload=false`}
          strategy="afterInteractive"
          onReady={initMap}
          onError={() => setMapError("지도를 불러오지 못했습니다. 카카오 지도 도메인 설정과 네트워크를 확인해 주세요.")}
        />
      )}

      {isPromoteModalOpen && (
        <Modal title="공식 활동으로 전환" onClose={() => setIsPromoteModalOpen(false)}>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              이 주민 활동을 지역 사회에 기여하는 <strong className="text-[#1D52C9] font-extrabold">공식 활동</strong>으로 전환하시겠습니까?
            </p>

            <div className="space-y-4 bg-gray-50 p-5 rounded-2xl border border-gray-100">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2">보상 포인트 설정</label>
                <div className="relative">
                  <input type="number" value={promotePoint} onChange={e => setPromotePoint(Number(e.target.value))} className="w-full border border-gray-200 rounded-xl pl-4 pr-10 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] outline-none font-bold bg-white" />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold">P</span>
                </div>
              </div>
            </div>

            <div className="ui-dialog-inline-actions">
              <ActionButton onClick={() => setIsPromoteModalOpen(false)} className="ui-button ui-button-secondary" type="submit" variant="secondary" label="취소" />
              <ActionButton onClick={executePromote} className="ui-button ui-button-primary" type="submit" variant="primary" label="전환하기" />
            </div>
        </Modal>
      )}

      <div className="detail-navigation-layout">
        <nav className="detail-return-rail" aria-label="목록 이동">
          <Link href="/volunteers" className="detail-return-link" aria-label="목록으로 돌아가기" title="목록으로 돌아가기">
            <span aria-hidden="true">←</span><span className="detail-return-label">목록으로 돌아가기</span>
          </Link>
        </nav>
      <main className="max-w-[800px] mx-auto p-4 sm:p-6 mt-6 space-y-6">
        <VerificationNotice />


        <article className={`activity-detail-panel ${theme}`}>
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-6 border-b border-gray-100 pb-6">
            <div className="flex gap-2 flex-wrap">
              {isOfficial ? (
                <span className="activity-label">공식 활동</span>
              ) : (
                <span className="activity-label">주민 활동</span>
              )}
              <span className={`text-xs font-black px-3 py-1.5 rounded-lg ${statusClass}`}>
                {statusText}
              </span>
            </div>

            {(isAuthor || isAdmin) && (
              <div className="detail-owner-actions">
                {isAdmin && !isOfficial && (
                  <button onClick={() => setIsPromoteModalOpen(true)} className="text-xs bg-[#E8F3FF] text-blue-700 font-extrabold border border-blue-200 px-3.5 py-2 rounded-xl hover:bg-blue-100 transition shadow-sm"> 공식 전환</button>
                )}

                {isEditing ? (
                  <>
                    <button onClick={handleUpdate} className="activity-primary-action text-xs bg-[#1D52C9] text-white font-bold px-4 py-2 rounded-xl hover:bg-blue-700 transition">저장</button>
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

          <div className="activity-type-heading">
            <div className="min-w-0 flex-1">
              <p className="activity-category-name">{activityCategory(volunteer.service_category).label}</p>
          {isEditing ? (
            <input type="text" value={editForm.title} onChange={e => setEditForm({...editForm, title: e.target.value})} className="w-full text-2xl font-black border border-gray-200 rounded-xl px-4 py-3 mb-6 focus:ring-2 focus:ring-[#5299EB] outline-none" />
          ) : (
            <h1 className="text-2xl sm:text-3xl font-bold mt-2 leading-snug">{volunteer.title}</h1>
          )}
            </div>
            <ActivityTypeIcon value={volunteer.service_category} />
          </div>
          <div className="activity-detail-author author-line">
            <AuthorProfile label="주최자" nickname={volunteer.author_nickname} photo={volunteer.author_profile_image_url} />
            {!isAuthor && <MessageButton target={{type:"volunteer", id:volunteer.id, name:volunteer.author_nickname || "동네 이웃"}} />}
          </div>
          {isEditing && <div className="space-y-5 mb-6">
            <ActivityCategorySelect value={editCategory} onChange={setEditCategory} />
            <ActivityPlacePicker value={editPlace} onChange={setEditPlace} />
          </div>}

          <div className="activity-info p-5 rounded-2xl mb-8 space-y-3 text-sm font-medium text-gray-700">
            <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-gray-200/60 pb-3 gap-2">
              <span className="text-gray-400 font-bold"> 모집 기간</span>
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
              <span className="text-gray-400 font-bold"> 활동 장소</span>
              {isEditing ? (
                <input type="text" value={editForm.location} onChange={e => setEditForm({...editForm, location: e.target.value})} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white w-full sm:w-1/2 font-bold" />
              ) : (
                <span className="font-semibold text-gray-900 text-right">{volunteer.location}{volunteer.location_address && <small className="block mt-1 text-gray-500 font-normal">{volunteer.location_address}</small>}</span>
              )}
            </div>

            {/*  지도 영역 */}
            {!isEditing && volunteer.location && (
              <div className="mt-4 mb-4 border border-gray-200 rounded-2xl overflow-hidden shadow-sm">
                <div id="kakao-map" className="w-full h-64 bg-gray-100" />
                {(mapError || !process.env.NEXT_PUBLIC_KAKAO_MAP_KEY) && <p role="status" className="p-3 text-xs text-gray-600">{mapError || "지도 설정이 없어 등록된 장소와 주소로 안내합니다."}</p>}
                <a className="block p-3 text-xs font-semibold text-gray-800 bg-white" target="_blank" rel="noopener noreferrer"
                  href={volunteer.latitude != null && volunteer.longitude != null
                    ? `https://map.kakao.com/link/map/${encodeURIComponent(volunteer.location)},${volunteer.latitude},${volunteer.longitude}`
                    : `https://map.kakao.com/link/search/${encodeURIComponent(volunteer.location_address || volunteer.location)}`}>카카오맵에서 위치 확인 →</a>
              </div>
            )}

            <div className="flex flex-col sm:flex-row justify-between sm:items-center border-b border-gray-200/60 pb-3 pt-1 gap-2">
              <span className="text-gray-400 font-bold"> 모집 인원</span>
              {isEditing ? (
                <input type="number" value={editForm.capacity} onChange={e => setEditForm({...editForm, capacity: Number(e.target.value)})} className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white w-28 font-bold" />
              ) : (
                <span className="font-extrabold text-gray-900">{appCount}명 / {volunteer.capacity}명 {isFull && <span className="text-red-500 text-xs ml-1 font-bold">(정원 마감)</span>}</span>
              )}
            </div>
            <div className="flex justify-between pt-1 items-center">
              <span className="text-gray-400 font-bold"> 참여 혜택</span>
              <span className={isOfficial ? "activity-reward" : "activity-label"}>
                {isOfficial ? `${volunteer.reward_point} P 지급` : '포인트 없음 (자율 참여)'}
              </span>
            </div>
          </div>

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px] text-[15px]">
            {isEditing ? (
              <textarea rows={8} value={editForm.content} onChange={e => setEditForm({...editForm, content: e.target.value})} className="w-full border border-gray-200 rounded-2xl px-4 py-3 focus:ring-2 focus:ring-[#5299EB] outline-none resize-none" />
            ) : (
              volunteer.content
            )}
          </div>
        </article>
        <CommentThread kind="volunteers" id={Number(volunteerId)} />

        {!isAdmin && (
          <div className={`activity-action-bar ${theme} p-5 rounded-2xl shadow-lg flex flex-wrap gap-3 justify-between items-center fixed bottom-6 left-4 right-4 max-w-[800px] mx-auto z-40`}>
            <div>
              <p className="text-xs text-gray-400 font-bold">참여 현황</p>
              <p className="text-sm font-black text-gray-900">현재 <span className="text-[#1D52C9] font-black">{appCount}명</span> 참여 중</p>
            </div>
            <div>
              {currentUserId === 0 ? (
                <Link href="/login" className="bg-[#1D52C9] text-white px-7 py-3 rounded-2xl font-black text-sm shadow-md block hover:bg-blue-700 transition">로그인 후 참여하기</Link>
              ) : isAuthor ? (
                <button disabled className="bg-gray-100 text-gray-400 px-7 py-3 rounded-2xl font-bold text-sm cursor-not-allowed">내가 등록한 활동</button>
              ) : isApplied ? (
                now < end ? (
                  <button onClick={async () => {
                      if(!(await confirmAction("신청을 취소하시겠습니까?"))) return;
                      const token = localStorage.getItem("token");
                      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
                      if(res.ok) { showToast("신청이 취소되었습니다.", 'success'); fetchData(currentUserId); } else { showToast(await readApiError(res, "참여 신청을 취소하지 못했습니다."), 'error'); }
                    }} className="bg-red-50 hover:bg-red-100 text-red-600 px-7 py-3 rounded-2xl font-black text-sm border border-red-200 transition"
                  >참여 취소하기</button>
                ) : (
                  <button disabled className="bg-[#E8F3FF] text-blue-700 px-7 py-3 rounded-2xl font-black text-sm border border-blue-200"> 참여 완료</button>
                )
              ) : !canApply ? (
                <button disabled className="bg-gray-100 text-gray-400 px-7 py-3 rounded-2xl font-bold text-sm cursor-not-allowed">{statusText}</button>
              ) : (
                <button onClick={handleApply} className="activity-primary-action bg-[#1D52C9] hover:bg-blue-700 text-white px-9 py-3 rounded-2xl font-black text-sm shadow-md transition-all">참여 신청하기 </button>
              )}
            </div>
          </div>
        )}
      </main>
      </div>
    </div>
  );
}
