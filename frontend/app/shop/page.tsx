"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

interface Product {
  id: number;
  name: string;
  description: string;
  price: number;
}

export default function ShopPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState<number | "">("");

  const fetchProducts = async () => {
    try {
      const res = await fetch("http://127.0.0.1:8000/shop/products");
      if (res.ok) setProducts(await res.json());
    } catch (e) { console.error(e); }
  };

  useEffect(() => {
    fetchProducts();
    const token = localStorage.getItem("token");
    if (token) {
      setIsLoggedIn(true);
      try {
        const payload = JSON.parse(atob(token.split('.')[1]));
        setIsAdmin(Number(payload.sub) === 1);
      } catch (e) { console.error(e); }
    }
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = localStorage.getItem("token");
    const res = await fetch("http://127.0.0.1:8000/shop/products", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, description, price: Number(price) })
    });
    if (res.ok) {
      alert("상품이 등록되었습니다.");
      setName(""); setDescription(""); setPrice("");
      fetchProducts();
    }
  };

  const handleBuy = async (productId: number, productName: string, productPrice: number) => {
    if (!isLoggedIn) return alert("로그인이 필요합니다.");
    if (!confirm(`[${productName}] 상품을 ${productPrice}P로 교환하시겠습니까?`)) return;

    const token = localStorage.getItem("token");
    const res = await fetch(`http://127.0.0.1:8000/shop/products/${productId}/buy`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok) {
      alert("성공적으로 교환되었습니다! 마이페이지 쿠폰함에서 확인하세요.");
      // 남은 포인트 확인을 위해 마이페이지로 이동하거나 상태 업데이트
    } else {
      const err = await res.json();
      alert(err.detail);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-800">
      <main className="max-w-4xl mx-auto p-4 space-y-6 mt-4">
        <div className="bg-gradient-to-r from-blue-500 to-indigo-600 p-8 rounded-xl shadow-md text-white text-center">
          <h2 className="text-2xl font-bold mb-2">🎁 포인트 교환소</h2>
          <p className="opacity-90">봉사활동으로 모은 포인트를 유용한 쿠폰으로 교환해보세요!</p>
        </div>

        {isAdmin && (
          <form onSubmit={handleCreate} className="bg-white p-6 rounded-lg shadow-sm border border-blue-100 flex gap-4 items-end">
            <div className="flex-1"><label className="text-xs text-gray-500 block mb-1">상품명</label><input required value={name} onChange={e => setName(e.target.value)} className="w-full border rounded px-3 py-2 text-sm" placeholder="예: 종량제 봉투 10L" /></div>
            <div className="flex-1"><label className="text-xs text-gray-500 block mb-1">설명</label><input required value={description} onChange={e => setDescription(e.target.value)} className="w-full border rounded px-3 py-2 text-sm" placeholder="예: 주민센터에서 교환 가능" /></div>
            <div className="w-32"><label className="text-xs text-gray-500 block mb-1">가격 (P)</label><input required type="number" value={price} onChange={e => setPrice(Number(e.target.value))} className="w-full border rounded px-3 py-2 text-sm" /></div>
            <button type="submit" className="bg-blue-600 text-white px-6 py-2 rounded font-bold h-[38px]">등록</button>
          </form>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {products.map(product => (
            <div key={product.id} className="bg-white p-5 rounded-xl shadow-sm border border-gray-100 flex flex-col justify-between h-48 hover:shadow-md transition">
              <div>
                <h3 className="font-bold text-lg text-gray-900">{product.name}</h3>
                <p className="text-sm text-gray-500 mt-2 line-clamp-2">{product.description}</p>
              </div>
              <div className="mt-4 flex justify-between items-center border-t pt-4">
                <span className="font-extrabold text-blue-600 text-lg">{product.price} P</span>
                <button onClick={() => handleBuy(product.id, product.name, product.price)} className="bg-blue-50 text-blue-700 hover:bg-blue-100 px-4 py-2 rounded-lg text-sm font-bold transition">교환하기</button>
              </div>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}