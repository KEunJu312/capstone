"use client";
import { useRouter, useSearchParams } from "next/navigation";
import SupportFrame from "../../components/SupportFrame";
import { policies, policySources } from "../../lib/policies";
import PolicyContent from "../../components/PolicyContent";
export default function PoliciesPage() {
  const router = useRouter();
  const selected = useSearchParams().get("policy");
  const policy = policies.find(item => item.id === selected);
  return <SupportFrame title="약관 및 정책" backHref="/support">
    <p className="ui-callout ui-callout-danger mb-6">운영 검토용 초안입니다. 운영자·보호책임자·보관기간·수탁사 등 미확정 정보를 확인한 뒤 최종 공지·동의 절차에 사용해야 합니다.</p>
    <div className="policy-tabs" role="group" aria-label="약관 및 정책 종류">{policies.map(item => <button type="button" key={item.id} aria-pressed={selected === item.id} onClick={() => router.replace(`/support/policies?policy=${item.id}`)}>{item.title}</button>)}</div>
    {policy && <article className="ui-panel support-article mt-6"><PolicyContent id={policy.id} /><footer className="account-separator"><h2>관련 공식 자료</h2>{policySources.map(([title, href]) => <a key={href} className="account-text-link block mt-2" href={href} target="_blank" rel="noopener noreferrer">{title}</a>)}</footer></article>}
  </SupportFrame>;
}
