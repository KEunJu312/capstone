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

  const fetchPosts = useCallback(async (regionId: number | "all", query: string = "") => {
    try {
      // 기본 URL 구성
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

  // 1. 탭을 변경할 때마다 카테고리(postType)도 자동으로 맞춰주기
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
        body: JSON.stringify({ title, content, post_type: postType }),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        
        // 글 작성 완료 후 상태 초기화 (전체 탭일 땐 GENERAL 유지, 특정 탭일 땐 해당 탭 유형 유지)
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
        <form onSubmit={handleCreatePost} className="bg-white p-4 rounded-lg shadow-sm border space-y-3">
          <div className="flex gap-3">
            {/* 2. 현재 탭(activeTab)에 따라 보여주는 카테고리 옵션(option) 다르게 설정 */}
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
              className="flex-1 border rounded-md px-3 py-2 text-sm focus:ring-blue-500"
            />
          </div>
          <textarea
            required
            rows={3}
            placeholder={postType === "ISSUE" ? "우리 동네에 개선이 필요한 점이나 제안할 의견을 적어주세요." : "동네 이웃에게 전할 소식이나 질문을 적어주세요."}
            value={content}
            onChange={e => setContent(e.target.value)}
            className="w-full border rounded-md px-3 py-2 text-sm focus:ring-blue-500 resize-none"
          />
          <div className="flex justify-end">
            <button type="submit" disabled={loading} className="bg-blue-600 text-white px-5 py-2 rounded-md text-sm font-semibold hover:bg-blue-700">
              {loading ? "등록 중..." : "게시하기"}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-4">
        {filteredPosts.length === 0 ? (
          <p className="text-gray-500 text-sm py-12 text-center bg-white rounded-lg border">해당 카테고리에 등록된 게시글이 없습니다.</p>
        ) : (
          filteredPosts.map(post => (
            <Link href={`/posts/${post.id}`} key={post.id} className="block bg-white p-5 rounded-lg shadow-sm border hover:border-blue-300 transition">
              <div className="flex justify-between items-start mb-2">
                <div className="flex items-center gap-2">
                  <span className={`text-xs font-bold px-2 py-1 rounded ${post.post_type === 'ISSUE' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                    {post.post_type === 'ISSUE' ? '생활 의견' : '동네 이야기'}
                  </span>
                  <h3 className="font-semibold text-gray-900">{post.title}</h3>
                </div>
                <span className="text-xs text-gray-400">{new Date(post.created_at + 'Z').toLocaleDateString()}</span>
              </div>
              <p className="text-sm text-gray-600 line-clamp-2 mt-2">{post.content}</p>
            </Link>
          ))
        )}
      </section>
    </main>
  );
}