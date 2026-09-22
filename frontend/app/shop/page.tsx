"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface Product { id: number; name: string; description: string; price: number; image_url?: string; category: string; }
interface UserInfo { total_point: number; }

// 무작위로 배열을 섞어주는 헬퍼 함수
const shuffleArray = (array: any[]) => [...array].sort(() => 0.5 - Math.random());

export default function ShopPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [isSyncingCoupon, setIsSyncingCoupon] = useState(false);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // 👇 유저에게 보여줄 무작위 추출 상품 상태
  const [displayCoupons, setDisplayCoupons] = useState<Product[]>([]);
  const [displayLocals, setDisplayLocals] = useState<Product[]>([]);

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
        // 데이터를 처음 가져왔을 때 배열을 섞어서 화면에 세팅
        setDisplayCoupons(shuffleArray(data.filter((p: Product) => p.category === "COUPON")).slice(0, 4));
        setDisplayLocals(shuffleArray(data.filter((p: Product) => p.category === "LOCAL")).slice(0, 6));
      }
    } catch (e) { console.error(e); }

    const token = localStorage.getItem("token");
    if (token) {
      setIsLoggedIn(true);
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setIsAdmin(Number(payload.sub) === 1);
        const userRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/users/me`, { headers: { Authorization: `Bearer ${token}` } });
        if (userRes.ok) setUserInfo(await userRes.json());
      } catch (e) { console.error(e); }
    }
  };

  useEffect(() => { fetchData(); }, []);

  // 👇 유저가 '새로고침' 버튼을 눌렀을 때 실행되는 함수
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
        method: "POST", headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        alert(`✅ ${data.message}`);
        fetchData(); 
      } else {
        const err = await res.json(); alert(err.detail);
      }
    } catch (e) { alert("통신 중 오류가 발생했습니다."); }
    isCoupon ? setIsSyncingCoupon(false) : setIsSyncingLocal(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    const payload = { name, description, price: Number(price), image_url: imageUrl, category };
    const method = editingId ? "PUT" : "POST";
    const url = editingId ? `${process.env.NEXT_PUBLIC_API_URL}/shop/products/${editingId}` : `${process.env.NEXT_PUBLIC_API_URL}/shop/products`;

    const res = await fetch(url, {
      method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify(payload)
    });
    if (res.ok) { alert(editingId ? "상품 수정 완료" : "상품 등록 완료"); resetForm(); fetchData(); }
  };

  const resetForm = () => { setEditingId(null); setName(""); setDescription(""); setPrice(""); setImageUrl(""); setCategory("COUPON"); setIsFormOpen(false); };
  const handleEditClick = (product: Product) => { setEditingId(product.id); setName(product.name); setDescription(product.description); setPrice(product.price); setImageUrl(product.image_url || ""); setCategory(product.category || "COUPON"); setIsFormOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  const handleBuy = async (productId: number, productName: string, productPrice: number) => {
    if (!isLoggedIn) return alert("로그인이 필요합니다.");
    if (!confirm(`[${productName}] 상품을 교환하시겠습니까?\n차감 포인트: ${productPrice}P`)) return;
    const token = localStorage.getItem("token");
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/shop/products/${productId}/buy`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) { alert("교환되었습니다! 마이페이지 쿠폰함에서 확인하세요."); fetchData(); } 
    else { const err = await res.json(); alert(err.detail); }
  };

  // 👇 검색 중인지 판단
  const isSearching = searchQuery.trim().length > 0;

  // 검색 중이면 필터링된 전체를, 아니면 셔플된(무작위 추출된) 상품만 보여줌
  const finalCoupons = isSearching 
    ? products.filter(p => p.category === "COUPON" && (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.description.toLowerCase().includes(searchQuery.toLowerCase())))
    : displayCoupons;

  const finalLocals = isSearching 
    ? products.filter(p => p.category === "LOCAL" && (p.name.toLowerCase().includes(searchQuery.toLowerCase()) || p.description.toLowerCase().includes(searchQuery.toLowerCase())))
    : displayLocals;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 pb-20 font-sans">
      <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-6 mt-4">
        
        {/* 상단: 내 포인트 영역 */}
        <section className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex justify-between items-center">
          <div>
            <p className="text-sm font-semibold text-gray-500 mb-1">내 포인트</p>
            <div className="text-3xl font-extrabold text-gray-900 tracking-tight">
              {isLoggedIn && userInfo ? (<>{userInfo.total_point.toLocaleString()} <span className="text-2xl text-blue-600 font-bold ml-0.5">P</span></>) : (<Link href="/login" className="text-xl text-blue-600 hover:underline">로그인 후 확인 &gt;</Link>)}
            </div>
          </div>
          <Link href="/mypage" className="bg-gray-100 text-gray-600 text-sm font-bold px-4 py-2 rounded-lg hover:bg-gray-200 transition">내역 보기</Link>
        </section>

        {/* 검색 바 */}
        <section className="relative">
          <input 
            type="text" 
            placeholder="원하는 상품이나 브랜드를 검색해보세요" 
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full bg-white border border-gray-200 rounded-xl pl-12 pr-10 py-3.5 text-sm font-medium focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none shadow-sm transition placeholder-gray-400"
          />
          <div className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-5 h-5"><path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" /></svg>
          </div>
          {searchQuery && (
            <button onClick={() => setSearchQuery("")} className="absolute right-3 top-1/2 -translate-y-1/2 bg-gray-200 hover:bg-gray-300 text-gray-600 rounded-full p-1 transition">
              <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-4 h-4"><path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" /></svg>
            </button>
          )}
        </section>

        {/* 관리자 기능 */}
        {isAdmin && (
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <button onClick={() => handleSyncAPI("coupons")} disabled={isSyncingCoupon} className="flex-1 px-4 py-3 rounded-xl font-bold shadow-sm transition bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-400">
                {isSyncingCoupon ? "⏳ 랜덤 연동 중..." : "🔄 쿠폰 랜덤 연동"}
              </button>
              <button onClick={() => handleSyncAPI("locals")} disabled={isSyncingLocal} className="flex-1 px-4 py-3 rounded-xl font-bold shadow-sm transition bg-teal-600 text-white hover:bg-teal-700 disabled:bg-teal-400">
                {isSyncingLocal ? "⏳ 랜덤 연동 중..." : "🔄 특산물 랜덤 연동"}
              </button>
              <button onClick={() => { setIsFormOpen(!isFormOpen); if(isFormOpen) resetForm(); }} className="flex-1 px-4 py-3 rounded-xl font-bold shadow-sm transition bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100">
                수동 폼 {isFormOpen ? "닫기 ▲" : "열기 ▼"}
              </button>
            </div>

            {isFormOpen && (
              <form onSubmit={handleSubmit} className="bg-white p-6 mt-3 rounded-2xl border border-blue-100 space-y-4 shadow-sm">
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="text-xs text-gray-500 block mb-1">카테고리</label>
                    <select value={category} onChange={e => setCategory(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none">
                      <option value="COUPON">포인트 쿠폰 (리스트형)</option>
                      <option value="LOCAL">동네 특산물 (그리드 앨범형)</option>
                    </select>
                  </div>
                  <div><label className="text-xs text-gray-500 block mb-1">상품명</label><input required value={name} onChange={e => setName(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /></div>
                  <div><label className="text-xs text-gray-500 block mb-1">가격 (P)</label><input required type="number" value={price} onChange={e => setPrice(Number(e.target.value))} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /></div>
                  <div className="col-span-2"><label className="text-xs text-gray-500 block mb-1">이미지 주소 (선택)</label><input value={imageUrl} onChange={e => setImageUrl(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /></div>
                  <div className="col-span-2"><label className="text-xs text-gray-500 block mb-1">상품 설명</label><input required value={description} onChange={e => setDescription(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none" /></div>
                </div>
                <div className="flex gap-2">
                  {editingId && <button type="button" onClick={resetForm} className="w-1/3 bg-gray-200 text-gray-700 py-3 rounded-xl font-bold hover:bg-gray-300">취소</button>}
                  <button type="submit" className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 shadow-sm">{editingId ? "수정 완료" : "수동 등록"}</button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 쿠폰 영역 */}
        <section>
          <div className="flex justify-between items-end mb-4 px-1">
            <h3 className="text-lg font-bold text-gray-900">포인트로 쿠폰 바꿔요</h3>
            {/* 👇 유저용 새로고침 버튼 (검색 중이 아닐 때만 노출) */}
            {!isSearching && (
              <button onClick={() => handleUserRefresh("COUPON")} className="text-xs text-gray-500 font-bold hover:text-blue-600 transition flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
                다른 쿠폰 보기
              </button>
            )}
          </div>
          <div className="space-y-3">
            {finalCoupons.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8 bg-white rounded-2xl border border-gray-100">{searchQuery ? "검색 결과가 없습니다." : "등록된 쿠폰이 없습니다."}</p>
            ) : finalCoupons.map(product => (
              <div key={product.id} className="bg-white border border-gray-100 shadow-sm flex items-center gap-4 p-4 rounded-2xl relative group">
                <div className="w-14 h-14 rounded-xl bg-gray-50 border border-gray-100 overflow-hidden shrink-0 flex items-center justify-center p-1.5 cursor-pointer" onClick={() => handleBuy(product.id, product.name, product.price)}>
                  <img src={product.image_url || "https://cdn-icons-png.flaticon.com/512/869/869687.png"} alt={product.name} className="w-full h-full object-contain rounded-lg" />
                </div>
                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => handleBuy(product.id, product.name, product.price)}>
                  <div className="text-[17px] font-extrabold text-gray-900 mb-0.5">{product.price.toLocaleString()} P</div>
                  <div className="text-[13px] text-gray-500 truncate">{product.name} | {product.description}</div>
                </div>
                {isAdmin && <button onClick={() => handleEditClick(product)} className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded hover:bg-gray-200 mr-2 absolute right-16 top-4">수정</button>}
                <div onClick={() => handleBuy(product.id, product.name, product.price)} className="text-blue-600 font-bold text-sm bg-blue-50 px-3 py-1.5 rounded-lg cursor-pointer hover:bg-blue-100 shrink-0">교환</div>
              </div>
            ))}
          </div>
        </section>

        {/* 특산물 영역 */}
        <section>
          <div className="flex justify-between items-end mb-4 px-1 mt-6">
            <h3 className="text-lg font-bold text-gray-900">포인트로 동네 특산물 쇼핑해요</h3>
            {/* 👇 유저용 새로고침 버튼 */}
            {!isSearching && (
              <button onClick={() => handleUserRefresh("LOCAL")} className="text-xs text-gray-500 font-bold hover:text-blue-600 transition flex items-center gap-1">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" className="w-3.5 h-3.5"><path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" /></svg>
                다른 특산물 보기
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-5">
            {finalLocals.length === 0 ? (
              <p className="text-sm text-gray-400 text-center col-span-full py-8 bg-white rounded-2xl border border-gray-100">{searchQuery ? "검색 결과가 없습니다." : "등록된 특산물이 없습니다."}</p>
            ) : finalLocals.map(product => (
              <div key={product.id} className="flex flex-col relative group">
                <div onClick={() => handleBuy(product.id, product.name, product.price)} className="relative w-full aspect-square rounded-[20px] bg-white border border-gray-100 shadow-sm overflow-hidden mb-3 cursor-pointer p-2 flex items-center justify-center">
                  <img src={product.image_url || "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&q=80&w=400&h=400"} alt={product.name} className="max-w-full max-h-full object-contain group-hover:scale-105 transition duration-300" />
                </div>
                <div className="px-1 flex justify-between items-start">
                  <div onClick={() => handleBuy(product.id, product.name, product.price)} className="cursor-pointer">
                    <div className="text-[14px] text-gray-700 leading-snug line-clamp-2 mb-1.5 font-medium group-hover:text-blue-600 transition">{product.name}</div>
                    <div className="text-[17px] font-extrabold text-gray-900">{product.price.toLocaleString()} <span className="text-[14px] text-blue-600 ml-0.5">P</span></div>
                  </div>
                  {isAdmin && <button onClick={() => handleEditClick(product)} className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded hover:bg-gray-200 shrink-0">수정</button>}
                </div>
              </div>
            ))}
          </div>
        </section>

      </main>
    </div>
  );
}