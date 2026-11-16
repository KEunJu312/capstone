"use client";
import { useState } from "react";
import AuthorProfile from "./AuthorProfile";
import Modal from "./Modal";
import { accountRequest } from "../lib/api";
import { roleNames } from "../lib/permissions";
import { formatApiDateTime } from "../lib/date-time";
import { useToast } from "./ToastContext";
export type Member = {
  id: number; nickname: string | null; email: string | null; phone_number: string | null;
  profile_image_url: string | null; country: string; region_name: string | null;
  login_provider: string; role: string; created_at: string | null; total_point: number;
  email_verified: boolean; email_from_social?: boolean; phone_verified: boolean; residence_valid: boolean;
};
export const providerName: Record<string, string> = { LOCAL: "이메일 가입", KAKAO: "카카오", NAVER: "네이버" };


export function MemberDetails({ selected, onClose }: { selected: Member; onClose: () => void }) {
  return <Modal title="회원 상세 정보" onClose={onClose}>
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
    </Modal>;
}

export default function MemberInfoButton({ userId }: { userId: number }) {
  const [member, setMember] = useState<Member | null>(null);
  const [loading, setLoading] = useState(false);
  const { showToast } = useToast();
  async function open() {
    if (loading) return;
    setLoading(true);
    try { setMember(await accountRequest<Member>(`/users/admin/members/${userId}`, { cache: "no-store" })); }
    catch (error) { showToast((error as Error).message, "error"); }
    finally { setLoading(false); }
  }
  return <><button type="button" className="ui-button ui-button-secondary member-info-button" disabled={loading} onClick={() => void open()}>{loading ? "불러오는 중…" : "회원 정보"}</button>{member && <MemberDetails selected={member} onClose={() => setMember(null)} />}</>;
}
