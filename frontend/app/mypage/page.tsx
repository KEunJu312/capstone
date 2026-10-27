"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from '@/app/components/ToastContext';
import Barcode from "react-barcode";
import ServiceTitle from "../components/ServiceTitle";
import AccountSettings from "../components/AccountSettings";
import BackButton from "../components/BackButton";
import SeedIcon from "../components/SeedIcon";
import Modal from "../components/Modal";
import ProfilePhoto from "../components/ProfilePhoto";
const BarcodeComponent = Barcode as any;
type MyPageTab = "POINTS" | "MY_VOLUNTEERS" | "ADMIN_CERTS" | "POSTS" | "COUPONS" | "FOLLOWED_ISSUES" | "SETTINGS" | "ACCOUNT" | "WITHDRAW";
const asDate = (value: string) => new Date(/Z$|[+-]\d{2}:\d{2}$/.test(value) ? value : value + "Z");
const uploadUrl = (path?: string | null) => !path ? "" : /^https?:\/\//.test(path) ? path : `${process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || ""}/${path.replace(/^\/?(?:static\/)?/, "")}`;

interface MyInfo { 
  id: number; 
  email: string | null; 
  nickname: string | null; 
  profile_image_url?: string | null;
  total_point: number; 
  is_admin: boolean; 
  created_at?: string;
  phone_number?: string | null;
  country?: string;
  region_name?: string;
  residence_verified_at?: string | null;
  residence_expires_at?: string | null;
  residence_valid?: boolean;
  phone_verified_at?: string | null;
  email_verified_at?: string | null;
  login_provider?: string;
  has_password?: boolean;
  nickname_updated_at?: string | null; 
}
interface PointHistory { id: number; amount: number; description: string; created_at: string; }
interface MyApp { application_id: number; volunteer_id: number; title: string; status: string; cert_status: string | null; cert_id: number | null; cert_image_url: string | null; cert_content: string | null; cert_reject_reason?: string | null; start_date: string; end_date: string; activity_type?: string; is_report?: boolean;}
interface AdminCert { cert_id: number; volunteer_id: number; volunteer_title: string; user_email: string; content: string; image_url: string | null; created_at: string; is_report: boolean; }
interface MyPost { id: number; title: string; category?: string; created_at: string; }
interface MyComment { id: number; post_id: number; post_title: string; content: string; created_at: string; }
interface MyCoupon { id: number; user_id: number; name: string; description: string; price: number; created_at: string; is_used: boolean; total_amount: number; remaining_balance: number; image_url?: string | null; }
interface FollowedIssue { id: number; title: string; issue_status: string | null; created_at: string; }
interface MyHostedVol { 
  id: number; title: string; location: string; capacity: number; app_count: number; 
  status: string; created_at: string; end_date: string; activity_type: string; 
  cert_status?: string | null; 
  cert_image_url?: string | null; 
  cert_content?: string | null;
  cert_reject_reason?: string | null; 
}

