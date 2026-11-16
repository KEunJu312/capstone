"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MemberDetails, Member, providerName } from "../../components/MemberInfoButton";
import ActionButton from "../../components/ActionButton";
import { accountRequest } from "../../lib/api";

type Members = { items: Member[]; total: number; page: number };

export default function AdminUsers() {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState({ search: "", page: 1, refresh: 0 });
  const [data, setData] = useState<Members | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Member | null>(null);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    accountRequest<Members>(`/users/admin/members?${new URLSearchParams({ search: query.search, page: String(query.page) })}`, { cache: "no-store", signal: controller.signal })
      .then(result => { if (active) setData(result); })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; controller.abort(); };
  }, [query]);
  function load(search: string, page: number) {
    setData(null); setError(""); setSelected(null);
    setQuery(previous => ({ search, page, refresh: previous.refresh + 1 }));
  }
  return <main className="support-page account-form admin-members">
    <Link href="/admin/tools">← 운영 도구</Link>
    <h1>회원 정보</h1>
    <form className="admin-member-search" onSubmit={event => { event.preventDefault(); load(search.trim(), 1); }}>
      <label htmlFor="member-search">닉네임 또는 이메일<input id="member-search" value={search} onChange={event => setSearch(event.target.value)} maxLength={100} autoComplete="off" /></label>
      <ActionButton type="submit" className="ui-button ui-button-primary" variant="primary" label="검색" />
    </form>
    {error ? <div role="alert" className="ui-callout ui-callout-danger"><p>{error}</p><button className="ui-button ui-button-secondary" onClick={() => load(query.search, query.page)}>다시 불러오기</button></div> : !data ? <p role="status">회원 정보를 불러오는 중입니다.</p> : <>
      <p className="ui-description">총 {data.total}명</p>
      {!data.items.length && <p>검색 결과가 없습니다.</p>}
      <ul className="admin-member-list">{data.items.map(member => <li key={member.id}>
        <button type="button" onClick={() => setSelected(member)} className="admin-member-row">
          <span><strong>{member.nickname || "닉네임 미등록"}</strong><span>{member.email || "이메일 미등록"}</span></span>
          <span className="ui-description">{providerName[member.login_provider] || member.login_provider}<span aria-hidden="true"> ›</span></span>
        </button>
      </li>)}</ul>
      <nav className="issue-actions" aria-label="회원 목록 페이지">
        <button className="ui-button ui-button-secondary" disabled={query.page === 1} onClick={() => load(query.search, query.page - 1)}>이전</button>
        <span>{data.page}페이지</span>
        <button className="ui-button ui-button-secondary" disabled={query.page * 20 >= data.total} onClick={() => load(query.search, query.page + 1)}>다음</button>
      </nav>
    </>}
    {selected && <MemberDetails selected={selected} onClose={() => setSelected(null)} />}
  </main>;
}
