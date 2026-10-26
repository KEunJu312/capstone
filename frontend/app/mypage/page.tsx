"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useToast } from '@/app/components/ToastContext';
import Barcode from "react-barcode";
const BarcodeComponent = Barcode as any;

interface MyInfo { 
  id: number; 
  email: string | null; 
  nickname: string | null; 
  total_point: number; 
  is_admin: boolean; 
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

  useEffect(() => {
    if (isFullyUsed) return;
    const interval = setInterval(async () => {
      const token = localStorage.getItem("token");
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/my-coupons/${coupon.id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        
        if (res.ok) {
          const data = await res.json();
          if (data.remaining_balance !== coupon.remaining_balance) {
            setCoupon(data);
            onUpdate();
          }
          if (data.is_used) {
            setIsFullyUsed(true);
            clearInterval(interval);
          }
        }
      } catch (e) { console.error(e); }
    }, 3000);

    return () => clearInterval(interval);
  }, [coupon.id, coupon.remaining_balance, isFullyUsed, onUpdate]);

  const barcodeValue = `CPN-${coupon.user_id}-${coupon.id}`;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
      <div className="bg-white p-8 rounded-[2rem] text-center max-w-sm w-full shadow-2xl relative overflow-hidden">
        {isFullyUsed ? (
          <div className="py-10 flex flex-col items-center animate-bounce">
            <span className="text-6xl mb-4">✅</span>
            <h3 className="text-2xl font-black text-gray-800 mb-2">사용 완료</h3>
            <p className="text-gray-500 font-bold">전액 결제가 완료되었습니다.</p>
          </div>
        ) : (
          <>
            <h3 className="text-2xl font-black mb-2 text-gray-900 line-clamp-1">{coupon.name}</h3>
            <p className="text-sm text-gray-500 mb-8 font-medium">매장 직원에게 아래 바코드를 보여주세요.</p>
            
            <div className="flex justify-center mb-8 bg-white p-4 rounded-xl border-2 border-gray-100 shadow-inner">
              <BarcodeComponent value={barcodeValue} width={1.8} height={70} displayValue={true} background="transparent" />
            </div>

            <div className="bg-pink-50/50 rounded-2xl p-5 mb-8 text-left border border-pink-100">
              <div className="flex justify-between mb-2">
                <span className="text-sm font-bold text-gray-500">총 발행 금액</span>
                <span className="text-sm font-bold text-gray-800">{coupon.total_amount?.toLocaleString()}원</span>
              </div>
              <div className="flex justify-between items-center border-t border-pink-100/50 pt-2 mt-2">
                <span className="text-sm font-black text-pink-500">현재 남은 잔액</span>
                <span className="text-xl font-black text-pink-600 transition-all duration-500">{coupon.remaining_balance?.toLocaleString()}원</span>
              </div>
            </div>
          </>
        )}
        <button onClick={onClose} className="w-full bg-gray-900 text-white py-4 rounded-2xl font-bold hover:bg-gray-800 transition shadow-md">
          닫기
        </button>
      </div>
    </div>
  );
}


