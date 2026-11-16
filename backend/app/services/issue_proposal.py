"""Build a source-preserving review document without inferring facts or consensus."""
import hashlib
import json
from app.services.participation_rewards import volunteer_reward_amount


def build_document(post, brief, rows, activities):
    sources = []
    for row in rows:
        sources.append({"ref": f"opinion:{row.id}", "label": f"의견 #{row.id}", "kind": row.kind,
                        "text": row.content, "observed_on": str(row.observed_on) if row.observed_on else None,
                        "updated_at": row.updated_at.isoformat()})
    candidates = []
    if brief.desired_change:
        candidates.append({"ref": f"brief:{post.id}", "label": f"작성자의 요청 · 문제 정보 v{brief.revision}", "text": brief.desired_change})
    candidates.extend({"ref": source["ref"], "label": source["label"], "text": source["text"]}
                      for source in sources if source["kind"] == "ALTERNATIVE")
    checks = []
    if not any(s["kind"] == "EXPERIENCE" for s in sources):
        checks.append("다른 참여자가 직접 겪은 경험이 아직 없습니다. 발생 상황과 반복 여부를 확인해 주세요.")
    if not any(s["kind"] == "EVIDENCE" for s in sources):
        checks.append("등록된 근거 자료가 없습니다. 관찰 기록이나 자료의 출처를 확보해 주세요.")
    if not candidates:
        checks.append("아직 해결안이 없습니다. 문제를 줄일 수 있는 방법부터 논의해 주세요.")
    if not any(s["kind"] == "CONCERN" for s in sources):
        checks.append("등록된 우려가 없습니다. 반대가 없다는 뜻은 아니므로 영향을 받을 사람의 의견도 확인해 주세요.")
    if not brief.affected:
        checks.append("영향받는 대상이 기재되지 않았습니다. 누구에게 어떤 불편이 있는지 확인해 주세요.")
    document = {"version": 1, "post_id": post.id, "title": post.title, "problem": post.content,
                "location": brief.location, "observed_on": str(brief.observed_on), "affected": brief.affected,
                "success_criterion": getattr(brief, "success_criterion", ""), "brief_revision": brief.revision, "brief_updated_at": brief.updated_at.isoformat(),
                "post_updated_at": (post.updated_at or post.created_at).isoformat(),
                "sources": sources, "candidates": candidates, "checks": checks,
                "participant_count": len({row.user_id for row in rows}),
                "activities": [{"id": v.id, "title": v.title, "reward_points": volunteer_reward_amount(v), "reward_policy": v.reward_policy} for v in activities]}
    fingerprint = hashlib.sha256(json.dumps(document, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    return document, fingerprint


def render_document(document, generated_at, reviews=(), decision=None):
    sources = {source["ref"]: source for source in document["sources"]}
    selections = {review.candidate_ref: review for review in reviews}
    activities = {activity["id"]: activity for activity in document["activities"]}
    lines = ["모여용 생활 문제 검토 초안", f"생성 시각: {generated_at}",
             "용인시와 무관한 주민 플랫폼의 초안입니다. 공식 접수·검토·답변을 의미하지 않습니다.",
             "입력 내용과 검토자의 연결 판단은 사실 검증 전입니다. 제출 전 출처·개인정보를 확인하세요.",
             "열람자에게 보이는 의견 기준이며 차단·숨김 설정에 따라 포함 범위가 달라집니다.",
             "참여 계정 수는 실제 주민 수나 지역 전체의 대표성·찬성률을 의미하지 않습니다.",
             f"원문: 생활 의견 #{document['post_id']} / 문제 정리 v{document['brief_revision']}",
             f"제목: {document['title']}", f"문제 설명: {document['problem']}",
             f"장소: {document['location']} / 발생·확인 날짜: {document['observed_on']}",
             f"영향받는 대상: {document['affected'] or '미기재'}",
             f"해결 판단 기준: {document.get('success_criterion') or '미기재'}",
             f"참여 계정: {document['participant_count']} / 의견: {len(sources)}건",
             "[먼저 확인할 사항]", *document["checks"]]
    if not document["checks"]:
        lines.append("의견 종류는 모두 등록되어 있습니다. 이것만으로 내용의 정확성이나 합의가 확인된 것은 아닙니다.")
    if decision:
        selected = next((c for c in document["candidates"] if c["ref"] == decision.selected_candidate_ref), None)
        lines.extend(["[추진 계획 — 작성자의 선택이며 주민 합의·기관 승인이 아닙니다]",
            "선택한 해결안: " + (selected["text"] if selected else "미정"),
            "선택 이유: " + (decision.selection_reason or "미정"),
            "담당 역할: " + (decision.assignee or "미정"),
            "예정일: " + (str(decision.due_on) if decision.due_on else "미정")])
    lines.append("[해결안별 검토 — 근거·우려 연결은 검토자의 판단]")
    for candidate in document["candidates"]:
        review = selections.get(candidate["ref"])
        lines.append(f"해결안 [{candidate['label']}]: {candidate['text']}")
        for field, label in (("support_refs", "관련 경험·근거"), ("concern_refs", "검토할 우려")):
            refs = getattr(review, field, []) if review else []
            lines.append(f"{label}: " + (", ".join(sources[ref]["label"] for ref in refs) if refs else "아직 연결하지 않음"))
        lines.append("추가 확인 질문: " + (review.question if review and review.question else "효과·실행 조건·부작용을 판단할 자료가 충분한지 확인이 필요합니다."))
        resident = review.resident_action if review else ""
        administration = review.administration_request if review else ""
        direction = "주민 활동·행정 요청 병행 검토" if resident and administration else "주민 활동 검토" if resident else "행정 요청 검토" if administration else "실행 방향 미정"
        lines.append(f"실행 방향: {direction}")
        lines.append("주민이 할 일 (계획): " + (resident or "미정"))
        if review and review.volunteer_id is not None:
            activity = activities[review.volunteer_id]
            lines.append(f"관련 봉사: #{activity['id']} {activity['title']} — 이 초안에서의 참조이며 참여 신청·모집 생성이 아닙니다.")
            reward_label = f"실제 참여 시간에 따라 최대 {activity['reward_points']}P" if activity.get("reward_policy") in ("TIME_V1", "TIME_V2") else f"{activity['reward_points']}P"
            lines.append(f"활동 보상 조건: 활동 인증을 관리자가 승인하면 {reward_label} 지급" if activity["reward_points"] else "활동 보상 조건: 포인트 지급 대상이 아닌 활동")
        lines.append("행정기관에 요청할 일 (미제출 초안): " + (administration or "미정"))
        if resident or administration:
            lines.append("실행 전 확인: 담당·일정·필요한 허가와 안전 조건을 확인하세요. 기재만으로 실행 가능성·기관 권한·협조가 확인된 것은 아닙니다.")
    if not document["candidates"]:
        lines.append("아직 해결안이 없습니다.")
    lines.append("[다음 검토 순서]\n1. 관찰·자료의 원문과 출처를 확인합니다.\n2. 해결안과 관련 경험·근거·우려의 연결이 타당한지 확인합니다.\n3. 남은 질문을 확인한 뒤 대안을 비교하고 요청 내용을 결정합니다.")
    lines.append("[원문 자료 — 검증된 사실을 뜻하지 않습니다]")
    labels = {"EXPERIENCE": "등록된 관찰·경험", "EVIDENCE": "확인이 필요한 자료", "ALTERNATIVE": "제안된 해결 방법", "CONCERN": "우려·다른 의견"}
    for kind, label in labels.items():
        lines.append(f"[{label}]")
        selected = [s for s in sources.values() if s["kind"] == kind]
        lines.extend(f"[{s['label']} / 수정 {s['updated_at']} UTC / 확인일 {s['observed_on'] or '미기재'}]\n{s['text']}" for s in selected)
        if not selected:
            lines.append("아직 수집된 의견 없음")
    lines.append("[연결된 봉사 활동 — 해결 완료의 증거는 아닙니다]")
    lines.extend(f"봉사 #{v['id']}: {v['title']}" for v in document["activities"])
    if not document["activities"]:
        lines.append("아직 연결된 활동 없음")
    return "\n\n".join(lines)


def submission_draft(document):
    """Use the author's own observations; other residents' statements stay in review."""
    request = next((c["text"] for c in document["candidates"]
                    if c["ref"] == f"brief:{document['post_id']}"), "")
    sections = [f"발생 장소: {document['location']}",
                f"발생·확인 날짜: {document['observed_on']}",
                f"문제 상황\n{document['problem']}"]
    if document["affected"]:
        sections.append(f"영향받는 대상\n{document['affected']}")
    sections.append("요청 사항\n" + (request or "현장 확인과 개선 가능 여부 검토를 요청합니다."))
    if document.get("success_criterion"):
        sections.append(f"개선 후 확인할 내용\n{document['success_criterion']}")
    return {"title": document["title"], "body": "\n\n".join(sections),
            "request_is_default": not bool(request)}
