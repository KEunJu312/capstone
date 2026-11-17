"use client";
import ActionButton from "@/app/components/ActionButton";

import Image from "next/image";
import { can } from "@/app/lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { readApiError, fetchCurrentUser } from "@/app/lib/api";
import ContentLoading from "../components/ContentLoading";
import VerificationNotice from "../components/VerificationNotice";
import IssueBriefFields, { emptyIssueBrief } from "../components/IssueBriefFields";

import { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import NewsBoard from "../components/NewsBoard";
import PostPreview from "../components/PostPreview";
import RegionPicker from "../components/RegionPicker";
import ServiceTitle, { ServiceMascot } from "../components/ServiceTitle";
import Modal from "../components/Modal";
import { shortRegion, readBrowseRegion, saveBrowseRegion, type RegionFilter } from "../lib/region";

interface Post {
  id: number;
  title: string;
  content: string;
  user_id: number | null;
  region_id: number;
  region_name?: string;
  post_type: string;
  issue_status: string | null;
  created_at: string;
  is_notice: boolean;
  author_nickname?: string;
  like_count?: number;
  scrap_count?: number;
  comment_count?: number;
  image_url?: string | null;
}

interface Region {
  id: number;
  name: string;
}

export default function PostsPage() {
  const router = useRouter();
  const [posts, setPosts] = useState<Post[]>([]);
  const [regions, setRegions] = useState<Region[]>([]);
  const [selectedRegion, setSelectedRegion] = useState<RegionFilter>("all");
  const [regionReady, setRegionReady] = useState(false);
  const [previousRegion, setPreviousRegion] = useState({ district: "기흥구" });
  
  const [activeTab, setActiveTab] = useState<"ALL" | "GENERAL" | "ISSUE" | "NEWS">("ALL");

  const [searchQuery, setSearchQuery] = useState("");
  const [newsSearch, setNewsSearch] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Publish the allocated browser resource; cleanup revokes exactly this URL.
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  const [postType, setPostType] = useState("GENERAL"); 
  const [issueBrief, setIssueBrief] = useState(emptyIssueBrief);
  const [includeBrief, setIncludeBrief] = useState(false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(false);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isNotice, setIsNotice] = useState(false);
  const [, setCurrentUserId] = useState<number>(0);
  const [isAdmin, setIsAdmin] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [isFetching, setIsFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const request = useRef<AbortController | null>(null);
  const [statusFilter, setStatusFilter] = useState("");
  const statusFilterRef = useRef("");

  const fetchPosts = useCallback(async (regionId: RegionFilter, tab: "ALL" | "GENERAL" | "ISSUE" | "NEWS", query: string = "", page: number = 1) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (tab === "NEWS") { setIsFetching(false); return; }
    setIsFetching(true);
    setError(null);
    
    try {
      let url = `${process.env.NEXT_PUBLIC_API_URL}/posts`;
      const params = new URLSearchParams();
      if (tab === "ISSUE" && statusFilterRef.current) params.set("issue_status", statusFilterRef.current);
      
      params.set("city", "용인시");
      if (typeof regionId === "object") {
        params.set("district", regionId.district);
      }
      if (tab !== "ALL") params.append("post_type", tab); 
      if (query) params.append("search", query);
      
      params.append("page", String(page));
      params.append("page_size", "10");
      
      const queryString = params.toString();
      if (queryString) url += `?${queryString}`;

      const res = await fetch(url, { headers: localStorage.getItem("token") ? { Authorization: `Bearer ${localStorage.getItem("token")}` } : {}, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]) });
      if (res.ok) {
        const data = await res.json();
        if (controller.signal.aborted) return;
        setPosts(data.items);
        setTotalPages(data.total_pages);
        setCurrentPage(data.current_page);
      } else {
        setError("데이터를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.");
      }
    } catch {
      if (controller.signal.aborted) return;
      setError("서버 응답이 지연되거나 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      if (!controller.signal.aborted) setIsFetching(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const initData = async () => {
      const requestedTab = new URLSearchParams(window.location.search).get("tab");
      const initialTab = requestedTab === "GENERAL" || requestedTab === "ISSUE" || requestedTab === "NEWS" ? requestedTab : "ALL";
      setActiveTab(initialTab);
      if (initialTab === "GENERAL" || initialTab === "ISSUE") setPostType(initialTab);
      const token = localStorage.getItem("token");
      setIsLoggedIn(!!token);
      let availableRegions: Region[] = [];

      const [regionResult, userResult] = await Promise.allSettled([
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/regions`, { signal: AbortSignal.timeout(5000) }),
        token ? fetchCurrentUser(token) : Promise.resolve(null),
      ]);
      if (!active) return;
      try {
        const regRes = regionResult.status === "fulfilled" ? regionResult.value : null;
        if (regRes?.ok) {
          const regData = await regRes.json();
          if (!active) return;
          setRegions(regData);
          availableRegions = regData;
        }
      } catch (err) {
        console.error(err);
      }

      let defaultRegion: RegionFilter = "all";
      if (token) {
        try {
          const userRes = userResult.status === "fulfilled" ? userResult.value : null;
          if (!userRes) throw new Error("회원 정보를 불러오지 못했습니다.");
          if (userRes.status === 401) {
            localStorage.removeItem("token");
            setIsLoggedIn(false);
            window.dispatchEvent(new Event("auth-changed"));
          } else if (userRes.ok) {
            const userData = await userRes.json();
            if (!active) return;
            setIsAdmin(can(userData, "posts.moderate"));
            setCurrentUserId(userData.id);
            const district = availableRegions.find(region => region.id === userData.region_id)?.name.match(/기흥구|수지구|처인구/)?.[0];
            if (district) {
              defaultRegion = { district };
            }
          }
        } catch { setIsLoggedIn(false); }
      }
      if (!active) return;
      const saved = readBrowseRegion(defaultRegion);
      setPreviousRegion(saved.previous);
      setRegionReady(true);
      // A filter chosen while account data loads takes precedence over initialization.
      if (request.current) return;
      setSelectedRegion(saved.selected);
      fetchPosts(saved.selected, initialTab, "", 1);
    };
    initData();
    return () => { active = false; request.current?.abort(); };
  }, [fetchPosts]);

  const handleRegionChange = (area: RegionFilter) => {
    saveBrowseRegion(area, previousRegion);
    if (area !== "all") setPreviousRegion(area);
    setSelectedRegion(area);
    fetchPosts(area, activeTab, searchQuery, 1);
  };
  const regionLabel = selectedRegion === "all" ? "용인시 전체"
    : selectedRegion.district;

  const handleTabChange = (tabId: "ALL" | "GENERAL" | "ISSUE" | "NEWS") => {
    setActiveTab(tabId);
    if (tabId === "NEWS") setNewsSearch(searchQuery.trim());
    setIsFormOpen(false);
    const url = new URL(window.location.href); url.searchParams.set("tab", tabId); window.history.replaceState(null, "", url);
    if (tabId === "GENERAL") setPostType("GENERAL");
    if (tabId === "ISSUE") setPostType("ISSUE");
    fetchPosts(selectedRegion, tabId, searchQuery, 1); 
  };

  const handlePageChange = (page: number) => {
    fetchPosts(selectedRegion, activeTab, searchQuery, page);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const token = localStorage.getItem("token");
    if (!token) return;

    setLoading(true);
    setSubmitError("");
    try {
      const payload = { title, content, post_type: postType, is_notice: isAdmin ? isNotice : false, is_anonymous: isAnonymous,
        ...(postType === "ISSUE" && !(isAdmin && isNotice) && includeBrief ? { issue_brief: issueBrief } : {}) };
      const body = new FormData();
      if (photo) {
        for (const [key, value] of Object.entries(payload)) body.append(key, typeof value === "object" ? JSON.stringify(value) : String(value));
        body.append("file", photo);
      }
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/posts${photo ? "/with-image" : ""}`, {
        method: "POST", headers: photo ? { Authorization: `Bearer ${token}` } : { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: photo ? body : JSON.stringify(payload), signal: AbortSignal.timeout(photo ? 30000 : 8000),
      });

      if (res.ok) {
        const created = await res.json();
        setTitle("");
        setContent("");
        setIssueBrief(emptyIssueBrief);
        setIncludeBrief(false);
        setPhoto(null);
        setIsNotice(false); 
        
        if (activeTab === "ALL") setPostType("GENERAL");
        
        setIsFormOpen(false); 
        if (postType === "ISSUE" && !payload.is_notice && Number.isInteger(created.id) && created.id > 0) {
          router.push(`/posts/detail?id=${created.id}`);
        } else fetchPosts(selectedRegion, activeTab, searchQuery, 1);
      } else {
        setSubmitError(await readApiError(res, "게시물을 등록하지 못했습니다. 입력 내용을 확인해주세요."));
      }
    } catch { setSubmitError("서버와 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6F8] pb-20 font-sans">
      <main className="service-page-main posts-page">
        <VerificationNotice />
        
        <header className="board-heading">
          <ServiceTitle icon="article">{regionLabel} 동네 소식</ServiceTitle>
          <aside className="board-region" aria-label="조회 지역 설정">
          <p className="board-region-label">조회 지역</p>
          <p className="board-region-current">{regionLabel}</p>
          <RegionPicker currentName={previousRegion.district} onSelect={handleRegionChange} />
          <button type="button" className="nav-auth" aria-pressed={selectedRegion === "all"}
            onClick={() => handleRegionChange(selectedRegion === "all" ? previousRegion : "all")}>
            {selectedRegion === "all" ? `${previousRegion.district}만 보기` : "용인시 전체 보기"}
          </button>
          <ServiceMascot className="board-region-art" icon="article" />
          </aside>
        </header>

        <p className="ui-description board-guide"><span>게시판별 이용 방법을 확인하세요.</span><Link href={`/support/notices/community-guide${activeTab === "ISSUE" ? "#issue" : activeTab === "NEWS" ? "#news" : activeTab === "GENERAL" ? "#story" : ""}`}>[필독] 동네 소식 안내 →</Link></p>

        <form 
          onSubmit={(e) => {
            e.preventDefault();
            if (activeTab === "NEWS") setNewsSearch(searchQuery.trim());
            else fetchPosts(selectedRegion, activeTab, searchQuery, 1);
          }} 
          className="board-search"
        >
          <div className="relative flex-1">

            <input
              type="text"
              aria-label={activeTab === "NEWS" ? "뉴스 검색" : "게시물 검색"}
              placeholder={activeTab === "NEWS" ? "뉴스 제목·내용 검색" : "동네 소식 검색"}
              maxLength={100}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="board-input site-search-input"
            />
          </div>
          <ActionButton type="submit" className="ui-button ui-button-secondary" variant="secondary" label="검색" />
        </form>

        <div className="board-browse-actions">
        <div className="board-tabs" role="group" aria-label="게시판 선택">
          {[{ id: "ALL", label: "전체보기" }, { id: "GENERAL", label: " 동네 이야기" }, { id: "ISSUE", label: " 생활 의견" }, { id: "NEWS", label: "오늘의 뉴스" }].map(tab => (
            <button
              key={tab.id}
              onClick={() => handleTabChange(tab.id as "ALL" | "GENERAL" | "ISSUE" | "NEWS")}
              aria-pressed={activeTab === tab.id}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {activeTab === "ISSUE" && (<select className="board-status-select" aria-label="생활의견 상태" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); statusFilterRef.current = e.target.value; fetchPosts(selectedRegion, activeTab, searchQuery, 1); }}>
          <option value="">전체 보기</option>
          <option value="REVIEW">검토 중</option>
          <option value="PARTICIPATING">주민 참여 중</option>
          <option value="RESOLVED">해결됨</option>
        </select>)}
        {activeTab !== "NEWS" && (isLoggedIn ? <ActionButton type="button" className="ui-button ui-button-primary board-write" onClick={() => setIsFormOpen(true)} variant="primary" label="글쓰기" /> : <Link href="/login" className="ui-button ui-button-primary board-write">글쓰기</Link>)}
        </div>

        {activeTab === "NEWS" ? (regionReady ? <NewsBoard region={selectedRegion} search={newsSearch} /> : <ContentLoading label="뉴스를 불러오는 중입니다." />) : <>
        {isLoggedIn && isFormOpen && (
          <Modal title="글쓰기" wide busy={loading} dismissOnBackdrop={false} onClose={() => setIsFormOpen(false)}>
        <form onSubmit={handleCreatePost} className="post-compose space-y-5">
          <fieldset disabled={loading} className="space-y-5">

              {isAdmin && (
                <label className="flex items-center gap-2 cursor-pointer w-fit p-3 bg-[#DFF0FF] rounded-xl border border-blue-100 transition-colors hover:bg-blue-100">
                  <input 
                    type="checkbox" 
                    checked={isNotice}
                    onChange={(e) => setIsNotice(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-[#DFF0FF]0"
                  />
                  <span className="text-sm font-bold text-blue-800"> 이 글을 공지사항으로 등록하여 상단에 고정합니다.</span>
                </label>
              )}

              <div className="flex flex-col md:flex-row gap-6">
                <div className="md:w-1/3 flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">게시판 분류</label>
                  {activeTab === "ALL" ? (
                    <select aria-label="게시판 분류" value={postType} onChange={event => setPostType(event.target.value)} className="board-input">
                      <option value="GENERAL">동네 이야기</option><option value="ISSUE">생활 의견</option>
                    </select>
                  ) : <p className="board-category">{activeTab === "ISSUE" ? "생활 의견" : "동네 이야기"}</p>}
                </div>
                
                <div className="md:w-2/3 flex flex-col gap-2">
                  <label className="text-sm font-extrabold text-gray-700 ml-1">제목</label>
                  <input
                    data-dialog-focus
                    aria-label="제목"
                    type="text"
                    required
                    placeholder="게시물의 제목을 입력해 주세요."
                    value={title}
                    onChange={e => setTitle(e.target.value)}
                    className="border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 focus:bg-white transition-colors font-semibold w-full"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <label className="text-sm font-extrabold text-gray-700 ml-1">{postType === "ISSUE" && !isNotice ? "문제 상황" : "상세 내용"}</label>
                <textarea
                  required
                  rows={4}
                  placeholder={postType === "ISSUE" ? "어떤 일이 있었고, 어떤 점이 불편했나요?" : "내용을 입력해 주세요."}
                  value={content}
                  onChange={e => setContent(e.target.value)}
                  className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-50 focus:bg-white transition-colors resize-none leading-relaxed"
                />
              </div>

              {postType === "ISSUE" && !(isAdmin && isNotice) && <>
                <label className="issue-brief-toggle"><input type="checkbox" checked={includeBrief} onChange={event => setIncludeBrief(event.target.checked)} />장소·날짜·요청 사항 추가 (선택)</label>
                {includeBrief && <IssueBriefFields value={issueBrief} onChange={setIssueBrief} disabled={loading} />}
                <div className="issue-callout"><strong>생활 의견으로 공개됩니다</strong><p>등록 후 ‘제출 준비’에서 이 글로 초안을 만들 수 있습니다. 빠진 내용만 추가로 묻습니다. 용인시에 자동 접수되지 않으니 개인정보는 제외해 주세요.</p></div>
              </>}

              <div className="post-upload">
                <label>사진 첨부 (선택)<input type="file" accept="image/jpeg,image/png" onChange={event => {
                  const file = event.target.files?.[0]; event.target.value = "";
                  if (!file) return;
                  if (!["image/jpeg", "image/png"].includes(file.type) || file.size > 5 * 1024 * 1024) { setSubmitError("사진은 JPG·PNG 형식, 최대 5MB로 첨부해 주세요."); return; }
                  setPhoto(file); setSubmitError("");
                }} /></label>
                <p>JPG·PNG 1장, 최대 5MB</p>
                {photo && photoPreview && <div><Image unoptimized width={800} height={450} src={photoPreview} alt="첨부 사진 미리보기" className="post-full-image" /><button type="button" className="nav-auth mt-3" onClick={() => setPhoto(null)}>사진 제거</button></div>}
              </div>

              <label className="account-checkbox p-3 bg-gray-50 rounded-xl border border-gray-200 mt-2">
                <input 
                  type="checkbox" 
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                <span className="text-sm font-bold text-gray-700"> 익명</span>
              </label>

              {submitError && <p role="alert" className="ui-callout ui-callout-danger">{submitError}</p>}
              <div className="flex flex-wrap justify-end gap-3 pt-4 border-t border-gray-100">
                <button type="button" onClick={() => setIsFormOpen(false)} className="px-6 py-3.5 rounded-xl text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 transition-all">
                  닫기
                </button>
                <button type="submit" disabled={loading} className="bg-blue-600 text-white px-8 py-3.5 rounded-xl text-sm font-bold hover:bg-blue-700 hover:shadow-lg transition-all">
                  {loading ? "등록 중..." : "게시물 등록하기"}
                </button>
              </div>
              </fieldset>
            </form>
          </Modal>
        )}

        <section className="board-posts" aria-label="게시물 목록">
          {isFetching ? (
            <ContentLoading label="동네 소식을 불러오는 중입니다..." />
          ) : error ? (
            <div className="py-20 text-center bg-red-50 rounded-2xl border border-red-100 flex flex-col items-center justify-center">

              <p className="text-red-700 font-bold mb-5">{error}</p>
              <button 
                onClick={() => fetchPosts(selectedRegion, activeTab, searchQuery, currentPage)}
                className="bg-white border border-red-200 text-red-600 px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 shadow-sm transition-all"
              >
                다시 시도하기
              </button>
            </div>
          ) : posts.length === 0 ? (
            <div className="mascot-empty">
              <Image src="/mascot/adult-discover.webp" alt="" width={120} height={120} sizes="120px" />
              <p className="mascot-empty-title">{searchQuery ? "검색한 소식이 없습니다." : "아직 올라온 소식이 없습니다."}</p>
              <p>{searchQuery ? "다른 검색어로 찾아보세요." : "첫 소식을 이웃에게 들려주세요."}</p>
            </div>
          ) : (
            posts.map(post => (
              <Link 
                href={`/posts/${post.id}`}
                key={post.id} 
                className={`board-post${post.is_notice ? " board-post-notice" : ""}`}
              >
                <PostPreview post={post} region={shortRegion(post.region_name || regions.find(region => region.id === post.region_id)?.name)} showAuthor>
                <div className="post-preview-labels">
                  {post.is_notice && (
                    <span className="notice-label">
                       공지
                    </span>
                  )}
                  <span className={`text-[11px] font-black px-2.5 py-1 rounded-md ${post.post_type === 'ISSUE' ? 'bg-red-100 text-red-600' : 'bg-blue-100 text-blue-600'}`}>
                    {post.post_type === 'ISSUE' ? ' 생활 의견' : ' 동네 이야기'}
                  </span>
                  
                  {post.post_type === 'ISSUE' && (
                    <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md shadow-sm ${
                      post.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : 
                      post.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'
                    }`}>
                      {post.issue_status === 'RESOLVED' ? '해결완료' : post.issue_status === 'PARTICIPATING' ? '참여 중' : '검토 중'}
                    </span>
                  )}

                </div>
                
                </PostPreview>
              </Link>
            ))
          )} 
        </section>

        {totalPages >= 1 && (
          <div className="flex justify-center items-center gap-2 mt-10 pt-4">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
              <button 
                key={pageNum} 
                onClick={() => handlePageChange(pageNum)} 
                className={`w-10 h-10 rounded-full text-sm font-bold transition-all shadow-sm ${
                  currentPage === pageNum 
                    ? "bg-blue-600 text-white hover:bg-blue-700 hover:scale-110" 
                    : "bg-white text-gray-600 border border-gray-200 hover:bg-gray-50 hover:text-blue-600"
                }`}
              >
                {pageNum}
              </button>
            ))}
          </div>
        )}
        </>}
      </main>
    </div>
  );
}
