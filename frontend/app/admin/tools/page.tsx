"use client";
import ActionButton from "@/app/components/ActionButton";

import { useCallback, useEffect, useState } from "react";
import NewsAnalytics from "../../components/NewsAnalytics";
import Link from "next/link";
import { accountRequest } from "../../lib/api";
import { can, StaffInfo, roleNames } from "../../lib/permissions";
type Roles = {items: {id: number; nickname: string; role: string}[]; total: number; roles: Record<string, string[]>};
type Operations = {jobs: {id: number; kind: string; status: string; attempts: number; result_count: number; error_code: string | null}[]; metrics: {method: string; route: string; status: number; count: number; average_ms: number; max_ms: number}[]};

export default function StaffTools() {
  const [user, setUser] = useState<StaffInfo | null>(null);
  const [roles, setRoles] = useState<Roles | null>(null);
  const [page, setPage] = useState(1);
  const [operations, setOperations] = useState<Operations | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const load = useCallback(() => accountRequest<StaffInfo>("/users/me").then(async me => {
      setError(""); setRoles(null); setOperations(null); setUser(me);
      await Promise.all([
        can(me, "roles.manage") ? accountRequest<Roles>(`/admin/roles?page=${page}`).then(setRoles) : Promise.resolve(),
        can(me, "operations.manage") ? accountRequest<Operations>("/admin/operations").then(setOperations) : Promise.resolve(),
      ]);
    }).catch((e: Error) => setError(e.message)), [page]);
  useEffect(() => { void load(); }, [load]);
  async function mutate(action: () => Promise<unknown>) {
    setBusy(true); setError(""); setNotice("");
    try { await action(); setNotice("요청을 처리했습니다. 수집 작업은 아래 상태에서 완료 여부를 확인해 주세요."); await load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <main className="support-page account-form staff-tools"><h1>내 운영 도구</h1>
    <p>{roleNames[user?.role || ""] || "운영 권한"} · 부여받은 업무만 이용할 수 있어요.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <div className="issue-actions">
      {user?.is_admin && <Link className="ui-button ui-button-secondary" href="/admin/users">회원 정보</Link>}
      {can(user, "posts.moderate") && <Link className="ui-button ui-button-secondary" href="/admin">생활 의견·신고</Link>}
      {can(user, "missions.manage") && <Link className="ui-button ui-button-secondary" href="/admin/missions">미션 운영</Link>}
      {can(user, "activities.manage") && <Link className="ui-button ui-button-secondary" href="/admin/certifications">활동 인증 심사</Link>}
      {(can(user, "support.manage") || can(user, "notices.manage")) && <Link className="ui-button ui-button-secondary" href="/admin/support">고객지원·공지</Link>}
      {can(user, "shop.manage") && <Link className="ui-button ui-button-secondary" href="/shop">상점 관리</Link>}
      <ActionButton className="ui-button ui-button-secondary" isDisabled={busy} onClick={load} type="submit" variant="secondary" label="상태 새로고침" />
    </div>
    {roles && <section className="ui-panel account-form"><h2>업무 권한 배정</h2><p>역할 변경 시 기존 로그인 세션이 만료됩니다. 최고 관리자 권한은 이 화면에서 변경하지 않습니다.</p>
      {roles.items.map(person => <form key={person.id} className="issue-actions" onSubmit={e => { e.preventDefault(); const form = new FormData(e.currentTarget); void mutate(() => accountRequest(`/admin/roles/${person.id}`, {method: "PUT", body: JSON.stringify({role: form.get("role")})})); }}>
        <span>#{person.id} {person.nickname || "이름 없음"}</span>{person.role === "ADMIN" ? <strong>최고 관리자</strong> : <><label>역할<select name="role" key={person.role} defaultValue={person.role} disabled={busy}>{Object.keys(roles.roles).map(role => <option key={role} value={role}>{roleNames[role]}</option>)}</select></label><ActionButton className="ui-button ui-button-secondary" isDisabled={busy} type="submit" variant="secondary" label="권한 저장" /></>}
      </form>)}
      <div className="issue-actions"><button disabled={busy || page === 1} onClick={() => setPage(page-1)}>이전</button><span>{page}페이지</span><button disabled={busy || page*30 >= roles.total} onClick={() => setPage(page+1)}>다음</button></div>
    </section>}
    {operations && <section className="ui-panel account-form"><h2>수집 작업과 API 상태</h2><p>API 통계는 최근 24시간의 시간 단위 집계이며 최대 30초 늦게 반영됩니다. 서버 강제 종료 직전의 미저장 집계는 누락될 수 있습니다.</p>
      <div className="issue-actions">{["NEWS", "COUPONS", "LOCALS"].map(kind => <button className="ui-button ui-button-secondary" disabled={busy} key={kind} onClick={() => mutate(() => accountRequest(`/admin/operations/jobs/${kind}`, {method: "POST"}))}>{({NEWS:"뉴스",COUPONS:"쿠폰",LOCALS:"지역 상품"} as Record<string,string>)[kind]} 수집 요청</button>)}</div>
      <div className="overflow-x-auto"><table><caption>최근 수집 작업</caption><thead><tr><th>작업</th><th>상태</th><th>시도</th><th>처리 건수</th><th>오류 종류</th></tr></thead><tbody>{operations.jobs.map(j => <tr key={j.id}><td>#{j.id} {j.kind}</td><td>{j.status}</td><td>{j.attempts}</td><td>{j.result_count}</td><td>{j.error_code || "—"}</td></tr>)}</tbody></table></div>
      <div className="overflow-x-auto"><table><caption>API별 응답 집계</caption><thead><tr><th>API</th><th>성공/실패</th><th>HTTP 상태</th><th>호출</th><th>평균/최대(ms)</th></tr></thead><tbody>{operations.metrics.map(m => <tr key={`${m.method}${m.route}${m.status}`}><td>{m.method} {m.route}</td><td>{m.status < 400 ? "성공" : "실패"}</td><td>{m.status}</td><td>{m.count}</td><td>{m.average_ms} / {m.max_ms}</td></tr>)}</tbody></table></div>
    </section>}
    {can(user, "analytics.read") && <NewsAnalytics />}
  </main>;
}
