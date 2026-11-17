"use client";
import { browserFetch as fetch } from "@/app/lib/browser-request";
import { useEffect, useState } from "react";
import Link from "next/link";
import { shortRegion } from "../lib/region";

interface Entry { id: number; title: string; content?: string; location?: string; region_id: number; region_name?: string; }
interface Listing { items: Entry[]; total_count: number; total_pages: number; }
interface Product { id: number; name: string; description: string | null; price: number; }
interface Result { id: number; title: string; description: string; href: string; region?: string; }
interface Group { items: Result[]; total: number; pages: number; }

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}${path}`, {
    headers: localStorage.getItem("token") ? { Authorization: `Bearer ${localStorage.getItem("token")}` } : {}, cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Search failed: ${response.status}`);
  return response.json();
}

export default function SearchResults({ query, page }: { query: string; page: number }) {
  const [response, setResponse] = useState<{ query: string; page: number; results: PromiseSettledResult<Group>[] } | null>(null);
  const loading = response?.query !== query || response?.page !== page;
  const results = loading ? [] : response.results;
  const categories = ["동네 소식", "지역 참여", "포인트 상점"];
  useEffect(() => {
    let active = true;
    const load = async () => {
      const search = new URLSearchParams({ search: query, page: String(page), city: "용인시" });
      const regions = query ? await get<{ id: number; name: string }[]>("/regions").catch(() => []) : [];
      const loaded = query ? await Promise.allSettled<Group>([
        get<Listing>(`/posts?${search}&page_size=10`).then(data => ({
          total: data.total_count, pages: data.total_pages,
          items: data.items.map(item => ({ id: item.id, title: item.title,
            description: item.content || "", href: `/posts/${item.id}`,
            region: shortRegion(item.region_name || regions.find(region => region.id === item.region_id)?.name) })),
        })),
        get<Listing>(`/volunteers?${search}&limit=10`).then(data => ({
          total: data.total_count, pages: data.total_pages,
          items: data.items.map(item => ({ id: item.id, title: item.title,
            description: item.location || "", href: `/volunteers/${item.id}` })),
        })),
        get<Product[]>("/shop/products").then(data => {
          const items = data.filter(item => `${item.name} ${item.description || ""}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
          return { total: items.length, pages: Math.ceil(items.length / 10),
            items: items.slice((page - 1) * 10, page * 10).map(item => ({ id: item.id,
              title: item.name, description: `${item.price.toLocaleString()}P · ${item.description || ""}`,
              href: `/shop?search=${encodeURIComponent(query)}` })),
          };
        }),
      ]) : [];
      if (active) { setResponse({ query, page, results: loaded }); }
    };
    void load();
    return () => { active = false; };
  }, [query, page]);
  const pages = Math.max(1, ...results.map(result => result.status === "fulfilled" ? result.value.pages : 1));
  const pageLink = (value: number) => `/search?${new URLSearchParams({ q: query, page: String(value) })}`;

  return (
    <div className="home-blue">
      <div className="home-shell">
        <div className="home-intro"><h1>통합 검색</h1><p>동네 소식부터 포인트 상품까지 한 번에 찾아보세요.</p></div>
        <form action="/search" role="search" className="nav-search search-page-form">
          <label htmlFor="search-query" className="sr-only">통합 검색</label>
          <input className="site-search-input" id="search-query" type="search" name="q" defaultValue={query} maxLength={100} required placeholder="모여용 검색" />
          <button type="submit">검색</button>
        </form>
        {query ? <p className="search-summary">“{query}” 검색 결과 · {page}페이지</p> : <p className="home-empty">검색어를 입력해 주세요.</p>}
        {loading && <p role="status" className="search-summary">검색 결과를 불러오는 중입니다...</p>}
        <div className="home-stack">
          {results.map((result, index) => (
            <section className="home-card" key={categories[index]}>
              <header><h2>{categories[index]}</h2>{result.status === "fulfilled" && <span className="home-badge">{result.value.total}건</span>}</header>
              {result.status === "rejected" ? <p role="status">검색 결과를 불러오지 못했습니다. 잠시 후 다시 검색해 주세요.</p>
                : result.value.items.length ? <ul>{result.value.items.map(item => (
                  <li key={item.id}><Link className="home-row" href={item.href}>
                    <div className="home-item"><h3>{item.title}</h3><p className="home-excerpt">{item.description}</p>{item.region && <p className="home-post-meta">{item.region}</p>}</div><span aria-hidden="true">→</span>
                  </Link></li>
                ))}</ul> : <p className="home-empty">검색 결과가 없습니다.</p>}
            </section>
          ))}
        </div>
        {query && <nav className="search-pagination" aria-label="검색 결과 페이지">
          {page > 1 && <Link href={pageLink(page - 1)}>← 이전</Link>}
          {page < pages && <Link href={pageLink(page + 1)}>다음 →</Link>}
        </nav>}
      </div>
    </div>
  );
}
