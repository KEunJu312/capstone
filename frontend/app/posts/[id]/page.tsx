"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";

interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number;
  region_id: number;
  created_at: string;
}

interface Comment {
  id: number;
  content: string;
  user_id: number;
  created_at: string;
}

export default function PostDetailPage() {
  const router = useRouter();
  const params = useParams();
  const postId = params.id;

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState("");
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  
  const [likeCount, setLikeCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);

  // 데이터 불러오기 함수
  const fetchData = useCallback(async (userId: number) => {
    try {
      // 1. 게시글 상세 조회
      const postRes = await fetch(`http://127.0.0.1:8000/posts/${postId}`);
      if (!postRes.ok) throw new Error("게시글을 찾을 수 없습니다.");
      setPost(await postRes.json());

      // 2. 댓글 목록 조회
      const commentsRes = await fetch(`http://127.0.0.1:8000/posts/${postId}/comments`);
      if (commentsRes.ok) setComments(await commentsRes.json());

      // 3. 좋아요 상태 및 개수 조회
      const likeRes = await fetch(`http://127.0.0.1:8000/posts/${postId}/like/status?user_id=${userId}`);
      if (likeRes.ok) {
        const likeData = await likeRes.json();
        setLikeCount(likeData.like_count);
        setIsLiked(likeData.liked);
      }
    } catch (err: any) {
      alert(err.message);
      router.push("/");
    }
  }, [postId, router]);

  useEffect(() => {
    if (!postId) return;
    
    let userId = 0;
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = Number(payload.sub);
        setCurrentUserId(userId);
      } catch (e) { console.error(e); }
    }
    
    fetchData(userId);
  }, [postId, fetchData]);

  // 글 삭제
  const handleDeletePost = async () => {
    if (!confirm("게시글을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/posts/${postId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok || res.status === 204) {
      alert("삭제되었습니다.");
      router.push("/");
    }
  };

  // 공감(좋아요) 토글
  const handleLikeToggle = async () => {
    const token = localStorage.getItem("token");
    if (!token) return alert("로그인이 필요합니다.");

    const res = await fetch(`http://127.0.0.1:8000/posts/${postId}/like`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    
    if (res.ok) {
      const data = await res.json();
      setIsLiked(data.liked);
      setLikeCount(data.like_count);
    }
  };

  // 댓글 작성
  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    if (!token) return alert("로그인이 필요합니다.");
    if (!newComment.trim()) return;

    const res = await fetch(`http://127.0.0.1:8000/posts/${postId}/comments`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ content: newComment })
    });

    if (res.ok) {
      setNewComment("");
      fetchData(currentUserId); // 댓글 목록 새로고침
    }
  };

  // 댓글 삭제
  const handleDeleteComment = async (commentId: number) => {
    if (!confirm("댓글을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    
    const res = await fetch(`http://127.0.0.1:8000/posts/comments/${commentId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok || res.status === 204) {
      fetchData(currentUserId); // 댓글 목록 새로고침
    }
  };

  if (!post) return <div className="p-8 text-center">로딩 중...</div>;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <header className="bg-white shadow-sm border-b sticky top-0 z-10">
        <div className="max-w-4xl mx-auto px-4 py-4 flex items-center gap-4">
          <Link href="/" className="text-gray-500 hover:text-gray-800">← 뒤로가기</Link>
          <h1 className="text-lg font-bold text-blue-600">우리동네 ON</h1>
        </div>
      </header>

      <main className="max-w-3xl mx-auto p-4 mt-6 space-y-6">
        {/* 본문 영역 */}
        <article className="bg-white p-8 rounded-xl shadow-sm border">
          <div className="flex justify-between items-start border-b pb-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-2">{post.title}</h1>
              <p className="text-sm text-gray-500">작성일: {new Date(post.created_at).toLocaleString()}</p>
            </div>
            {currentUserId === post.user_id && (
              <button onClick={handleDeletePost} className="text-sm bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-md">
                삭제
              </button>
            )}
          </div>
          
          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px]">
            {post.content}
          </div>

          {/* 공감(좋아요) 버튼 */}
          <div className="mt-8 pt-4 border-t flex justify-center">
            <button 
              onClick={handleLikeToggle}
              className={`flex items-center gap-2 px-6 py-2 rounded-full border transition ${
                isLiked ? "bg-red-50 border-red-200 text-red-500" : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"
              }`}
            >
              <span>{isLiked ? "❤️" : "🤍"}</span>
              <span className="font-semibold">공감 {likeCount}</span>
            </button>
          </div>
        </article>

        {/* 댓글 영역 */}
        <section className="bg-white p-8 rounded-xl shadow-sm border space-y-6">
          <h2 className="text-lg font-bold">댓글 {comments.length}</h2>

          {/* 댓글 입력 폼 */}
          {currentUserId > 0 ? (
            <form onSubmit={handleCreateComment} className="flex gap-2">
              <input 
                type="text" 
                value={newComment} 
                onChange={e => setNewComment(e.target.value)}
                placeholder="따뜻한 댓글을 남겨주세요." 
                className="flex-1 border border-gray-300 rounded-md px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button type="submit" className="bg-blue-600 text-white px-4 py-2 rounded-md text-sm font-semibold hover:bg-blue-700">
                등록
              </button>
            </form>
          ) : (
            <div className="bg-gray-100 p-4 text-center text-sm text-gray-500 rounded-md">
              댓글을 작성하려면 로그인이 필요합니다.
            </div>
          )}

          {/* 댓글 목록 */}
          <div className="space-y-4">
            {comments.map(comment => (
              <div key={comment.id} className="border-b border-gray-100 pb-4 last:border-0">
                <div className="flex justify-between items-start mb-1">
                  <div className="flex gap-2 items-center">
                    <span className="font-semibold text-sm">익명 주민</span>
                    <span className="text-xs text-gray-400">{new Date(comment.created_at).toLocaleString()}</span>
                  </div>
                  {currentUserId === comment.user_id && (
                    <button onClick={() => handleDeleteComment(comment.id)} className="text-xs text-red-400 hover:text-red-600">
                      삭제
                    </button>
                  )}
                </div>
                <p className="text-sm text-gray-700">{comment.content}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}