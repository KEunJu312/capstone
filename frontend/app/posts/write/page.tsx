"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function PostWritePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 백엔드가 로그인한 유저만 글을 쓸 수 있게 막아두었으므로 토큰이 필요합니다.
    const token = localStorage.getItem("token");
    if (!token) {
      alert("로그인이 필요한 기능입니다.");
      router.push("/login");
      return;
    }

    try {
      const res = await fetch("http://127.0.0.1:8000/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`, // 로그인 토큰 전달
        },
        body: JSON.stringify({ title, content }), // Pydantic 스키마 형태에 맞춤
      });

      if (res.ok) {
        alert("게시글이 등록되었습니다.");
        router.push("/posts"); // 글 작성 완료 후 목록 페이지로 이동
      } else {
        const errorData = await res.json();
        alert(`등록 실패: ${errorData.detail}`);
      }
    } catch (error) {
      console.error("게시글 등록 중 에러:", error);
      alert("서버와 연결할 수 없습니다.");
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 p-8">
      <div className="max-w-2xl mx-auto bg-white p-8 rounded-xl shadow border">
        <div className="flex justify-between items-center mb-6 border-b pb-4">
          <h1 className="text-2xl font-bold">동네 소식 글쓰기</h1>
          <Link href="/posts" className="text-sm text-gray-500 hover:text-gray-800">
            취소
          </Link>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              제목
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="제목을 입력해 주세요."
              required
              className="w-full border border-gray-300 rounded-md px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-2">
              내용
            </label>
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
<<<<<<< HEAD
              placeholder="우리 동네 이웃과 나누고 싶은 소식을 적어주세요."
=======
              placeholder="우리 동네 이웃들과 나누고 싶은 소식을 적어주세요."
>>>>>>> main
              required
              rows={10}
              className="w-full border border-gray-300 rounded-md px-4 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
          </div>

          <button
            type="submit"
            className="w-full bg-blue-600 text-white font-semibold py-3 rounded-md hover:bg-blue-700 transition"
          >
            등록하기
          </button>
        </form>
      </div>
    </div>
  );
}