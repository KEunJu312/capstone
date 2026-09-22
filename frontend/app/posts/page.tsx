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

  const [isNotice, setIsNotice] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number>(0);

  // 🌟 [추가] 페이지네이션 상태
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // 🌟 [추가] 리스트 데이터를 불러오는 중인지, 에러가 났는지 확인하는 상태
  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 🌟 [수정] 백엔드에서 탭(post_type)과 페이지(page) 기준으로 데이터를 필터링해서 가져오도록 수정
  const fetchPosts = useCallback(async (regionId: number | "all", tab: "ALL" | "GENERAL" | "ISSUE", query: string = "", page: number = 1) => {
    // 🌟 [추가] 시작할 때 로딩 켜고 에러 초기화
    setIsFetching(true);
    setError(null);
    
    try {
      let url = `${process.env.NEXT_PUBLIC_API_URL}/posts`;
      const params = new URLSearchParams();
      
      if (regionId !== "all") params.append("region_id", String(regionId));
      if (tab !== "ALL") params.append("post_type", tab); // 백엔드 필터링 적용
      if (query) params.append("search", query);
      
      // 페이지네이션 파라미터 추가
      params.append("page", String(page));
      params.append("page_size", "10");
      
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        // 🌟 [수정] 바뀐 응답 구조에 맞게 상태 업데이트
        setPosts(data.items);
        setTotalPages(data.total_pages);
        setCurrentPage(data.current_page);
      } else {
        // 🌟 [추가] 서버에서 에러 응답을 줄 때
        setError("데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } catch (err) {
      console.error("게시글 불러오기 실패:", err);
      // 🌟 [추가] 서버가 꺼져있거나 인터넷이 끊겼을 때
      setError("서버와 연결할 수 없습니다. 네트워크 상태를 확인해 주세요.");
    } finally {
      // 🌟 [추가] 성공하든 실패하든 로딩은 끝남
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
    fetchPosts(val, activeTab, searchQuery, 1); // 필터 변경 시 1페이지로 리셋
  };

  const handleTabChange = (tabId: "ALL" | "GENERAL" | "ISSUE") => {
    setActiveTab(tabId);
    if (tabId === "GENERAL") setPostType("GENERAL");
    if (tabId === "ISSUE") setPostType("ISSUE");
    fetchPosts(selectedRegion, tabId, searchQuery, 1); // 탭 변경 시 1페이지로 리셋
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
        body: JSON.stringify({ title, content, post_type: postType, is_notice: isNotice }),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        setIsNotice(false); 
        
        if (activeTab === "ALL") setPostType("GENERAL");
        
        setActiveTab("ALL");
        fetchPosts(selectedRegion, "ALL", searchQuery, 1); // 새 글 작성 후 1페이지로 이동
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="max-w-4xl mx-auto p-4 space-y-6 mt-6">
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-bold">동네 소식</h2>
        <select 
          value={selectedRegion} 
          onChange={handleRegionChange}
          className="border-gray-300 rounded-md text-sm focus:ring-blue-500 py-1.5 pl-3 pr-8 shadow-sm"
        >
          <option value="all">전체 지역 보기</option>
          {regions.map(r => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </div>

      <form 
        onSubmit={(e) => {
          e.preventDefault();
          fetchPosts(selectedRegion, activeTab, searchQuery, 1); // 검색 시 1페이지로 리셋
        }} 
        className="flex gap-2"
      >
        <input
          type="text"
          placeholder="제목이나 내용으로 게시글 검색..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 border border-gray-300 rounded-md px-4 py-2 text-sm focus:ring-blue-500 shadow-sm"
        />
        <button type="submit" className="bg-gray-800 text-white px-5 py-2 rounded-md text-sm font-semibold hover:bg-gray-900 transition shadow-sm">
          검색
        </button>
      </form>

      <div className="flex gap-2 border-b border-gray-200 pb-2">
        {[{ id: "ALL", label: "전체보기" }, { id: "GENERAL", label: "🏘 동네 이야기" }, { id: "ISSUE", label: "🔥 생활 의견" }].map(tab => (
          <button
            key={tab.id}
            onClick={() => handleTabChange(tab.id as "ALL" | "GENERAL" | "ISSUE")}
            className={`px-4 py-2 text-sm font-semibold rounded-t-lg transition-colors ${
              activeTab === tab.id ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {isLoggedIn && (
        <form onSubmit={handleCreatePost} className="bg-white p-5 rounded-xl shadow-sm border space-y-4">
          {currentUserId === 1 && (
            <label className="flex items-center gap-2 cursor-pointer w-fit">
              <input 
                type="checkbox" 
                checked={isNotice}
                onChange={(e) => setIsNotice(e.target.checked)}
                className="w-4 h-4 text-purple-600 rounded border-gray-300 focus:ring-purple-500"
              />
              <span className="text-sm font-bold text-purple-700 bg-purple-50 px-2 py-1 rounded">📢 이 글을 공지사항으로 등록하여 상단에 고정합니다.</span>
            </label>
          )}

          <div className="flex gap-3">
            <select 
              value={postType} 
              onChange={e => setPostType(e.target.value)}
              className="border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-blue-500 bg-gray-50 font-semibold"
            >
              {(activeTab === "ALL" || activeTab === "GENERAL") && (
                <option value="GENERAL">🏘 동네 이야기</option>
              )}
              {(activeTab === "ALL" || activeTab === "ISSUE") && (
                <option value="ISSUE">🔥 생활 의견</option>
              )}
            </select>
            
            <input
              type="text"
              required
              placeholder="제목을 입력하세요"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="flex-1 border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-blue-500"
            />
          </div>
          <textarea
            required
            rows={3}
            placeholder={postType === "ISSUE" ? "우리 동네에 개선이 필요한 점이나 제안할 의견을 적어주세요." : "동네 이웃에게 전할 소식이나 질문을 적어주세요."}
            value={content}
            onChange={e => setContent(e.target.value)}
            className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:ring-blue-500 resize-none"
          />
          <div className="flex justify-end">
            <button type="submit" disabled={loading} className="bg-blue-600 text-white px-6 py-2 rounded-md text-sm font-semibold hover:bg-blue-700 transition">
              {loading ? "등록 중..." : "게시하기"}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-4">
        {/* 🌟 [수정] 1. 로딩 중일 때 */}
        {isFetching ? (
          <div className="py-16 text-center bg-white rounded-xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mb-3"></div>
            <p className="text-gray-500 text-sm font-medium">동네 소식을 불러오는 중입니다...</p>
          </div>
        ) : error ? (
          /* 🌟 [수정] 2. 에러가 났을 때 */
          <div className="py-16 text-center bg-red-50 rounded-xl border border-red-100 flex flex-col items-center justify-center">
            <span className="text-3xl mb-3">⚠️</span>
            <p className="text-red-700 text-sm font-bold mb-4">{error}</p>
            <button 
              onClick={() => fetchPosts(selectedRegion, activeTab, searchQuery, currentPage)}
              className="bg-white border border-red-200 text-red-600 px-5 py-2 rounded-lg text-sm font-semibold hover:bg-red-50 shadow-sm transition"
            >
              다시 시도하기 🔄
            </button>
          </div>
        ) : posts.length === 0 ? (
          /* 🌟 [수정] 3. 게시글이 텅 비었을 때 */
          <div className="py-16 text-center bg-white rounded-xl border border-gray-100 shadow-sm flex flex-col items-center justify-center">
            <span className="text-4xl mb-3 opacity-50">📭</span>
            <p className="text-gray-600 font-bold mb-1">해당 조건에 등록된 게시글이 없습니다.</p>
            <p className="text-gray-400 text-xs">새로운 글을 작성하여 이웃과 소통해 보세요!</p>
          </div>
        ) : (
          posts.map(post => (
            <Link 
              href={`/posts/${post.id}`} 
              key={post.id} 
              className={`block p-5 rounded-xl shadow-sm border transition ${
                post.is_notice 
                  ? 'bg-purple-50 border-purple-300 hover:border-purple-400' 
                  : 'bg-white border-gray-200 hover:border-blue-400'
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 mb-2">
                {post.is_notice && (
                  <span className="text-[10px] font-extrabold px-2 py-1 rounded bg-purple-100 text-purple-700 border border-purple-200">
                    📢 공지사항
                  </span>
                )}
                <span className={`text-[10px] font-bold px-2 py-1 rounded ${post.post_type === 'ISSUE' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                  {post.post_type === 'ISSUE' ? '생활 의견' : '동네 이야기'}
                </span>
                
                {post.post_type === 'ISSUE' && (
                  <span className="text-[10px] font-bold px-2 py-1 rounded bg-gray-100 text-gray-700 border">
                    {post.issue_status === 'RESOLVED' ? '✅ 해결됨' : post.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
                  </span>
                )}

                {post.user_id === 1 && (
                  <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-gray-800 text-white shadow-sm">
                    👑 관리자
                  </span>
                )}
              </div>
              
              <h3 className="font-bold text-gray-900 mb-1">{post.title}</h3>
              <p className="text-sm text-gray-600 line-clamp-2">{post.content}</p>
              <div className="text-xs text-gray-400 mt-3">{new Date(post.created_at + 'Z').toLocaleDateString('ko-KR')}</div>
            </Link>
          ))
        )} 
      </section>

      {/* 🌟 [추가] 페이지네이션 버튼 렌더링 영역 */}
      {totalPages >= 1 && (
        <div className="flex justify-center items-center gap-2 mt-8 pt-4">
          {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
            <button 
              key={pageNum} 
              onClick={() => handlePageChange(pageNum)} 
              className={`w-8 h-8 rounded-full text-sm font-bold transition ${
                currentPage === pageNum 
                  ? "bg-blue-600 text-white" 
                  : "bg-gray-200 text-gray-600 hover:bg-gray-300"
              }`}
            >
              {pageNum}
            </button>
          ))}
        </div>
      )}
    </main>
  );
}