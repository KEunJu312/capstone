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

  // 🌟 [추가] 목록 페이지용 전환 모달 상태 관리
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
            setIsAdmin(userData.is_admin === true); 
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
        title, content, location, capacity: Number(capacity),
        activity_type: isAdmin ? "OFFICIAL" : "COMMUNITY", reward_point: isAdmin ? Number(rewardPoint) : 0,
        start_date: new Date(`${startDate}T00:00:00`).toISOString(), end_date: new Date(`${endDate}T23:59:59`).toISOString(),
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

  // 🌟 [추가] 모달 열기 함수
  const openPromoteModal = (id: number, title: string) => {
    setPromoteModal({ isOpen: true, volunteerId: id, title });
    setPromotePoint(30); // 기본값 30
  };

  // 🌟 [수정됨] prompt 대신 모달에서 실행되는 실제 전환 로직
  const executePromote = async () => {
    if (promotePoint < 0) return showToast("올바른 포인트를 입력해주세요.", 'error');
    
    const token = localStorage.getItem("token");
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
      showToast("전환 처리에 실패했습니다.", 'error');
    }
  };

  const getStatusBadge = (vol: Volunteer) => {
    const now = new Date(); const start = new Date(vol.start_date + 'Z'); const end = new Date(vol.end_date + 'Z');
    const isFull = vol.app_count !== undefined && vol.app_count >= vol.capacity;
    if (vol.status === "COMPLETED" || now > end) return { text: "활동 종료", color: "bg-gray-200 text-gray-500" };
    if (now < start) return { text: "모집 예정", color: "bg-blue-100 text-blue-800" };
    if (isFull) return { text: "정원 마감", color: "bg-red-100 text-red-800" };
    return { text: "모집중", color: "bg-green-100 text-green-800" };
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 relative">
      
      {/* 🌟 공식 활동 전환 모달 (목록 페이지용) */}
      {promoteModal.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full p-6 transform transition-all">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xl">⚙️</span>
              <h3 className="text-lg font-extrabold text-gray-900">공식 활동으로 전환</h3>
            </div>
            <p className="text-sm text-gray-500 mb-5 leading-relaxed">
              '<strong className="text-indigo-600">{promoteModal.title}</strong>' 활동을 지역 사회에 기여하는 공식 활동으로 전환하시겠습니까?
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
              <button onClick={() => setPromoteModal({ isOpen: false, volunteerId: 0, title: "" })} className="flex-1 bg-white border border-gray-200 text-gray-700 font-bold py-2.5 rounded-xl hover:bg-gray-50 transition">취소</button>
              <button onClick={executePromote} className="flex-1 bg-indigo-600 text-white font-bold py-2.5 rounded-xl hover:bg-indigo-700 shadow-sm transition">전환하기</button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-4xl mx-auto p-4 space-y-6 mt-4">
        <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white p-4 rounded-xl shadow-sm border">
          <h2 className="text-xl font-bold whitespace-nowrap">우리동네 참여 활동</h2>
          <form onSubmit={handleSearch} className="flex w-full sm:w-auto gap-2">
            <input type="text" placeholder="활동 제목 검색..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="border rounded-md px-3 py-1.5 text-sm w-full sm:w-64" />
            <button type="submit" className="bg-green-600 text-white px-4 py-1.5 rounded-md text-sm font-bold whitespace-nowrap">검색</button>
          </form>
          <select value={selectedRegion} onChange={(e) => { const val = e.target.value === "all" ? "all" : Number(e.target.value); setSelectedRegion(val); setCurrentPage(1); fetchVolunteers(val, filterType, 1, searchQuery); }} className="border-gray-300 rounded-md text-sm focus:ring-green-500 py-1.5 pl-3 pr-8 shadow-sm w-full sm:w-auto">
            <option value="all">전체 지역 보기</option>
            {regions.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
          </select>
        </div>

        <div className="flex gap-2 border-b border-gray-200 pb-2">
          {[{ id: "ALL", label: "전체보기" }, { id: "COMMUNITY", label: "주민 제안 활동" }, { id: "OFFICIAL", label: "공식 포인트 활동" }].map(tab => (
            <button key={tab.id} onClick={() => { setFilterType(tab.id as any); setCurrentPage(1); fetchVolunteers(selectedRegion, tab.id, 1, searchQuery); }} className={`px-4 py-2 text-sm font-semibold rounded-t-lg transition-colors ${filterType === tab.id ? "bg-green-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"}`}>{tab.label}</button>
          ))}
        </div>

        {isLoggedIn && (
          <div className="mb-6">
            <button
              onClick={() => setIsFormOpen(!isFormOpen)}
              className={`w-full flex justify-between items-center px-6 py-4 rounded-xl font-bold shadow-sm transition ${
                isAdmin ? "bg-yellow-50 text-yellow-800 border border-yellow-200 hover:bg-yellow-100" : "bg-green-50 text-green-800 border border-green-200 hover:bg-green-100"
              }`}
            >
              <span>{isAdmin ? "👑 공식 활동 등록 폼 열기" : "🤝 주민 활동 모집하기 폼 열기"}</span>
              <span className="text-xl">{isFormOpen ? "▲" : "▼"}</span>
            </button>

            {isFormOpen && (
              <form onSubmit={handleCreate} className={`p-6 mt-3 rounded-lg shadow-sm border space-y-4 ${isAdmin ? 'bg-yellow-50 border-yellow-200' : 'bg-white border-green-100'}`}>
                <input type="text" required placeholder={isAdmin ? "공식 활동 제목" : "같이 할 활동을 제안해주세요."} value={title} onChange={e => setTitle(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm" />
                
                <div className="flex flex-col gap-1.5 p-3 bg-gray-50 border border-gray-200 rounded-lg">
                  <label className="text-sm font-bold text-gray-700">🔗 관련 지역 문제 연결 (선택)</label>
                  <select
                    value={selectedIssueId}
                    onChange={(e) => setSelectedIssueId(e.target.value)}
                    className="w-full border border-gray-300 rounded-md p-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                  >
                    <option value="">-- 연결할 생활 의견이 없다면 선택하지 마세요 --</option>
                    {issues.map(issue => (
                      <option key={issue.id} value={issue.id}>
                        [{issue.issue_status === 'RESOLVED' ? '해결됨' : '진행중'}] {issue.title}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-gray-500">
                    특정 생활 의견을 해결하기 위한 활동이라면 선택해 주세요. 해당 게시글 하단에 이 활동이 표시됩니다.
                  </p>
                </div>

                <div className={`grid gap-3 ${isAdmin ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <input type="text" required placeholder="활동 장소" value={location} onChange={e => setLocation(e.target.value)} className="border rounded-md px-3 py-2 text-sm" />
                  <input type="number" required min="1" placeholder="모집 인원 (명)" value={capacity} onChange={e => setCapacity(Number(e.target.value))} className="border rounded-md px-3 py-2 text-sm" />
                  {isAdmin && <input type="number" required min="0" placeholder="지급 포인트 (P)" value={rewardPoint} onChange={e => setRewardPoint(Number(e.target.value))} className="border border-yellow-300 rounded-md px-3 py-2 text-sm bg-white" />}
                </div>
                <div className="grid gap-3 grid-cols-2">
                  <div><label className="text-xs text-gray-500 mb-1 block">모집 시작일</label><input type="date" required value={startDate} onChange={e => setStartDate(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm" /></div>
                  <div><label className="text-xs text-gray-500 mb-1 block">모집 종료일</label><input type="date" required value={endDate} onChange={e => setEndDate(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm" /></div>
                </div>
                <textarea required rows={3} placeholder="활동 일시 및 상세 내용을 적어주세요." value={content} onChange={e => setContent(e.target.value)} className="w-full border rounded-md px-3 py-2 text-sm" />
                <div className="flex justify-between items-center"><span className="text-xs text-gray-500">{isAdmin ? "등록 시 지정한 날짜에 맞춰 모집이 진행됩니다." : "※ 관리자 검토를 통해 공식 활동으로 승격될 수 있습니다."}</span><button type="submit" disabled={loading} className={`text-white px-6 py-2 rounded-md text-sm font-bold transition-colors ${isAdmin ? 'bg-yellow-600 hover:bg-yellow-700' : 'bg-green-600 hover:bg-green-700'}`}>{loading ? "등록 중..." : "활동 등록"}</button></div>
              </form>
            )}
          </div>
        )}

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {isFetching ? (
            <div className="col-span-full py-16 text-center bg-white rounded-xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-green-600 mb-3"></div>
              <p className="text-gray-500 text-sm font-medium">참여활동을 불러오는 중입니다...</p>
            </div>
          ) : error ? (
            <div className="col-span-full py-16 text-center bg-red-50 rounded-xl border border-red-100 flex flex-col items-center justify-center">
              <span className="text-3xl mb-3">⚠️</span>
              <p className="text-red-700 text-sm font-bold mb-4">{error}</p>
              <button 
                onClick={() => fetchVolunteers(selectedRegion, filterType, currentPage, searchQuery)}
                className="bg-white border border-red-200 text-red-600 px-5 py-2 rounded-lg text-sm font-semibold hover:bg-red-50 shadow-sm transition"
              >
                다시 시도하기 🔄
              </button>
            </div>
          ) : volunteers.length === 0 ? (
            <div className="col-span-full py-12 text-center bg-white rounded-xl border border-gray-100 shadow-sm">
              <span className="text-4xl mb-3 opacity-50 block">🌱</span>
              <p className="text-gray-600 font-bold mb-1">해당 카테고리에 등록된 활동이 없습니다.</p>
              <p className="text-gray-400 text-xs">주민 활동을 직접 모집해 보세요!</p>
            </div>
          ) : ( 
            volunteers.map(vol => {
              const badge = getStatusBadge(vol);
              return (
                <div key={vol.id} className={`p-5 rounded-xl shadow-sm border transition relative overflow-hidden flex flex-col justify-between min-h-[160px] ${vol.activity_type === "OFFICIAL" ? 'bg-amber-50 border-amber-200' : 'bg-white hover:shadow-md'}`}>
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <div className="flex gap-2">
                        {vol.activity_type === "OFFICIAL" ? <span className="bg-yellow-400 text-yellow-900 text-xs font-extrabold px-2 py-1 rounded">공식 활동</span> : <span className="bg-gray-100 text-gray-700 text-xs font-bold px-2 py-1 rounded">주민 제안</span>}
                        <span className={`text-xs font-bold px-2 py-1 rounded ${badge.color}`}>{badge.text}</span>
                      </div>
                    </div>
                    <h3 className="font-bold text-gray-900 text-lg mb-2 line-clamp-1">{vol.title}</h3>
                    <div className="space-y-1 text-sm text-gray-600">
                      <p>📍 {vol.location} ({vol.app_count || 0}/{vol.capacity}명){vol.app_count !== undefined && vol.app_count >= vol.capacity && <span className="text-red-500 text-xs font-bold ml-1">(정원 마감)</span>}</p>
                      <p className="text-xs text-gray-400">📅 {new Date(vol.start_date + 'Z').toLocaleDateString()} ~ {new Date(vol.end_date + 'Z').toLocaleDateString()}</p>
                    </div>
                  </div>
                  <div className="mt-4 pt-4 border-t border-gray-200 flex justify-between items-center">
                    {vol.activity_type === "OFFICIAL" ? (
                      <span className="font-bold text-yellow-600">🎁 {vol.reward_point}P 지급</span>
                    ) : (
                      <div className="flex gap-2">
                        <span className="text-sm text-gray-400">자율 참여</span>
                        {/* 🌟 [수정됨] prompt 대신 모달 호출 및 텍스트 변경 */}
                        {isAdmin && (
                          <button 
                            onClick={() => openPromoteModal(vol.id, vol.title)} 
                            className="text-xs bg-indigo-50 text-indigo-700 font-bold border border-indigo-200 px-2 py-1 rounded hover:bg-indigo-100 transition shadow-sm flex items-center gap-1"
                          >
                            ⚙️ 공식 활동 전환
                          </button>
                        )}
                      </div>
                    )}
                    <Link href={`/volunteers/${vol.id}`} className="text-sm font-semibold text-green-600 hover:underline">상세 보기 →</Link>
                  </div>
                </div>
              )
            })
          )}
        </section>

        {totalPages >= 1 && (
          <div className="flex justify-center items-center gap-2 mt-8 pt-4">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button key={pageNum} onClick={() => handlePageChange(pageNum)} className={`w-8 h-8 rounded-full text-sm font-bold transition ${currentPage === pageNum ? "bg-green-600 text-white" : "bg-gray-200 text-gray-600 hover:bg-gray-300"}`}>
                {pageNum}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}