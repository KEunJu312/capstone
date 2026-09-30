"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";

interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number;
  region_id: number;
  post_type: string;
  issue_status: string | null;
  created_at: string;
  is_notice: boolean;
  author_nickname?: string;
}

interface Region {
  id: number;
  name: string;
}

export default function PostsPage() {
  const [posts, setPosts] = useState<Post[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<number | "all">("all");
  
  const [activeTab, setActiveTab] = useState<"ALL" | "GENERAL" | "ISSUE">("ALL");

  const [searchQuery, setSearchQuery] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [postType, setPostType] = useState("GENERAL"); 
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isNotice, setIsNotice] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);

  const fetchPosts = useCallback(async (regionId: number | "all", tab: "ALL" | "GENERAL" | "ISSUE", query: string = "", page: number = 1) => {
    setIsFetching(true);
    setError(null);
    
    try {
      let url = `${process.env.NEXT_PUBLIC_API_URL}/posts`;
      const params = new URLSearchParams();
      
      if (regionId !== "all") params.append("region_id", String(regionId));
      if (tab !== "ALL") params.append("post_type", tab); 
      if (query) params.append("search", query);
      
      params.append("page", String(page));
      params.append("page_size", "10");
      
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setPosts(data.items);
        setTotalPages(data.total_pages);
        setCurrentPage(data.current_page);
      } else {
        setError("데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } catch (err) {
      console.error("게시글 불러오기 실패:", err);
      setError("서버와 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.");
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
        if (regRes.ok) {
          const regData = await regRes.json();
          setRegions(regData);
        }
      } catch (err) {
        console.error(err);
      }

      let defaultRegion: number | "all" = "all";
      if (token) {
        try {
          const payload = JSON.parse(atob(token.split('.')[1]));
          if (payload.region_id) {
            defaultRegion = payload.region_id;
            setSelectedRegion(defaultRegion);
          }
          if (payload.sub) {
            setCurrentUserId(Number(payload.sub));
          }

          const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
            headers: { Authorization: `Bearer ${token}` }
          });
          if (userRes.ok) {
            const userData = await userRes.json();
            // 🌟 하드코딩 이메일 검사 제거
            setIsAdmin(userData.is_admin === true);
          }
        } catch (e) {
          console.error("토큰 파싱 에러", e);
        }
      }
      
      fetchPosts(defaultRegion, "ALL", "", 1);
    };
    initData();
  }, [fetchPosts]);

  const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value === "all" ? "all" : Number(e.target.value);
    setSelectedRegion(val);
    fetchPosts(val, activeTab, searchQuery, 1); 
  };

  const handleTabChange = (tabId: "ALL" | "GENERAL" | "ISSUE") => {
    setActiveTab(tabId);
    if (tabId === "GENERAL") setPostType("GENERAL");
    if (tabId === "ISSUE") setPostType("ISSUE");
    fetchPosts(selectedRegion, tabId, searchQuery, 1); 
  };

  const handlePageChange = (page: number) => {
    fetchPosts(selectedRegion, activeTab, searchQuery, page);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    if (!token) return;

    setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ 
          title, 
          content, 
          post_type: postType, 
          is_notice: isAdmin ? isNotice : false,
          is_anonymous: isAnonymous
        }),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        setIsNotice(false); 
        
        if (activeTab === "ALL") setPostType("GENERAL");
        
        setActiveTab("ALL");
        setIsFormOpen(false); 
        fetchPosts(selectedRegion, "ALL", searchQuery, 1); 
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-20 font-sans">
      <main className="max-w-[900px] mx-auto p-4 space-y-8 mt-6">
        
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-gray-100">
          <div>
            <h2 className="text-2xl font-black text-gray-900 flex items-center gap-2">
              <span className="text-3xl">🏘</span> 동네 소식
            </h2>
            <p className="text-sm text-gray-500 mt-1">우리 동네 이웃들과 따뜻한 이야기와 의견을 나누어 보세요!</p>
          </div>
          <select 
            value={selectedRegion} 
            onChange={handleRegionChange}
            className="border border-gray-200 rounded-xl text-sm font-bold text-gray-700 focus:ring-2 focus:ring-blue-500 py-2.5 pl-4 pr-10 shadow-sm bg-gray-50 hover:bg-white transition-colors"
          >
            <option value="all">📍 전체 지역 보기</option>
            {regions.map(r => (
              <option key={r.id} value={r.id}>📍 {r.name}</option>
            ))}
          </select>
        </div>

        <form 
          onSubmit={(e) => {
            e.preventDefault();
            fetchPosts(selectedRegion, activeTab, searchQuery, 1); 
          }} 
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <span className="absolute inset-y-0 left-0 flex items-center pl-4 text-gray-400">🔍</span>
            <input
              type="text"
              placeholder="궁금한 소식이나 내용을 검색해 보세요!"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full border border-gray-200 rounded-2xl pl-12 pr-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm bg-white"
            />
          </div>
          <button type="submit" className="bg-gray-900 text-white px-8 py-3.5 rounded-2xl text-sm font-bold hover:bg-blue-600 transition-colors shadow-sm whitespace-nowrap">
            검색
          </button>
        </form>

        <div className="flex gap-2 border-b border-gray-200 pb-0">
          {[{ id: "ALL", label: "전체보기" }, { id: "GENERAL", label: "🏘 동네 이야기" }, { id: "ISSUE", label: "🔥 생활 의견" }].map(tab => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id as "ALL" | "GENERAL" | "ISSUE")}
              className={`px-6 py-3 text-sm font-bold rounded-t-2xl transition-all ${
                activeTab === tab.id 
                  ? "bg-blue-600 text-white shadow-[0_-4px_10px_rgba(37,99,235,0.2)]" 
                  : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {isLoggedIn && (
          !isFormOpen ? (
            <button
              onClick={() => setIsFormOpen(true)}
              className="w-full bg-white border-2 border-dashed border-gray-300 rounded-3xl py-7 text-gray-500 font-bold hover:border-blue-400 hover:text-blue-600 hover:bg-blue-50/30 transition-all flex flex-col sm:flex-row justify-center items-center gap-2 shadow-sm group"
            >
              <span className="text-2xl group-hover:scale-110 transition-transform">✏️</span> 
              <span>이웃들과 나누고 싶은 소식이나 의견을 작성해 보세요!</span>
            </button>
          ) : (
            <form onSubmit={handleCreatePost} className="bg-white p-8 rounded-3xl shadow-lg border border-blue-100 space-y-6">
              <div className="flex justify-between items-start border-b border-gray-100 pb-4">
                <div>
                  <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                    ✏️ 새 게시글 작성
                  </h3>
                  <p className="text-sm text-gray-500 mt-1">이웃들과 나누고 싶은 소식이나 의견을 자유롭게 적어주세요.</p>
                </div>
                <button type="button" onClick={() => setIsFormOpen(false)} className="text-gray-400 hover:text-red-500 bg-gray-50 hover:bg-red-50 rounded-full w-8 h-8 flex items-center justify-center transition-colors">
                  ✕
                </button>
              </div>

              {isAdmin && (
                <label className="flex items-center gap-2 cursor-pointer w-fit p-3 bg-purple-50 rounded-xl border border-purple-100 transition-colors hover:bg-purple-100">
                  <input 
                    type="checkbox" 
                    checked={isNotice}
                    onChange={(e) => setIsNotice(e.target.checked)}
                    className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
                  />
                  <span className="text-sm font-bold text-purple-700">📢 이 글을 공지사항으로 등록하여 상단에 고정합니다.</span>
                </label>
              )}

              <div className="flex flex-col md:flex-row gap-6">
                <div className="md:w-1/3 flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">게시판 분류</label>
                  <select 
                    value={postType} 
                    onChange={e => setPostType(e.target.value)}
                    className="border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 bg-gray-50 font-bold text-gray-700 w-full hover:bg-white transition-colors"
                  >
                    {(activeTab === "ALL" || activeTab === "GENERAL") && (
                      <option value="GENERAL">🏘 동네 이야기</option>
                    )}
                    {(activeTab === "ALL" || activeTab === "ISSUE") && (
                      <option value="ISSUE">🔥 생활 의견</option>
                    )}
                  </select>
                </div>
                
                <div className="md:w-2/3 flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">제목</label>
                  <input
                    type="text"
                    required
                    placeholder="게시글의 제목을 입력해 주세요."
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    className="border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 focus:bg-white transition-colors font-semibold w-full"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">상세 내용</label>
                <textarea
                  required
                  rows={4}
                  placeholder={postType === "ISSUE" ? "우리 동네에 개선이 필요한 점이나 제안할 의견을 구체적으로 적어주세요." : "동네 이웃에게 전할 따뜻한 소식이나 질문을 적어주세요."}
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 focus:bg-white transition-colors resize-none leading-relaxed"
                />
              </div>

              {/*3. UI 체크박스 추가 (공지사항 체크박스 바로 아래나, 버튼 근처에 배치 */}
              {/* 아래 코드를 공지사항 체크박스 밑이나 제목(title) 입력란 근처에 붙여넣으세요 */}
              <label className="flex items-center gap-2 cursor-pointer w-fit p-3 bg-gray-50 rounded-xl border border-gray-200 transition-colors hover:bg-gray-100 mt-2">
                <input 
                  type="checkbox" 
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                <span className="text-sm font-bold text-gray-700">👻 익명으로 작성하기</span>
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button type="button" onClick={() => setIsFormOpen(false)} className="px-6 py-3.5 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-all">
                  취소
                </button>
                <button type="submit" disabled={loading} className="bg-blue-600 text-white px-8 py-3.5 rounded-xl text-sm font-bold hover:bg-blue-700 hover:shadow-lg transition-all">
                  {loading ? "등록 중..." : "게시글 등록하기"}
                </button>
              </div>
            </form>
          )
        )}

        <section className="space-y-4">
          {isFetching ? (
            <div className="py-20 text-center bg-white rounded-3xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
              <p className="text-gray-500 font-bold">동네 소식을 불러오는 중입니다...</p>
            </div>
          ) : error ? (
            <div className="py-20 text-center bg-red-50 rounded-3xl border border-red-100 flex flex-col items-center justify-center">
              <span className="text-4xl mb-4">⚠️</span>
              <p className="text-red-700 font-bold mb-5">{error}</p>
              <button 
                onClick={() => fetchPosts(selectedRegion, activeTab, searchQuery, currentPage)}
                className="bg-white border border-red-200 text-red-600 px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 shadow-sm transition-all"
              >
                다시 시도하기 🔄
              </button>
            </div>
          ) : posts.length === 0 ? (
            <div className="py-24 text-center bg-white rounded-3xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
              <span className="text-5xl mb-4 opacity-30">📭</span>
              <p className="text-gray-800 font-extrabold text-lg mb-2">등록된 게시글이 없습니다.</p>
              <p className="text-gray-400 text-sm">가장 먼저 이웃들에게 소식을 전해 보세요!</p>
            </div>
          ) : (
            posts.map(post => (
              <Link 
                href={`/posts/detail?id=${post.id}`} 
                key={post.id} 
                className={`block p-6 rounded-3xl shadow-sm border transition-all hover:shadow-md hover:-translate-y-1 ${
                  post.is_notice 
                    ? 'bg-gradient-to-r from-purple-50 to-white border-purple-200 hover:border-purple-400' 
                    : 'bg-white border-gray-100 hover:border-blue-300'
                }`}
              >
                <div className="flex flex-wrap items-center gap-2 mb-3">
                  {post.is_notice && (
                    <span className="text-[11px] font-black px-2.5 py-1 rounded-md bg-purple-100 text-purple-700">
                      📢 공지
                    </span>
                  )}
                  <span className={`text-[11px] font-black px-2.5 py-1 rounded-md ${post.post_type === 'ISSUE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                    {post.post_type === 'ISSUE' ? '💡 생활 의견' : '🏘 동네 이야기'}
                  </span>
                  
                  {post.post_type === 'ISSUE' && (
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md shadow-sm ${
                      post.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : 
                      post.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                    }`}>
                      {post.issue_status === 'RESOLVED' ? '해결완료' : post.issue_status === 'PARTICIPATING' ? '참여 중' : '검토 중'}
                    </span>
                  )}

                  {post.is_notice && (
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-gray-900 text-white shadow-sm">
                      👑 관리자
                    </span>
                  )}
                </div>
                
                <h3 className="text-lg font-extrabold text-gray-900 mb-2 leading-snug group-hover:text-blue-600">{post.title}</h3>
                <p className="text-sm text-gray-500 line-clamp-2 leading-relaxed">{post.content}</p>
                {/* [수정 후] 닉네임 요소 추가 */}
                <div className="text-xs font-medium text-gray-400 mt-4 flex justify-between items-center">
                  <span>🕒 {new Date(post.created_at + 'Z').toLocaleDateString('ko-KR')}</span>
                  <span className="bg-gray-50 text-gray-500 px-2 py-1 rounded-md font-bold">
                    👤 {post.author_nickname || '동네 이웃'}
                  </span>
                </div>
              </Link>
            ))
          )} 
        </section>

        {totalPages >= 1 && (
          <div className="flex justify-center items-center gap-2 mt-10 pt-4">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button 
                key={pageNum} 
                onClick={() => handlePageChange(pageNum)} 
                className={`w-10 h-10 rounded-full text-sm font-bold transition-all shadow-sm ${
                  currentPage === pageNum 
                    ? "bg-blue-600 text-white hover:bg-blue-700 hover:scale-110" 
                    : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 hover:text-blue-600"
                }`}
              >
                {pageNum}
              </button>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}