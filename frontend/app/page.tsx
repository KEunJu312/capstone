"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number;
  region_id: number;
  created_at: string;
}

export default function HomePage() {
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);

  // 1. 로그인 여부 확인 및 게시글 목록 불러오기
  const fetchPosts = async () => {
    try {
      const res = await fetch("http://127.0.0.1:8000/posts");
      if (res.ok) {
        const data = await res.json();
        setPosts(data);
      }
    } catch (err) {
      console.error("게시글 불러오기 실패:", err);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("token");
    setIsLoggedIn(!!token);
    fetchPosts();
  }, []);

  // 2. 새 글 작성 (헤더에 JWT 토큰 첨부)
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");

    if (!token) {
      alert("로그인이 필요합니다.");
      router.push("/login");
      return;
    }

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
        fetchPosts(); // 새 글 등록 후 목록 갱신
      } else {
        const errorData = await res.json();
        alert(`글 작성 실패: ${errorData.detail || "오류가 발생했습니다."}`);
      }
    } catch (err) {
      console.error(err);
      alert("서버 연결 실패");
    } finally {
      setLoading(false);
    }
  };

  // 3. 로그아웃 처리
  const handleLogout = () => {
    localStorage.removeItem("token");
    setIsLoggedIn(false);
    alert("로그아웃되었습니다.");
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      {/* 상단 네비게이션 */}
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-xl font-bold text-blue-600">우리동네 ON</h1>
          <div>
            {isLoggedIn ? (
              <button
                onClick={handleLogout}
                className="text-sm bg-gray-200 hover:bg-gray-300 px-3 py-1.5 rounded-md"
              >
                로그아웃
              </button>
            ) : (
              <div className="space-x-2">
                <Link
                  href="/login"
                  className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-md"
                >
                  로그인
                </Link>
                <Link
                  href="/signup"
                  className="text-sm border border-gray-300 px-3 py-1.5 rounded-md hover:bg-gray-100"
                >
                  회원가입
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 메인 콘텐츠 영역 */}
      <main className="max-w-4xl mx-auto p-4 space-y-6">
        {/* 글 작성 폼 (로그인 시 노출) */}
        {isLoggedIn ? (
          <form
            onSubmit={handleCreatePost}
            className="bg-white p-6 rounded-lg shadow-sm border space-y-3"
          >
            <h2 className="text-lg font-bold">동네 소식 작성하기</h2>
            <input
              type="text"
              required
              placeholder="제목을 입력하세요"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <textarea
              required
              rows={3}
              placeholder="우리 동네 이웃들에게 전할 소식을 남겨보세요."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full border rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={loading}
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-semibold transition duration-150 disabled:bg-blue-300"
              >
                {loading ? "등록 중..." : "게시하기"}
              </button>
            </div>
          </form>
        ) : (
          <div className="bg-blue-50 border border-blue-200 text-blue-800 p-4 rounded-lg text-sm text-center">
            동네 소식을 작성하려면 먼저{" "}
            <Link href="/login" className="font-bold underline">
              로그인
            </Link>
            을 해주세요.
          </div>
        )}

        {/* 게시글 목록 */}
        <section className="space-y-4">
          <h2 className="text-lg font-bold">최신 동네 소식</h2>
          {posts.length === 0 ? (
            <p className="text-gray-500 text-sm py-8 text-center">
              아직 등록된 게시글이 없습니다. 첫 글을 작성해 보세요!
            </p>
          ) : (
            posts.map((post) => (
              <div
                key={post.id}
                className="bg-white p-5 rounded-lg shadow-sm border space-y-2"
              >
                <div className="flex justify-between items-start">
                  <h3 className="font-semibold text-gray-900 text-base">
                    {post.title}
                  </h3>
                  <span className="text-xs text-gray-400">
                    {new Date(post.created_at).toLocaleDateString()}
                  </span>
                </div>
                <p className="text-sm text-gray-700 whitespace-pre-line">
                  {post.content}
                </p>
              </div>
            ))
          )}
        </section>
      </main>
    </div>
  );
}