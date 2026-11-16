"use client";

import { useState } from "react";
import Link from "next/link";
import Modal from "./Modal";
import { serviceHelp } from "../lib/service-help";

export default function ServiceHelp() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<(typeof serviceHelp)[number] | null>(null);
  function close() { setOpen(false); setSelected(null); }
  return <>
    <button type="button" className="service-help-trigger" aria-label="이용 안내 열기" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-8 8H5l-3 2v-10a9 9 0 0 1 18 0Z" /><path d="M8.5 8.5a3 3 0 0 1 5.8 1c0 2-2.8 2-2.8 3.5M11.5 15.5h.01" /></svg>
    </button>
    {open && <Modal title="모여용 이용 도우미" className="service-help-dialog" onClose={close}>
      <p>어떤 이용 방법이 궁금한가요?</p>
      <div className="service-help-topics" aria-label="궁금한 항목 선택">
        {serviceHelp.map(topic => <button key={topic.id} type="button" aria-pressed={selected?.id === topic.id} onClick={() => setSelected(topic)}>{topic.title}</button>)}
      </div>
      <div className="service-help-answer" aria-live="polite" aria-atomic="true">
        {selected ? <><h3>{selected.title}</h3><p>{selected.summary}</p><p className="ui-description">{selected.note}</p><Link href={selected.href} onClick={close} className="account-text-link">자세한 안내 보기 →</Link></> : <p className="ui-description">항목을 선택하면 이용 순서와 공지사항을 안내합니다.</p>}
      </div>
    </Modal>}
  </>;
}
