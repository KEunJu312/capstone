"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { useToast } from '@/app/components/ToastContext';

// 🌟 백엔드 응답 스키마에 맞춰 불필요한 is_admin 제거
interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number;
  region_id: number;
  post_type: string;
  issue_status: string | null;
  admin_memo: string | null;
  created_at: string;
  updated_at: string | null;
  is_notice: boolean;
}

interface Comment {
  id: number;
  content: string;
  user_id: number;
  created_at: string;
}

export default function PostDetailPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const postId = searchParams.get("id");
  const { showToast } = useToast();

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [newComment, setNewComment] = useState("");
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  
  // 🌟 [추가] 관리자 여부 상태
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [likeCount, setLikeCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", content: "" });

  const [adminStatusInput, setAdminStatusInput] = useState("REVIEW");
  const [adminMemoInput, setAdminMemoInput] = useState("");

  const [histories, setHistories] = useState<any[]>([]);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState("욕설/비방");
  const [customReason, setCustomReason] = useState("");

  const [relatedVolunteers, setRelatedVolunteers] = useState<any[]>([]);
  const [isFollowing, setIsFollowing] = useState(false);

  const fetchData = useCallback(async (userId: number) => {
    try {
      const postRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}`);
      if (!postRes.ok) throw new Error("게시글을 찾을 수 없습니다.");
      const postData = await postRes.json();
      setPost(postData);
      setEditForm({ title: postData.title, content: postData.content });
      
      setAdminStatusInput(postData.issue_status || "REVIEW");
      setAdminMemoInput(postData.admin_memo || "");

      const commentsRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/comments`);
      if (commentsRes.ok) setComments(await commentsRes.json());

      const likeRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/like/status?user_id=${userId}`);
      if (likeRes.ok) {
        const likeData = await likeRes.json();
        setLikeCount(likeData.like_count);
        setIsLiked(likeData.liked);
      }

      const historyRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/history`);
      if (historyRes.ok) setHistories(await historyRes.json());

      const volRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/volunteers`);
      if (volRes.ok) {
        setRelatedVolunteers(await volRes.json());
      }

      if (userId > 0) {
        const followRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/follow/status?user_id=${userId}`);
        if (followRes.ok) {
          const followData = await followRes.json();
          setIsFollowing(followData.following);
        }
      }

    } catch (err: any) {
      showToast(err.message, "error");
      router.push("/");
    }
  }, [postId, router, showToast]);

  useEffect(() => {
    if (!postId) return;
    
    let userId = 0;
    const token = localStorage.getItem("token");
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        userId = Number(payload.sub);
        setCurrentUserId(userId);

        // 🌟 [추가] 백엔드에서 정확한 관리자 정보 가져오기
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${token}` }
        })
        .then(res => res.ok ? res.json() : null)
        .then(data => {
          if (data) setIsAdmin(data.is_admin === true || data.email === 'admin@test.com');
        });
      } catch (e) { console.error(e); }
    }
    fetchData(userId);
  }, [postId, fetchData]);

  const handleDeletePost = async () => {
    if (!confirm("게시글을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok || res.status === 204) {
      showToast("삭제되었습니다.", "success");
      router.push("/posts");
    }
  };

  const handleUpdatePost = async () => {
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(editForm)
    });
    if (res.ok) {
      showToast("수정되었습니다.", "success");
      setIsEditing(false);
      fetchData(currentUserId);
    } else {
      showToast("수정에 실패했습니다.", "error");
    }
  };

  const handleAdminUpdate = async () => {
    if (!confirm("관리자 변경 사항을 적용하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ 
        status: adminStatusInput, 
        admin_memo: adminMemoInput 
      })
    });
    
    if (res.ok) {
      showToast("이슈 상태와 메모가 업데이트되었습니다.", "success");
      fetchData(currentUserId);
    } else {
      showToast("상태 변경에 실패했습니다. (관리자 권한 필요)", "error");
    }
  };

  const handleLikeToggle = async () => {
    const token = localStorage.getItem("token");
    if (!token) return showToast("로그인이 필요합니다.", "info");

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/like`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    
    if (res.ok) {
      const data = await res.json();
      setIsLiked(data.liked);
      setLikeCount(data.like_count);
    }
  };

  const handleFollowToggle = async () => {
    const token = localStorage.getItem("token");
    if (!token) return showToast("로그인이 필요합니다.", "info");

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/follow`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });
    
    if (res.ok) {
      const data = await res.json();
      setIsFollowing(data.following);
      if (data.following) {
        showToast("이 이슈를 팔로우했습니다. 진행 상황을 알림으로 받습니다!", "success");
      }
    }
  };

  const handleCreateComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    if (!token) return showToast("로그인이 필요합니다.", "info");
    if (!newComment.trim()) return;

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ content: newComment })
    });

    if (res.ok) {
      setNewComment("");
      fetchData(currentUserId);
    }
  };

  const handleDeleteComment = async (commentId: number) => {
    if (!confirm("댓글을 삭제하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/comments/${commentId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok || res.status === 204) fetchData(currentUserId);
  };

  const handleReportSubmit = async () => {
    const token = localStorage.getItem("token");
    if (!token) return showToast("로그인이 필요합니다.", "info");

    let finalReason = reportReason;
    if (reportReason === "기타") {
      if (!customReason.trim()) {
        return showToast("기타 상세 사유를 입력해 주세요.", "error");
      }
      finalReason = `기타: ${customReason}`;
    }

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/report`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: finalReason })
    });

    const data = await res.json();
    if (res.ok) {
      showToast("신고가 정상 접수되었습니다. 관리자 검토 후 조치됩니다.", "success");
      setShowReportModal(false);
      setReportReason("욕설/비방");
      setCustomReason("");
    } else {
      showToast(data.detail || "신고 처리에 실패했습니다.", "error");
    }
  };

  if (!post) return <div className="p-8 text-center">로딩 중...</div>;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <main className="max-w-3xl mx-auto p-4 mt-6 space-y-6">
        
        {/* 🌟 [수정됨] 하드코딩 제거: isAdmin 검사 */}
        {isAdmin && post.post_type === 'ISSUE' && (
          <div className="bg-gray-800 text-white p-5 rounded-xl shadow-sm mb-2">
            <h3 className="font-bold mb-4 flex items-center gap-2">🛠 관리자 이슈 컨트롤 패널</h3>
            <div className="flex flex-col gap-4">
              <div className="flex items-center gap-3">
                <span className="text-sm text-gray-300 w-16">진행 상태</span>
                <select
                  className="text-sm border border-gray-600 rounded px-3 py-1.5 bg-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={adminStatusInput}
                  onChange={(e) => setAdminStatusInput(e.target.value)}
                >
                  <option value="REVIEW">👀 검토 중</option>
                  <option value="PARTICIPATING">🏃 주민 참여 중</option>
                  <option value="RESOLVED">✅ 해결됨</option>
                </select>
              </div>
              <div className="flex items-start gap-3">
                <span className="text-sm text-gray-300 w-16 pt-2">안내 메모</span>
                <textarea
                  className="flex-1 text-sm border border-gray-600 rounded px-3 py-2 bg-gray-700 text-white resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={2}
                  placeholder="주민들에게 진행 상황을 알려주는 메모를 남겨주세요."
                  value={adminMemoInput}
                  onChange={(e) => setAdminMemoInput(e.target.value)}
                />
              </div>
              <div className="flex justify-end pt-2">
                <button
                  onClick={handleAdminUpdate}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded-lg text-sm font-semibold transition"
                >
                  변경 사항 저장
                </button>
              </div>
            </div>
          </div>
        )}

        <article className="bg-white p-8 rounded-xl shadow-sm border">
          <div className="flex justify-between items-start border-b pb-4 mb-6">
            <div className="w-full mr-4">
              <div className="flex items-center gap-2 mb-3">
                 {post.is_notice && (
                   <span className="text-xs font-extrabold px-2 py-1 rounded bg-purple-100 text-purple-700 border border-purple-200">
                     📢 공지사항
                   </span>
                 )}
                 <span className={`text-xs font-bold px-2 py-1 rounded ${post.post_type === 'ISSUE' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                    {post.post_type === 'ISSUE' ? '생활 의견' : '동네 이야기'}
                 </span>
                 {post.post_type === 'ISSUE' && (
                    <span className="text-xs font-bold px-2 py-1 rounded bg-gray-100 text-gray-700 border">
                      상태: {post.issue_status === 'RESOLVED' ? '✅ 해결됨' : post.issue_status === 'PARTICIPATING' ? '🏃 주민 참여 중' : '👀 검토 중'}
                    </span>
                 )}
                 {/* 🌟 [수정됨] 존재하지 않는 post.is_admin 대신 다른 컴포넌트와 통일하여 post.is_notice 확인 */}
                 {post.is_notice && (
                    <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-gray-800 text-white shadow-sm">
                      👑 관리자
                    </span>
                  )}
              </div>

              {isEditing ? (
                <input 
                  type="text" 
                  value={editForm.title} 
                  onChange={e => setEditForm({...editForm, title: e.target.value})} 
                  className="w-full text-2xl font-bold text-gray-900 mb-2 border border-gray-300 rounded px-2 py-1"
                />
              ) : (
                <h1 className="text-2xl font-bold text-gray-900 mb-2">{post.title}</h1>
              )}
              
              <div className="text-sm text-gray-500 flex items-center">
                <span>작성일: {new Date(post.created_at + 'Z').toLocaleString('ko-KR')}</span>
                {post.updated_at && (
                  <span className="ml-2 text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded font-medium">
                    (수정됨: {new Date(post.updated_at + 'Z').toLocaleString('ko-KR')})
                  </span>
                )}
              </div>
            </div>
            
            {/* 🌟 [수정됨] 글 작성자 본인이거나 관리자(isAdmin)일 경우 삭제/수정 버튼 보이기 */}
            {(currentUserId === post.user_id || isAdmin) && (
              <div className="flex gap-2 flex-shrink-0">
                {isEditing ? (
                  <>
                    <button onClick={handleUpdatePost} className="text-sm bg-blue-50 text-blue-600 border border-blue-200 px-3 py-1.5 rounded-md hover:bg-blue-100">저장</button>
                    <button onClick={() => setIsEditing(false)} className="text-sm bg-gray-50 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-md hover:bg-gray-100">취소</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setIsEditing(true)} className="text-sm bg-gray-50 text-gray-600 border border-gray-200 px-3 py-1.5 rounded-md hover:bg-gray-100">수정</button>
                    <button onClick={handleDeletePost} className="text-sm bg-red-50 text-red-600 border border-red-200 px-3 py-1.5 rounded-md hover:bg-red-100">삭제</button>
                  </>
                )}
              </div>
            )}
          </div>
          
          {post.post_type === 'ISSUE' && post.admin_memo && (
            <div className="bg-blue-50 border-l-4 border-blue-500 p-5 mb-6 rounded-r-lg">
              <h4 className="text-sm font-bold text-blue-800 mb-2 flex items-center gap-2">
                📢 관리자 안내
              </h4>
              <p className="text-sm text-blue-800 whitespace-pre-wrap leading-relaxed">
                {post.admin_memo}
              </p>
            </div>
          )}

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[120px] mb-8">
            {isEditing ? (
              <textarea 
                rows={6} 
                value={editForm.content} 
                onChange={e => setEditForm({...editForm, content: e.target.value})} 
                className="w-full border border-gray-300 rounded-md px-3 py-2" 
              />
            ) : (
              post.content
            )}
          </div>

          <div className="pt-4 border-t flex justify-between items-center">
            <div className="flex items-center gap-3">
              <button 
                onClick={handleLikeToggle}
                className={`flex items-center gap-2 px-6 py-2 rounded-full border transition ${
                  isLiked ? "bg-red-50 border-red-200 text-red-500" : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"
                }`}
              >
                <span>{isLiked ? "❤️" : "🤍"}</span>
                <span className="font-semibold">공감 {likeCount}</span>
              </button>

              {(post.post_type === 'ISSUE' || post.is_notice) && (
                <button 
                  onClick={handleFollowToggle}
                  className={`flex items-center gap-2 px-6 py-2 rounded-full border transition ${
                    isFollowing ? "bg-yellow-50 border-yellow-300 text-yellow-700 font-bold" : "bg-white border-gray-300 text-gray-600 hover:bg-gray-50"
                  }`}
                >
                  <span>{isFollowing ? "⭐" : "☆"}</span>
                  <span className="font-semibold">{isFollowing ? "팔로잉" : "이슈 팔로우"}</span>
                </button>
              )}
            </div>

            {currentUserId > 0 && currentUserId !== post.user_id && (
              <button 
                onClick={() => setShowReportModal(true)}
                className="text-xs text-gray-400 hover:text-red-500 transition underline flex-shrink-0"
              >
                🚨 게시글 신고
              </button>
            )}
          </div>
        </article>

        {post.post_type === 'ISSUE' && histories.length > 0 && (
          <div className="bg-white p-6 rounded-xl shadow-sm border">
            <h3 className="text-base font-bold text-gray-800 mb-5 flex items-center gap-2">
              📋 이슈 처리 현황
            </h3>
            <div className="space-y-4 border-l-2 border-blue-100 ml-2 pl-4">
              {histories.map((h, idx) => (
                <div key={idx} className="relative">
                  <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 bg-blue-500 rounded-full border-2 border-white box-content"></div>
                  <div className="flex gap-3 items-center mb-1">
                    <span className={`text-xs font-bold px-2 py-0.5 rounded ${
                      h.status === 'RESOLVED' ? 'bg-green-100 text-green-700' : 
                      h.status === 'PARTICIPATING' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
                    }`}>
                      {h.status === 'RESOLVED' ? '✅ 해결됨' : h.status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}
                    </span>
                    <span className="text-xs text-gray-400 font-medium">
                      {new Date(h.created_at + 'Z').toLocaleString('ko-KR')}
                    </span>
                  </div>
                  {h.admin_memo && (
                    <p className="text-sm text-gray-600 bg-gray-50 p-3 rounded-lg border border-gray-100 mt-2">
                      {h.admin_memo}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {post.post_type === 'ISSUE' && relatedVolunteers.length > 0 && (
          <div className="bg-green-50 border border-green-200 p-6 rounded-xl shadow-sm">
            <h3 className="text-base font-bold text-green-900 mb-4 flex items-center gap-2">
              🌱 이 문제와 관련된 참여활동이 진행 중입니다!
            </h3>
            <div className="space-y-3">
              {relatedVolunteers.map((vol) => (
                <div key={vol.id} className="bg-white p-4 rounded-lg border border-green-100 flex justify-between items-center hover:shadow-md transition">
                  <div>
                    <h4 className="font-bold text-gray-900 mb-1">{vol.title}</h4>
                    <p className="text-xs text-gray-500">
                      모집 인원: {vol.capacity}명 <span className="mx-1">|</span> 
                      보상: <span className="text-blue-600 font-bold">{vol.reward_point}P</span>
                    </p>
                  </div>
                  <Link 
                    href={`/volunteers/${vol.id}`} 
                    className="bg-green-600 text-white px-4 py-2 rounded-md text-sm font-semibold hover:bg-green-700 transition"
                  >
                    참여하기
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        <section className="bg-white p-8 rounded-xl shadow-sm border space-y-6">
          <h2 className="text-lg font-bold">댓글 {comments.length}</h2>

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

          <div className="space-y-4">
            {comments.map(comment => (
              <div key={comment.id} className="border-b border-gray-100 pb-4 last:border-0">
                <div className="flex justify-between items-start mb-1">
                  <div className="flex gap-2 items-center">
                    <span className="font-semibold text-sm">익명 주민</span>
                    <span className="text-xs text-gray-400">{new Date(comment.created_at + 'Z').toLocaleString('ko-KR')}</span>
                  </div>
                  {/* 🌟 [수정됨] 댓글 작성자 본인이거나 관리자(isAdmin)일 경우 삭제 버튼 보이기 */}
                  {(currentUserId === comment.user_id || isAdmin) && (
                    <button onClick={() => handleDeleteComment(comment.id)} className="text-xs text-red-400 hover:text-red-600">삭제</button>
                  )}
                </div>
                <p className="text-sm text-gray-700">{comment.content}</p>
              </div>
            ))}
          </div>
        </section>
        
        {showReportModal && (
          <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
            <div className="bg-white p-6 rounded-xl max-w-sm w-full space-y-4 shadow-xl">
              <h3 className="font-bold text-lg text-gray-900">🚨 게시글 신고</h3>
              <p className="text-xs text-gray-500">부적절한 게시글 사유를 선택해 주세요. 관리자 검토 후 조치됩니다.</p>
              
              <select 
                value={reportReason} 
                onChange={(e) => {
                  setReportReason(e.target.value);
                  if (e.target.value !== "기타") setCustomReason("");
                }}
                className="w-full border border-gray-300 rounded-md p-2 text-sm focus:ring-blue-500"
              >
                <option value="욕설/비방">욕설 및 타인 비방</option>
                <option value="광고/홍보">상업적 광고 및 홍보글</option>
                <option value="부적절한 내용">공공질서에 어긋나는 부적절한 내용</option>
                <option value="기타">기타 사유</option>
              </select>

              {reportReason === "기타" && (
                <input
                  type="text"
                  placeholder="어떤 문제가 있는지 짧게 설명해 주세요."
                  value={customReason}
                  onChange={(e) => setCustomReason(e.target.value)}
                  className="w-full border border-gray-300 rounded-md p-2 text-sm focus:ring-blue-500 mt-2"
                  autoFocus
                />
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button 
                  onClick={() => {
                    setShowReportModal(false);
                    setReportReason("욕설/비방");
                    setCustomReason("");
                  }}
                  className="px-4 py-2 text-sm bg-gray-100 text-gray-600 rounded-md hover:bg-gray-200"
                >
                  취소
                </button>
                <button 
                  onClick={handleReportSubmit}
                  className="px-4 py-2 text-sm bg-red-600 text-white rounded-md hover:bg-red-700 font-semibold"
                >
                  신고 접수
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}