"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from "@/app/components/ToastContext"; 

interface Volunteer { id: number; title: string; location: string; capacity: number; activity_type: string; reward_point: number; status: string; start_date: string; end_date: string; created_at: string; app_count: number; }
interface Region { id: number; name: string; }

export default function VolunteerPage() {
  const router = useRouter();
  const { showToast } = useToast(); 
  const [volunteers, setVolunteers] = useState<Volunteer[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  
  const [selectedRegion, setSelectedRegion] = useState<number | "all">("all");
  const [filterType, setFilterType] = useState<"ALL" | "COMMUNITY" | "OFFICIAL">("ALL");
  
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [location, setLocation] = useState("");
  const [capacity, setCapacity] = useState<number | "">("");
  const [rewardPoint, setRewardPoint] = useState<number | "">("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  
  const [issues, setIssues] = useState<any[]>([]);
  const [selectedIssueId, setSelectedIssueId] = useState<string>("");

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(false);

  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [promoteModal, setPromoteModal] = useState({ isOpen: false, volunteerId: 0, title: "" });
  const [promotePoint, setPromotePoint] = useState<number>(30);

  useEffect(() => {
    const fetchIssues = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts`); 
        if (res.ok) {
          const data = await res.json();
          const posts = data.items || [];
          const issuePosts = posts.filter((post: any) => post.post_type === 'ISSUE');
          setIssues(issuePosts);
        }
      } catch (e) {
        console.error("이슈 목록 불러오기 실패", e);
      }
    };
    fetchIssues();
  }, []);

  const fetchVolunteers = useCallback(async (regionId: number | "all", type: string, page: number = 1, search: string = "") => {
    setIsFetching(true); 
    setError(null);      

    try {
      const params = new URLSearchParams();
      if (regionId !== "all") params.append("region_id", String(regionId));
      if (type !== "ALL") params.append("activity_type", type);
      params.append("page", String(page));
      if (search) params.append("search", search);

      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setVolunteers(data.items || []); 
        setTotalPages(data.total_pages || 1);
      } else {
        setError("참여활동 목록을 불러오지 못했습니다."); 
      }
    } catch (err) { 
      console.error(err);
      setError("서버와 연결할 수 없습니다."); 
    } finally {
      setIsFetching(false); 
    }
  }, []);

  useEffect(() => {
    const initData = async () => {
      const token = localStorage.getItem("token");
      setIsLoggedIn(!!token);
      try {
        const regRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`);
        if (regRes.ok) setRegions(await regRes.json());
      } catch (err) { console.error(err); }

      let defaultRegion: number | "all" = "all";
      if (token) {
        try {
          const payload = JSON.parse(atob(token.split('.')[1]));
          setCurrentUserId(Number(payload.sub));
          if (payload.region_id) defaultRegion = payload.region_id;
          setSelectedRegion(defaultRegion);

          const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (userRes.ok) {
            const userData = await userRes.json();
            setIsAdmin(userData.is_admin === true || userData.email === 'admin@test.com'); 
          }
        } catch (e) { console.error(e); }
      }
      fetchVolunteers(defaultRegion, filterType, 1, "");
    };
    initData();
  }, [fetchVolunteers, filterType]);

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
    
    const token = localStorage.getItem("token");
    if (!token) return;
    setLoading(true);
    try {
      const payload = {
        title, 
        content, 
        location, 
        capacity: Number(capacity),
        activity_type: isAdmin ? "OFFICIAL" : "COMMUNITY", 
        reward_point: isAdmin ? Number(rewardPoint) : 0,
        start_date: new Date(`${startDate}T00:00:00`).toISOString(), 
        end_date: new Date(`${endDate}T23:59:59`).toISOString(),
        issue_id: selectedIssueId ? Number(selectedIssueId) : null
      };
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
      if (res.ok) {
        setTitle(""); setContent(""); setLocation(""); setCapacity(""); setRewardPoint(""); setStartDate(""); setEndDate(""); setSelectedIssueId("");
        setIsFormOpen(false); 
        fetchVolunteers(selectedRegion, filterType, 1, searchQuery);
        showToast(isAdmin ? "공식 활동이 등록되었습니다." : "주민 활동 모집이 시작되었습니다!", 'success'); 
      }
    } finally { setLoading(false); }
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
        // 🌟 백엔드에서 보낸 상세 에러 메시지(detail)를 추출하여 토스트로 출력
        const errorData = await res.json();
        showToast(errorData.detail || "전환 처리에 실패했습니다.", 'error');
      }
    } catch (error) {
      showToast("서버와 통신하는 중 오류가 발생했습니다.", 'error');
    }
  };

  const getStatusBadge = (vol: Volunteer) => {
    const now = new Date(); const start = new Date(vol.start_date + 'Z'); const end = new Date(vol.end_date + 'Z');
    const isFull = vol.app_count !== undefined && vol.app_count >= vol.capacity;
    if (vol.status === "COMPLETED" || now > end) return { text: "활동 종료", color: "bg-gray-200 text-gray-500" };
    if (now < start) return { text: "모집 예정", color: "bg-blue-100 text-blue-800" };
    if (isFull) return { text: "정원 마감", color: "bg-red-100 text-red-800" };
    return { text: "모집중", color: "bg-green-500 text-white shadow-sm" };
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-20 font-sans relative">
      
      {promoteModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-xl max-w-sm w-full p-8 transform transition-all">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-2xl">⚙️</span>
              <h3 className="text-xl font-extrabold text-gray-900">공식 활동 전환</h3>
            </div>
            <p className="text-sm text-gray-500 mb-6 leading-relaxed">
              '<strong className="text-indigo-600">{promoteModal.title}</strong>' 활동을 지역 사회에 기여하는 공식 활동으로 전환하시겠습니까?
            </p>
            
            <div className="space-y-4 bg-gray-50 p-5 rounded-2xl border border-gray-100">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-2">지급할 보상 포인트</label>
                <div className="relative">
                  <input type="number" value={promotePoint} onChange={e => setPromotePoint(Number(e.target.value))} className="w-full border border-gray-200 rounded-xl pl-4 pr-10 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none font-bold bg-white" />
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 font-bold">P</span>
                </div>
              </div>
            </div>

            <div className="flex gap-3 mt-8">
              <button onClick={() => setPromoteModal({ isOpen: false, volunteerId: 0, title: "" })} className="flex-1 bg-gray-100 text-gray-600 font-bold py-3.5 rounded-xl hover:bg-gray-200 transition">취소</button>
              <button onClick={executePromote} className="flex-1 bg-indigo-600 text-white font-bold py-3.5 rounded-xl hover:bg-indigo-700 shadow-md transition">전환하기</button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-[900px] mx-auto p-4 space-y-8 mt-6">
        
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div>
            <h2 className="text-2xl font-black text-gray-900 flex items-center gap-2">
              <span className="text-3xl">🙋‍♀️</span> 참여 활동
            </h2>
            <p className="text-sm text-gray-500 mt-1">이웃들과 함께 지역 사회를 위한 따뜻한 활동을 만들어가요!</p>
          </div>
          <select 
            value={selectedRegion} 
            onChange={(e) => { const val = e.target.value === "all" ? "all" : Number(e.target.value); setSelectedRegion(val); setCurrentPage(1); fetchVolunteers(val, filterType, 1, searchQuery); }} 
            className="border border-gray-200 rounded-xl text-sm font-bold text-gray-700 focus:ring-2 focus:ring-green-500 py-2.5 pl-4 pr-10 shadow-sm bg-gray-50 hover:bg-white transition-colors"
          >
            <option value="all">📍 전체 지역 보기</option>
            {regions.map(r => <option key={r.id} value={r.id}>📍 {r.name}</option>)}
          </select>
        </div>

        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-gray-400">🔍</span>
            <input type="text" placeholder="참여하고 싶은 활동 제목을 검색해 보세요!" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full border border-gray-200 rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 shadow-sm bg-white" />
          </div>
          <button type="submit" className="bg-gray-900 text-white px-8 py-3.5 rounded-2xl text-sm font-bold hover:bg-green-600 transition-colors shadow-sm whitespace-nowrap">검색</button>
        </form>

        <div className="flex gap-2 border-b border-gray-200 pb-0">
          {[{ id: "ALL", label: "전체보기" }, { id: "COMMUNITY", label: "🌱 주민 제안" }, { id: "OFFICIAL", label: "🎁 공식 활동" }].map(tab => (
            <button key={tab.id} onClick={() => { setFilterType(tab.id as any); setCurrentPage(1); fetchVolunteers(selectedRegion, tab.id, 1, searchQuery); }} 
            className={`px-6 py-3 text-sm font-bold rounded-t-2xl transition-all ${filterType === tab.id ? "bg-green-600 text-white shadow-[0_-4px_10px_rgba(22,163,74,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>
              {tab.label}
            </button>
          ))}
        </div>

        {isLoggedIn && (
          !isFormOpen ? (
            <button
              onClick={() => setIsFormOpen(true)}
              className="w-full bg-white border-2 border-dashed border-gray-300 rounded-3xl py-7 text-gray-500 font-bold hover:border-green-400 hover:text-green-600 hover:bg-green-50/30 transition-all flex flex-col sm:flex-row justify-center items-center gap-2 shadow-sm group"
            >
              <span className="text-2xl group-hover:scale-110 transition-transform">🤝</span> 
              <span>{isAdmin ? "새로운 공식 활동을 등록해 보세요!" : "새로운 참여 활동을 기획하고 이웃들을 모집해 보세요!"}</span>
            </button>
          ) : (
            <form onSubmit={handleCreate} className={`bg-white p-8 rounded-3xl shadow-lg border space-y-6 ${isAdmin ? 'border-yellow-200 bg-yellow-50/10' : 'border-green-100'}`}>
              <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                <div>
                  <h3 className={`text-lg font-extrabold flex items-center gap-2 ${isAdmin ? 'text-yellow-800' : 'text-green-800'}`}>
                    {isAdmin ? "👑 공식 활동 등록" : "🤝 주민 활동 모집하기"}
                  </h3>
                  <p className="text-sm text-gray-500 mt-1">이웃들과 함께할 의미 있는 활동을 제안해 주세요.</p>
                </div>
                <button type="button" onClick={() => setIsFormOpen(false)} className="text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                  ✕
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">활동 제목</label>
                <input type="text" required placeholder={isAdmin ? "공식 활동 제목을 입력해 주세요." : "같이 할 활동의 제목을 적어주세요."} value={title} onChange={e => setTitle(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors font-semibold" />
              </div>

              {!isAdmin && (
                <div className="flex flex-col gap-2 p-4 bg-gray-50 border border-gray-200 rounded-2xl">
                  <label className="text-sm font-extrabold text-gray-700">🔗 관련 생활 의견 연결 (선택사항)</label>
                  <p className="text-[11px] text-gray-500 mb-1">우리 동네의 특정 문제를 해결하기 위한 활동이라면 의견을 연결해 보세요!</p>
                  <select
                    value={selectedIssueId}
                    onChange={(e) => setSelectedIssueId(e.target.value)}
                    className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-white font-medium text-gray-700"
                  >
                    <option value="">-- 연결할 생활 의견이 없다면 선택하지 마세요 --</option>
                    {issues.map(issue => (
                      <option key={issue.id} value={issue.id}>
                        [{issue.issue_status === 'RESOLVED' ? '해결됨' : '진행중'}] {issue.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className={`grid gap-5 ${isAdmin ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">활동 장소</label>
                  <input type="text" required placeholder="예: 기흥 호수공원" value={location} onChange={e => setLocation(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">모집 인원 (명)</label>
                  <input type="number" required min="1" placeholder="예: 5" value={capacity} onChange={e => setCapacity(Number(e.target.value))} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
                </div>
                {isAdmin && (
                  <div className="flex flex-col gap-2">
                    <label className="text-sm font-extrabold text-yellow-700 ml-1">지급 포인트 (P)</label>
                    <input type="number" required min="0" placeholder="예: 50" value={rewardPoint} onChange={e => setRewardPoint(Number(e.target.value))} className="w-full border border-yellow-300 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-yellow-500 bg-yellow-50 font-bold" />
                  </div>
                )}
              </div>

              <div className="grid gap-5 grid-cols-2">
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">모집 시작일</label>
                  <input type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">모집 종료일</label>
                  <input type="date" required value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors" />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">상세 내용</label>
                <textarea required rows={4} placeholder="활동 일시, 준비물 등 상세 내용을 적어주세요." value={content} onChange={e => setContent(e.target.value)} className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 bg-gray-50 focus:bg-white transition-colors resize-none leading-relaxed" />
              </div>

              <div className="flex justify-between items-center pt-4 border-t border-gray-100">
                <span className="text-xs text-gray-500 hidden md:block">
                  {isAdmin ? "등록 시 지정한 날짜에 맞춰 공식 모집이 진행됩니다." : "※ 관리자 검토를 통해 공식 포인트 활동으로 승격될 수 있습니다."}
                </span>
                <div className="flex gap-3 w-full md:w-auto">
                  <button type="button" onClick={() => setIsFormOpen(false)} className="flex-1 md:flex-none px-6 py-3.5 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-all">취소</button>
                  <button type="submit" disabled={loading} className={`flex-1 md:flex-none text-white px-8 py-3.5 rounded-xl text-sm font-bold hover:shadow-lg transition-all ${isAdmin ? 'bg-yellow-500 hover:bg-yellow-600' : 'bg-green-600 hover:bg-green-700'}`}>
                    {loading ? "등록 중..." : (isAdmin ? "공식 활동 등록" : "주민 활동 등록")}
                  </button>
                </div>
              </div>
            </form>
          )
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {isFetching ? (
            <div className="col-span-full py-20 text-center bg-white rounded-3xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-green-600 mb-4"></div>
              <p className="text-gray-500 font-bold">참여활동을 불러오는 중입니다...</p>
            </div>
          ) : error ? (
            <div className="col-span-full py-20 text-center bg-red-50 rounded-3xl border border-red-100 flex flex-col items-center justify-center">
              <span className="text-4xl mb-4">⚠️</span>
              <p className="text-red-700 font-bold mb-5">{error}</p>
              <button 
                onClick={() => fetchVolunteers(selectedRegion, filterType, currentPage, searchQuery)}
                className="bg-white border border-red-200 text-red-600 px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 shadow-sm transition-all"
              >
                다시 시도하기 🔄
              </button>
            </div>
          ) : volunteers.length === 0 ? (
            <div className="col-span-full py-24 text-center bg-white rounded-3xl border border-gray-100 shadow-sm">
              <span className="text-5xl mb-4 opacity-30 block">🌱</span>
              <p className="text-gray-800 font-extrabold text-lg mb-2">등록된 활동이 없습니다.</p>
              <p className="text-gray-400 text-sm">가장 먼저 주민 활동을 직접 모집해 보세요!</p>
            </div>
          ) : ( 
            volunteers.map(vol => {
              const badge = getStatusBadge(vol);
              return (
                <div key={vol.id} className={`p-6 rounded-3xl shadow-sm border transition-all hover:shadow-md hover:-translate-y-1 flex flex-col justify-between min-h-[180px] relative overflow-hidden ${vol.activity_type === "OFFICIAL" ? 'bg-gradient-to-br from-yellow-50 to-white border-yellow-200' : 'bg-white hover:border-green-300'}`}>
                  {vol.activity_type === "OFFICIAL" && <div className="absolute top-0 left-0 w-full h-1 bg-yellow-400"></div>}
                  
                  <div>
                    <div className="flex justify-between items-start mb-4">
                      <div className="flex gap-1.5 flex-wrap">
                        {vol.activity_type === "OFFICIAL" ? (
                          <span className="bg-yellow-400 text-yellow-900 text-[11px] font-extrabold px-2.5 py-1 rounded-md shadow-sm">👑 공식 활동</span>
                        ) : (
                          <span className="bg-gray-100 text-gray-700 text-[11px] font-extrabold px-2.5 py-1 rounded-md">🌱 주민 제안</span>
                        )}
                        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md ${badge.color}`}>{badge.text}</span>
                      </div>
                    </div>
                    <h3 className="font-extrabold text-gray-900 text-lg mb-3 line-clamp-1 group-hover:text-green-600 transition-colors">{vol.title}</h3>
                    <div className="space-y-1.5 text-sm text-gray-500 font-medium">
                      <p>📍 {vol.location} <span className="mx-1 text-gray-300">|</span> 👥 {vol.app_count || 0}/{vol.capacity}명 {vol.app_count !== undefined && vol.app_count >= vol.capacity && <span className="text-red-500 text-[11px] font-bold ml-1">(마감)</span>}</p>
                      <p className="text-xs text-gray-400">📅 {new Date(vol.start_date + 'Z').toLocaleDateString()} ~ {new Date(vol.end_date + 'Z').toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="mt-5 pt-4 border-t border-gray-100 flex justify-between items-center">
                    {vol.activity_type === "OFFICIAL" ? (
                      <span className="font-black text-yellow-600 bg-yellow-100 px-3 py-1.5 rounded-lg text-xs">🎁 {vol.reward_point}P 지급</span>
                    ) : (
                      <div className="flex gap-2 items-center">
                        <span className="text-xs text-gray-400 font-bold bg-gray-50 px-3 py-1.5 rounded-lg">자율 참여</span>
                        {isAdmin && (
                          <button 
                            onClick={() => openPromoteModal(vol.id, vol.title)} 
                            className="text-[11px] bg-indigo-50 text-indigo-700 font-extrabold border border-indigo-200 px-2.5 py-1.5 rounded-lg hover:bg-indigo-100 transition shadow-sm"
                          >
                            공식 전환
                          </button>
                        )}
                      </div>
                    )}
                    <Link href={`/volunteers/detail?id=${vol.id}`} className="text-sm font-extrabold text-green-600 hover:text-white hover:bg-green-500 px-4 py-2 rounded-xl transition-all">
                      상세 보기 →
                    </Link>
                  </div>
                </div>
              )
            })
          )}
        </section>

        {totalPages >= 1 && (
          <div className="flex justify-center items-center gap-2 mt-10 pt-4">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button key={pageNum} onClick={() => handlePageChange(pageNum)} className={`w-10 h-10 rounded-full text-sm font-bold transition-all shadow-sm ${currentPage === pageNum ? "bg-green-600 text-white hover:scale-110" : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 hover:text-green-600"}`}>
                {pageNum}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}