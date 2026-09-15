"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
  image_url?: string;
  category: string; // 👈 카테고리 속성
}

interface UserInfo { total_point: number; }

export default function ShopPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  
  // 폼 토글 및 수정 상태
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState<number | "">("");
  const [imageUrl, setImageUrl] = useState("");
  const [category, setCategory] = useState("COUPON"); // 기본값 쿠폰

  const fetchData = async () => {
    try {
      const res = await fetch("http://127.0.0.1:8000/shop/products");
      if (res.ok) setProducts(await res.json());
    } catch (e) { console.error(e); }

    const token = localStorage.getItem("token");
    if (token) {
      setIsLoggedIn(true);
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setIsAdmin(Number(payload.sub) === 1);
        const userRes = await fetch("http://127.0.0.1:8000/users/me", { headers: { Authorization: `Bearer ${token}` } });
        if (userRes.ok) setUserInfo(await userRes.json());
      } catch (e) { console.error(e); }
    }
  };

  useEffect(() => { fetchData(); }, []);

  // 등록 및 수정 핸들러
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    const payload = { name, description, price: Number(price), image_url: imageUrl, category };
    
    const method = editingId ? "PUT" : "POST";
    const url = editingId ? `http://127.0.0.1:8000/shop/products/${editingId}` : "http://127.0.0.1:8000/shop/products";

    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      alert(editingId ? "상품이 수정되었습니다." : "상품이 등록되었습니다.");
      resetForm();
      fetchData();
    }
  };

  // 폼 초기화
  const resetForm = () => {
    setEditingId(null); setName(""); setDescription(""); setPrice(""); setImageUrl(""); setCategory("COUPON"); setIsFormOpen(false);
  };

  // 수정 버튼 클릭 시 폼 열기 및 데이터 세팅
  const handleEditClick = (product: Product) => {
    setEditingId(product.id);
    setName(product.name);
    setDescription(product.description);
    setPrice(product.price);
    setImageUrl(product.image_url || "");
    setCategory(product.category || "COUPON");
    setIsFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' }); // 폼으로 스크롤 이동
  };

  const handleBuy = async (productId: number, productName: string, productPrice: number) => {
    if (!isLoggedIn) return alert("로그인이 필요합니다.");
    if (!confirm(`[${productName}] 상품을 교환하시겠습니까?\n차감 포인트: ${productPrice}P`)) return;

    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/shop/products/${productId}/buy`, {
      method: "POST", headers: { Authorization: `Bearer ${token}` }
    });
    if (res.ok) {
      alert("성공적으로 교환되었습니다! 마이페이지 쿠폰함에서 확인하세요.");
      fetchData(); 
    } else {
      const err = await res.json(); alert(err.detail);
    }
  };

  // 👇 카테고리에 따라 데이터 완벽 분리
  const coupons = products.filter(p => p.category === "COUPON");
  const locals = products.filter(p => p.category === "LOCAL");

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800 pb-20 font-sans">
      <main className="max-w-2xl mx-auto p-4 sm:p-6 space-y-8 mt-4">
        
        {/* 상단: 내 포인트 영역 */}
        <section className="bg-white p-6 rounded-2xl shadow-sm border border-gray-200 flex justify-between items-center">
          <div>
            <p className="text-sm font-semibold text-gray-500 mb-1">내 포인트</p>
            <div className="text-3xl font-extrabold text-gray-900 tracking-tight">
              {isLoggedIn && userInfo ? (
                <>{userInfo.total_point.toLocaleString()} <span className="text-2xl text-blue-600 font-bold ml-0.5">P</span></>
              ) : (
                <Link href="/login" className="text-xl text-blue-600 hover:underline">로그인 후 확인 &gt;</Link>
              )}
            </div>
          </div>
          <Link href="/mypage" className="bg-gray-100 text-gray-600 text-sm font-bold px-4 py-2 rounded-lg hover:bg-gray-200 transition">
            내역 보기
          </Link>
        </section>

        {/* 👇 관리자 폼 (토글 아코디언 적용) */}
        {isAdmin && (
          <div className="mb-6">
            <button
              onClick={() => { setIsFormOpen(!isFormOpen); if(isFormOpen) resetForm(); }}
              className="w-full flex justify-between items-center px-6 py-4 rounded-xl font-bold shadow-sm transition bg-blue-50 text-blue-800 border border-blue-200 hover:bg-blue-100"
            >
              <span>👑 {editingId ? "상품 수정 폼 열려있음" : "관리자 상품 등록 폼 열기"}</span>
              <span className="text-xl">{isFormOpen ? "▲" : "▼"}</span>
            </button>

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
                  <div><label className="text-xs text-gray-500 block mb-1">상품명</label><input required value={name} onChange={e => setName(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition" /></div>
                  <div><label className="text-xs text-gray-500 block mb-1">가격 (P)</label><input required type="number" value={price} onChange={e => setPrice(Number(e.target.value))} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition" /></div>
                  <div className="col-span-2"><label className="text-xs text-gray-500 block mb-1">이미지 주소 (선택)</label><input value={imageUrl} onChange={e => setImageUrl(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition" /></div>
                  <div className="col-span-2"><label className="text-xs text-gray-500 block mb-1">상품 설명</label><input required value={description} onChange={e => setDescription(e.target.value)} className="w-full bg-gray-50 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-blue-500 outline-none transition" /></div>
                </div>
                <div className="flex gap-2">
                  {editingId && <button type="button" onClick={resetForm} className="w-1/3 bg-gray-200 text-gray-700 py-3 rounded-xl font-bold hover:bg-gray-300 transition">취소</button>}
                  <button type="submit" className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 shadow-sm transition">{editingId ? "수정 완료" : "상품 등록"}</button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* 쿠폰 카테고리 렌더링 */}
        <section>
          <div className="flex justify-between items-center mb-4 px-1">
            <h3 className="text-lg font-bold text-gray-900">포인트로 쿠폰 바꿔요</h3>
          </div>
          <div className="space-y-3">
            {coupons.length === 0 ? <p className="text-sm text-gray-400 text-center py-4">등록된 쿠폰이 없습니다.</p> : coupons.map(product => (
              <div key={product.id} className="bg-white border border-gray-100 shadow-sm flex items-center gap-4 p-4 rounded-2xl relative group">
                <div className="w-14 h-14 rounded-xl bg-gray-50 border border-gray-100 overflow-hidden shrink-0 flex items-center justify-center p-1.5 cursor-pointer" onClick={() => handleBuy(product.id, product.name, product.price)}>
                  <img src={product.image_url || "https://cdn-icons-png.flaticon.com/512/869/869687.png"} alt={product.name} className="w-full h-full object-cover rounded-lg" />
                </div>
                <div className="flex-1 min-w-0 cursor-pointer" onClick={() => handleBuy(product.id, product.name, product.price)}>
                  <div className="text-[17px] font-extrabold text-gray-900 mb-0.5">{product.price.toLocaleString()} P</div>
                  <div className="text-[13px] text-gray-500 truncate">{product.name} | {product.description}</div>
                </div>
                {/* 관리자 전용 수정 버튼 */}
                {isAdmin && (
                  <button onClick={() => handleEditClick(product)} className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded hover:bg-gray-200 mr-2 absolute right-16 top-4">수정</button>
                )}
                <div onClick={() => handleBuy(product.id, product.name, product.price)} className="text-blue-600 font-bold text-sm bg-blue-50 px-3 py-1.5 rounded-lg cursor-pointer hover:bg-blue-100 transition shrink-0">
                  교환
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 특산물 카테고리 렌더링 */}
        <section>
          <div className="flex justify-between items-center mb-4 px-1 mt-10">
            <h3 className="text-lg font-bold text-gray-900">포인트로 동네 특산물 쇼핑해요</h3>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-5">
            {locals.length === 0 ? <p className="text-sm text-gray-400 text-center col-span-full py-4">등록된 특산물이 없습니다.</p> : locals.map(product => (
              <div key={product.id} className="flex flex-col relative group">
                <div onClick={() => handleBuy(product.id, product.name, product.price)} className="relative w-full aspect-square rounded-[20px] bg-white border border-gray-100 shadow-sm overflow-hidden mb-3 cursor-pointer">
                  <img src={product.image_url || "https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&q=80&w=400&h=400"} alt={product.name} className="w-full h-full object-cover group-hover:scale-105 transition duration-300" />
                </div>
                <div className="px-1 flex justify-between items-start">
                  <div onClick={() => handleBuy(product.id, product.name, product.price)} className="cursor-pointer">
                    <div className="text-[14px] text-gray-700 leading-snug line-clamp-2 mb-1.5 font-medium group-hover:text-blue-600 transition">{product.name}</div>
                    <div className="text-[17px] font-extrabold text-gray-900">{product.price.toLocaleString()} <span className="text-[14px] text-blue-600 ml-0.5">P</span></div>
                  </div>
                  {/* 관리자 전용 수정 버튼 */}
                  {isAdmin && (
                    <button onClick={() => handleEditClick(product)} className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded hover:bg-gray-200 shrink-0">수정</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

      </main>
    </div>
  );
}