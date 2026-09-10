"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

interface Post {
  id: number;
  title: string;
  user_id: number;
  created_at: string;
}

export default function PostsPage() {
  const [posts, setPosts] = useState<Post[]>([]);

  useEffect(() => {
    // 백엔드 API에서 게시글 목록 조회 (지역이 하나이므로 파라미터 생략)
    const fetchPosts = async () => {
      try {
        const res = await fetch("http://127.0.0.1:8000/posts");
        if (res.ok) {
          const data = await res.json();
          setPosts(data);
        }
      } catch (error) {
        console.error("게시글을 불러오는 중 오류 발생:", error);
      }
    };

    fetchPosts();
  }, []);

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-6">우리동네 소식</h1>
      
      <div className="flex flex-col gap-4">
        {posts.map((post) => (
          <Link href={`/posts/${post.id}`} key={post.id}>
            <div className="border p-4 rounded shadow hover:bg-gray-50 cursor-pointer">
              <h2 className="text-lg font-semibold">{post.title}</h2>
              <p className="text-sm text-gray-500">
                작성일: {new Date(post.created_at).toLocaleDateString()}
              </p>
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-6">
        <Link href="/posts/write">
          <button className="bg-blue-500 text-white px-4 py-2 rounded">
            글쓰기
          </button>
        </Link>
      </div>
    </div>
  );
}