"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AuthorProfile from "../../components/AuthorProfile";
import ActionButton from "../../components/ActionButton";
import Modal from "../../components/Modal";
import { accountRequest } from "../../lib/api";
import { roleNames } from "../../lib/permissions";
import { formatApiDateTime } from "../../lib/date-time";

type Member = {
  id: number; nickname: string | null; email: string | null; phone_number: string | null;
  profile_image_url: string | null; country: string; region_name: string | null;
  login_provider: string; role: string; created_at: string | null; total_point: number;
  email_verified: boolean; email_from_social?: boolean; phone_verified: boolean; residence_valid: boolean;
};
type Members = { items: Member[]; total: number; page: number };
const providerName: Record<string, string> = { LOCAL: "이메일 가입", KAKAO: "카카오", NAVER: "네이버" };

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
    {selected && <Modal title="회원 상세 정보" onClose={() => setSelected(null)}>
      <div className="mb-5"><AuthorProfile nickname={selected.nickname} photo={selected.profile_image_url} label="회원" /></div>
      <dl className="admin-member-details">{[
        ["회원 번호", String(selected.id)], ["닉네임", selected.nickname || "미등록"], ["이메일", selected.email || "미등록"],
        ["전화번호", selected.phone_number || "미등록"], ["국가", selected.country === "KR" ? "대한민국" : selected.country],
        ["가입 지역", selected.region_name || "미등록"], ["가입 방식", providerName[selected.login_provider] || selected.login_provider],
        ["권한", roleNames[selected.role] || selected.role], ["보유 포인트", `${selected.total_point.toLocaleString()}P`],
        ["가입일", selected.created_at ? formatApiDateTime(selected.created_at) : "미등록"],
        ["이메일 확인", selected.email_from_social ? "소셜 계정에서 제공" : selected.email_verified ? "인증 완료" : "미인증"], ["휴대폰 인증", selected.phone_verified ? "완료" : "미인증"],
        ["거주 인증", selected.residence_valid ? "유효" : "미인증 또는 만료"],
      ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </Modal>}
  </main>;
}
