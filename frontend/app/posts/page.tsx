"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";

interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number;
  region_id: number;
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
  
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);

  const fetchPosts = useCallback(async (regionId: number | "all") => {
    try {
      const url = regionId === "all" 
        ? "http://127.0.0.1:8000/posts" 
        : `http://127.0.0.1:8000/posts?region_id=${regionId}`;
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
        body: JSON.stringify({ title, content }),
      });

      if (res.ok) {
        setTitle("");
        setContent("");
        fetchPosts(selectedRegion);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="max-w-4xl mx-auto p-4 space-y-6 mt-6">
      {/* 지역 필터링 */}
      <div className="flex justify-between items-center">
        <h2 className="text-lg font-bold">동네 소식</h2>
        <select 
          value={selectedRegion} 
          onChange={handleRegionChange}
          className="border-gray-300 rounded-md text-sm focus:ring-blue-500 py-1.5 pl-3 pr-8"
        >
          <option value="all">전체 지역 보기</option>
          {regions.map(r => (
            <option key={r.id} value={r.id}>{r.name}</option>
          ))}
        </select>
      </div>

      {isLoggedIn && (
        <form onSubmit={handleCreatePost} className="bg-white p-4 rounded-lg shadow-sm border space-y-3">
          <input
            type="text"
            required
            placeholder="제목을 입력하세요"
            value={title}
            onChange={e => setTitle(e.target.value)}
            className="w-full border rounded-md px-3 py-2 text-sm"
          />
          <textarea
            required
            rows={2}
            placeholder="동네 이웃에게 전할 소식..."
            value={content}
            onChange={e => setContent(e.target.value)}
            className="w-full border rounded-md px-3 py-2 text-sm"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm"
            >
              {loading ? "등록 중..." : "게시하기"}
            </button>
          </div>
        </form>
      )}

      <section className="space-y-4">
        {posts.length === 0 ? (
          <p className="text-gray-500 text-sm py-8 text-center">해당 지역에 등록된 게시글이 없습니다.</p>
        ) : (
          posts.map(post => (
            <Link
              href={`/posts/${post.id}`}
              key={post.id}
              className="block bg-white p-5 rounded-lg shadow-sm border hover:border-blue-300 transition"
            >
              <div className="flex justify-between items-start mb-2">
                <h3 className="font-semibold text-gray-900">{post.title}</h3>
                <span className="text-xs text-gray-400">{new Date(post.created_at + 'Z').toLocaleDateString()}</span>
              </div>
              <p className="text-sm text-gray-600 line-clamp-2">{post.content}</p>
            </Link>
          ))
        )}
      </section>
    </main>
  );
}