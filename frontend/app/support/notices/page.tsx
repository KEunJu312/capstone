"use client";
import ActionButton from "@/app/components/ActionButton";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SupportFrame from "../../components/SupportFrame";
import { accountRequest } from "../../lib/api";
export type Notice = { id: number; title: string; content: string; pinned: boolean; created_at: string; updated_at: string };

export default function NoticesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Notice[]>([]), [selected, setSelected] = useState<Notice | null>(null), [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(() => accountRequest<Notice[]>("/support/notices").then(rows => { setRows(rows); setError(""); }).catch(error => setError(error.message)).finally(() => setLoading(false)), []);
  useEffect(() => { void load(); }, [load]);
  return <SupportFrame title="공지사항" onBack={() => selected ? setSelected(null) : router.push("/support")}>
    {error && <div className="ui-callout ui-callout-danger" role="alert">{error}<ActionButton type="button" className="ui-button ui-button-secondary ml-3" onClick={() => { setLoading(true); setError(""); void load(); }} variant="secondary" label="다시 불러오기" /></div>}
    <section className="ui-panel account-form">{selected ? <article className="support-article"><h2>{selected.title}</h2><time>{new Date(selected.updated_at).toLocaleDateString("ko-KR")}</time><p>{selected.content}</p></article> : <>
      {loading ? <p role="status">공지를 불러오는 중입니다...</p> : !error && !rows.length && <p className="ui-description">등록된 공지사항이 없습니다.</p>}
      {rows.map(row => <button type="button" key={row.id} className="support-menu-row" onClick={() => setSelected(row)}><strong>{row.title}</strong><span aria-hidden="true">›</span></button>)}
    </>}</section>
  </SupportFrame>;
}