export default function MyPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const [myInfo, setMyInfo] = useState<MyInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [myPoints, setMyPoints] = useState<PointHistory[]>([]);
  const [myApps, setMyApps] = useState<MyApp[]>([]);
  const [adminCertTab, setAdminCertTab] = useState<"REPORTS" | "CERTS">("REPORTS");
  const [adminCerts, setAdminCerts] = useState<AdminCert[]>([]);
  const [myPosts, setMyPosts] = useState<MyPost[]>([]);
  const [myComments, setMyComments] = useState<MyComment[]>([]);
  const [myCoupons, setMyCoupons] = useState<MyCoupon[]>([]); 
  const [myFollowedIssues, setMyFollowedIssues] = useState<FollowedIssue[]>([]);
  const [myHostedVols, setMyHostedVols] = useState<MyHostedVol[]>([]);
  
  const [activeTab, setActiveTab] = useState<"POINTS" | "MY_VOLUNTEERS" | "ADMIN_CERTS" | "POSTS" | "COUPONS" | "FOLLOWED_ISSUES" | "SETTINGS">("POINTS");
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
      const infoRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { headers });

      // 🌟 1. 만료되거나 유효하지 않은 토큰(401) 처리 -> 토큰 삭제 후 로그인 이동
      if (infoRes.status === 401) {
        localStorage.removeItem("token");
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

      setActiveTab(prev => {
        if (prev !== "POINTS") return prev;
        return isAdminUser ? "ADMIN_CERTS" : "POINTS";
      });

      if (isAdminUser) {
        fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/admin/certifications`, { headers })
          .then(res => res.ok ? res.json() : [])
          .then(setAdminCerts)
          .catch(() => {});
      }

      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/points`, { headers }).then(res => res.ok ? res.json() : []).then(setMyPoints).catch(() => {});
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/applications`, { headers }).then(res => res.ok ? res.json() : []).then(setMyApps).catch(() => {});
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/my-coupons`, { headers }).then(res => res.ok ? res.json() : []).then(setMyCoupons).catch(() => {});
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/hosted-volunteers`, { headers }).then(res => res.ok ? res.json() : []).then(setMyHostedVols).catch(() => {});

      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/posts`, { headers }).then(res => res.ok ? res.json() : []).then(setMyPosts).catch(() => {});
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/comments`, { headers }).then(res => res.ok ? res.json() : []).then(setMyComments).catch(() => {});
      fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me/followed-issues`, { headers }).then(res => res.ok ? res.json() : []).then(setMyFollowedIssues).catch(() => {});
    } catch (err) {
      console.error(err);
      setLoadError("백엔드 서버(8000번 포트)에 연결할 수 없습니다. 서버가 켜져 있는지 확인해 주세요.");
    }
  }, [router, showToast]);

  useEffect(() => { fetchMyData(); }, [fetchMyData]);

  const getNicknameCooldownInfo = () => {
    if (!myInfo?.nickname_updated_at) {
      return { canChange: true, remainingDays: 0, nextAvailableDateStr: null };
    }
    const rawDate = myInfo.nickname_updated_at.endsWith("Z")
      ? myInfo.nickname_updated_at
      : `${myInfo.nickname_updated_at}Z`;
    const updatedDate = new Date(rawDate);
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
    const confirmed = window.confirm(
      "정말로 회원 탈퇴를 진행하시겠습니까?\n\n탈퇴 시 보유하신 포인트, 교환한 쿠폰, 작성한 게시글 및 활동 내역이 모두 삭제되며 복구할 수 없습니다."
    );
    if (!confirmed) return;

    const token = localStorage.getItem("token");
    if (!token) return router.push("/login");

    setIsWithdrawing(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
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

  const handleSubmitCert = async (e: React.FormEvent, volunteerId: number) => {
    e.preventDefault();
    if (!certifyingVolId) return;
    
    const token = localStorage.getItem("token");
    const formData = new FormData();
    formData.append("content", certContent);
    if (certFile) formData.append("file", certFile);

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/certifications`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: formData
    });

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
      ? "이 활동을 마감하고 참여자 전원에게 포인트를 일괄 지급할까요?" 
      : "모집을 조기 마감하시겠습니까?";
    if (!confirm(msg)) return;

    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/complete`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("활동이 성공적으로 마감되었습니다!", "success"); fetchMyData(); } 
    else { const err = await res.json(); showToast(err.detail, "error"); }
  };

  const handleCancelApp = async (volunteerId: number) => {
    if (!confirm("정말 이 활동 신청을 취소하시겠습니까?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/${volunteerId}/apply`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("취소되었습니다.", "success"); fetchMyData(); } 
    else { const err = await res.json(); showToast(err.detail, "error"); }
  };

  const handleApprove = async (certId: number) => {
    if (!confirm("이 인증을 승인하고 포인트를 지급할까요?")) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/certifications/${certId}/approve`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { showToast("승인 완료!", "success"); fetchMyData(); }
  };

  const handleReject = async (certId: number) => {
    const reason = prompt("반려 사유를 입력해주세요 (유저에게 알림이 전송됩니다):", "내용 보완 필요");
    if (reason === null) return; 

    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/volunteers/certifications/${certId}/reject?reason=${encodeURIComponent(reason)}`, { 
      method: "POST", 
      headers: { Authorization: `Bearer ${token}` } 
    });
    
    if (res.ok) { 
      showToast("반려 처리 및 알림 전송이 완료되었습니다.", "info"); 
      fetchMyData(); 
    } else {
      const err = await res.json();
      showToast(err.detail || "반려 처리에 실패했습니다.", "error");
    }
  };

  if (loadError) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#F4F6F8] p-4 text-center">
      <p className="text-red-600 font-extrabold text-lg mb-2">⚠️ 연결 오류</p>
      <p className="text-gray-600 font-medium text-sm mb-6">{loadError}</p>
      <div className="flex gap-3">
        <button onClick={fetchMyData} className="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-blue-700 transition">다시 시도</button>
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
    <div className="min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800 relative">
      
      {selectedCoupon && (
        <CouponBarcodeModal 
          initialCoupon={selectedCoupon} 
          onClose={() => setSelectedCoupon(null)} 
          onUpdate={() => {
            const token = localStorage.getItem("token");
            fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/my-coupons`, { headers: { Authorization: `Bearer ${token}` } }).then(res => res.ok ? res.json() : []).then(setMyCoupons).catch(() => {});
          }} 
        />
      )}

      {previewImg && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 backdrop-blur-sm" onClick={() => setPreviewImg(null)}>
          <img src={previewImg} alt="원본 사진" className="max-w-full max-h-full rounded-2xl shadow-2xl" />
          <p className="absolute top-6 right-6 text-white font-bold cursor-pointer text-sm bg-gray-800/80 px-4 py-2 rounded-full hover:bg-gray-700 transition">✕ 닫기</p>
        </div>
      )}
      
      <main className="max-w-[1000px] mx-auto p-4 sm:p-6 mt-6 space-y-8">
        
        {/* 프로필 배너 */}
        <div className="flex justify-end">
          <button type="button" className="nav-auth" onClick={() => {
            if (!confirm("로그아웃 하시겠습니까?")) return;
            localStorage.removeItem("token");
            window.dispatchEvent(new Event("auth-changed"));
            showToast("로그아웃되었습니다.", "info");
            router.push("/");
          }}>로그아웃</button>
        </div>
        <section className="relative overflow-hidden bg-gradient-to-r from-blue-600 to-indigo-600 rounded-3xl p-8 sm:p-10 text-white shadow-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div className="z-10">
            <div className="flex flex-wrap items-center gap-3 mb-2">
              <h2 className="text-3xl font-black">
                {myInfo.nickname || (myInfo.email ? myInfo.email.split('@')[0] : '동네 이웃')} 님
              </h2>
              {isAdminUser && <span className="bg-red-500 text-white text-[11px] font-black px-2.5 py-1 rounded-md shadow-sm">👑 관리자</span>}
              <button
                type="button"
                onClick={() => setActiveTab("SETTINGS")}
                className="text-xs font-bold bg-white/15 hover:bg-white/25 text-white px-3 py-1.5 rounded-xl backdrop-blur-sm border border-white/20 transition flex items-center gap-1"
              >
                ✏️ 닉네임 변경
              </button>
            </div>
            
            {myInfo.email ? (
              <p className="text-sm font-medium text-blue-100">{myInfo.email}</p>
            ) : (
              <p className="text-xs font-bold text-blue-100 bg-white/10 px-3 py-1 rounded-md w-fit backdrop-blur-sm border border-white/20">
                ✓ 소셜 연동 계정
              </p>
            )}
          </div>
          
          <div className="z-10 sm:text-right bg-white/10 p-5 rounded-2xl backdrop-blur-sm border border-white/20">
            <p className="text-sm font-bold text-blue-100 mb-1">사용 가능한 보유 포인트</p>
            <p className="text-4xl sm:text-5xl font-black tracking-tight text-white">
              {(myInfo.total_point ?? 0).toLocaleString()} <span className="text-2xl sm:text-3xl font-extrabold ml-1 opacity-90">P</span>
            </p>
          </div>

          <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="absolute right-40 -top-10 w-32 h-32 bg-blue-400/20 rounded-full blur-xl pointer-events-none"></div>
        </section>

        {/* 네비게이션 탭 */}
        <div className="flex gap-2 border-b border-gray-200 overflow-x-auto pb-0 scrollbar-hide">
          {isAdminUser && (
            <button onClick={() => setActiveTab("ADMIN_CERTS")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "ADMIN_CERTS" ? "bg-red-600 text-white shadow-[0_-4px_10px_rgba(220,38,38,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>👑 전체 인증 승인 관리 <span className="bg-red-100 text-red-700 text-xs px-2 py-0.5 rounded-full ml-1.5">{adminCerts.length}</span></button>
          )}
          
          <button onClick={() => setActiveTab("POINTS")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "POINTS" ? "bg-blue-600 text-white shadow-[0_-4px_10px_rgba(37,99,235,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>포인트 내역</button>
          <button onClick={() => setActiveTab("MY_VOLUNTEERS")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "MY_VOLUNTEERS" ? "bg-green-600 text-white shadow-[0_-4px_10px_rgba(22,163,74,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>🤝 나의 봉사 (신청/주최)</button>
          <button onClick={() => setActiveTab("COUPONS")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "COUPONS" ? "bg-pink-600 text-white shadow-[0_-4px_10px_rgba(219,39,119,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>🎁 내 쿠폰함</button>
          <button onClick={() => setActiveTab("FOLLOWED_ISSUES")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "FOLLOWED_ISSUES" ? "bg-yellow-500 text-white shadow-[0_-4px_10px_rgba(234,179,8,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>⭐ 관심 이슈</button>
          <button onClick={() => setActiveTab("POSTS")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "POSTS" ? "bg-purple-600 text-white shadow-[0_-4px_10px_rgba(147,51,234,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>📝 내가 쓴 글/댓글</button>
          <button onClick={() => setActiveTab("SETTINGS")} className={`px-6 py-3.5 text-sm font-bold whitespace-nowrap rounded-t-2xl transition-all ${activeTab === "SETTINGS" ? "bg-gray-800 text-white shadow-[0_-4px_10px_rgba(31,41,55,0.2)]" : "bg-white text-gray-500 hover:bg-gray-50 hover:text-gray-800 border border-b-0 border-gray-200"}`}>⚙️ 계정 설정</button>
        </div>

        {/* 메인 콘텐츠 영역 */}
        <section className="space-y-6">
          
          {/* 나의 봉사 */}
          {activeTab === "MY_VOLUNTEERS" && (
            <div className="space-y-8">
              
              {/* --- 1. 내가 신청한 봉사 --- */}
              <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                  <span className="bg-green-100 text-green-600 p-2 rounded-xl text-lg">🙋</span> 내가 신청한 봉사
                </h3>
                {myApps.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">신청한 활동이 없습니다.</p> :
                  <div className="grid gap-5">
                    {myApps.map(app => {
                      const canCancel = new Date() <= new Date(app.end_date + 'Z');
                      return (
                        <div key={app.application_id} className="bg-white p-6 rounded-2xl border border-green-100 shadow-sm hover:shadow-md transition-all">
                          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 mb-4">
                            <h3 className="font-extrabold text-lg text-gray-900 line-clamp-1">{app.title}</h3>
                            <div className="flex shrink-0">
                              {app.cert_status === 'APPROVED' ? <span className="bg-blue-100 text-blue-700 text-xs font-black px-3 py-1.5 rounded-lg">✅ 인증 승인 완료</span>
                              : app.cert_status === 'PENDING' ? <span className="bg-yellow-100 text-yellow-700 text-xs font-black px-3 py-1.5 rounded-lg">⏳ 승인 대기중</span>
                              : app.cert_status === 'REJECTED' ? <span className="bg-red-50 text-red-600 text-xs font-black px-3 py-1.5 rounded-lg border border-red-200">❌ 반려됨 (재인증 필요)</span>
                              : null}
                            </div>
                          </div>
                          
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mt-2">
                            <span className="text-sm font-medium text-gray-500 bg-gray-50 px-3 py-1.5 rounded-lg">📅 {new Date(app.start_date + 'Z').toLocaleDateString()} ~ {new Date(app.end_date + 'Z').toLocaleDateString()}</span>
                            
                            <div className="flex gap-2 w-full sm:w-auto">
                              {(!app.cert_status || app.cert_status === 'REJECTED') && app.activity_type !== 'OFFICIAL' && (
                                <>
                                  {canCancel && <button onClick={() => handleCancelApp(app.volunteer_id)} className="flex-1 sm:flex-none text-xs bg-white hover:bg-red-50 text-gray-500 font-bold hover:text-red-600 px-4 py-2.5 rounded-xl border border-gray-200 hover:border-red-200 transition-colors">신청 취소</button>}
                                  <button onClick={() => setCertifyingVolId(certifyingVolId === app.volunteer_id ? null : app.volunteer_id)} className="flex-1 sm:flex-none bg-green-600 text-white text-xs font-bold px-5 py-2.5 rounded-xl hover:bg-green-700 shadow-sm transition-colors">📷 활동 인증하기</button>
                                </>
                              )}
                              
                              {(!app.cert_status || app.cert_status === 'REJECTED') && app.activity_type === 'OFFICIAL' && (
                                <>
                                  {canCancel && <button onClick={() => handleCancelApp(app.volunteer_id)} className="flex-1 sm:flex-none text-xs bg-white hover:bg-red-50 text-gray-500 font-bold hover:text-red-600 px-4 py-2.5 rounded-xl border border-gray-200 hover:border-red-200 transition-colors">신청 취소</button>}
                                  <button onClick={() => setCertifyingVolId(certifyingVolId === app.volunteer_id ? null : app.volunteer_id)} className="flex-1 sm:flex-none bg-green-600 text-white text-xs font-bold px-5 py-2.5 rounded-xl hover:bg-green-700 shadow-sm transition-colors">📷 참여자 인증하기</button>
                                </>
                              )}
                            </div>
                          </div>

                          {app.cert_status && app.cert_status !== 'REJECTED' && (
                            <div className="mt-5 p-4 bg-gray-50 rounded-2xl border border-gray-100 flex gap-4 items-center">
                              {app.cert_image_url && <img src={`${process.env.NEXT_PUBLIC_API_URL}${app.cert_image_url}`} onClick={() => setPreviewImg(`${process.env.NEXT_PUBLIC_API_URL}${app.cert_image_url}`)} className="w-20 h-20 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition shadow-sm shrink-0" />}
                              <div className="flex-1 min-w-0"><p className="text-xs text-gray-500 font-black mb-1">제출한 소감</p><p className="text-sm text-gray-800 font-medium bg-white p-3 rounded-xl border border-gray-100 line-clamp-2">"{app.cert_content}"</p></div>
                            </div>
                          )}

                          {certifyingVolId === app.volunteer_id && (!app.cert_status || app.cert_status === 'REJECTED') && (
                            <form onSubmit={(e) => handleSubmitCert(e, app.volunteer_id)} className="mt-5 p-5 bg-gray-50 rounded-2xl border border-green-200 space-y-4">
                              {app.cert_status === 'REJECTED' && (
                                <div className="p-4 bg-red-50 rounded-xl border border-red-100 mb-2">
                                  <p className="text-sm text-red-600 font-bold mb-1">※ 관리자에 의해 반려되었습니다. 내용을 보강해 재제출해주세요.</p>
                                  {app.cert_reject_reason && <p className="text-xs text-red-500 font-medium bg-white p-2.5 rounded-lg mt-2 shadow-sm border border-red-100">💬 반려 사유: {app.cert_reject_reason}</p>}
                                </div>
                              )}
                              <div><label className="block text-sm font-extrabold text-gray-800 mb-2">인증 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border border-gray-200 p-2.5 rounded-xl cursor-pointer" /></div>
                              <div><label className="block text-sm font-extrabold text-gray-800 mb-2">활동 소감</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동 내용이나 소감을 적어주세요." className="w-full bg-white border border-gray-200 p-3 rounded-xl text-sm focus:ring-2 focus:ring-green-500 outline-none resize-none" rows={3} /></div>
                              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-5 py-2.5 bg-gray-200 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-300">취소</button><button type="submit" className="px-6 py-2.5 bg-green-600 text-white rounded-xl text-sm font-bold hover:bg-green-700 shadow-sm">인증 제출</button></div>
                            </form>
                          )}
                        </div>
                      )
                    })}
                  </div>
                }
              </div>

              {/* --- 2. 내가 주최한 봉사 --- */}
              <div className="bg-white p-6 sm:p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                  <span className="bg-orange-100 text-orange-600 p-2 rounded-xl text-lg">📢</span> 내가 주최한 봉사
                </h3>
                {myHostedVols.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">주최 중인 활동이 없습니다.</p> :
                  <div className="grid gap-5">
                    {myHostedVols.map(vol => {
                      const isEnded = vol.status === 'COMPLETED' || new Date() > new Date(vol.end_date + 'Z');
                      return (
                        <div key={vol.id} className="bg-white p-6 rounded-2xl shadow-sm border border-orange-200 hover:shadow-md transition-all">
                          <div className="flex justify-between items-center mb-3">
                            <span className={`text-[11px] font-black px-2.5 py-1 rounded-md ${isEnded ? 'bg-gray-100 text-gray-600' : 'bg-green-100 text-green-700'}`}>
                              {isEnded ? '✅ 모집/활동 종료' : '🏃 진행 중'}
                            </span>
                            <Link href={`/volunteers/detail?id=${vol.id}`} className="text-xs text-orange-600 font-extrabold hover:underline">게시글 보기 →</Link>
                          </div>
                          
                          <h3 className="font-extrabold text-lg text-gray-900 truncate mb-4">{vol.title}</h3>
                          
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 text-sm">
                            <span className="font-medium text-gray-600 bg-gray-50 px-3 py-1.5 rounded-lg">신청자: <strong className="text-orange-600 font-black">{vol.app_count || 0}</strong> / {vol.capacity}명</span>
                            
                            <div className="flex gap-2 w-full sm:w-auto">
                              {vol.cert_status && vol.cert_status !== 'REJECTED' ? (
                                <button disabled className="flex-1 sm:flex-none bg-blue-100 text-blue-700 text-xs font-black px-4 py-2.5 rounded-xl cursor-not-allowed">
                                  ✅ 보고서 제출 완료
                                </button>
                              ) : (
                                <button onClick={() => setCertifyingVolId(certifyingVolId === vol.id ? null : vol.id)} className="flex-1 sm:flex-none bg-blue-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-blue-700 transition shadow-sm">
                                  📝 {vol.cert_status === 'REJECTED' ? '보고서 재작성' : '주최자 결과 인증'}
                                </button>
                              )}
                              
                              {vol.status !== "COMPLETED" && isAdminUser && (
                                <button onClick={() => handleCompleteVolunteer(vol.id, vol.activity_type === "OFFICIAL")} className="flex-1 sm:flex-none bg-orange-600 text-white text-xs font-bold px-4 py-2.5 rounded-xl hover:bg-orange-700 transition shadow-sm">
                                  마감 처리
                                </button>
                              )}
                            </div>
                          </div>

                          {vol.cert_status && vol.cert_status !== 'REJECTED' && (
                            <div className="mt-5 p-4 bg-gray-50 rounded-2xl border border-gray-100 flex gap-4 items-center">
                              {vol.cert_image_url && <img src={`${process.env.NEXT_PUBLIC_API_URL}${vol.cert_image_url}`} onClick={() => setPreviewImg(`${process.env.NEXT_PUBLIC_API_URL}${vol.cert_image_url}`)} className="w-20 h-20 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition shadow-sm shrink-0" />}
                              <div className="flex-1 min-w-0">
                                <p className="text-xs text-gray-500 font-black mb-1">제출한 보고서</p>
                                <p className="text-sm text-gray-800 font-medium bg-white p-3 rounded-xl border border-gray-100 line-clamp-2">"{vol.cert_content}"</p>
                              </div>
                            </div>
                          )}

                          {certifyingVolId === vol.id && (!vol.cert_status || vol.cert_status === 'REJECTED') && (
                            <form onSubmit={(e) => handleSubmitCert(e, vol.id)} className="mt-5 p-5 bg-gray-50 rounded-2xl border border-blue-200 space-y-4">
                              <p className="text-xs font-extrabold text-blue-700 bg-blue-100 px-3 py-2 rounded-lg mb-2">※ 주최자 권한으로 활동 결과를 보고합니다.</p>
                              
                              {vol.cert_status === 'REJECTED' && (
                                <div className="p-4 bg-red-50 rounded-xl border border-red-100 mb-2">
                                  <p className="text-sm text-red-600 font-bold mb-1">※ 관리자에 의해 반려되었습니다. 내용을 보강해 재제출해주세요.</p>
                                  {vol.cert_reject_reason && <p className="text-xs text-red-500 font-medium bg-white p-2.5 rounded-lg mt-2 shadow-sm border border-red-100">💬 반려 사유: {vol.cert_reject_reason}</p>}
                                </div>
                              )}
                              <div><label className="block text-sm font-extrabold text-gray-800 mb-2">결과 사진 업로드</label><input type="file" accept="image/*" onChange={e => setCertFile(e.target.files ? e.target.files[0] : null)} className="w-full text-sm bg-white border border-gray-200 p-2.5 rounded-xl cursor-pointer" /></div>
                              <div><label className="block text-sm font-extrabold text-gray-800 mb-2">완료 보고 내용</label><textarea required value={certContent} onChange={e => setCertContent(e.target.value)} placeholder="활동이 어떻게 마무리되었는지 구체적으로 적어주세요." className="w-full bg-white border border-gray-200 p-3 rounded-xl text-sm focus:ring-2 focus:ring-blue-500 outline-none resize-none" rows={3} /></div>
                              <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setCertifyingVolId(null)} className="px-5 py-2.5 bg-gray-200 text-gray-700 rounded-xl text-sm font-bold hover:bg-gray-300">취소</button><button type="submit" className="px-6 py-2.5 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 shadow-sm">보고서 제출</button></div>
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
          {activeTab === "ADMIN_CERTS" && (
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                <span className="bg-red-100 text-red-600 p-2 rounded-xl text-lg">👑</span> 전체 활동 인증 승인 대기열
              </h3>
              
              <div className="flex gap-2 border-b border-gray-100 pb-0 mb-6">
                <button onClick={() => setAdminCertTab("REPORTS")} className={`px-5 py-3 text-sm font-bold transition-all rounded-t-xl ${adminCertTab === "REPORTS" ? "bg-red-50 text-red-700 border border-b-0 border-red-100" : "text-gray-400 hover:bg-gray-50 hover:text-gray-600 border border-b-0 border-transparent"}`}>
                  주최자 결과 보고서 ({adminCerts.filter(c => c.is_report).length})
                </button>
                <button onClick={() => setAdminCertTab("CERTS")} className={`px-5 py-3 text-sm font-bold transition-all rounded-t-xl ${adminCertTab === "CERTS" ? "bg-red-50 text-red-700 border border-b-0 border-red-100" : "text-gray-400 hover:bg-gray-50 hover:text-gray-600 border border-b-0 border-transparent"}`}>
                  참여자 개별 인증 ({adminCerts.filter(c => !c.is_report).length})
                </button>
              </div>

              {(() => {
                const currentList = adminCerts.filter(c => adminCertTab === "REPORTS" ? c.is_report : !c.is_report);
                if (currentList.length === 0) return <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">대기 중인 {adminCertTab === "REPORTS" ? "보고서가" : "인증 내역이"} 없습니다.</p>;

                return (
                  <div className="grid gap-5">
                    {currentList.map(cert => (
                      <div key={cert.cert_id} className="bg-white p-6 rounded-2xl shadow-sm border border-red-200 flex flex-col md:flex-row gap-5 hover:shadow-md transition-shadow">
                        {cert.image_url ? 
                          <img src={`${process.env.NEXT_PUBLIC_API_URL}${cert.image_url}`} onClick={() => setPreviewImg(`${process.env.NEXT_PUBLIC_API_URL}${cert.image_url}`)} className="w-full md:w-36 md:h-36 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition shadow-sm shrink-0" /> 
                          : <div className="w-full md:w-36 md:h-36 bg-gray-50 rounded-xl flex items-center justify-center text-sm font-bold text-gray-400 border border-gray-200 shrink-0">사진 없음</div>
                        }
                        <div className="flex-1 flex flex-col justify-between">
                          <div>
                            <div className="bg-red-50 text-red-700 text-xs font-black px-3 py-1.5 rounded-lg w-fit mb-3 border border-red-100">📌 봉사명: {cert.volunteer_title}</div>
                            <p className="text-[11px] text-gray-500 font-extrabold bg-gray-100 px-2.5 py-1 rounded-md w-fit mb-2">
                              {adminCertTab === "REPORTS" ? "주최자" : "참여자"} [{cert.user_email || '동네 이웃'}] 님의 제출 내용
                            </p>
                            <p className="text-sm font-medium text-gray-700 mt-3 bg-gray-50 p-4 rounded-xl border border-gray-100 leading-relaxed">"{cert.content}"</p>
                            <p className="text-xs font-bold text-gray-400 mt-3">{new Date(cert.created_at).toLocaleString('ko-KR')}</p>
                          </div>
                          <div className="mt-5 flex gap-2 justify-end pt-4 border-t border-gray-100">
                            <button onClick={() => handleReject(cert.cert_id)} className="bg-white border-2 border-red-200 text-red-600 px-5 py-2.5 rounded-xl text-sm font-bold hover:bg-red-50 transition-colors">반려하기</button>
                            <button onClick={() => handleApprove(cert.cert_id)} className="bg-red-600 text-white px-6 py-2.5 rounded-xl text-sm font-bold hover:bg-red-700 shadow-md transition-colors">승인하기 {adminCertTab === "CERTS" ? "(포인트 지급)" : "(보고서 확인)"}</button>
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
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                <span className="bg-blue-100 text-blue-600 p-2 rounded-xl text-lg">💰</span> 포인트 적립/사용 내역
              </h3>
              {myPoints.length === 0 ? <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">아직 적립/사용된 포인트가 없습니다.</p> :
              <div className="overflow-hidden border border-gray-100 rounded-2xl">
                {myPoints.map((p, idx) => (
                  <div key={p.id} className={`p-5 flex justify-between items-center bg-white hover:bg-gray-50 transition-colors ${idx !== myPoints.length - 1 ? 'border-b border-gray-100' : ''}`}>
                    <div>
                      <p className="font-extrabold text-gray-800 text-[15px]">{p.description}</p>
                      <p className="text-xs font-medium text-gray-400 mt-1.5">{new Date(p.created_at + 'Z').toLocaleString('ko-KR')}</p>
                    </div>
                    <span className={`font-black text-lg ${p.amount > 0 ? 'text-blue-600' : 'text-red-500'}`}>
                      {p.amount > 0 ? '+' : ''}{p.amount.toLocaleString()} P
                    </span>
                  </div>
                ))}
              </div>}
            </div>
          )}

          {/* 내 쿠폰함 */}
          {activeTab === "COUPONS" && (
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                <span className="bg-pink-100 text-pink-600 p-2 rounded-xl text-lg">🎁</span> 내 쿠폰함
              </h3>
              {myCoupons.length === 0 ? <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">교환한 쿠폰이 없습니다. 상점에서 포인트로 쿠폰을 교환해보세요!</p> :
              <div className="grid gap-5 sm:grid-cols-2">
                {myCoupons.map(coupon => (
                  <div key={coupon.id} className={`p-6 rounded-3xl shadow-sm border flex flex-col justify-between ${coupon.is_used ? 'bg-gray-50 opacity-70 border-gray-200' : 'bg-white border-pink-200 hover:shadow-md transition-shadow'}`}>
                    <div className="flex gap-4 items-start">
                      {coupon.image_url ? (
                        <img 
                          src={coupon.image_url.startsWith('http') ? coupon.image_url : `${process.env.NEXT_PUBLIC_API_URL}${coupon.image_url}`} 
                          alt={coupon.name} 
                          className="w-16 h-16 rounded-2xl object-cover shadow-sm border border-gray-100 shrink-0 bg-white" 
                        />
                      ) : (
                        <div className="w-16 h-16 bg-pink-50 rounded-2xl flex items-center justify-center text-3xl shrink-0 shadow-sm border border-pink-100">🎁</div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start mb-2">
                          <h3 className="font-extrabold text-gray-900 line-clamp-1 truncate pr-2" title={coupon.name}>{coupon.name}</h3>
                          {coupon.is_used ? <span className="text-[10px] bg-gray-200 text-gray-600 px-2 py-1 rounded-md font-bold whitespace-nowrap shrink-0">사용완료</span> : <span className="text-[10px] bg-pink-100 text-pink-600 px-2 py-1 rounded-md font-black whitespace-nowrap shrink-0">미사용</span>}
                        </div>
                        {!coupon.is_used && (
                          <p className="text-sm font-extrabold text-pink-500 mb-1">
                            잔액: {coupon.remaining_balance?.toLocaleString()}원
                          </p>
                        )}
                        <p className="text-[11px] text-gray-500 mb-2 line-clamp-1 font-medium" title={coupon.description}>{coupon.description}</p>
                        <p className="text-[11px] font-bold text-gray-400">발급일: {new Date(coupon.created_at + 'Z').toLocaleDateString()}</p>
                      </div>
                    </div>
                    
                    <div className="mt-5 pt-5 border-t border-gray-100 flex justify-end">
                      {coupon.is_used ? (
                        <span className="text-sm font-bold text-gray-400 w-full text-center py-2.5">사용 완료된 쿠폰</span>
                      ) : (
                        <button 
                          onClick={() => setSelectedCoupon(coupon)}
                          className="w-full bg-pink-50 hover:bg-pink-100 text-pink-600 border border-pink-200 text-sm font-black px-5 py-3 rounded-xl transition shadow-sm"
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
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                <span className="bg-yellow-100 text-yellow-600 p-2 rounded-xl text-lg">⭐</span> 팔로우 중인 관심 이슈
              </h3>
              {myFollowedIssues.length === 0 ? <p className="text-gray-500 text-center py-12 bg-gray-50 rounded-2xl">아직 팔로우한 관심 이슈가 없습니다.</p> :
              <div className="grid gap-5 sm:grid-cols-2">
                {myFollowedIssues.map(issue => (
                  <Link key={issue.id} href={`/posts/detail?id=${issue.id}`} className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 hover:border-yellow-400 hover:shadow-md transition-all block group relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-16 h-16 bg-yellow-50 rounded-bl-full -z-10 group-hover:scale-150 transition-transform"></div>
                    <div className="flex justify-between items-start mb-4">
                      <span className="text-2xl group-hover:scale-110 transition-transform drop-shadow-sm">⭐</span>
                      <span className={`text-[11px] font-black px-2.5 py-1 rounded-md shadow-sm flex-shrink-0 ${issue.issue_status === 'RESOLVED' ? 'bg-green-500 text-white' : issue.issue_status === 'PARTICIPATING' ? 'bg-blue-500 text-white' : 'bg-gray-700 text-white'}`}>{issue.issue_status === 'RESOLVED' ? '✅ 해결됨' : issue.issue_status === 'PARTICIPATING' ? '🏃 참여 중' : '👀 검토 중'}</span>
                    </div>
                    <h3 className="font-extrabold text-gray-900 text-base truncate mb-2 group-hover:text-yellow-600 transition-colors">{issue.title}</h3>
                    <p className="text-[11px] font-bold text-gray-400">등록일: {new Date(issue.created_at + 'Z').toLocaleDateString()}</p>
                  </Link>
                ))}
              </div>}
            </div>
          )}

          {/* 내가 쓴 글/댓글 */}
          {activeTab === "POSTS" && (
            <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-6">
                <span className="bg-purple-100 text-purple-600 p-2 rounded-xl text-lg">📝</span> 내 활동 기록
              </h3>
              
              <div className="flex gap-2 border-b border-gray-100 pb-0 mb-6">
                <button onClick={() => setPostSubTab("POSTS")} className={`px-5 py-3 text-sm font-bold transition-all rounded-t-xl ${postSubTab === "POSTS" ? "bg-purple-50 text-purple-700 border border-b-0 border-purple-100" : "text-gray-400 hover:bg-gray-50 hover:text-gray-600 border border-b-0 border-transparent"}`}>내가 쓴 글</button>
                <button onClick={() => setPostSubTab("COMMENTS")} className={`px-5 py-3 text-sm font-bold transition-all rounded-t-xl ${postSubTab === "COMMENTS" ? "bg-purple-50 text-purple-700 border border-b-0 border-purple-100" : "text-gray-400 hover:bg-gray-50 hover:text-gray-600 border border-b-0 border-transparent"}`}>내가 쓴 댓글</button>
              </div>

              {postSubTab === "POSTS" && (
                myPosts.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">작성한 글이 없습니다.</p> :
                <ul className="space-y-4">
                  {myPosts.map(post => (
                    <li key={post.id} className="p-5 border border-gray-100 bg-white rounded-2xl hover:border-purple-300 hover:shadow-md transition-all cursor-pointer group" onClick={() => router.push(`/posts/detail?id=${post.id}`)}>
                      <div className="flex gap-2 items-center mb-2">
                        {post.category && <span className="text-[10px] font-extrabold bg-gray-100 text-gray-600 px-2 py-1 rounded-md">{post.category}</span>}
                        <h4 className="font-extrabold text-gray-900 text-sm line-clamp-1 group-hover:text-purple-600 transition-colors">{post.title}</h4>
                      </div>
                      <p className="text-[11px] font-bold text-gray-400">{new Date(post.created_at + 'Z').toLocaleString('ko-KR')}</p>
                    </li>
                  ))}
                </ul>
              )}

              {postSubTab === "COMMENTS" && (
                myComments.length === 0 ? <p className="text-gray-500 text-center py-10 bg-gray-50 rounded-2xl">작성한 댓글이 없습니다.</p> :
                <ul className="space-y-4">
                  {myComments.map(comment => (
                    <li key={comment.id} className="p-5 border border-gray-100 bg-white rounded-2xl hover:border-purple-300 hover:shadow-md transition-all cursor-pointer group" onClick={() => router.push(`/posts/detail?id=${comment.post_id}`)}>
                      <p className="text-sm font-medium text-gray-800 line-clamp-2 mb-3 bg-gray-50 p-3 rounded-xl border border-gray-100 group-hover:border-purple-100 transition-colors">"{comment.content}"</p>
                      <div className="flex flex-col sm:flex-row justify-between sm:items-center text-[11px] gap-2">
                        <span className="text-gray-500 truncate font-bold bg-gray-100 px-2 py-1 rounded-md">원문: {comment.post_title}</span>
                        <span className="text-gray-400 font-bold shrink-0">{new Date(comment.created_at + 'Z').toLocaleString('ko-KR')}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* 계정 설정 (30일 주기 닉네임 변경 & 회원 탈퇴) */}
          {activeTab === "SETTINGS" && (
            <div className="space-y-6">
              {/* 1. 닉네임 변경 카드 */}
              <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 sm:p-8">
                <h3 className="text-xl font-black text-gray-900 flex items-center gap-2 mb-2">
                  <span className="bg-blue-100 text-blue-600 p-2 rounded-xl text-lg">✏️</span> 닉네임 변경
                </h3>
                <p className="text-sm text-gray-500 font-medium mb-6">
                  커뮤니티에서 활동할 닉네임을 설정할 수 있습니다. 무분별한 변경 방지를 위해 <strong className="text-gray-800 font-extrabold">변경 후 30일 동안은 재변경이 제한</strong>됩니다.
                </p>

                {!cooldownInfo.canChange && (
                  <div className="mb-6 p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-start gap-3">
                    <span className="text-xl">⏳</span>
                    <div>
                      <p className="text-sm font-extrabold text-amber-800">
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
                    <label className="block text-xs font-extrabold text-gray-500 mb-2">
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
                        className="flex-1 bg-gray-50 border border-gray-200 px-4 py-3 rounded-xl text-sm font-bold text-gray-800 focus:bg-white focus:ring-2 focus:ring-blue-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed transition"
                      />
                      <button
                        type="submit"
                        disabled={!cooldownInfo.canChange || isUpdatingNickname}
                        className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-extrabold px-6 py-3 rounded-xl shadow-sm transition disabled:bg-gray-300 disabled:cursor-not-allowed shrink-0"
                      >
                        {isUpdatingNickname ? "변경 중..." : "닉네임 변경"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>

              {/* 2. 회원 탈퇴 카드 */}
              <div className="bg-white rounded-3xl shadow-sm border border-red-100 p-6 sm:p-8">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                  <div>
                    <h3 className="text-lg font-black text-red-600 flex items-center gap-2 mb-1">
                      <span className="bg-red-50 text-red-600 p-2 rounded-xl text-base">⚠️</span> 회원 탈퇴
                    </h3>
                    <p className="text-xs sm:text-sm text-gray-500 font-medium leading-relaxed">
                      탈퇴 시 보유하신 <strong className="text-gray-700 font-bold">포인트({(myInfo.total_point ?? 0).toLocaleString()} P)</strong>와 미사용 쿠폰, 작성 게시글 등 모든 개인 활동 정보가 즉시 삭제되며 복구할 수 없습니다.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleWithdrawAccount}
                    disabled={isWithdrawing}
                    className="bg-red-50 hover:bg-red-600 text-red-600 hover:text-white border border-red-200 text-sm font-extrabold px-5 py-3 rounded-xl transition shrink-0 disabled:opacity-50"
                  >
                    {isWithdrawing ? "탈퇴 처리 중..." : "회원 탈퇴하기"}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
