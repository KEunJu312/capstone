"use client";

import { useEffect, useState } from "react";
import ActionButton from "./ActionButton";
import Callout from "./Callout";
import { accountRequest } from "../lib/api";
import IssueSubmissionDraft, { type SubmissionDraft } from "./IssueSubmissionDraft";
import IssueDraftAssistant from "./IssueDraftAssistant";

type Draft = { fingerprint: string; submission?: SubmissionDraft };

export default function IssueProposal({ postId, enabled, sourceVersion = 0, canAssist = false, assistantAvailable = false, onRecordSubmission }: { postId: number; enabled: boolean; sourceVersion?: number; canAssist?: boolean; assistantAvailable?: boolean; onRecordSubmission?: () => void }) {
  return <section className="account-separator" aria-label="제안 검토">
    {canAssist
      ? <IssueDraftAssistant key={postId} postId={postId} sourceVersion={sourceVersion} available={assistantAvailable} onRecordSubmission={onRecordSubmission} />
      : <CommunityDraft key={postId} postId={postId} enabled={enabled} sourceVersion={sourceVersion} onRecordSubmission={onRecordSubmission} />}
  </section>;
}

// Other residents can still prepare shared text without using the author's AI allowance.
function CommunityDraft({ postId, enabled, sourceVersion, onRecordSubmission }: { postId: number; enabled: boolean; sourceVersion: number; onRecordSubmission?: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const [dirty, setDirty] = useState(false), [reloadWarning, setReloadWarning] = useState(false);
  const [generation, setGeneration] = useState(0), [draftVersion, setDraftVersion] = useState(sourceVersion);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ""; } };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  async function generate() {
    setPending(true); setError("");
    try {
      const result = await accountRequest<Draft>(`/posts/${postId}/workspace/proposal`);
      if (!result.submission) throw new Error("제출 초안을 불러오지 못했습니다. 다시 시도해 주세요.");
      setDraft(result); setGeneration(value => value + 1); setDraftVersion(sourceVersion);
      setDirty(false); setReloadWarning(false);
    } catch (e) { setError((e as Error).message); }
    finally { setPending(false); }
  }
  return <div className="proposal-review">
    <h3>용인시에 전달할 내용 준비</h3>
    <p>작성한 내용으로 제출용 문안을 만듭니다. 접수는 공식 사이트에서 진행합니다.</p>
    <ActionButton type="button" variant="primary" isDisabled={pending || !enabled} isLoading={pending} onClick={() => dirty ? setReloadWarning(true) : void generate()} label={draft ? "초안 다시 만들기" : "제출 초안 만들기"} />
    {!enabled && <p className="ui-description">작성자가 문제 정보에 장소와 확인 날짜를 저장하면 초안을 만들 수 있습니다.</p>}
    {reloadWarning && <div className="issue-callout" role="alert"><p>다시 불러오면 편집한 초안이 바뀝니다.</p><div className="issue-actions">
      <ActionButton type="button" variant="secondary" isDisabled={pending} onClick={() => setReloadWarning(false)} label="계속 작성" />
      <ActionButton type="button" variant="secondary" isDisabled={pending} onClick={generate} label="초안 다시 불러오기" />
    </div></div>}
    {error && <Callout tone="error">{error}</Callout>}
    {draft?.submission && <IssueSubmissionDraft key={generation} postId={postId} fingerprint={draft.fingerprint} initial={draft.submission} stale={sourceVersion !== draftVersion} onEdit={() => setDirty(true)} onRecordSubmission={onRecordSubmission} />}
  </div>;
}
