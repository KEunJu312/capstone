"use client";
import ActionButton from "@/app/components/ActionButton";

import Image from "next/image";
import { can } from "@/app/lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { readApiError, apiErrorMessage } from "@/app/lib/api";
import { formatApiDateTime } from "@/app/lib/date-time";
import CommentThread from "../../components/CommentThread";
import { rewardLabel } from "../../lib/activity-rewards";
import Modal from "../../components/Modal";
import VerificationNotice from "../../components/VerificationNotice";
import IssueWorkspace from "../../components/IssueWorkspace";

import { useEffect, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import ServiceIcon from "../../components/ServiceIcon";
import AuthorProfile from "../../components/AuthorProfile";
import MessageButton from "../../components/MessageButton";
import { postImageUrl } from "../../components/PostPreview";
import { useToast } from '@/app/components/ToastContext';

type History = { status: string; created_at: string | null; admin_memo?: string | null };
type RelatedVolunteer = { id: number; title: string; capacity: number; reward_point: number; reward_policy?: string };
interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number | null;
  is_owner?: boolean;
  region_id: number;
  post_type: string;
  issue_status: string | null;
  admin_memo: string | null;
  created_at: string;
  updated_at: string | null;
  is_notice: boolean;
  author_nickname?: string;
  author_profile_image_url?: string | null;
  like_count?: number;
  scrap_count?: number;
  image_url?: string | null;
}

