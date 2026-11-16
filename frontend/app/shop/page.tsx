"use client";
import ActionButton from "@/app/components/ActionButton";

import Image from "next/image";
import { can } from "@/app/lib/permissions";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { readApiError } from "@/app/lib/api";
import VerificationNotice from "../components/VerificationNotice";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import ServiceTitle from "../components/ServiceTitle";
import BackButton from "../components/BackButton";
import { useToast } from "@/app/components/ToastContext";

interface Product { 
  id: number; 
  name: string; 
  description: string; 
  price: number; 
  image_url?: string; 
  category: string; 
}

interface UserInfo {
  total_point: number;
  is_admin: boolean;
  permissions?: string[];
}

const shuffleArray = (array: Product[]) => [...array].sort(() => 0.5 - Math.random());

export default function ShopPage() {
  const { showToast, confirmAction } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isSyncingCoupon, setIsSyncingCoupon] = useState(false);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [syncJob, setSyncJob] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore the browser entry URL once; subsequent edits belong to the input.
    setSearchQuery(new URLSearchParams(window.location.search).get("search") || "");
  }, []);

  const [displayCoupons, setDisplayCoupons] = useState<Product[]>([]);
  const [displayLocals, setDisplayLocals] = useState<Product[]>([]);
  //  수동 등록 쿠폰 상태 추가
  const [displayManualCoupons, setDisplayManualCoupons] = useState<Product[]>([]);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState<number | "">("");
  const [imageUrl, setImageUrl] = useState("");
  const [category, setCategory] = useState("COUPON");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const savingRef = useRef(false);

  const fetchData = async () => {
    return fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/products`, { signal: AbortSignal.timeout(8000) }).then(async res => {
      if (!res.ok) throw new Error("상품 목록을 불러오지 못했습니다.");
      if (res.ok) {
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error("상품 목록을 불러오지 못했습니다.");
        setProducts(data);
        setProductsError("");
        
        //  수동 등록된 쿠폰 필터링 적용
        setDisplayManualCoupons(data.filter((p: Product) => p.category === "MANUAL_COUPON"));
        
        setDisplayCoupons(shuffleArray(data.filter((p: Product) => p.category === "COUPON")).slice(0, 4));
        setDisplayLocals(shuffleArray(data.filter((p: Product) => p.category === "LOCAL")).slice(0, 6));
      }
    }).catch(() => {
      setProductsError("상품 목록을 불러오지 못했습니다.");
    }).finally(() => { setProductsLoading(false); }).then(async () => {
    const token = localStorage.getItem("token");
    if (token) {
      setIsLoggedIn(true);
      try {
        const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (userRes.ok) {
          const userData = await userRes.json();
          setUserInfo(userData);
          setIsAdmin(can(userData, "shop.manage"));
        }
      } catch (e) {
        console.error(e);
      }
    }
    });
  };

  useEffect(() => { 
    fetchData(); 
  }, []);

  const handleUserRefresh = (targetCategory: "COUPON" | "LOCAL") => {
    const targetProducts = products.filter(p => p.category === targetCategory);
    if (targetCategory === "COUPON") {
      setDisplayCoupons(shuffleArray(targetProducts).slice(0, 4));
    } else {
      setDisplayLocals(shuffleArray(targetProducts).slice(0, 6));
    }
  };

  const handleSyncAPI = async (type: "coupons" | "locals") => {
    const isCoupon = type === "coupons";
    if (!(await confirmAction(`외부 ${isCoupon ? "쿠폰" : "특산물"} API에서 새로운 랜덤 상품들을 동기화하시겠습니까?`))) return;
    
    if (isCoupon) setIsSyncingCoupon(true); else setIsSyncingLocal(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/products/sync/${type}`, {
        method: "POST", 
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        showToast(` ${data.message}`, 'success');
        if (res.status === 202) setSyncJob(data.job_id);
        if (res.status !== 202) fetchData();
      } else {
        const err = await res.json(); 
        showToast(err.detail, 'error');
      }
    } catch { 
      showToast("통신 중 오류가 발생했습니다.", 'error'); 
    }
    if (isCoupon) setIsSyncingCoupon(false); else setIsSyncingLocal(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError("");
    const token = localStorage.getItem("token");
    const payload = { name, description, price: Number(price), image_url: imageUrl, category };
    const method = editingId ? "PUT" : "POST";
    const url = editingId 
      ? `${process.env.NEXT_PUBLIC_API_URL}/shop/products/${editingId}` 
      : `${process.env.NEXT_PUBLIC_API_URL}/shop/products`;

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) {
        setSaveError(await readApiError(res, "상품을 저장하지 못했습니다."));
        return;
      }
      showToast(editingId ? "상품 수정이 완료되었습니다." : "상품 등록이 완료되었습니다.", 'success');
      resetForm(); 
      fetchData(); 
    } catch {
      setSaveError("저장 결과를 확인할 수 없습니다. 상품 목록을 새로고침해 확인해 주세요.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const resetForm = () => { 
    setSaveError("");
    setEditingId(null); 
    setName(""); 
    setDescription(""); 
    setPrice(""); 
    setImageUrl(""); 
    setCategory("COUPON"); 
    setIsFormOpen(false); 
  };

  const handleEditClick = (product: Product) => { 
    if (savingRef.current) return;
    setSaveError("");
    setEditingId(product.id); 
    setName(product.name); 
    setDescription(product.description); 
    setPrice(product.price); 
    setImageUrl(product.image_url || ""); 
    setCategory(product.category || "COUPON"); 
    setIsFormOpen(true); 
    window.scrollTo({ top: 0, behavior: 'smooth' }); 
  };

  const purchasesInFlight = useRef(new Set<number>());
  const handleBuy = async (productId: number, productName: string, productPrice: number) => {
    if (!isLoggedIn) return showToast("로그인이 필요합니다.", 'error');
    if (purchasesInFlight.current.has(productId)) return;
    if (!(await confirmAction(`[${productName}] 상품을 교환하시겠습니까?\n차감 포인트: ${productPrice}P`))) return;
    purchasesInFlight.current.add(productId);
    const storageKey = `pending-purchase:${productId}`;
    try {
      let requestKey = sessionStorage.getItem(storageKey);
      if (!requestKey) {
        requestKey = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
        sessionStorage.setItem(storageKey, requestKey);
      }
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/products/${productId}/buy`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Idempotency-Key": requestKey }
      });
      if (res.status < 500) sessionStorage.removeItem(storageKey);
      if (res.ok) {
        showToast("교환되었습니다! 마이페이지 쿠폰함에서 확인하세요.", 'success');
        fetchData();
      } else {
        showToast(await readApiError(res, "포인트 교환을 완료하지 못했습니다."), 'error');
      }
    } catch {
      // Keep the key: the server may have committed before the connection failed.
      showToast("결과를 확인할 수 없습니다. 다시 시도하면 같은 요청으로 확인합니다.", 'error');
    } finally {
      purchasesInFlight.current.delete(productId);
    }
  };

  const isSearching = searchQuery.trim().length > 0;

  //  검색 시 수동 쿠폰도 필터링
  const finalManualCoupons = isSearching 
    ? products.filter(p => p.category === "MANUAL_COUPON" && (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.description.toLowerCase().includes(searchQuery.toLowerCase())))
    : displayManualCoupons;

  const finalCoupons = isSearching 
    ? products.filter(p => p.category === "COUPON" && (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.description.toLowerCase().includes(searchQuery.toLowerCase())))
    : displayCoupons;

  const finalLocals = isSearching 
    ? products.filter(p => p.category === "LOCAL" && (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.description.toLowerCase().includes(searchQuery.toLowerCase())))
    : displayLocals;

  return (
    <div className="ui-page min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800">
      <main className="service-page-main service-list-page shop-page">
        {isAdmin && <div><BackButton href="/admin" label="관리자 메인" /></div>}
        <VerificationNotice />
        <header className="board-heading"><ServiceTitle icon="market_check">포인트 상점</ServiceTitle></header>
        <div className="issue-callout"><strong>시제품 이용 안내</strong><p>현재 상점은 포인트 교환 흐름을 체험하는 공간입니다. 표시된 상품·쿠폰의 실제 구매나 제휴 매장 사용을 보장하지 않습니다.</p></div>
        
        {/* 1. 상단 포인트 요약 배너 */}
        <section className="ui-hero">
          <div className="z-10">
            <p className="text-gray-500 text-sm font-medium">사용 가능한 보유 포인트</p>
            <div className="ui-point-balance">
              {isLoggedIn && userInfo ? (
                <>
                  {userInfo.total_point.toLocaleString()} <span className="text-2xl sm:text-3xl text-[#1D52C9] font-semibold ml-1">P</span>
                </>
              ) : (
                <Link href="/login" className="text-xl sm:text-2xl text-gray-500 underline hover:text-[#1D52C9] transition">
                  로그인 후 확인하기 &gt;
                </Link>
              )}
            </div>
          </div>
          
          <div className="z-10 flex gap-3">
            <Link 
              href="/mypage" 
              className="ui-button ui-button-secondary"
            >
              내 쿠폰함 바로가기
            </Link>
          </div>


        </section>

        {/* 2. 상품 검색창 */}
        <section className="relative">

          <input 
            type="text" 
            placeholder="교환하고 싶은 상품권이나 지역 특산물을 검색해 보세요!" 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-2xl pl-4 pr-12 py-4 text-sm font-semibold focus:ring-2 focus:ring-[#5299EB] focus:outline-none shadow-sm transition placeholder-gray-400"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery("")} 
              className="absolute right-4 top-1/2 -translate-y-1/2 bg-gray-100 hover:bg-gray-200 text-gray-500 rounded-full w-7 h-7 flex items-center justify-center transition text-xs font-bold"
            >
              ×
            </button>
          )}
        </section>

        {/* 3. 관리자 전용 동기화 & 수동 등록 패널 */}
        {isAdmin && syncJob && <ActionButton className="ui-button ui-button-secondary" onClick={async () => {
          try {
            const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/sync-jobs/${syncJob}`, {headers:{Authorization:`Bearer ${localStorage.getItem("token")}`}});
            if (!res.ok) { showToast("동기화 상태를 확인하지 못했어요.", "error"); return; }
            const job = await res.json();
            if (job.status === "SUCCEEDED") { showToast(`동기화 완료 · ${job.result_count}개 처리`, "success"); setSyncJob(null); void fetchData(); }
            else if (job.status === "FAILED") { showToast("동기화에 실패했어요. 잠시 후 다시 요청해 주세요.", "error"); setSyncJob(null); }
            else showToast("아직 동기화 중이에요. 잠시 후 다시 확인해 주세요.", "info");
          } catch { showToast("동기화 상태를 확인하지 못했어요.", "error"); }
        }} type="submit" variant="secondary" label="요청한 동기화 상태 확인" />}
        {isAdmin && (
          <div className="bg-white p-6 rounded-2xl border border-blue-100 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">

              <h4 className="font-semibold text-gray-900 text-base">상점 관리자 컨트롤</h4>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button 
                onClick={() => handleSyncAPI("coupons")} 
                disabled={isSyncingCoupon} 
                className="flex-1 py-3 px-4 rounded-xl font-bold shadow-sm transition bg-[#1D52C9] text-white hover:bg-[#1742A4] disabled:bg-blue-300 text-sm"
              >
                {isSyncingCoupon ? " 연동 처리 중..." : " 쿠폰 데이터 동기화"}
              </button>
              <button 
                onClick={() => handleSyncAPI("locals")} 
                disabled={isSyncingLocal} 
                className="flex-1 py-3 px-4 rounded-xl font-bold shadow-sm transition bg-[#1D52C9] text-white hover:bg-[#1742A4] disabled:bg-blue-300 text-sm"
              >
                {isSyncingLocal ? " 연동 처리 중..." : " 특산물 데이터 동기화"}
              </button>
              <button 
                disabled={saving}
                onClick={() => { setIsFormOpen(!isFormOpen); if(isFormOpen) resetForm(); }} 
                className="flex-1 py-3 px-4 rounded-xl font-bold shadow-sm transition bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-sm"
              >
                상품 수동 등록 {isFormOpen ? "닫기 ▲" : "열기 ▼"}
              </button>
            </div>

            {isFormOpen && (
              <form onSubmit={handleSubmit} className="bg-gray-50 p-6 rounded-2xl border border-gray-200 space-y-4 mt-3">
                <fieldset disabled={saving} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">카테고리</label>
                    {/*  옵션에 스페셜 수동 쿠폰 추가 */}
                    <select 
                      value={category} 
                      onChange={e => setCategory(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-[#5299EB] outline-none"
                    >
                      <option value="COUPON">자동 동기화 쿠폰 (랜덤 노출)</option>
                      <option value="LOCAL">동네 특산물 (카드 앨범형)</option>
                      <option value="MANUAL_COUPON"> 스페셜 수동 쿠폰 (별도 칸 고정)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">상품명</label>
                    <input 
                      required 
                      value={name} 
                      onChange={e => setName(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-[#5299EB] outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">가격 (P)</label>
                    <input 
                      required 
                      type="number" min="0"
                      value={price} 
                      onChange={e => setPrice(e.target.value === "" ? "" : Number(e.target.value))}
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-[#5299EB] outline-none font-bold"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">이미지 URL (선택)</label>
                    <input 
                      value={imageUrl} 
                      onChange={e => setImageUrl(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-[#5299EB] outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">상품 설명</label>
                    <input 
                      required 
                      value={description} 
                      onChange={e => setDescription(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-[#5299EB] outline-none"
                    />
                  </div>
                </fieldset>
                {saveError && <p role="alert" className="ui-callout ui-callout-danger">{saveError}</p>}
                <div className="flex justify-end gap-2 pt-2">
                  {editingId && (
                    <button 
                      type="button" 
                      onClick={resetForm} disabled={saving}
                      className="px-5 py-2.5 bg-gray-200 text-gray-700 rounded-xl font-bold hover:bg-gray-300 text-sm"
                    >
                      취소
                    </button>
                  )}
                  <button 
                    type="submit" disabled={saving}
                    className="px-7 py-2.5 bg-[#1D52C9] text-white rounded-xl font-bold hover:bg-[#1742A4] shadow-md text-sm transition"
                  >
                    {saving ? "저장 중..." : editingId ? "수정 완료" : "상품 등록하기"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {productsError && <div className="ui-callout ui-callout-danger" role="alert"><p>{productsError}</p><ActionButton type="button" className="ui-button ui-button-secondary mt-3" isDisabled={productsLoading} onClick={() => { setProductsLoading(true); void fetchData(); }} variant="secondary" label="다시 불러오기" /></div>}
        {productsLoading && <p role="status">상품을 불러오는 중입니다.</p>}
        {!productsLoading && !productsError && <>
        {/*  추가된 수동 쿠폰 전용 섹션 */}
        {(finalManualCoupons.length > 0 || isAdmin) && (
          <section className="ui-panel space-y-6">
            <div className="ui-section-heading">
              <div>
                <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                   스페셜 모바일 쿠폰
                </h3>
                <p className="text-xs text-gray-500 mt-1">관리자가 등록한 한정판 쿠폰입니다.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {finalManualCoupons.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-12 bg-gray-50 rounded-2xl col-span-full">
                  현재 등록된 스페셜 쿠폰이 없습니다.
                </p>
              ) : finalManualCoupons.map(product => (
                <div 
                  key={product.id} 
                  className="ui-product-row group"
                >
                  <div 
                    className="w-16 h-16 rounded-xl bg-white border border-gray-100 overflow-hidden shrink-0 flex items-center justify-center p-2 cursor-pointer shadow-sm transition-transform"
                    onClick={() => handleBuy(product.id, product.name, product.price)}
                  >
                    <Image unoptimized width={640} height={640} 
                      src={product.image_url || "https://cdn-icons-png.flaticon.com/512/869/869687.png"} 
                      alt={product.name} 
                      className="w-full h-full object-contain" 
                    />
                  </div>
                  
                  <div 
                    className="flex-1 min-w-0 cursor-pointer" 
                    onClick={() => handleBuy(product.id, product.name, product.price)}
                  >
                    <h4 className="font-bold text-gray-900 text-sm truncate mb-0.5 group-hover:text-blue-600 transition-colors">
                      {product.name}
                    </h4>
                    <p className="text-xs text-gray-400 truncate mb-1">{product.description}</p>
                    <div className="ui-price">
                      {product.price.toLocaleString()} <span className="text-xs font-bold">P</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <button 
                        onClick={() => handleEditClick(product)} 
                        className="text-xs bg-white border border-gray-200 text-gray-600 px-2.5 py-1.5 rounded-lg hover:bg-gray-100 transition font-bold"
                      >
                        수정
                      </button>
                    )}
                    <button 
                      onClick={() => handleBuy(product.id, product.name, product.price)} 
                      className="bg-[#1D52C9] hover:bg-[#1742A4] text-white text-xs font-bold px-4 py-2 rounded-xl transition-all shadow-sm shrink-0"
                    >
                      교환
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* 4. 쿠폰 교환 섹션 (2열 카드 그리드) */}
        <section className="ui-panel space-y-6">
          <div className="ui-section-heading">
            <div>
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                 모바일 쿠폰 교환
              </h3>
              <p className="text-xs text-gray-500 mt-1">적립한 포인트로 카페, 편의점 쿠폰을 즉시 교환해 보세요.</p>
            </div>
            {!isSearching && (
              <button 
                onClick={() => handleUserRefresh("COUPON")} 
                className="text-xs text-gray-500 font-bold hover:text-blue-600 bg-gray-50 hover:bg-blue-50 px-3 py-2 rounded-xl transition flex items-center gap-1.5"
              >
                 다른 쿠폰 보기
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {finalCoupons.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-12 bg-gray-50 rounded-2xl col-span-full">
                {searchQuery ? "검색 조건에 맞는 쿠폰이 없습니다." : "등록된 쿠폰이 없습니다."}
              </p>
            ) : finalCoupons.map(product => (
              <div 
                key={product.id} 
                className="ui-product-row group"
              >
                <div 
                  className="w-16 h-16 rounded-xl bg-white border border-gray-100 overflow-hidden shrink-0 flex items-center justify-center p-2 cursor-pointer shadow-sm transition-transform"
                  onClick={() => handleBuy(product.id, product.name, product.price)}
                >
                  <Image unoptimized width={640} height={640} 
                    src={product.image_url || "https://cdn-icons-png.flaticon.com/512/869/869687.png"} 
                    alt={product.name} 
                    className="w-full h-full object-contain" 
                  />
                </div>
                
                <div 
                  className="flex-1 min-w-0 cursor-pointer" 
                  onClick={() => handleBuy(product.id, product.name, product.price)}
                >
                  <h4 className="font-bold text-gray-900 text-sm truncate mb-0.5 group-hover:text-blue-600 transition-colors">
                    {product.name}
                  </h4>
                  <p className="text-xs text-gray-400 truncate mb-1">{product.description}</p>
                  <div className="ui-price">
                    {product.price.toLocaleString()} <span className="text-xs font-bold">P</span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isAdmin && (
                    <button 
                      onClick={() => handleEditClick(product)} 
                      className="text-xs bg-white border border-gray-200 text-gray-600 px-2.5 py-1.5 rounded-lg hover:bg-gray-100 transition font-bold"
                    >
                      수정
                    </button>
                  )}
                  <button 
                    onClick={() => handleBuy(product.id, product.name, product.price)} 
                    className="bg-[#1D52C9] hover:bg-[#1742A4] text-white text-xs font-bold px-4 py-2 rounded-xl transition-all shadow-sm shrink-0"
                  >
                    교환
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. 동네 특산물 쇼핑 섹션 (3열 카드 앨범) */}
        <section className="ui-panel space-y-6">
          <div className="ui-section-heading">
            <div>
              <h3 className="text-xl font-bold text-gray-900 flex items-center gap-2">
                 동네 특산물 상점
              </h3>
              <p className="text-xs text-gray-500 mt-1">우리 동네 생산자와 함께하는 신선하고 믿을 수 있는 로컬 상품입니다.</p>
            </div>
            {!isSearching && (
              <button 
                onClick={() => handleUserRefresh("LOCAL")} 
                className="text-xs text-gray-500 font-bold hover:text-blue-600 bg-gray-50 hover:bg-blue-50 px-3 py-2 rounded-xl transition flex items-center gap-1.5"
              >
                 다른 특산물 보기
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-5">
            {finalLocals.length === 0 ? (
              <p className="text-sm text-gray-400 text-center col-span-full py-12 bg-gray-50 rounded-2xl">
                {searchQuery ? "검색 조건에 맞는 특산물이 없습니다." : "등록된 특산물이 없습니다."}
              </p>
            ) : finalLocals.map(product => (
              <div 
                key={product.id} 
                className="ui-product-card group"
              >
                <div>
                  <div 
                    onClick={() => handleBuy(product.id, product.name, product.price)} 
                    className="relative w-full aspect-square rounded-2xl bg-white overflow-hidden mb-3.5 cursor-pointer flex items-center justify-center p-3 border border-gray-100 shadow-sm"
                  >
                    <Image unoptimized width={640} height={640} 
                      src={product.image_url || "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&q=80&w=400&h=400"} 
                      alt={product.name} 
                      className="max-w-full max-h-full object-contain transition-transform duration-300"
                    />
                  </div>

                  <div 
                    onClick={() => handleBuy(product.id, product.name, product.price)} 
                    className="cursor-pointer space-y-1"
                  >
                    <h4 className="text-sm font-semibold text-gray-800 line-clamp-1 group-hover:text-blue-600 transition-colors">
                      {product.name}
                    </h4>
                    <p className="text-xs text-gray-400 line-clamp-1">{product.description}</p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 flex flex-wrap gap-3 justify-between items-center">
                  <div className="ui-price">
                    {product.price.toLocaleString()} <span className="text-xs font-bold text-blue-600">P</span>
                  </div>
                  
                  <div className="flex gap-1.5 items-center">
                    {isAdmin && (
                      <button 
                        onClick={() => handleEditClick(product)} 
                        className="text-[11px] bg-white border border-gray-200 text-gray-600 px-2 py-1 rounded-lg hover:bg-gray-100 font-bold transition"
                      >
                        수정
                      </button>
                    )}
                    <button 
                      onClick={() => handleBuy(product.id, product.name, product.price)} 
                      className="text-xs bg-[#1D52C9] hover:bg-[#1742A4] text-white font-bold px-3 py-1.5 rounded-xl transition shadow-sm"
                    >
                      교환
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        </>}
      </main>
    </div>
  );
}
