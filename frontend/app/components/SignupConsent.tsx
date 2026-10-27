"use client";
import { useState } from "react";
import PolicyDialog from "./PolicyDialog";

export default function SignupConsent({ terms, privacy, onTerms, onPrivacy }: { terms: boolean; privacy: boolean; onTerms: (value: boolean) => void; onPrivacy: (value: boolean) => void }) {
  const [policy, setPolicy] = useState("");
  return <fieldset className="signup-consent"><legend>필수 동의</legend>
    <div><label><input type="checkbox" required checked={terms} onChange={event => onTerms(event.target.checked)} />서비스 이용약관 동의</label><button type="button" onClick={() => setPolicy("terms")}>자세히</button></div>
    <div><label><input type="checkbox" required checked={privacy} onChange={event => onPrivacy(event.target.checked)} />개인정보 수집·이용 동의</label><button type="button" onClick={() => setPolicy("privacy")}>자세히</button></div>
    {policy && <PolicyDialog id={policy} onClose={() => setPolicy("")} />}
  </fieldset>;
}
