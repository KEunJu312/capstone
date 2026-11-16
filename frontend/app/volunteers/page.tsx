"use client";
import ActionButton from "@/app/components/ActionButton";

import { can } from "@/app/lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { readApiError } from "@/app/lib/api";
import Modal from "../components/Modal";
import VerificationNotice from "../components/VerificationNotice";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import RegionPicker from "../components/RegionPicker";
import ServiceTitle, { ServiceMascot } from "../components/ServiceTitle";
import { ActivityCategorySelect, ActivityTypeIcon } from "../components/ActivityCategory";
import ActivityPlacePicker from "../components/ActivityPlacePicker";
import { activityCategory, emptyPlace, type ServiceCategory, type ActivityPlace } from "../lib/activity";
import { type RegionFilter } from "../lib/region";
import { useToast } from "@/app/components/ToastContext"; 

interface Volunteer { id: number; title: string; content: string; location: string; service_category?: string; capacity: number; activity_type: string; reward_point: number; status: string; start_date: string; end_date: string; created_at: string; app_count: number; }
type Issue = { id: number; title: string; issue_status: string; post_type: string; is_notice: boolean };
interface Region { id: number; name: string; }

export default function VolunteerPage() {
  const { showToast } = useToast(); 
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [previousRegion, setPreviousRegion] = useState({ district: "기흥구" });
  const request = useRef<AbortController | null>(null);
  
  const [selectedRegion, setSelectedRegion] = useState<RegionFilter>("all");
  const [filterType, setFilterType] = useState<"ALL" | "COMMUNITY" | "OFFICIAL">("ALL");
  
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [location, setLocation] = useState("");
  const [serviceCategory, setServiceCategory] = useState<ServiceCategory>("OTHER");
  const [place, setPlace] = useState<ActivityPlace>(emptyPlace);
  const [capacity, setCapacity] = useState<number | "">("");
  const [rewardPoint, setRewardPoint] = useState<number | "">("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  
  const [issues, setIssues] = useState<Issue[]>([]);
  const [selectedIssueId, setSelectedIssueId] = useState<string>("");
  const [issueSearch, setIssueSearch] = useState("");
  const [issuePage, setIssuePage] = useState(1);
  const [issuePages, setIssuePages] = useState(1);
  const [issueError, setIssueError] = useState("");
  const [issueLoading, setIssueLoading] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState<{ id: number; title: string; issue_status: string } | null>(null);

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [, setCurrentUserId] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(false);

  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [promoteModal, setPromoteModal] = useState({ isOpen: false, volunteerId: 0, title: "" });
  const [promotePoint, setPromotePoint] = useState<number>(30);

  useEffect(() => {
    const controller = new AbortController();
    const fetchIssues = async () => {
      setIssueLoading(true); setIssueError("");
      try {
        const params = new URLSearchParams({ post_type: "ISSUE", page: String(issuePage), search: issueSearch });
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts?${params}`, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
        if (res.ok) {
          const data = await res.json();
          const posts = data.items || [];
          const issuePosts = posts.filter((post: Issue) => post.post_type === 'ISSUE' && !post.is_notice);
          setIssues(issuePosts);
          setIssuePages(data.total_pages || 1);
        } else throw new Error("생활 의견 목록을 불러오지 못했습니다.");
      } catch {
        if (!controller.signal.aborted) setIssueError("생활 의견 목록을 불러오지 못했습니다. 검색을 다시 시도해 주세요.");
      } finally { if (!controller.signal.aborted) setIssueLoading(false); }
    };
    const timer = setTimeout(fetchIssues, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [issueSearch, issuePage]);

  const fetchVolunteers = useCallback(async (regionId: RegionFilter, type: string, page: number = 1, search: string = "") => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setIsFetching(true); 
    setError(null);      

    try {
      const params = new URLSearchParams();
      params.set("city", "용인시");
      if (regionId !== "all") params.set("district", regionId.district);
      if (type !== "ALL") params.append("activity_type", type);
      params.append("page", String(page));
      if (search) params.append("search", search);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers?${params.toString()}`, { headers: localStorage.getItem("token") ? { Authorization: `Bearer ${localStorage.getItem("token")}` } : {}, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
      if (res.ok) {
        const data = await res.json();
        setVolunteers(data.items || []); 
        setTotalPages(data.total_pages || 1);
        setCurrentPage(page);
      } else {
        setError("활동 목록을 불러오지 못했습니다.");
      }
    } catch { 
      if (controller.signal.aborted) return;
      setError("서버 응답이 지연되거나 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      if (!controller.signal.aborted) setIsFetching(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initData = async () => {
      const token = localStorage.getItem("token");
      setIsLoggedIn(!!token);
      let availableRegions: Region[] = [];
      try {
        const regRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`, { signal: AbortSignal.timeout(5000) });
        if (regRes.ok) availableRegions = await regRes.json();
      } catch (err) { console.error(err); }

      let defaultRegion: RegionFilter = "all";
      if (token) {
        try {
          const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
            headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5000)
          });
          if (userRes.status === 401) {
            localStorage.removeItem("token");
            setIsLoggedIn(false);
            window.dispatchEvent(new Event("auth-changed"));
          } else if (userRes.ok) {
            const userData = await userRes.json();
            //  하드코딩 이메일 검사 제거
            setIsAdmin(can(userData, "activities.manage"));
            setCurrentUserId(userData.id);
            const district = availableRegions.find(region => region.id === userData.region_id)?.name.match(/기흥구|수지구|처인구/)?.[0];
            if (district) {
              defaultRegion = { district };
              setPreviousRegion({ district });
            }
          }
        } catch (e) { console.error(e); }
      }
      if (!active) return;
      setSelectedRegion(defaultRegion);
      fetchVolunteers(defaultRegion, "ALL", 1, "");
    };
    initData();
    return () => { active = false; request.current?.abort(); };
  }, [fetchVolunteers]);

  const handleRegionChange = (area: RegionFilter) => {
    if (area !== "all") setPreviousRegion(area);
    setSelectedRegion(area);
    setCurrentPage(1);
    fetchVolunteers(area, filterType, 1, searchQuery);
  };
  const regionLabel = selectedRegion === "all" ? "용인시 전체" : selectedRegion.district;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchVolunteers(selectedRegion, filterType, 1, searchQuery);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    fetchVolunteers(selectedRegion, filterType, page, searchQuery);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!startDate || !endDate) return showToast("모집 기간을 설정해주세요.", 'error'); 
    if (new Date(startDate) > new Date(endDate)) return showToast("종료일이 시작일보다 빠를 수 없습니다.", 'error'); 
    if ((place.latitude === null) !== (place.longitude === null)) return showToast("위도와 경도를 함께 지정해 주세요.", "error");
    
    const token = localStorage.getItem("token");
    if (!token) return;
    setLoading(true);
    try {
      const payload = {
        title, 
        content, 
        location, 
        service_category: serviceCategory,
        ...place,
        capacity: Number(capacity),
        activity_type: isAdmin ? "OFFICIAL" : "COMMUNITY", 
        reward_point: isAdmin ? Number(rewardPoint) : 0,
        start_date: new Date(`${startDate}T00:00:00+09:00`).toISOString(),
        end_date: new Date(`${endDate}T23:59:59+09:00`).toISOString(),
        issue_id: selectedIssueId ? Number(selectedIssueId) : null
      };
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload), signal: AbortSignal.timeout(8000) });
      if (res.ok) {
        setTitle(""); setContent(""); setLocation(""); setCapacity(""); setRewardPoint(""); setStartDate(""); setEndDate(""); setSelectedIssueId("");
        setPlace(emptyPlace); setServiceCategory("OTHER");
        setIsFormOpen(false); 
        fetchVolunteers(selectedRegion, filterType, 1, searchQuery);
        showToast(isAdmin ? "공식 활동이 등록되었습니다." : "주민 활동 모집이 시작되었습니다!", 'success'); 
      } else {
        showToast(await readApiError(res, "활동을 등록하지 못했습니다. 입력 내용을 확인해주세요."), "error");
      }
    } catch { showToast("서버에 연결하지 못했습니다. 입력 내용은 유지됩니다.", "error"); }
    finally { setLoading(false); }
  };

  const openPromoteModal = (id: number, title: string) => {
    setPromoteModal({ isOpen: true, volunteerId: id, title });
    setPromotePoint(30); 
  };

const executePromote = async () => {
    if (promotePoint < 0) return showToast("올바른 포인트를 입력해주세요.", 'error');
    
    const token = localStorage.getItem("token");
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${promoteModal.volunteerId}/promote`, {
        method: "PATCH", 
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, 
        body: JSON.stringify({ reward_point: promotePoint })
      });
      
      if (res.ok) { 
        showToast("공식 활동으로 전환되었습니다!", 'success'); 
        setPromoteModal({ isOpen: false, volunteerId: 0, title: "" });
        fetchVolunteers(selectedRegion, filterType, currentPage, searchQuery); 
      } else {
        //  백엔드에서 보낸 상세 에러 메시지(detail)를 추출하여 토스트로 출력
        showToast(await readApiError(res, "공식 활동으로 전환하지 못했습니다."), 'error');
      }
    } catch {
      showToast("서버와 통신하는 중 오류가 발생했습니다.", 'error');
    }
  };

  const activityDate = (value: string) => new Date(/Z$|[+-]\d{2}:\d{2}$/.test(value) ? value : value + "Z");
  const getStatusBadge = (vol: Volunteer) => {
    const now = new Date();
    if (vol.status === "COMPLETED" || now > activityDate(vol.end_date)) return { text: "활동 종료", closed: true };
    if (vol.app_count >= vol.capacity) return { text: "모집 마감", closed: true };
    return { text: now < activityDate(vol.start_date) ? "모집 예정" : "모집 중", closed: false };
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-20 font-sans relative">
      
      {promoteModal.isOpen && (
        <Modal title="공식 활동 전환" onClose={() => setPromoteModal({ isOpen: false, volunteerId: 0, title: "" })}>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              &apos;<strong className="text-[#1D52C9]">{promoteModal.title}</strong>&apos; 활동을 지역 사회에 기여하는 공식 활동으로 전환하시겠습니까?
            </p>
            
            <div className="space-y-4 bg-gray-50 p-5 rounded-2xl border border-gray-100">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2">지급할 보상 포인트</label>
                <div className="relative">
                  <input type="number" value={promotePoint} onChange={e => setPromotePoint(Number(e.target.value))} className="w-full border border-gray-200 rounded-xl pl-4 pr-10 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] outline-none font-bold bg-white" />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold">P</span>
                </div>
              </div>
            </div>

            <div className="ui-dialog-inline-actions">
              <ActionButton onClick={() => setPromoteModal({ isOpen: false, volunteerId: 0, title: "" })} className="ui-button ui-button-secondary" type="submit" variant="secondary" label="취소" />
              <ActionButton onClick={executePromote} className="ui-button ui-button-primary" type="submit" variant="primary" label="전환하기" />
            </div>
        </Modal>
      )}

      <main className="service-page-main service-list-page activities-page">
        <VerificationNotice />
        
        <header className="board-heading">
          <ServiceTitle icon="user_group">{regionLabel} 지역 참여</ServiceTitle>
          <aside className="board-region" aria-label="조회 지역 설정">
          <p className="board-region-label">조회 지역</p>
          <p className="board-region-current">{regionLabel}</p>
          <RegionPicker currentName={previousRegion.district} onSelect={handleRegionChange} />
          <button type="button" className="nav-auth" aria-pressed={selectedRegion === "all"}
            onClick={() => handleRegionChange(selectedRegion === "all" ? previousRegion : "all")}>
            {selectedRegion === "all" ? `${previousRegion.district}만 보기` : "용인시 전체 보기"}
          </button>
          <ServiceMascot className="board-region-art" icon="user_group" />
          </aside>
          {isLoggedIn && <ActionButton type="button" className="ui-button ui-button-primary board-write" aria-expanded={isFormOpen} onClick={() => setIsFormOpen(true)} variant="primary" label="활동 등록" />}
        </header>

        <p className="ui-description mb-4">참여부터 인증·포인트까지 확인하세요. <Link href="/support/notices/activity-certification" className="account-text-link">지역 참여 안내 →</Link></p>
        <form onSubmit={handleSearch} className="board-search">
          <div className="relative flex-1">

            <input type="text" aria-label="활동 검색" placeholder="지역 활동 검색" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="board-input" />
          </div>
          <ActionButton type="submit" className="ui-button ui-button-secondary" variant="secondary" label="검색" />
        </form>

        <div className="board-tabs" role="group" aria-label="활동 종류">
          {[{ id: "ALL", label: "전체보기" }, { id: "COMMUNITY", label: " 주민 활동" }, { id: "OFFICIAL", label: " 공식 활동" }].map(tab => (
            <button key={tab.id} onClick={() => { setFilterType(tab.id as typeof filterType); setCurrentPage(1); fetchVolunteers(selectedRegion, tab.id, 1, searchQuery); }} 
            aria-pressed={filterType === tab.id}>
              {tab.label}
            </button>
          ))}
        </div>

        {isLoggedIn && isFormOpen && (
            <form onSubmit={handleCreate} className="activity-registration p-6 sm:p-8 rounded-2xl border space-y-6">
              <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                <div>
                  <h3 className={`text-lg font-extrabold flex items-center gap-2 ${isAdmin ? 'text-blue-800' : 'text-blue-800'}`}>
                    {isAdmin ? " 공식 활동 등록" : " 주민 활동 모집하기"}
                  </h3>
                  <p className="text-sm text-gray-500 mt-1">이웃들과 함께할 의미 있는 활동을 제안해 주세요.</p>
                </div>
                <button type="button" aria-label="활동 등록 닫기" onClick={() => setIsFormOpen(false)} className="text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                  ×
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">활동 제목</label>
                <input type="text" required placeholder={isAdmin ? "공식 활동 제목을 입력해 주세요." : "같이 할 활동의 제목을 적어주세요."} value={title} onChange={e => setTitle(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white transition-colors font-semibold" />
              </div>

              <ActivityCategorySelect value={serviceCategory} onChange={setServiceCategory} />

              <div className="flex flex-col gap-2 p-4 bg-gray-50 border border-gray-200 rounded-2xl">
                  <label htmlFor="volunteer-issue" className="text-sm font-extrabold text-gray-700"> 관련 생활 의견 연결 (선택사항)</label>
                  <p className="text-[11px] text-gray-500 mb-1">우리 동네의 특정 문제를 해결하기 위한 활동이라면 의견을 연결해 보세요!</p>
                  <label>생활 의견 검색<input type="search" value={issueSearch} onChange={e => { setIssueSearch(e.target.value); setIssuePage(1); }} placeholder="오래된 의견도 제목·내용으로 찾아보세요" /></label>
                  {issueError && <p role="alert">{issueError}</p>}
                  {issueLoading && <p role="status">생활 의견을 찾고 있어요.</p>}
                  <select id="volunteer-issue"
                    value={selectedIssueId}
                    onChange={(e) => { setSelectedIssueId(e.target.value); setSelectedIssue(issues.find(issue => String(issue.id) === e.target.value) || null); }}
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-white font-medium text-gray-700"
                  >
                    <option value="">-- 연결할 생활 의견이 없다면 선택하지 마세요 --</option>
                    {selectedIssue && !issues.some(issue => issue.id === selectedIssue.id) && <option value={selectedIssue.id}>{selectedIssue.title} (선택됨)</option>}
                    {issues.map(issue => (
                      <option key={issue.id} value={issue.id}>
                        [{issue.issue_status === 'RESOLVED' ? '해결됨' : '진행중'}] {issue.title}
                      </option>
                    ))}
                  </select>
                  {issuePages > 1 && <div className="issue-actions"><ActionButton type="button" className="ui-button ui-button-secondary" isDisabled={issueLoading || issuePage === 1} onClick={() => setIssuePage(issuePage - 1)} variant="secondary" label="이전 의견" /><span>{issuePage} / {issuePages}</span><ActionButton type="button" className="ui-button ui-button-secondary" isDisabled={issueLoading || issuePage >= issuePages} onClick={() => setIssuePage(issuePage + 1)} variant="secondary" label="다음 의견" /></div>}
              </div>

              <div className={`grid gap-5 ${isAdmin ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">활동 장소</label>
                  <input type="text" required placeholder="예: 기흥 호수공원" value={location} onChange={e => setLocation(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white transition-colors" />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">모집 인원 (명)</label>
                  <input type="number" required min="1" placeholder="예: 5" value={capacity} onChange={e => setCapacity(Number(e.target.value))} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white transition-colors" />
                </div>
                {isAdmin && (
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-extrabold text-blue-700 ml-1">지급 포인트 (P)</label>
                    <input type="number" required min="0" placeholder="예: 50" value={rewardPoint} onChange={e => setRewardPoint(Number(e.target.value))} className="w-full border border-blue-300 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-[#E8F3FF] font-bold" />
                  </div>
                )}
              </div>

              <ActivityPlacePicker value={place} onChange={setPlace} />

              <div className="grid gap-5 grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">모집 시작일</label>
                  <input type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white transition-colors" />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">모집 종료일</label>
                  <input type="date" required value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white transition-colors" />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">상세 내용</label>
                <textarea required rows={4} placeholder="활동 일시, 준비물 등 상세 내용을 적어주세요." value={content} onChange={e => setContent(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#5299EB] bg-gray-50 focus:bg-white transition-colors resize-none leading-relaxed" />
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-gray-100">
                <span className="text-xs text-gray-500 hidden md:block">
                  {isAdmin ? "등록 시 지정한 날짜에 맞춰 공식 모집이 진행됩니다." : "※ 관리자 검토를 통해 공식 포인트 활동으로 승격될 수 있습니다."}
                </span>
                <div className="flex gap-3 w-full md:w-auto">
                  <button type="button" onClick={() => setIsFormOpen(false)} className="flex-1 md:flex-none px-6 py-3.5 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-all">취소</button>
                  <button type="submit" disabled={loading} className={`flex-1 md:flex-none text-white px-8 py-3.5 rounded-xl text-sm font-bold hover:shadow-lg transition-all ${isAdmin ? 'bg-[#5299EB] hover:bg-[#1D52C9]' : 'bg-[#1D52C9] hover:bg-blue-700'}`}>
                    {loading ? "등록 중..." : (isAdmin ? "공식 활동 등록" : "주민 활동 등록")}
                  </button>
                </div>
              </div>
            </form>
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5" aria-label="지역 활동 목록">
          {isFetching ? (
            <div className="col-span-full py-20 text-center bg-white rounded-2xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#1D52C9] mb-4"></div>
              <p className="text-gray-500 font-bold">활동을 불러오는 중입니다...</p>
            </div>
          ) : error ? (
            <div className="col-span-full py-20 text-center bg-red-50 rounded-2xl border border-red-100 flex flex-col items-center justify-center">

              <p className="text-red-700 font-bold mb-5">{error}</p>
              <button 
                onClick={() => fetchVolunteers(selectedRegion, filterType, currentPage, searchQuery)}
                className="bg-white border border-red-200 text-red-600 px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 shadow-sm transition-all"
              >
                다시 시도하기
              </button>
            </div>
          ) : volunteers.length === 0 ? (
            <div className="mascot-empty col-span-full">
              <Image src="/mascot/adult-participate.webp" alt="" width={120} height={120} sizes="120px" />
              <p className="mascot-empty-title">{searchQuery ? "검색한 활동이 없습니다." : "함께할 이웃을 기다리고 있어요."}</p>
              <p>{searchQuery ? "다른 검색어로 찾아보세요." : "작은 모임부터 주민 활동을 시작해 보세요."}</p>
            </div>
          ) : ( 
            volunteers.map(vol => {
              const badge = getStatusBadge(vol);
              return (
                <article key={vol.id} className={`activity-card ${badge.closed ? "activity-card-closed" : vol.activity_type === "OFFICIAL" ? "activity-card-official" : "activity-card-community"}`}>
                  <div>
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex gap-1.5 flex-wrap">
                        {vol.activity_type === "OFFICIAL" ? (
                          <span className="activity-label"> 공식 활동</span>
                        ) : (
                          <span className="activity-label"> 주민 활동</span>
                        )}
                        <span className="activity-label activity-status">{badge.text}</span>
                      </div>
                    </div>
                    <div className="activity-body">
                      <div className="min-w-0">
                        <p className="activity-category-name">{activityCategory(vol.service_category).label}</p>
                        <h3 className="activity-title">{vol.title}</h3>
                        <p className="activity-excerpt">{vol.content}</p>
                    <div className="space-y-1.5 text-xs text-gray-600 font-medium mt-3">
                      <p> {vol.location} <span className="mx-1 text-gray-300">|</span>  {vol.app_count || 0}/{vol.capacity}명</p>
                      <p className="text-xs text-gray-500"> {activityDate(vol.start_date).toLocaleDateString("ko-KR")} ~ {activityDate(vol.end_date).toLocaleDateString("ko-KR")}</p>
                    </div>
                      </div>
                      <ActivityTypeIcon value={vol.service_category} />
                    </div>
                  </div>
                  <div className="activity-footer">
                    {vol.activity_type === "OFFICIAL" ? (
                      <span className="activity-reward"> {vol.reward_point}P 지급</span>
                    ) : (
                      <div className="flex gap-2 items-center">
                        <span className="activity-reward">자율 참여</span>
                        {isAdmin && !badge.closed && (
                          <button 
                            onClick={() => openPromoteModal(vol.id, vol.title)} 
                            className="text-[11px] bg-[#E8F3FF] text-blue-700 font-extrabold border border-blue-200 px-2.5 py-1.5 rounded-lg hover:bg-blue-100 transition shadow-sm"
                          >
                            공식 전환
                          </button>
                        )}
                      </div>
                    )}
                    <Link href={`/volunteers/${vol.id}`} className="activity-detail">
                      상세 보기 →
                    </Link>
                  </div>
                </article>
              )
            })
          )}
        </section>

        {totalPages >= 1 && (
          <div className="flex justify-center items-center gap-2 mt-10 pt-4">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button key={pageNum} onClick={() => handlePageChange(pageNum)} className={`w-10 h-10 rounded-full text-sm font-bold transition-all shadow-sm ${currentPage === pageNum ? "bg-[#1D52C9] text-white hover:scale-110" : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 hover:text-[#1D52C9]"}`}>
                {pageNum}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