function CouponBarcodeModal({ initialCoupon, onClose, onUpdate }: { initialCoupon: MyCoupon, onClose: () => void, onUpdate: () => void }) {
  const [coupon, setCoupon] = useState(initialCoupon);
  const [isFullyUsed, setIsFullyUsed] = useState(initialCoupon.is_used);
  const [syncError, setSyncError] = useState("");

  useEffect(() => {
    if (isFullyUsed) return;
    const controller = new AbortController();
    let checking = false;
    const interval = setInterval(async () => {
      if (checking) return;
      const token = localStorage.getItem("token");
      if (!token) { clearInterval(interval); return; }
      checking = true;
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/my-coupons/${coupon.id}`, {
          headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
        });
        
        if (res.ok) {
          setSyncError("");
          const data = await res.json();
          if (data.remaining_balance !== coupon.remaining_balance || data.is_used !== coupon.is_used) {
            setCoupon(data);
            onUpdate();
          }
          if (data.is_used) {
            setIsFullyUsed(true);
            clearInterval(interval);
          }
        } else setSyncError("잔액을 갱신하지 못했습니다. 쿠폰을 다시 열어 확인해 주세요.");
      } catch { if (!controller.signal.aborted) setSyncError("잔액 갱신이 지연되고 있습니다. 다시 확인해 주세요."); }
      finally { checking = false; }
    }, 3000);

    return () => { clearInterval(interval); controller.abort(); };
  }, [coupon.id, coupon.remaining_balance, isFullyUsed, onUpdate]);

  const barcodeValue = `CPN-${coupon.user_id}-${coupon.id}`;

  return (
    <Modal title="쿠폰 바코드" onClose={onClose} footer={<button type="button" className="seed-button seed-button-primary" onClick={onClose}>닫기</button>}>
      <div className="coupon-feedback text-center">
        {isFullyUsed ? (
          <div className="py-8 flex flex-col items-center">

            <h3 className="text-2xl font-bold text-gray-800 mb-2">사용 완료</h3>
            <p className="text-gray-500 font-bold">전액 결제가 완료되었습니다.</p>
          </div>
        ) : (
          <>
            <h3 className="text-2xl font-bold mb-2 text-gray-900 line-clamp-1">{coupon.name}</h3>
            <p className="text-sm text-gray-500 mb-8 font-medium">매장 직원에게 아래 바코드를 보여주세요.</p>
            
            <div className="flex justify-center mb-8 bg-white p-4 rounded-xl border-2 border-gray-100 shadow-inner">
              <BarcodeComponent value={barcodeValue} width={1.8} height={70} displayValue={true} background="transparent" />
            </div>

            <div className="bg-blue-50/50 rounded-2xl p-5 mb-8 text-left border border-blue-100">
              <div className="flex justify-between mb-2">
                <span className="text-sm font-bold text-gray-500">총 발행 금액</span>
                <span className="text-sm font-bold text-gray-800">{coupon.total_amount?.toLocaleString()}원</span>
              </div>
              <div className="flex justify-between items-center border-t border-blue-100/50 pt-2 mt-2">
                <span className="text-sm font-bold text-blue-500">현재 남은 잔액</span>
                <span className="text-xl font-bold text-blue-600 transition-all duration-500">{coupon.remaining_balance?.toLocaleString()}원</span>
              </div>
            </div>
          </>
        )}
        {syncError && <p role="status" className="seed-callout seed-callout-danger mb-4">{syncError}</p>}
      </div>
    </Modal>
  );
}


export default function MyPage() {
  const router = useRouter();
  const { showToast, confirmAction, requestText } = useToast();

  const [myInfo, setMyInfo] = useState<MyInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sectionErrors, setSectionErrors] = useState<Partial<Record<MyPageTab, string>>>({});
  const [isRefreshing, setIsRefreshing] = useState(true);
  const initialTabSet = useRef(false);
  const contentRef = useRef<HTMLElement>(null);
  const [myPoints, setMyPoints] = useState<PointHistory[]>([]);
  const [myApps, setMyApps] = useState<MyApp[]>([]);
  const [adminCertTab, setAdminCertTab] = useState<"REPORTS" | "CERTS">("REPORTS");
  const [adminCerts, setAdminCerts] = useState<AdminCert[]>([]);
  const [myPosts, setMyPosts] = useState<MyPost[]>([]);
  const [myComments, setMyComments] = useState<MyComment[]>([]);
  const [myCoupons, setMyCoupons] = useState<MyCoupon[]>([]); 
  const [myFollowedIssues, setMyFollowedIssues] = useState<FollowedIssue[]>([]);
  const [myHostedVols, setMyHostedVols] = useState<MyHostedVol[]>([]);
  
  const [activeTab, setActiveTab] = useState<MyPageTab>("POINTS");
  const [postSubTab, setPostSubTab] = useState<"POSTS" | "COMMENTS">("POSTS");

  const [certifyingVolId, setCertifyingVolId] = useState<number | null>(null);
  const [certContent, setCertContent] = useState("");
  const [certFile, setCertFile] = useState<File | null>(null);
  const [previewImg, setPreviewImg] = useState<string | null>(null);

  const [selectedCoupon, setSelectedCoupon] = useState<MyCoupon | null>(null);

  const [newNickname, setNewNickname] = useState("");
  const [isUpdatingNickname, setIsUpdatingNickname] = useState(false);
  const [isWithdrawing, setIsWithdrawing] = useState(false);

  const fetchMyData = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) {
      showToast("로그인이 필요합니다.", "info");
      router.push("/login");
      return;
    }
    const headers = { Authorization: `Bearer ${token}` };

    try {
      setLoadError(null);
      setIsRefreshing(true);
      const infoRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { headers, signal: AbortSignal.timeout(8000) });

      //  1. 만료되거나 유효하지 않은 토큰(401) 처리 -> 토큰 삭제 후 로그인 이동
      if (infoRes.status === 401) {
        localStorage.removeItem("token");
        window.dispatchEvent(new Event("auth-changed"));
        showToast("로그인 정보가 만료되었어요. 다시 로그인해 주세요.", "info");
        router.push("/login");
        return;
      }

      if (!infoRes.ok) {
        setLoadError("회원 정보를 불러오지 못했습니다. (서버 상태 코드: " + infoRes.status + ")");
        return;
      }

      const info = await infoRes.json();
      setMyInfo(info);
      setNewNickname(info.nickname || "");
      
      const isAdminUser = info.is_admin === true; 

      if (!initialTabSet.current) {
        const requestedTab = new URLSearchParams(window.location.search).get("tab");
        setActiveTab(requestedTab && ["ACCOUNT", "WITHDRAW", "COUPONS", "SETTINGS"].includes(requestedTab) ? requestedTab as MyPageTab : isAdminUser ? "ADMIN_CERTS" : "POINTS");
        initialTabSet.current = true;
      }
      const failed: Partial<Record<MyPageTab, string>> = {};
      const load = async <T,>(path: string, label: string, tab: MyPageTab, setter: (items: T[]) => void) => {
        try {
          const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, { headers, signal: AbortSignal.timeout(8000) });
          if (!response.ok) throw new Error(label);
          const items = await response.json();
          if (!Array.isArray(items)) throw new Error(label);
          setter(items);
        } catch { failed[tab] = `${failed[tab] || ""}${label} 내역을 불러오지 못했습니다. `; }
      };
      await Promise.all([
        load("/users/me/points", "포인트", "POINTS", setMyPoints),
        load("/users/me/applications", "신청 활동", "MY_VOLUNTEERS", setMyApps),
        load("/shop/my-coupons", "쿠폰", "COUPONS", setMyCoupons),
        load("/users/me/hosted-volunteers", "주최 활동", "MY_VOLUNTEERS", setMyHostedVols),
        load("/users/me/posts", "게시물", "POSTS", setMyPosts),
        load("/users/me/comments", "댓글", "POSTS", setMyComments),
        load("/users/me/followed-issues", "스크랩", "FOLLOWED_ISSUES", setMyFollowedIssues),
        ...(isAdminUser ? [load("/users/admin/certifications", "인증 심사", "ADMIN_CERTS", setAdminCerts)] : []),
      ]);
      setSectionErrors(failed);
    } catch (err) {
      console.error(err);
      setLoadError("서버 응답이 지연되거나 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.");
    } finally { setIsRefreshing(false); }
  }, [router, showToast]);

  useEffect(() => { fetchMyData(); }, [fetchMyData]);

  const getNicknameCooldownInfo = () => {
    if (!myInfo?.nickname_updated_at) {
      return { canChange: true, remainingDays: 0, nextAvailableDateStr: null };
    }
    const updatedDate = asDate(myInfo.nickname_updated_at);
    const nextAvailableDate = new Date(updatedDate.getTime() + 30 * 24 * 60 * 60 * 1000);
    const now = new Date();

    if (now < nextAvailableDate) {
      const diffMs = nextAvailableDate.getTime() - now.getTime();
      const remainingDays = Math.min(30, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
      return {
        canChange: false,
        remainingDays,
        nextAvailableDateStr: nextAvailableDate.toLocaleDateString("ko-KR"),
      };
    }
    return { canChange: true, remainingDays: 0, nextAvailableDateStr: null };
  };

  const handleUpdateNickname = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newNickname.trim();
    if (trimmed.length < 2 || trimmed.length > 15) {
      showToast("닉네임은 2자 이상 15자 이하로 입력해 주세요.", "error");
      return;
    }
    if (trimmed === myInfo?.nickname) {
      showToast("현재 사용 중인 닉네임과 동일합니다.", "info");
      return;
    }

    const token = localStorage.getItem("token");
    if (!token) return router.push("/login");

    setIsUpdatingNickname(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/nickname`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nickname: trimmed }),
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 401) {
        localStorage.removeItem("token");
        showToast("로그인 정보가 만료되었어요. 다시 로그인해 주세요.", "info");
        router.push("/login");
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast(data.message || "닉네임이 성공적으로 변경되었습니다!", "success");
        setMyInfo(prev => prev ? {
          ...prev,
          nickname: data.nickname ?? trimmed,
          nickname_updated_at: data.nickname_updated_at ?? new Date().toISOString()
        } : prev);
      } else {
        showToast(data.detail || "닉네임 변경에 실패했습니다.", "error");
      }
    } catch (err) {
      showToast("서버와 통신 중 오류가 발생했습니다.", "error");
    } finally {
      setIsUpdatingNickname(false);
    }
  };

  const handleWithdrawAccount = async () => {
    const confirmed = (await confirmAction(
      "탈퇴하면 보유 포인트, 교환한 쿠폰, 작성한 게시물과 활동 내역이 삭제되며 복구할 수 없습니다.",
      { title: "회원 탈퇴", confirmLabel: "탈퇴하기", danger: true }
    ));
    if (!confirmed) return;

    const token = localStorage.getItem("token");
    if (!token) return router.push("/login");

    setIsWithdrawing(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 401) {
        localStorage.removeItem("token");
        router.push("/login");
        return;
      }

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        localStorage.removeItem("token");
        showToast(data.message || "회원 탈퇴가 완료되었습니다. 그동안 이용해 주셔서 감사합니다.", "info");
        window.location.href = "/";
      } else {
        showToast(data.detail || "회원 탈퇴 처리에 실패했습니다.", "error");
      }
    } catch (err) {
      showToast("서버와 통신 중 오류가 발생했습니다.", "error");
    } finally {
      setIsWithdrawing(false);
    }
  };

  const sendRequest = async (url: string, options: RequestInit) => {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(8000) });
      if (response.status === 401) {
        localStorage.removeItem("token");
        window.dispatchEvent(new Event("auth-changed"));
        showToast("로그인 정보가 만료되었습니다. 다시 로그인해 주세요.", "info");
        router.replace("/login");
        return null;
      }
      return response;
    } catch {
      showToast("서버와 연결하지 못했습니다. 내역을 확인한 후 다시 시도해 주세요.", "error");
      return null;
    }
  };

  const handleSubmitCert = async (e: React.FormEvent, volunteerId: number) => {
    e.preventDefault();
    if (!certifyingVolId) return;
    
    const token = localStorage.getItem("token");
    const formData = new FormData();
    formData.append("content", certContent);
    if (certFile) formData.append("file", certFile);

    const res = await sendRequest(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/certifications`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: formData
    });
    if (!res) return;

    if (res.ok) {
      showToast("인증글과 사진이 성공적으로 등록되었습니다!", "success");
      setCertifyingVolId(null); setCertContent(""); setCertFile(null);
      fetchMyData();
    } else {
      const err = await res.json(); showToast(err.detail, "error");
    }
  };

  const handleCompleteVolunteer = async (volunteerId: number, isOfficial: boolean) => {
    const isAdminUser = myInfo?.is_admin === true;
    const msg = isOfficial && isAdminUser 
      ? "이 활동을 마감하시겠습니까?\n참여 포인트는 개별 인증 승인 후 지급됩니다."
      : "모집을 조기 마감하시겠습니까?";
    if (!(await confirmAction(msg, { title: "활동 마감", confirmLabel: "마감하기" }))) return;

    const token = localStorage.getItem("token");
    const res = await sendRequest(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/complete`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (!res) return;
    if (res.ok) { showToast("활동이 성공적으로 마감되었습니다!", "success"); fetchMyData(); } 
    else { const err = await res.json(); showToast(err.detail, "error"); }
  };

  const handleCancelApp = async (volunteerId: number) => {
    if (!(await confirmAction("정말 이 활동 신청을 취소하시겠습니까?"))) return;
    const token = localStorage.getItem("token");
    const res = await sendRequest(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (!res) return;
    if (res.ok) { showToast("취소되었습니다.", "success"); fetchMyData(); } 
    else { const err = await res.json(); showToast(err.detail, "error"); }
  };

  const handleApprove = async (certId: number) => {
    if (!(await confirmAction("이 인증을 승인하고 포인트를 지급할까요?"))) return;
    const token = localStorage.getItem("token");
    const res = await sendRequest(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/certifications/${certId}/approve`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (!res) return;
    if (res.ok) { showToast("승인 완료!", "success"); fetchMyData(); }
    else { const error = await res.json().catch(() => ({})); showToast(error.detail || "승인 처리에 실패했습니다.", "error"); }
  };

  const handleReject = async (certId: number) => {
    const reason = (await requestText("반려 사유를 입력해주세요 (유저에게 알림이 전송됩니다):", "내용 보완 필요"));
    if (reason === null) return; 

    const token = localStorage.getItem("token");
    const res = await sendRequest(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/certifications/${certId}/reject?reason=${encodeURIComponent(reason)}`, {
      method: "POST", 
      headers: { Authorization: `Bearer ${token}` } 
    });
    if (!res) return;
    
    if (res.ok) { 
      showToast("반려 처리 및 알림 전송이 완료되었습니다.", "info"); 
      fetchMyData(); 
    } else {
      const err = await res.json();
      showToast(err.detail || "반려 처리에 실패했습니다.", "error");
    }
  };

  const openTab = (tab: MyPageTab, subTab?: "POSTS" | "COMMENTS") => {
    setActiveTab(tab);
    if (subTab) setPostSubTab(subTab);
    if (window.matchMedia("(max-width: 800px)").matches) {
      contentRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleLogout = async () => {
    if (!(await confirmAction("로그아웃하시겠습니까?", { title: "로그아웃", confirmLabel: "로그아웃" }))) return;
    localStorage.removeItem("token");
    window.dispatchEvent(new Event("auth-changed"));
    showToast("로그아웃되었습니다.", "info");
    router.replace("/");
  };

  const backToMenu = () => {
    setActiveTab(myInfo?.is_admin ? "ADMIN_CERTS" : "POINTS");
    document.querySelector(".mypage-sidebar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (loadError) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8] p-4 text-center">
      <p className="text-red-600 font-semibold text-lg mb-2"> 연결 오류</p>
      <p className="text-gray-600 font-medium text-sm mb-6">{loadError}</p>
      <div className="flex gap-3">
        <button onClick={fetchMyData} className="bg-[#1D52C9] text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-[#1742A4] transition">다시 시도</button>
        <Link href="/" className="bg-gray-200 text-gray-700 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-gray-300 transition">홈으로 이동</Link>
      </div>
    </div>
  );

  if (!myInfo) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8]">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4"></div>
      <p className="text-gray-500 font-bold">내 정보를 불러오는 중입니다...</p>
    </div>
  );

  const isAdminUser = myInfo.is_admin === true;
  const cooldownInfo = getNicknameCooldownInfo();

  return (
    <div className="seed-page mypage min-h-screen pb-24 relative">
      
      {selectedCoupon && (
        <CouponBarcodeModal 
          initialCoupon={selectedCoupon} 
          onClose={() => setSelectedCoupon(null)} 
          onUpdate={() => {
            const token = localStorage.getItem("token");
            fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/my-coupons`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) })
              .then(res => { if (!res.ok) throw new Error("쿠폰 조회 실패"); return res.json(); })
              .then(items => { if (!Array.isArray(items)) throw new Error("쿠폰 조회 실패"); setMyCoupons(items); })
              .catch(() => setSectionErrors(previous => ({ ...previous, COUPONS: "쿠폰 내역을 갱신하지 못했습니다. 다시 불러오기를 눌러 주세요." })));
          }} 
        />
      )}

      {previewImg && <Modal title="사진 미리보기" onClose={() => setPreviewImg(null)} wide><img src={previewImg} alt="원본 사진" className="feedback-preview-image" /></Modal>}
      
      <main className="service-page-main max-w-[1120px] mx-auto p-4 sm:p-6 mt-6">
        <header className="board-heading mb-8"><ServiceTitle icon="profile">마이페이지</ServiceTitle></header>
        <div className="mypage-layout">
          <aside className="mypage-sidebar" aria-label="내 계정 메뉴">
            <section className="mypage-menu-card">
              <header className="mypage-profile-heading"><h2>내 정보</h2><button type="button" className="mypage-logout" onClick={handleLogout}>로그아웃</button></header>
              <div className="mypage-identity">
                <span className="mypage-avatar">{myInfo.profile_image_url ? <img src={uploadUrl(myInfo.profile_image_url)} alt="내 프로필" /> : <SeedIcon name="profile" />}</span>
                <div className="min-w-0"><strong>{myInfo.nickname || (myInfo.email ? myInfo.email.split('@')[0] : '동네 이웃')}</strong>
                  <p>{myInfo.email || '소셜 연동 계정'}</p>
                </div>
                {isAdminUser && <span className="seed-chip mypage-admin-badge">관리자</span>}
              </div>
              <button type="button" className="mypage-balance" onClick={() => openTab("POINTS")}>
                <span>보유 포인트</span><strong>{(myInfo.total_point ?? 0).toLocaleString()} P</strong>
              </button>
            </section>
            {([
              { title: "계정", items: [{ label: "프로필 수정", tab: "SETTINGS", detail: "사진·닉네임" }, { label: "계정 정보", tab: "ACCOUNT", detail: "이메일·휴대폰·보안" }] },
              { title: "커뮤니티", items: [
                { label: "내가 쓴 게시물", tab: "POSTS", subTab: "POSTS", detail: `${myPosts.length}개` },
                { label: "내가 쓴 댓글", tab: "POSTS", subTab: "COMMENTS", detail: `${myComments.length}개` },
                { label: "스크랩한 게시물", tab: "FOLLOWED_ISSUES", detail: `${myFollowedIssues.length}개` },
              ] },
              { title: "활동·혜택", items: [
                { label: "나의 봉사 (신청/주최)", tab: "MY_VOLUNTEERS", detail: `${myApps.length + myHostedVols.length}개` },
                { label: "내 쿠폰함", tab: "COUPONS", detail: `${myCoupons.filter(coupon => !coupon.is_used).length}개 사용 가능` },
                { label: "포인트 내역", tab: "POINTS" },
              ] },
              ...(isAdminUser ? [{ title: "관리자", items: [{ label: "전체 인증 승인 관리", tab: "ADMIN_CERTS", detail: `${adminCerts.length}건 대기` }] }] : []),
            ] as { title: string; items: { label: string; tab: MyPageTab; subTab?: "POSTS" | "COMMENTS"; detail?: string }[] }[]).map(group => (
              <section className="mypage-menu-card" key={group.title}>
                <h2>{group.title}</h2>
                <nav aria-label={group.title}>{group.items.map(item => (
                  <button type="button" key={item.label} aria-current={activeTab === item.tab && (!item.subTab || postSubTab === item.subTab) ? "page" : undefined}
                    onClick={() => openTab(item.tab, item.subTab)} className="mypage-menu-row">
                    <span>{item.label}</span><span className="mypage-menu-detail">{isRefreshing ? "" : item.detail}<span aria-hidden="true">›</span></span>
                  </button>
                ))}</nav>
                {group.title === "관리자" && <Link href="/admin" className="mypage-menu-row">관리자 대시보드<span aria-hidden="true">›</span></Link>}
              </section>
            ))}
            <section className="mypage-menu-card"><h2>고객지원</h2><nav aria-label="고객지원">
              <Link className="mypage-menu-row" href="/support/notices">공지사항<span aria-hidden="true">›</span></Link>
              <Link className="mypage-menu-row" href="/support/contact">고객센터<span aria-hidden="true">›</span></Link>
              <Link className="mypage-menu-row" href="/support/policies">약관 및 정책<span aria-hidden="true">›</span></Link>
              <button type="button" className="mypage-menu-row" onClick={() => openTab("WITHDRAW")}>회원 탈퇴<span aria-hidden="true">›</span></button>
            </nav></section>
          </aside>
          <section ref={contentRef} id="mypage-content" className="mypage-content space-y-6" aria-label="선택한 내역">
            <button type="button" className="mypage-back-menu" onClick={() => document.querySelector(".mypage-sidebar")?.scrollIntoView({ behavior: "smooth", block: "start" })}>← 계정 메뉴로 돌아가기</button>
            {sectionErrors[activeTab] && <div className="seed-callout seed-callout-danger" role="status"><p>{sectionErrors[activeTab]}</p><button type="button" disabled={isRefreshing} onClick={fetchMyData} className="seed-button seed-button-secondary mt-3">다시 불러오기</button></div>}

          {isRefreshing && <p role="status" className="text-sm text-gray-500">내역을 불러오는 중입니다...</p>}
          {/* 나의 봉사 */}
          {activeTab === "MY_VOLUNTEERS" && (
            <div className="space-y-8">
              
              {/* --- 1. 내가 신청한 봉사 --- */}
              <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
                   내가 신청한 봉사
                </h3>
                {myApps.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">신청한 활동이 없습니다.</p> :
                  <div className="grid gap-5">
                    {myApps.map(app => {
                      const canCancel = new Date() <= asDate(app.end_date);
                      return (
                        <div key={app.application_id} className="bg-white p-6 rounded-2xl border border-green-100 shadow-sm hover:shadow-md transition-all">
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4">
                            <h3 className="font-semibold text-lg text-gray-900 line-clamp-1">{app.title}</h3>
                            <div className="flex shrink-0">
                              {app.cert_status === 'APPROVED' ? <span className="bg-blue-100 text-blue-700 text-xs font-bold px-3 py-1.5 rounded-lg"> 인증 승인 완료</span>
                              : app.cert_status === 'PENDING' ? <span className="bg-yellow-100 text-yellow-700 text-xs font-bold px-3 py-1.5 rounded-lg"> 승인 대기중</span>
                              : app.cert_status === 'REJECTED' ? <span className="bg-red-50 text-red-600 text-xs font-bold px-3 py-1.5 rounded-lg border border-red-200"> 반려됨 (재인증 필요)</span>
                              : null}
                            </div>
                          </div>
                          
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mt-2">
                            <span className="text-sm font-medium text-gray-500 bg-gray-50 px-3 py-1.5 rounded-lg"> {asDate(app.start_date).toLocaleDateString()} ~ {asDate(app.end_date).toLocaleDateString()}</span>
                            
                            <div className="flex gap-2 w-full sm:w-auto">
                              {(!app.cert_status || app.cert_status === 'REJECTED') && app.activity_type !== 'OFFICIAL' && (
                                <>
                                  {canCancel && <button onClick={() => handleCancelApp(app.volunteer_id)} className="flex-1 sm:flex-none text-xs bg-white hover:bg-red-50 text-gray-500 font-bold hover:text-red-600 px-4 py-2.5 rounded-xl border border-gray-200 hover:border-red-200 transition-colors">신청 취소</button>}
                                  <button onClick={() => setCertifyingVolId(certifyingVolId === app.volunteer_id ? null : app.volunteer_id)} className="flex-1 sm:flex-none bg-[#1D52C9] text-white text-xs font-bold px-5 py-2.5 rounded-xl hover:bg-[#1742A4] shadow-sm transition-colors"> 활동 인증하기</button>
                                </>
                              )}
                              
                              {(!app.cert_status || app.cert_status === 'REJECTED') && app.activity_type === 'OFFICIAL' && (
                                <>
                                  {canCancel && <button onClick={() => handleCancelApp(app.volunteer_id)} className="flex-1 sm:flex-none text-xs bg-white hover:bg-red-50 text-gray-500 font-bold hover:text-red-600 px-4 py-2.5 rounded-xl border border-gray-200 hover:border-red-200 transition-colors">신청 취소</button>}
                                  <button onClick={() => setCertifyingVolId(certifyingVolId === app.volunteer_id ? null : app.volunteer_id)} className="flex-1 sm:flex-none bg-[#1D52C9] text-white text-xs font-bold px-5 py-2.5 rounded-xl hover:bg-[#1742A4] shadow-sm transition-colors"> 참여자 인증하기</button>
                                </>
                              )}
                            </div>
                          </div>

                          {app.cert_status && app.cert_status !== 'REJECTED' && (
                            <div className="mt-5 p-4 bg-gray-50 rounded-2xl border border-gray-100 flex gap-4 items-center">
                              {app.cert_image_url && <img src={uploadUrl(app.cert_image_url)} onClick={() => setPreviewImg(uploadUrl(app.cert_image_url))} className="w-20 h-20 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition shadow-sm shrink-0" />}
                              <div className="flex-1 min-w-0"><p className="text-xs text-gray-500 font-bold mb-1">제출한 소감</p><p className="text-sm text-gray-800 font-medium bg-white p-3 rounded-xl border border-gray-100 line-clamp-2">"{app.cert_content}"</p></div>
                            </div>
                          )}

                          {certifyingVolId === app.volunteer_id && (!app.cert_status || app.cert_status === 'REJECTED') && (
                            <form onSubmit={(e) => handleSubmitCert(e, app.volunteer_id)} className="mt-5 p-5 bg-gray-50 rounded-2xl border border-green-200 space-y-4">
                              {app.cert_status === 'REJECTED' && (
                                <div className="p-4 bg-red-50 rounded-xl border border-red-100 mb-2">
                                  <p className="text-sm text-red-600 font-bold mb-1">※ 관리자에 의해 반려되었습니다. 내용을 보강해 재제출해주세요.</p>
                                  {app.cert_reject_reason && <p className="text-xs text-red-500 font-medium bg-white p-2.5 rounded-lg mt-2 shadow-sm border border-red-100"> 반려 사유: {app.cert_reject_reason}</p>}
                                </div>
                              )}
                              <div><label className="block text-sm font-semibold text-gray-800 mb-2">인증 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border border-gray-200 p-2.5 rounded-xl cursor-pointer" /></div>
                              <div><label className="block text-sm font-semibold text-gray-800 mb-2">활동 소감</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동 내용이나 소감을 적어주세요." className="w-full bg-white border border-gray-200 p-3 rounded-xl text-sm focus:ring-2 focus:ring-green-500 outline-none resize-none" rows={3} /></div>
                              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-5 py-2.5 bg-gray-200 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-300">취소</button><button type="submit" className="px-6 py-2.5 bg-[#1D52C9] text-white rounded-xl text-sm font-bold hover:bg-[#1742A4] shadow-sm">인증 제출</button></div>
                            </form>
                          )}
                        </div>
                      )
                    })}
                  </div>
                }
              </div>

              {/* --- 2. 내가 주최한 봉사 --- */}
              <div className="bg-white p-6 sm:p-8 rounded-2xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
                   내가 주최한 봉사
                </h3>
                {myHostedVols.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">주최 중인 활동이 없습니다.</p> :
                  <div className="grid gap-5">
                    {myHostedVols.map(vol => {
                      const isEnded = vol.status === 'COMPLETED' || new Date() > asDate(vol.end_date);
                      return (
                        <div key={vol.id} className="bg-white p-6 rounded-2xl shadow-sm border border-blue-200 hover:shadow-md transition-all">
                          <div className="flex justify-between items-center mb-3">
                            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md ${isEnded ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'}`}>
                              {isEnded ? ' 모집/활동 종료' : ' 진행 중'}
                            </span>
                            <Link href={`/volunteers/${vol.id}`} className="text-xs text-blue-600 font-semibold hover:underline">게시물 보기 →</Link>
                          </div>
                          
                          <h3 className="font-semibold text-lg text-gray-900 truncate mb-4">{vol.title}</h3>
                          
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 text-sm">
                            <span className="font-medium text-gray-600 bg-gray-50 px-3 py-1.5 rounded-lg">신청자: <strong className="text-blue-600 font-bold">{vol.app_count || 0}</strong> / {vol.capacity}명</span>
                            
                            <div className="flex gap-2 w-full sm:w-auto">
                              {vol.cert_status && vol.cert_status !== 'REJECTED' ? (
                                <button disabled className="flex-1 sm:flex-none bg-blue-100 text-blue-700 text-xs font-bold px-4 py-2.5 rounded-xl cursor-not-allowed">
                                   보고서 제출 완료
                                </button>
                              ) : (
                                <button onClick={() => setCertifyingVolId(certifyingVolId === vol.id ? null : vol.id)} className="flex-1 sm:flex-none bg-[#1D52C9] text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-[#1742A4] transition shadow-sm">
                                   {vol.cert_status === 'REJECTED' ? '보고서 재작성' : '주최자 결과 인증'}
                                </button>
                              )}
                              
                              {vol.status !== "COMPLETED" && isAdminUser && (
                                <button onClick={() => handleCompleteVolunteer(vol.id, vol.activity_type === "OFFICIAL")} className="flex-1 sm:flex-none bg-[#1D52C9] text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-[#1742A4] transition shadow-sm">
                                  마감 처리
                                </button>
                              )}
                            </div>
                          </div>

                          {vol.cert_status && vol.cert_status !== 'REJECTED' && (
                            <div className="mt-5 p-4 bg-gray-50 rounded-2xl border border-gray-100 flex gap-4 items-center">
                              {vol.cert_image_url && <img src={uploadUrl(vol.cert_image_url)} onClick={() => setPreviewImg(uploadUrl(vol.cert_image_url))} className="w-20 h-20 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition shadow-sm shrink-0" />}
                              <div className="flex-1 min-w-0">
                                <p className="text-xs text-gray-500 font-bold mb-1">제출한 보고서</p>
                                <p className="text-sm text-gray-800 font-medium bg-white p-3 rounded-xl border border-gray-100 line-clamp-2">"{vol.cert_content}"</p>
                              </div>
                            </div>
                          )}

                          {certifyingVolId === vol.id && (!vol.cert_status || vol.cert_status === 'REJECTED') && (
                            <form onSubmit={(e) => handleSubmitCert(e, vol.id)} className="mt-5 p-5 bg-gray-50 rounded-2xl border border-blue-200 space-y-4">
                              <p className="text-xs font-semibold text-blue-700 bg-blue-100 px-3 py-2 rounded-lg mb-2">※ 주최자 권한으로 활동 결과를 보고합니다.</p>
                              
                              {vol.cert_status === 'REJECTED' && (
                                <div className="p-4 bg-red-50 rounded-xl border border-red-100 mb-2">
                                  <p className="text-sm text-red-600 font-bold mb-1">※ 관리자에 의해 반려되었습니다. 내용을 보강해 재제출해주세요.</p>
                                  {vol.cert_reject_reason && <p className="text-xs text-red-500 font-medium bg-white p-2.5 rounded-lg mt-2 shadow-sm border border-red-100"> 반려 사유: {vol.cert_reject_reason}</p>}
                                </div>
                              )}
                              <div><label className="block text-sm font-semibold text-gray-800 mb-2">결과 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border border-gray-200 p-2.5 rounded-xl cursor-pointer" /></div>
                              <div><label className="block text-sm font-semibold text-gray-800 mb-2">완료 보고 내용</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동이 어떻게 마무리되었는지 구체적으로 적어주세요." className="w-full bg-white border border-gray-200 p-3 rounded-xl text-sm focus:ring-2 focus:ring-[#5299EB] outline-none resize-none" rows={3} /></div>
                              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-5 py-2.5 bg-gray-200 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-300">취소</button><button type="submit" className="px-6 py-2.5 bg-[#1D52C9] text-white rounded-xl text-sm font-bold hover:bg-[#1742A4] shadow-sm">보고서 제출</button></div>
                            </form>
                          )}
                        </div>
                      )
                    })}
                  </div>
                }
              </div>
            </div>
          )}

          {/* 전체 인증 승인 관리 (관리자) */}
          {activeTab === "ADMIN_CERTS" && isAdminUser && (
            <div className="seed-panel">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
                 전체 활동 인증 승인 대기열
              </h3>
              
              <div className="seed-tabs mb-6">
                <button onClick={() => setAdminCertTab("REPORTS")} aria-pressed={adminCertTab === "REPORTS"}>
                  주최자 결과 보고서 ({adminCerts.filter(c => c.is_report).length})
                </button>
                <button onClick={() => setAdminCertTab("CERTS")} aria-pressed={adminCertTab === "CERTS"}>
                  참여자 개별 인증 ({adminCerts.filter(c => !c.is_report).length})
                </button>
              </div>

              {(() => {
                const currentList = adminCerts.filter(c => adminCertTab === "REPORTS" ? c.is_report : !c.is_report);
                if (currentList.length === 0) return <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">대기 중인 {adminCertTab === "REPORTS" ? "보고서가" : "인증 내역이"} 없습니다.</p>;

                return (
                  <div className="grid gap-5">
                    {currentList.map(cert => (
                      <div key={cert.cert_id} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex flex-col md:flex-row gap-5 hover:shadow-md transition-shadow">
                        {cert.image_url ? 
                          <img src={uploadUrl(cert.image_url)} onClick={() => setPreviewImg(uploadUrl(cert.image_url))} className="w-full md:w-36 md:h-36 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition shadow-sm shrink-0" />
                          : <div className="w-full md:w-36 md:h-36 bg-gray-50 rounded-xl flex items-center justify-center text-sm font-bold text-gray-400 border border-gray-200 shrink-0">사진 없음</div>
                        }
                        <div className="flex-1 flex flex-col justify-between">
                          <div>
                            <div className="bg-blue-50 text-blue-700 text-xs font-bold px-3 py-1.5 rounded-lg w-fit mb-3 border border-blue-100"> 봉사명: {cert.volunteer_title}</div>
                            <p className="text-[11px] text-gray-500 font-semibold bg-gray-100 px-2.5 py-1 rounded-md w-fit mb-2">
                              {adminCertTab === "REPORTS" ? "주최자" : "참여자"} [{cert.user_email || '동네 이웃'}] 님의 제출 내용
                            </p>
                            <p className="text-sm font-medium text-gray-700 mt-3 bg-gray-50 p-4 rounded-xl border border-gray-100 leading-relaxed">"{cert.content}"</p>
                            <p className="text-xs font-bold text-gray-400 mt-3">{asDate(cert.created_at).toLocaleString('ko-KR')}</p>
                          </div>
                          <div className="mt-5 flex gap-2 justify-end pt-4 border-t border-gray-100">
                            <button onClick={() => handleReject(cert.cert_id)} className="bg-white border-2 border-red-200 text-red-600 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 transition-colors">반려하기</button>
                            <button onClick={() => handleApprove(cert.cert_id)} className="bg-[#1D52C9] text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-[#1742A4] shadow-md transition-colors">승인하기 {adminCertTab === "CERTS" ? "(포인트 지급)" : "(보고서 확인)"}</button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}

          {/* 포인트 내역 */}
          {activeTab === "POINTS" && (
            <div className="seed-panel">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
                 포인트 적립/사용 내역
              </h3>
              {myPoints.length === 0 ? <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">아직 적립/사용된 포인트가 없습니다.</p> :
              <div className="overflow-hidden border border-gray-100 rounded-2xl">
                {myPoints.map((p, idx) => (
                  <div key={p.id} className={`p-5 flex justify-between items-center bg-white hover:bg-gray-50 transition-colors ${idx !== myPoints.length - 1 ? 'border-b border-gray-100' : ''}`}>
                    <div>
                      <p className="font-semibold text-gray-800 text-[15px]">{p.description}</p>
                      <p className="text-xs font-medium text-gray-400 mt-1.5">{asDate(p.created_at).toLocaleString('ko-KR')}</p>
                    </div>
                    <span className={`font-bold text-lg ${p.amount > 0 ? 'text-blue-600' : 'text-red-500'}`}>
                      {p.amount > 0 ? '+' : ''}{p.amount.toLocaleString()} P
                    </span>
                  </div>
                ))}
              </div>}
            </div>
          )}

          {/* 내 쿠폰함 */}
          {activeTab === "COUPONS" && (
            <div className="seed-panel">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
                 내 쿠폰함
              </h3>
              {myCoupons.length === 0 ? <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">교환한 쿠폰이 없습니다. 상점에서 포인트로 쿠폰을 교환해보세요!</p> :
              <div className="grid gap-5 sm:grid-cols-2">
                {myCoupons.map(coupon => (
                  <div key={coupon.id} className={`p-6 rounded-2xl shadow-sm border flex flex-col justify-between ${coupon.is_used ? 'bg-gray-50 opacity-70 border-gray-200' : 'bg-white border-blue-200 hover:shadow-md transition-shadow'}`}>
                    <div className="flex gap-4 items-start">
                      {coupon.image_url ? (
                        <img 
                          src={uploadUrl(coupon.image_url)}
                          alt={coupon.name} 
                          className="w-16 h-16 rounded-2xl object-cover shadow-sm border border-gray-100 shrink-0 bg-white" 
                        />
                      ) : null}
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start mb-2">
                          <h3 className="font-semibold text-gray-900 line-clamp-1 truncate pr-2" title={coupon.name}>{coupon.name}</h3>
                          {coupon.is_used ? <span className="text-[10px] bg-gray-200 text-gray-600 px-2 py-1 rounded-md font-bold whitespace-nowrap shrink-0">사용완료</span> : <span className="text-[10px] bg-blue-100 text-blue-600 px-2 py-1 rounded-md font-bold whitespace-nowrap shrink-0">미사용</span>}
                        </div>
                        {!coupon.is_used && (
                          <p className="text-sm font-semibold text-blue-500 mb-1">
                            잔액: {coupon.remaining_balance?.toLocaleString()}원
                          </p>
                        )}
                        <p className="text-[11px] text-gray-500 mb-2 line-clamp-1 font-medium" title={coupon.description}>{coupon.description}</p>
                        <p className="text-[11px] font-bold text-gray-400">발급일: {asDate(coupon.created_at).toLocaleDateString()}</p>
                      </div>
                    </div>
                    
                    <div className="mt-5 pt-5 border-t border-gray-100 flex justify-end">
                      {coupon.is_used ? (
                        <span className="text-sm font-bold text-gray-400 w-full text-center py-2.5">사용 완료된 쿠폰</span>
                      ) : (
                        <button 
                          onClick={() => setSelectedCoupon(coupon)}
                          className="w-full bg-blue-50 hover:bg-blue-100 text-blue-600 border border-blue-200 text-sm font-bold px-5 py-3 rounded-xl transition shadow-sm"
                        >
                          바코드 열기
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>}
            </div>
          )}

          {/* 관심 이슈 */}
          {activeTab === "FOLLOWED_ISSUES" && (
            <div className="seed-panel">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
 스크랩한 게시물
              </h3>
              {myFollowedIssues.length === 0 ? <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">아직 스크랩한 게시물이 없습니다.</p> :
              <div className="grid gap-5 sm:grid-cols-2">
                {myFollowedIssues.map(issue => (
                  <Link key={issue.id} href={`/posts/${issue.id}`} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 hover:border-yellow-400 hover:shadow-md transition-all block group relative overflow-hidden">

                    <div className="flex justify-between items-start mb-4">

                      <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md shadow-sm flex-shrink-0 ${issue.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : issue.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'}`}>{issue.issue_status === 'RESOLVED' ? ' 해결됨' : issue.issue_status === 'PARTICIPATING' ? ' 참여 중' : issue.issue_status ? ' 검토 중' : ' 동네 이야기'}</span>
                    </div>
                    <h3 className="font-semibold text-gray-900 text-base truncate mb-2 group-hover:text-yellow-600 transition-colors">{issue.title}</h3>
                    <p className="text-[11px] font-bold text-gray-400">등록일: {asDate(issue.created_at).toLocaleDateString()}</p>
                  </Link>
                ))}
              </div>}
            </div>
          )}

          {/* 내가 쓴 글/댓글 */}
          {activeTab === "POSTS" && (
            <div className="seed-panel">
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-6">
                 내 활동 기록
              </h3>
              
              <div className="seed-tabs mb-6">
                <button onClick={() => setPostSubTab("POSTS")} aria-pressed={postSubTab === "POSTS"}>내가 쓴 글</button>
                <button onClick={() => setPostSubTab("COMMENTS")} aria-pressed={postSubTab === "COMMENTS"}>내가 쓴 댓글</button>
              </div>

              {postSubTab === "POSTS" && (
                myPosts.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">작성한 글이 없습니다.</p> :
                <ul className="space-y-4">
                  {myPosts.map(post => (
                    <li key={post.id} className="p-5 border border-gray-100 bg-white rounded-2xl hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group" role="link" tabIndex={0} onKeyDown={event => { if (event.key === "Enter") router.push(`/posts/${post.id}`); }} onClick={() => router.push(`/posts/${post.id}`)}>
                      <div className="flex gap-2 items-center mb-2">
                        {post.category && <span className="text-[10px] font-semibold bg-gray-100 text-gray-600 px-2 py-1 rounded-md">{post.category}</span>}
                        <h4 className="font-semibold text-gray-900 text-sm line-clamp-1 group-hover:text-blue-600 transition-colors">{post.title}</h4>
                      </div>
                      <p className="text-[11px] font-bold text-gray-400">{asDate(post.created_at).toLocaleString('ko-KR')}</p>
                    </li>
                  ))}
                </ul>
              )}

              {postSubTab === "COMMENTS" && (
                myComments.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">작성한 댓글이 없습니다.</p> :
                <ul className="space-y-4">
                  {myComments.map(comment => (
                    <li key={comment.id} className="p-5 border border-gray-100 bg-white rounded-2xl hover:border-blue-300 hover:shadow-md transition-all cursor-pointer group" role="link" tabIndex={0} onKeyDown={event => { if (event.key === "Enter") router.push(`/posts/${comment.post_id}`); }} onClick={() => router.push(`/posts/${comment.post_id}`)}>
                      <p className="text-sm font-medium text-gray-800 line-clamp-2 mb-3 bg-gray-50 p-3 rounded-xl border border-gray-100 group-hover:border-blue-100 transition-colors">"{comment.content}"</p>
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center text-[11px] gap-2">
                        <span className="text-gray-500 truncate font-bold bg-gray-100 px-2 py-1 rounded-md">원문: {comment.post_title}</span>
                        <span className="text-gray-400 font-bold shrink-0">{asDate(comment.created_at).toLocaleString('ko-KR')}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === "ACCOUNT" && <div className="space-y-6"><BackButton onBack={backToMenu} /><AccountSettings info={myInfo} onUpdate={fetchMyData} onLogout={handleLogout} /></div>}
          {activeTab === "WITHDRAW" && <div className="space-y-6"><BackButton href="/support" />
              {/* 2. 회원 탈퇴 카드 */}
              <div className="bg-white rounded-2xl shadow-sm border border-red-100 p-6 sm:p-8">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h3 className="text-lg font-bold text-red-600 flex items-center gap-2 mb-1">
                       회원 탈퇴
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-500 font-medium leading-relaxed">
                      탈퇴 시 보유하신 <strong className="text-gray-700 font-bold">포인트({(myInfo.total_point ?? 0).toLocaleString()} P)</strong>와 미사용 쿠폰, 작성 게시물 등 모든 개인 활동 정보가 즉시 삭제되며 복구할 수 없습니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleWithdrawAccount}
                    disabled={isWithdrawing}
                    className="bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 text-sm font-semibold px-5 py-3 rounded-xl transition shrink-0 disabled:opacity-50"
                  >
                    {isWithdrawing ? "탈퇴 처리 중..." : "회원 탈퇴하기"}
                  </button>
                </div>
              </div>
          </div>}
          {/* 계정 설정 (30일 주기 닉네임 변경 & 회원 탈퇴) */}
          {activeTab === "SETTINGS" && (
            <div className="space-y-6"><BackButton onBack={backToMenu} />
              {/* 1. 닉네임 변경 카드 */}
              <div className="seed-panel">
                <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2 mb-2">
                   프로필 수정
                </h3>
                <p className="seed-description mb-4">가입일: {myInfo.created_at ? asDate(myInfo.created_at).toLocaleDateString("ko-KR") : "확인할 수 없음"}</p>
                <ProfilePhoto src={uploadUrl(myInfo.profile_image_url)} onUpdate={fetchMyData} />
                <p className="text-sm text-gray-500 font-medium mb-6">
                  커뮤니티에서 활동할 닉네임을 설정할 수 있습니다. 무분별한 변경 방지를 위해 <strong className="text-gray-800 font-semibold">변경 후 30일 동안은 재변경이 제한</strong>됩니다.
                </p>

                {!cooldownInfo.canChange && (
                  <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">

                    <div>
                      <p className="text-sm font-semibold text-amber-800">
                        현재 닉네임 변경 제한 기간입니다. (남은 기간: 약 {cooldownInfo.remainingDays}일)
                      </p>
                      <p className="text-xs font-medium text-amber-700 mt-1">
                        다음 변경 가능일: {cooldownInfo.nextAvailableDateStr} 이후
                      </p>
                    </div>
                  </div>
                )}

                <form onSubmit={handleUpdateNickname} className="space-y-4 max-w-lg">
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-2">
                      새 닉네임 (2~15자)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <input
                        type="text"
                        value={newNickname}
                        onChange={(e) => setNewNickname(e.target.value)}
                        placeholder="변경할 닉네임을 입력하세요"
                        maxLength={15}
                        disabled={!cooldownInfo.canChange || isUpdatingNickname}
                        className="flex-1 bg-gray-50 border border-gray-200 px-4 py-3 rounded-xl text-sm font-bold text-gray-800 focus:bg-white focus:ring-2 focus:ring-[#5299EB] outline-none disabled:opacity-60 disabled:cursor-not-allowed transition"
                      />
                      <button
                        type="submit"
                        disabled={!cooldownInfo.canChange || isUpdatingNickname}
                        className="bg-[#1D52C9] hover:bg-[#1742A4] text-white text-sm font-semibold px-6 py-3 rounded-xl shadow-sm transition disabled:bg-gray-300 disabled:cursor-not-allowed shrink-0"
                      >
                        {isUpdatingNickname ? "변경 중..." : "닉네임 변경"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>


            </div>
          )}
          </section>
        </div>
      </main>
    </div>
  );
}