export default function PostDetailPage({ params }: { params?: { id: string } } = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const postId = searchParams.get("id") || params?.id;
  const { showToast, requestText, confirmAction } = useToast();

  const [post, setPost] = useState<Post | null>(null);
  const [currentUserId, setCurrentUserId] = useState<number | 0>(0);
  const [isAdmin, setIsAdmin] = useState(false);
  const [requestError, setDetailError] = useState("");
  const detailError = !postId || !/^\d+$/.test(postId) ? "유효하지 않은 상세 주소입니다." : requestError;

  const [likeCount, setLikeCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState({ title: "", content: "" });

  const [adminStatusInput, setAdminStatusInput] = useState("REVIEW");
  const [adminMemoInput, setAdminMemoInput] = useState("");

  const [histories, setHistories] = useState<History[]>([]);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState("욕설/비방");
  const [reporting, setReporting] = useState(false);
  const [customReason, setCustomReason] = useState("");

  const [relatedVolunteers, setRelatedVolunteers] = useState<RelatedVolunteer[]>([]);
  const [isFollowing, setIsFollowing] = useState(false);
  const [scrapCount, setScrapCount] = useState(0);
  const [reactionPending, setReactionPending] = useState(false);


  const fetchData = useCallback(async () => {
    setDetailError("");
    try {
      const token = localStorage.getItem("token");
      const postRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(8000) });
      if (!postRes.ok) throw new Error("게시물을 찾을 수 없습니다.");
      const postData = await postRes.json();
      setPost(postData);
      setLikeCount(postData.like_count ?? 0);
      setScrapCount(postData.scrap_count ?? 0);
      setEditForm({ title: postData.title, content: postData.content });

      setAdminStatusInput(postData.issue_status || "REVIEW");
      setAdminMemoInput(postData.admin_memo || "");

      const reads = [
        { path: `like/status`, apply: (data: { like_count: number; liked: boolean }) => { setLikeCount(data.like_count); setIsLiked(data.liked); } },
        { path: "history", apply: (data: History[]) => setHistories(data) },
        { path: "volunteers", apply: (data: RelatedVolunteer[]) => setRelatedVolunteers(data) },
        { path: `follow/status`, apply: (data: { following: boolean; scrap_count?: number }) => { setIsFollowing(data.following); setScrapCount(data.scrap_count ?? 0); } },
      ];
      const results = await Promise.allSettled(reads.map(async ({ path, apply }) => {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/${path}`, { headers: localStorage.getItem("token") ? { Authorization: `Bearer ${localStorage.getItem("token")}` } : {}, signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error("추가 정보를 불러오지 못했습니다.");
        apply(await response.json());
      }));
      if (results.some(result => result.status === "rejected")) showToast("일부 정보를 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.", "info");
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "게시물을 불러오지 못했습니다.");
    }
  }, [postId, showToast]);

  useEffect(() => {
    const token = localStorage.getItem("token");

    //  [핵심 로직] 로그인 안 되어있으면 상세 페이지를 보여주지 않고 즉시 로그인 창으로 튕겨냅니다.
    if (!token) {
      showToast("상세 내용을 보려면 로그인이 필요합니다.", "info");
      router.replace("/login");
      return;
    }

    // 토큰 확인 후 ID 대기
    if (!postId || !/^\d+$/.test(postId)) {
      return;
    }

    fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { signal: AbortSignal.timeout(8000) })
      .then(async res => {
        if (!res.ok) throw new Error("Session unavailable");
        const data = await res.json();
        setCurrentUserId(data.id);
        setIsAdmin(can(data, "posts.moderate"));
        await fetchData();
      }).catch(() => { setIsAdmin(false); void fetchData(); });
  }, [postId, fetchData, router, showToast]);

  const handleDeletePost = async () => {
    try {
      let reason = "";

      //  관리자가 남의 글을 지울 때만 사유 묻기
      if (isAdmin && !post?.is_owner && currentUserId !== post?.user_id) {
        const input = (await requestText("삭제 사유는 작성자에게 안내됩니다.", "운영원칙 위반", { title: "게시물 삭제", confirmLabel: "삭제", danger: true, required: true }));
        if (input === null) return; // 취소 누르면 중단
        reason = input;
      } else {
        if (!(await confirmAction("게시물을 삭제하시겠습니까?", { title: "게시물 삭제", confirmLabel: "삭제", danger: true }))) return;
      }

      const token = localStorage.getItem("token");
      //  사유(reason)를 주소 뒤에 붙여서 서버로 전송
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}?reason=${encodeURIComponent(reason)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.ok || res.status === 204) {
        showToast("삭제되었습니다.", "success");
        router.push("/posts");
      } else showToast(await readApiError(res, "게시물을 삭제하지 못했습니다."), "error");
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  const handleUpdatePost = async () => {
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(editForm)
      });
      if (res.ok) {
        showToast("수정되었습니다.", "success");
        setIsEditing(false);
        fetchData();
      } else {
        showToast(await readApiError(res, "게시물을 수정하지 못했습니다."), "error");
      }
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  const handleAdminUpdate = async () => {
    try {
      if (!(await confirmAction("관리자 변경 사항을 적용하시겠습니까?"))) return;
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
        fetchData();
      } else {
        showToast(await readApiError(res, "상태를 변경하지 못했습니다."), "error");
      }
    } catch { showToast("서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", "error"); }
  };

  const handleReaction = async (kind: "like" | "follow") => {
    const token = localStorage.getItem("token");
    if (!token) return router.replace("/login");
    setReactionPending(true);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/${kind}`, {
        method: "POST", headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000),
      });
      if (response.status === 401) {
        localStorage.removeItem("token");
        window.dispatchEvent(new Event("auth-changed"));
        router.replace("/login");
        return;
      }
      if (!response.ok) throw new Error(await readApiError(response, "반영하지 못했습니다. 다시 시도해주세요."));
      const data = await response.json();
      if (kind === "like") { setIsLiked(data.liked); setLikeCount(data.like_count); }
      else { setIsFollowing(data.following); setScrapCount(data.scrap_count); }
    } catch (error) { showToast(error instanceof Error ? error.message : "서버와 연결할 수 없습니다.", "error"); }
    finally { setReactionPending(false); }
  };

  const handleReportSubmit = async () => {
    if (reporting) return;
    const token = localStorage.getItem("token");
    if (!token) return router.replace("/login");
    let finalReason = reportReason;
    if (reportReason === "기타") {
      if (!customReason.trim()) {
        return showToast("기타 상세 사유를 입력해 주세요.", "error");
      }
      finalReason = `기타: ${customReason}`;
    }

    setReporting(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts/${postId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ reason: finalReason }), signal: AbortSignal.timeout(8000)
      });

      const data = await res.json();
      if (res.ok) {
        showToast("신고가 정상 접수되었습니다. 관리자 검토 후 조치됩니다.", "success");
        setShowReportModal(false);
        setReportReason("욕설/비방");
        setCustomReason("");
      } else {
        showToast(apiErrorMessage(data, "신고를 접수하지 못했습니다.", res.status), "error");
      }
    } catch { showToast("신고를 접수하지 못했습니다. 잠시 후 다시 시도해 주세요.", "error"); }
    finally { setReporting(false); }
  };

  if (detailError) return (
    <div className="home-blue"><section className="home-shell home-card" role="alert">
      <h1>게시물을 불러오지 못했습니다.</h1><p>{detailError}</p>
      <button type="button" className="nav-auth mt-4" onClick={() => fetchData()}>다시 시도</button>
      <Link href="/posts" className="nav-auth ml-2">목록으로</Link>
    </section></div>
  );

  if (!post) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
      <p className="text-gray-500 font-bold">게시물을 불러오는 중입니다...</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F6F8] text-gray-800 pb-24 font-sans">
      <div className="detail-navigation-layout">
        <nav className="detail-return-rail" aria-label="목록 이동">
          <ActionButton variant="secondary" size="sm" label="목록으로 돌아가기" href={post.post_type === "ISSUE" ? "/posts?tab=ISSUE" : "/posts?tab=GENERAL"} className="detail-return-link" aria-label="목록으로 돌아가기" tooltip="목록으로 돌아가기">
            <span aria-hidden="true">←</span><span className="detail-return-label">목록으로 돌아가기</span>
          </ActionButton>
        </nav>
      <main className="max-w-[800px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
        <VerificationNotice />


        {isAdmin && post.post_type === 'ISSUE' && (
          <div className="issue-admin-panel ui-panel">
            <h3 className="font-extrabold mb-4 flex items-center gap-2"> 관리자 이슈 컨트롤 패널</h3>
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-bold text-gray-300 w-16">진행 상태</span>
                <select
                  className="min-w-0 max-w-full text-sm font-bold border border-gray-600 rounded-xl px-4 py-2.5 bg-gray-700 text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  value={adminStatusInput}
                  onChange={(e) => setAdminStatusInput(e.target.value)}
                >
                  <option value="REVIEW"> 검토 중</option>
                  <option value="PARTICIPATING"> 주민 참여 중</option>
                  <option value="RESOLVED"> 해결됨</option>
                </select>
              </div>
              <p className="text-sm text-gray-200">해결됨으로 변경하려면 개선 결과와 다른 참여자의 재확인이 필요합니다. <a className="underline" href="#issue-outcomes">활동 후 변화 확인하기</a></p>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-3">
                <span className="text-sm font-bold text-gray-300 w-16 pt-3">안내 메모</span>
                <textarea
                  className="flex-1 text-sm border border-gray-600 rounded-xl px-4 py-3 bg-gray-700 text-white resize-none focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={2}
                  placeholder="주민들에게 진행 상황을 알려주는 메모를 남겨주세요."
                  value={adminMemoInput}
                  onChange={(e) => setAdminMemoInput(e.target.value)}
                />
              </div>
              <div className="flex justify-end pt-2">
                <button
                  onClick={handleAdminUpdate}
                  className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-xl text-sm font-bold transition shadow-sm"
                >
                  변경 사항 저장
                </button>
              </div>
            </div>
          </div>
        )}

        <article className="post-detail-panel bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-gray-100">
          <div className="border-b border-gray-100 pb-6 mb-6">
            <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
            <div className="w-full min-w-0">
              <div className="flex items-center flex-wrap gap-2 mb-3">
                 {post.is_notice && (
                   <span className="text-[11px] font-black px-2.5 py-1 rounded-md notice-label shadow-sm">
                      공지사항
                   </span>
                 )}
                 <span className={`text-[11px] font-black px-2.5 py-1 rounded-md shadow-sm ${post.post_type === 'ISSUE' ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-blue-600'}`}>
                    {post.post_type === 'ISSUE' ? ' 생활 의견' : ' 동네 이야기'}
                 </span>
                 {post.post_type === 'ISSUE' && (
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md shadow-sm ${
                      post.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' :
                      post.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                    }`}>
                      {post.issue_status === 'RESOLVED' ? ' 해결됨' : post.issue_status === 'PARTICIPATING' ? ' 주민 참여 중' : ' 검토 중'}
                    </span>
                 )}
                 {post.is_notice && (
                    <span className="text-[11px] font-bold px-2.5 py-1 rounded-md bg-gray-900 text-white shadow-sm">
                       관리자
                    </span>
                  )}
              </div>

              {isEditing ? (
                <input
                  type="text"
                  value={editForm.title}
                  onChange={e => setEditForm({...editForm, title: e.target.value})}
                  className="w-full text-2xl font-black text-gray-900 mb-2 border border-gray-200 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 outline-none"
                />
              ) : (
                <h1 className="detail-page-title mb-3">{post.title}</h1>
              )}

            </div>

            {(post.is_owner || currentUserId === post.user_id || isAdmin) && (
              <div className="detail-owner-actions">
                {isEditing ? (
                  <>
                    <ActionButton onClick={handleUpdatePost} className="detail-action-button" type="button" variant="secondary" size="sm" label="저장" />
                    <ActionButton onClick={() => setIsEditing(false)} className="detail-action-button" type="button" variant="secondary" size="sm" label="취소" />
                  </>
                ) : (
                  <>
                    <ActionButton onClick={() => setIsEditing(true)} className="detail-action-button" type="button" variant="secondary" size="sm" label="수정" />
                    <ActionButton onClick={handleDeletePost} className="detail-action-button detail-action-danger" type="button" variant="destructive" size="sm" label="삭제" />
                  </>
                )}
              </div>
            )}
            </div>
            <div className="author-line">
              <AuthorProfile nickname={post.author_nickname} photo={post.author_profile_image_url} details={<><time>{new Date(/Z$|[+-]\d{2}:\d{2}$/.test(post.created_at) ? post.created_at : post.created_at + 'Z').toLocaleString('ko-KR', {year:"numeric", month:"numeric", day:"numeric", hour:"2-digit", minute:"2-digit"})}</time>{post.updated_at && <span>수정됨</span>}</>} />
              {!post.is_owner && currentUserId !== post.user_id && <MessageButton target={{type:"post", id:post.id, name:post.author_nickname || "동네 이웃"}} />}
            </div>
          </div>

          {post.post_type === 'ISSUE' && post.admin_memo && (
            <div className="bg-blue-50 border border-blue-100 p-6 mb-8 rounded-2xl relative overflow-hidden shadow-sm">
              <div className="absolute left-0 top-0 w-1.5 h-full bg-blue-500"></div>
              <h4 className="text-sm font-black text-blue-800 mb-2 flex items-center gap-2">
                 관리자 안내
              </h4>
              <p className="text-sm font-medium text-blue-800 whitespace-pre-wrap leading-relaxed">
                {post.admin_memo}
              </p>
            </div>
          )}

          <div className="text-gray-800 whitespace-pre-wrap leading-relaxed min-h-[150px] mb-10 text-[15px]">
            {isEditing ? (
              <textarea
                rows={8}
                value={editForm.content}
                onChange={e => setEditForm({...editForm, content: e.target.value})}
                className="w-full border border-gray-200 rounded-xl px-4 py-3 focus:ring-2 focus:ring-blue-500 outline-none resize-none"
              />
            ) : (
              post.content
            )}
          </div>

          {post.image_url && <Image unoptimized width={1200} height={800} className="post-full-image mb-8" src={postImageUrl(post.image_url)} alt={`${post.title} 첨부 사진`} />}

          <div className="pt-6 border-t border-gray-100 flex flex-wrap gap-4 justify-between items-center">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => handleReaction("like")} disabled={reactionPending} aria-pressed={isLiked}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all shadow-sm ${
                  isLiked ? "bg-red-50 border-red-200 text-red-600 hover:bg-red-100" : "bg-white border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50"
                }`}
              >
                <ServiceIcon name="heart" />
                <span className="font-bold text-sm">좋아요 {likeCount}</span>
              </button>

              {(
                <button
                  onClick={() => handleReaction("follow")} disabled={reactionPending} aria-pressed={isFollowing}
                  className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border transition-all shadow-sm ${
                    isFollowing ? "bg-yellow-50 border-yellow-300 text-yellow-700 font-black hover:bg-yellow-100" : "bg-white border-gray-200 text-gray-600 font-bold hover:border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  <ServiceIcon name="star" />
                  <span className="text-sm">스크랩 {scrapCount}</span>
                </button>
              )}
            </div>

            {currentUserId > 0 && !post.is_owner && currentUserId !== post.user_id && (
              <button
                onClick={() => setShowReportModal(true)}
                className="text-xs font-bold text-gray-400 hover:text-red-500 transition-colors underline flex-shrink-0"
              >
                 게시물 신고
              </button>
            )}
          </div>
        </article>

        {post.post_type === 'ISSUE' && !post.is_notice && <IssueWorkspace key={post.id} postId={post.id} onProgressChange={() => void fetchData()} />}

        {post.post_type === 'ISSUE' && histories.length > 0 && (
          <div className="bg-white p-8 rounded-2xl shadow-sm border border-gray-100">
            <h3 className="text-lg font-black text-gray-900 mb-6 flex items-center gap-2">
               이슈 처리 현황
            </h3>
            <div className="space-y-6 border-l-2 border-blue-100 ml-4 pl-6 relative">
              {histories.map((h, idx) => (
                <div key={idx} className="relative">
                  <div className="absolute -left-[31px] top-1 w-3 h-3 bg-blue-500 rounded-full border-[3px] border-white box-content shadow-sm"></div>
                  <div className="flex gap-3 items-center mb-2">
                    <span className={`text-[11px] font-black px-2.5 py-1 rounded-md shadow-sm ${
                      h.status === 'RESOLVED' ? 'bg-green-500 text-white' :
                      h.status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-200 text-gray-700'
                    }`}>
                      {h.status === 'RESOLVED' ? ' 해결됨' : h.status === 'PARTICIPATING' ? ' 참여 중' : ' 검토 중'}
                    </span>
                    <span className="text-xs text-gray-400 font-bold">
                      {formatApiDateTime(h.created_at)}
                    </span>
                  </div>
                  {h.admin_memo && (
                    <p className="text-sm font-medium text-gray-700 bg-gray-50 p-4 rounded-2xl border border-gray-100 mt-2 leading-relaxed">
                      {h.admin_memo}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {post.post_type === 'ISSUE' && relatedVolunteers.length > 0 && (
          <div className="bg-gradient-to-r from-emerald-50 to-green-50 border border-green-100 p-8 rounded-2xl shadow-sm">
            <h3 className="text-base font-black text-green-900 mb-5 flex items-center gap-2">
               이 문제와 관련된 참여활동이 진행 중입니다!
            </h3>
            <div className="space-y-3">
              {relatedVolunteers.map((vol) => (
                <div key={vol.id} className="bg-white p-5 rounded-2xl border border-green-100 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:shadow-md transition-all group">
                  <div>
                    <h4 className="font-extrabold text-gray-900 mb-1 group-hover:text-green-600 transition-colors">{vol.title}</h4>
                    <p className="text-xs font-bold text-gray-500">
                      모집 인원: {vol.capacity}명 <span className="mx-2 text-gray-300">|</span>
                      보상: <span className="text-green-600 font-black">{rewardLabel(vol)}</span>
                    </p>
                  </div>
                  <Link
                    href={`/volunteers/detail?id=${vol.id}`}
                    className="bg-green-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-green-700 shadow-sm transition-colors w-full sm:w-auto text-center"
                  >
                    참여하기
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        <CommentThread id={Number(postId)} />

        {showReportModal && <Modal title="게시물 신고" description="부적절한 사유를 선택해 주세요. 관리자가 검토한 뒤 조치합니다." dismissOnBackdrop={false} busy={reporting}
          onClose={() => { setShowReportModal(false); setReportReason("욕설/비방"); setCustomReason(""); }}
          footer={<><ActionButton type="button" isDisabled={reporting} className="ui-button ui-button-secondary" onClick={() => { setShowReportModal(false); setReportReason("욕설/비방"); setCustomReason(""); }} variant="secondary" label="취소" /><ActionButton type="button" isDisabled={reporting} className="ui-button ui-button-danger" onClick={handleReportSubmit} variant="destructive" label={reporting ? "접수 중…" : "신고 접수"} /></>}>
          <div className="account-form"><label>신고 사유<select value={reportReason} onChange={event => { setReportReason(event.target.value); if (event.target.value !== "기타") setCustomReason(""); }}>
            <option value="욕설/비방">욕설 및 타인 비방</option><option value="광고/홍보">상업적 광고 및 홍보</option><option value="부적절한 내용">부적절한 내용</option><option value="기타">기타 사유</option>
          </select></label>{reportReason === "기타" && <label>상세 사유<textarea rows={3} maxLength={1000} value={customReason} onChange={event => setCustomReason(event.target.value)} placeholder="어떤 문제가 있는지 설명해 주세요." /></label>}</div>
        </Modal>}
      </main>
      </div>
    </div>
  );
}
