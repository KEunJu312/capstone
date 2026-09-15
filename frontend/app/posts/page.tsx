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
  is_notice: boolean; // 🛠️ 수정 1: is_notice 타입 추가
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

  // 🛠️ 수정 2: 공지사항 등록 여부와 현재 로그인한 유저 ID 상태 추가
  const [isNotice, setIsNotice] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<number>(0);

  const fetchPosts = useCallback(async (regionId: number | "all", query: string = "") => {
    try {
      let url = "http://127.0.0.1:8000/posts";
      const params = new URLSearchParams();
      
      if (regionId !== "all") params.append("region_id", String(regionId));
      if (query) params.append("search", query);
      
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;

      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        setPosts(data);
      }
    } catch (err) {
      console.error("게시글 불러오기 실패:", err);
    }
  }, []);

  useEffect(() => {
    const initData = async () => {
      const token = localStorage.getItem("token");
      setIsLoggedIn(!!token);

      try {
        const regRes = await fetch("http://127.0.0.1:8000/regions");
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
          // 🛠️ 수정 3: 토큰에서 현재 유저 ID를 뽑아내서 저장 (관리자 뱃지/체크박스 노출용)
          if (payload.sub) {
            setCurrentUserId(Number(payload.sub));
          }
        } catch (e) {
          console.error("토큰 파싱 에러", e);
        }
      }
      
      fetchPosts(defaultRegion);
    };
    initData();
  }, [fetchPosts]);

  const handleRegionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value === "all" ? "all" : Number(e.target.value);
    setSelectedRegion(val);
    fetchPosts(val);
  };

  const handleTabChange = (tabId: "ALL" | "GENERAL" | "ISSUE") => {
    setActiveTab(tabId);
    if (tabId === "GENERAL") setPostType("GENERAL");
    if (tabId === "ISSUE") setPostType("ISSUE");
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    if (!token) return;

    setLoading(true);
    try {
      const res = await fetch("http://127.0.0.1:8000/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        // 🛠️ 수정 4: 글 작성 시 is_notice 값도 백엔드로 함께 전송
        body: JSON.stringify({ title, content, post_type: postType, is_notice: isNotice }),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        setIsNotice(false); // 작성 완료 후 체크박스 초기화
        
        if (activeTab === "ALL") setPostType("GENERAL");
        
        fetchPosts(selectedRegion);
        setActiveTab("ALL");
      }
    } finally {
      setLoading(false);
    }
  };

  const filteredPosts = posts.filter(post => {
    if (activeTab === "ALL") return true;
    return post.post_type === activeTab;
  });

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
          fetchPosts(selectedRegion, searchQuery);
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
          
          {/* 🛠️ 수정 5: 관리자(ID 1)일 경우에만 공지사항 등록 체크박스 노출 */}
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
        {filteredPosts.length === 0 ? (
          <p className="text-gray-500 text-sm py-12 text-center bg-white rounded-xl border">해당 카테고리에 등록된 게시글이 없습니다.</p>
        ) : (
          filteredPosts.map(post => (
            <Link 
              href={`/posts/${post.id}`} 
              key={post.id} 
              // 🌟 공지사항일 경우 배경색(bg-purple-50)과 테두리를 다르게 주어 확연히 분리합니다.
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
    </main>
  );
}