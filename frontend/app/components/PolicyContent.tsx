import { policies } from "../lib/policies";

export default function PolicyContent({ id }: { id: string }) {
  const policy = policies.find(item => item.id === id);
  if (!policy) return null;
  return <article className="support-article"><p className="seed-description">문서 버전: 2026-10-27 · 운영 정보는 정식 서비스 전 확정 예정입니다.</p>
    {policy.sections.map(([title, content]) => <section key={title} className="mt-6"><h2>{title}</h2><p>{content}</p></section>)}
  </article>;
}
