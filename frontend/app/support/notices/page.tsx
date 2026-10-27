"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import SupportFrame from "../../components/SupportFrame";
import { accountRequest } from "../../lib/api";
export type Notice = { id: number; title: string; content: string; pinned: boolean; created_at: string; updated_at: string };

export default function NoticesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Notice[]>([]), [selected, setSelected] = useState<Notice | null>(null), [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = () => { setLoading(true); setError(""); accountRequest<Notice[]>("/support/notices").then(setRows).catch(error => setError(error.message)).finally(() => setLoading(false)); };
  useEffect(load, []);
  return <SupportFrame title="공지사항" onBack={() => selected ? setSelected(null) : router.push("/support")}>
    {error && <div className="seed-callout seed-callout-danger" role="alert">{error}<button type="button" className="seed-button seed-button-secondary ml-3" onClick={load}>다시 불러오기</button></div>}
    <section className="seed-panel account-form">{selected ? <article className="support-article"><h2>{selected.title}</h2><time>{new Date(selected.updated_at).toLocaleDateString("ko-KR")}</time><p>{selected.content}</p></article> : <>
      {loading ? <p role="status">공지를 불러오는 중입니다...</p> : !rows.length && <p className="seed-description">등록된 공지사항이 없습니다.</p>}
      {rows.map(row => <button type="button" key={row.id} className="support-menu-row" onClick={() => setSelected(row)}><div>{row.pinned && <span className="seed-chip mb-2">중요 공지</span>}<strong>{row.title}</strong><p>{new Date(row.updated_at).toLocaleDateString("ko-KR")}</p></div><span aria-hidden="true">›</span></button>)}
    </>}</section>
  </SupportFrame>;
}
