"use client";

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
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
}

const shuffleArray = (array: any[]) => [...array].sort(() => 0.5 - Math.random());

export default function ShopPage() {
  const router = useRouter();
  const { showToast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isSyncingCoupon, setIsSyncingCoupon] = useState(false);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  const [displayCoupons, setDisplayCoupons] = useState<Product[]>([]);
  const [displayLocals, setDisplayLocals] = useState<Product[]>([]);
  // 🌟 수동 등록 쿠폰 상태 추가
  const [displayManualCoupons, setDisplayManualCoupons] = useState<Product[]>([]);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState<number | "">("");
  const [imageUrl, setImageUrl] = useState("");
  const [category, setCategory] = useState("COUPON");

  const fetchData = async () => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/products`);
      if (res.ok) {
        const data = await res.json();
        setProducts(data);
        
        // 🌟 수동 등록된 쿠폰 필터링 적용
        setDisplayManualCoupons(data.filter((p: Product) => p.category === "MANUAL_COUPON"));
        
        setDisplayCoupons(shuffleArray(data.filter((p: Product) => p.category === "COUPON")).slice(0, 4));
        setDisplayLocals(shuffleArray(data.filter((p: Product) => p.category === "LOCAL")).slice(0, 6));
      }
    } catch (e) { 
      console.error(e); 
    }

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
          setIsAdmin(userData.is_admin === true);
        }
      } catch (e) {
        console.error(e);
      }
    }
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
    if (!confirm(`외부 ${isCoupon ? "쿠폰" : "특산물"} API에서 새로운 랜덤 상품들을 동기화하시겠습니까?`)) return;
    
    isCoupon ? setIsSyncingCoupon(true) : setIsSyncingLocal(true);
    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/products/sync/${type}`, {
        method: "POST", 
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        showToast(`✅ ${data.message}`, 'success');
        fetchData(); 
      } else {
        const err = await res.json(); 
        showToast(err.detail, 'error');
      }
    } catch (e) { 
      showToast("통신 중 오류가 발생했습니다.", 'error'); 
    }
    isCoupon ? setIsSyncingCoupon(false) : setIsSyncingLocal(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    const payload = { name, description, price: Number(price), image_url: imageUrl, category };
    const method = editingId ? "PUT" : "POST";
    const url = editingId 
      ? `${process.env.NEXT_PUBLIC_API_URL}/shop/products/${editingId}` 
      : `${process.env.NEXT_PUBLIC_API_URL}/shop/products`;

    const res = await fetch(url, {
      method, 
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, 
      body: JSON.stringify(payload)
    });
    if (res.ok) { 
      showToast(editingId ? "상품 수정이 완료되었습니다." : "상품 등록이 완료되었습니다.", 'success');
      resetForm(); 
      fetchData(); 
    }
  };

  const resetForm = () => { 
    setEditingId(null); 
    setName(""); 
    setDescription(""); 
    setPrice(""); 
    setImageUrl(""); 
    setCategory("COUPON"); 
    setIsFormOpen(false); 
  };

  const handleEditClick = (product: Product) => { 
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
    if (!confirm(`[${productName}] 상품을 교환하시겠습니까?\n차감 포인트: ${productPrice}P`)) return;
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
        const err = await res.json();
        showToast(err.message || "교환에 실패했습니다.", 'error');
      }
    } catch {
      // Keep the key: the server may have committed before the connection failed.
      showToast("결과를 확인할 수 없습니다. 다시 시도하면 같은 요청으로 확인합니다.", 'error');
    } finally {
      purchasesInFlight.current.delete(productId);
    }
  };

  const isSearching = searchQuery.trim().length > 0;

  // 🌟 검색 시 수동 쿠폰도 필터링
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
    <div className="min-h-screen bg-[#F4F6F8] pb-24 font-sans text-gray-800">
      <main className="max-w-[1000px] mx-auto p-4 sm:p-6 space-y-8 mt-6">
        
        {/* 1. 상단 포인트 요약 배너 */}
        <section className="relative overflow-hidden bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-500 rounded-3xl p-8 sm:p-10 text-white shadow-[0_15px_35px_-10px_rgba(37,99,235,0.4)] flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
          <div className="z-10">
            <div className="inline-flex items-center gap-2 mb-3 bg-white/20 backdrop-blur-md border border-white/30 px-3.5 py-1 rounded-full text-xs font-bold shadow-sm">
              <span>🎁</span>
              <span>모여용 포인트 리워드</span>
            </div>
            <p className="text-blue-100 text-sm font-medium">사용 가능한 보유 포인트</p>
            <div className="text-4xl sm:text-5xl font-black tracking-tight mt-1">
              {isLoggedIn && userInfo ? (
                <>
                  {userInfo.total_point.toLocaleString()} <span className="text-2xl sm:text-3xl text-yellow-300 font-extrabold ml-1">P</span>
                </>
              ) : (
                <Link href="/login" className="text-xl sm:text-2xl text-blue-100 underline hover:text-white transition">
                  로그인 후 확인하기 &gt;
                </Link>
              )}
            </div>
          </div>
          
          <div className="z-10 flex gap-3">
            <Link 
              href="/mypage" 
              className="bg-white text-blue-600 text-sm font-black px-6 py-3.5 rounded-2xl hover:bg-blue-50 hover:shadow-lg transition-all shadow-sm"
            >
              내 쿠폰함 바로가기 ➔
            </Link>
          </div>

          <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="absolute right-40 -top-10 w-32 h-32 bg-yellow-300/20 rounded-full blur-xl pointer-events-none"></div>
        </section>

        {/* 2. 상품 검색창 */}
        <section className="relative">
          <span className="absolute left-5 top-1/2 -translate-y-1/2 text-gray-400 text-lg">🔍</span>
          <input 
            type="text" 
            placeholder="교환하고 싶은 상품권이나 지역 특산물을 검색해 보세요!" 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-2xl pl-14 pr-12 py-4 text-sm font-semibold focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-sm transition placeholder-gray-400"
          />
          {searchQuery && (
            <button 
              onClick={() => setSearchQuery("")} 
              className="absolute right-4 top-1/2 -translate-y-1/2 bg-gray-100 hover:bg-gray-200 text-gray-500 rounded-full w-7 h-7 flex items-center justify-center transition text-xs font-bold"
            >
              ✕
            </button>
          )}
        </section>

        {/* 3. 관리자 전용 동기화 & 수동 등록 패널 */}
        {isAdmin && (
          <div className="bg-white p-6 rounded-3xl border border-blue-100 shadow-sm space-y-4">
            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
              <span className="text-xl">👑</span>
              <h4 className="font-extrabold text-gray-900 text-base">상점 관리자 컨트롤</h4>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button 
                onClick={() => handleSyncAPI("coupons")} 
                disabled={isSyncingCoupon} 
                className="flex-1 py-3 px-4 rounded-xl font-bold shadow-sm transition bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300 text-sm"
              >
                {isSyncingCoupon ? "⏳ 연동 처리 중..." : "🔄 쿠폰 데이터 동기화"}
              </button>
              <button 
                onClick={() => handleSyncAPI("locals")} 
                disabled={isSyncingLocal} 
                className="flex-1 py-3 px-4 rounded-xl font-bold shadow-sm transition bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-300 text-sm"
              >
                {isSyncingLocal ? "⏳ 연동 처리 중..." : "🔄 특산물 데이터 동기화"}
              </button>
              <button 
                onClick={() => { setIsFormOpen(!isFormOpen); if(isFormOpen) resetForm(); }} 
                className="flex-1 py-3 px-4 rounded-xl font-bold shadow-sm transition bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-sm"
              >
                상품 수동 등록 {isFormOpen ? "닫기 ▲" : "열기 ▼"}
              </button>
            </div>

            {isFormOpen && (
              <form onSubmit={handleSubmit} className="bg-gray-50 p-6 rounded-2xl border border-gray-200 space-y-4 mt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">카테고리</label>
                    {/* 🌟 옵션에 스페셜 수동 쿠폰 추가 */}
                    <select 
                      value={category} 
                      onChange={e => setCategory(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 outline-none"
                    >
                      <option value="COUPON">자동 동기화 쿠폰 (랜덤 노출)</option>
                      <option value="LOCAL">동네 특산물 (카드 앨범형)</option>
                      <option value="MANUAL_COUPON">⭐ 스페셜 수동 쿠폰 (별도 칸 고정)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">상품명</label>
                    <input 
                      required 
                      value={name} 
                      onChange={e => setName(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" 
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-gray-700 block mb-1">가격 (P)</label>
                    <input 
                      required 
                      type="number" 
                      value={price} 
                      onChange={e => setPrice(Number(e.target.value))} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none font-bold" 
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">이미지 URL (선택)</label>
                    <input 
                      value={imageUrl} 
                      onChange={e => setImageUrl(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" 
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-gray-700 block mb-1">상품 설명</label>
                    <input 
                      required 
                      value={description} 
                      onChange={e => setDescription(e.target.value)} 
                      className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 outline-none" 
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  {editingId && (
                    <button 
                      type="button" 
                      onClick={resetForm} 
                      className="px-5 py-2.5 bg-gray-200 text-gray-700 rounded-xl font-bold hover:bg-gray-300 text-sm"
                    >
                      취소
                    </button>
                  )}
                  <button 
                    type="submit" 
                    className="px-7 py-2.5 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 shadow-md text-sm transition"
                  >
                    {editingId ? "수정 완료" : "상품 등록하기"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 🌟 추가된 수동 쿠폰 전용 섹션 */}
        {(finalManualCoupons.length > 0 || isAdmin) && (
          <section className="bg-white p-7 sm:p-8 rounded-3xl border border-purple-100 shadow-sm space-y-6">
            <div className="flex justify-between items-center border-b border-gray-100 pb-4">
              <div>
                <h3 className="text-xl font-black text-gray-900 flex items-center gap-2">
                  <span className="bg-purple-100 text-purple-600 p-2 rounded-xl text-lg">⭐</span> 스페셜 모바일 쿠폰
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
                  className="bg-purple-50/30 hover:bg-white border border-purple-100 hover:border-purple-300 hover:shadow-md transition-all flex items-center gap-4 p-4 rounded-2xl relative group"
                >
                  <div 
                    className="w-16 h-16 rounded-xl bg-white border border-gray-100 overflow-hidden shrink-0 flex items-center justify-center p-2 cursor-pointer shadow-sm group-hover:scale-105 transition-transform" 
                    onClick={() => handleBuy(product.id, product.name, product.price)}
                  >
                    <img 
                      src={product.image_url || "https://cdn-icons-png.flaticon.com/512/869/869687.png"} 
                      alt={product.name} 
                      className="w-full h-full object-contain" 
                    />
                  </div>
                  
                  <div 
                    className="flex-1 min-w-0 cursor-pointer" 
                    onClick={() => handleBuy(product.id, product.name, product.price)}
                  >
                    <h4 className="font-bold text-gray-900 text-sm truncate mb-0.5 group-hover:text-purple-600 transition-colors">
                      {product.name}
                    </h4>
                    <p className="text-xs text-gray-400 truncate mb-1">{product.description}</p>
                    <div className="text-base font-black text-purple-600">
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
                      className="bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all shadow-sm shrink-0"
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
        <section className="bg-white p-7 sm:p-8 rounded-3xl border border-gray-100 shadow-sm space-y-6">
          <div className="flex justify-between items-center border-b border-gray-100 pb-4">
            <div>
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2">
                <span className="bg-blue-100 text-blue-600 p-2 rounded-xl text-lg">🎟️</span> 모바일 쿠폰 교환
              </h3>
              <p className="text-xs text-gray-500 mt-1">적립한 포인트로 카페, 편의점 쿠폰을 즉시 교환해 보세요.</p>
            </div>
            {!isSearching && (
              <button 
                onClick={() => handleUserRefresh("COUPON")} 
                className="text-xs text-gray-500 font-bold hover:text-blue-600 bg-gray-50 hover:bg-blue-50 px-3 py-2 rounded-xl transition flex items-center gap-1.5"
              >
                <span>🔄</span> 다른 쿠폰 보기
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
                className="bg-gray-50/70 hover:bg-white border border-gray-100 hover:border-blue-200 hover:shadow-md transition-all flex items-center gap-4 p-4 rounded-2xl relative group"
              >
                <div 
                  className="w-16 h-16 rounded-xl bg-white border border-gray-100 overflow-hidden shrink-0 flex items-center justify-center p-2 cursor-pointer shadow-sm group-hover:scale-105 transition-transform" 
                  onClick={() => handleBuy(product.id, product.name, product.price)}
                >
                  <img 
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
                  <div className="text-base font-black text-blue-600">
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
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all shadow-sm shrink-0"
                  >
                    교환
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. 동네 특산물 쇼핑 섹션 (3열 카드 앨범) */}
        <section className="bg-white p-7 sm:p-8 rounded-3xl border border-gray-100 shadow-sm space-y-6">
          <div className="flex justify-between items-center border-b border-gray-100 pb-4">
            <div>
              <h3 className="text-xl font-black text-gray-900 flex items-center gap-2">
                <span className="bg-emerald-100 text-emerald-600 p-2 rounded-xl text-lg">🌾</span> 동네 특산물 상점
              </h3>
              <p className="text-xs text-gray-500 mt-1">우리 동네 생산자와 함께하는 신선하고 믿을 수 있는 로컬 상품입니다.</p>
            </div>
            {!isSearching && (
              <button 
                onClick={() => handleUserRefresh("LOCAL")} 
                className="text-xs text-gray-500 font-bold hover:text-emerald-600 bg-gray-50 hover:bg-emerald-50 px-3 py-2 rounded-xl transition flex items-center gap-1.5"
              >
                <span>🔄</span> 다른 특산물 보기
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
                className="bg-gray-50/60 hover:bg-white rounded-3xl p-4 border border-gray-100 hover:border-emerald-200 hover:shadow-lg hover:-translate-y-1 transition-all flex flex-col justify-between group"
              >
                <div>
                  <div 
                    onClick={() => handleBuy(product.id, product.name, product.price)} 
                    className="relative w-full aspect-square rounded-2xl bg-white overflow-hidden mb-3.5 cursor-pointer flex items-center justify-center p-3 border border-gray-100 shadow-sm"
                  >
                    <img 
                      src={product.image_url || "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&q=80&w=400&h=400"} 
                      alt={product.name} 
                      className="max-w-full max-h-full object-contain group-hover:scale-105 transition-transform duration-300" 
                    />
                  </div>

                  <div 
                    onClick={() => handleBuy(product.id, product.name, product.price)} 
                    className="cursor-pointer space-y-1"
                  >
                    <h4 className="text-sm font-extrabold text-gray-800 line-clamp-1 group-hover:text-emerald-600 transition-colors">
                      {product.name}
                    </h4>
                    <p className="text-xs text-gray-400 line-clamp-1">{product.description}</p>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 flex justify-between items-center">
                  <div className="text-base font-black text-gray-900">
                    {product.price.toLocaleString()} <span className="text-xs font-bold text-emerald-600">P</span>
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
                      className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-xl transition shadow-sm"
                    >
                      교환
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

      </main>
    </div>
  );
}