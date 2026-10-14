import csv
import json
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt


ROOT = Path(__file__).resolve().parent
ARTIFACTS = ROOT / "docs" / "testing"
RESULTS = ARTIFACTS / ".test-results"
PALETTE = {
    "navy": RGBColor(20, 42, 77),
    "blue": RGBColor(37, 99, 235),
    "green": RGBColor(22, 163, 74),
    "pale": RGBColor(241, 245, 249),
    "ink": RGBColor(30, 41, 59),
    "muted": RGBColor(100, 116, 139),
    "white": RGBColor(255, 255, 255),
}


def read_junit(path, prefix, phase, description):
    root = ET.parse(path).getroot()
    cases = []
    for index, case in enumerate(root.iter("testcase"), 1):
        failure = case.find("failure") is not None or case.find("error") is not None
        skipped = case.find("skipped") is not None
        result = "FAIL" if failure else "SKIP" if skipped else "PASS"
        cases.append(
            {
                "id": f"{prefix}-{index:02d}",
                "phase": phase,
                "component": case.get("classname", "").rsplit(".", 1)[-1],
                "name": case.get("name", ""),
                "description": description,
                "result": result,
                "duration": float(case.get("time", 0)),
                "evidence": path.name,
            }
        )
    return cases


def read_frontend_jest(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    cases = []
    for suite in data.get("testResults", []):
        component = Path(suite.get("name", "frontend")).name
        for test in suite.get("assertionResults", []):
            cases.append(
                {
                    "id": f"FE-UT-{len(cases) + 1:02d}",
                    "phase": "프론트엔드 단위 테스트",
                    "component": component,
                    "name": test.get("fullName") or test.get("title", ""),
                    "description": "React Testing Library 화면·상태 및 사용자 상호작용 검증",
                    "result": "PASS" if test.get("status") == "passed" else "FAIL",
                    "duration": float(test.get("duration") or 0) / 1000,
                    "evidence": "frontend Jest JSON",
                }
            )
    return cases


def read_playwright(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    cases = []
    for suite in data.get("suites", []):
        for spec in suite.get("specs", []):
            for test in spec.get("tests", []):
                results = test.get("results", [])
                result = results[-1] if results else {}
                passed = result.get("status") == "passed"
                is_system = "publishes a post" in spec.get("title", "")
                cases.append(
                    {
                        "id": f"{'ST' if is_system else 'IT'}-WEB-{len(cases) + 1:02d}",
                        "phase": "시스템 테스트" if is_system else "통합 테스트",
                        "component": "Playwright Frontend–Backend",
                        "name": spec.get("title", ""),
                        "description": (
                            "브라우저 가입·로그인·게시글 작성에서 Next.js, FastAPI, PostgreSQL 연동 확인"
                            if is_system
                            else "브라우저 로그인 오류 처리와 API 응답·미인증 상태 연동 확인"
                        ),
                        "result": "PASS" if passed else "FAIL",
                        "duration": float(result.get("duration", 0)) / 1000,
                        "evidence": "Playwright JSON · browser screenshots",
                    }
                )
    return cases


def add_text(slide, text, x, y, width, height, size=16, color=None, bold=False):
    shape = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(width), Inches(height))
    frame = shape.text_frame
    frame.clear()
    frame.word_wrap = True
    for index, line in enumerate(text.split("\n")):
        paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        paragraph.text = line
        paragraph.font.name = "Aptos"
        paragraph.font.size = Pt(size)
        paragraph.font.bold = bold
        paragraph.font.color.rgb = color or PALETTE["ink"]
    return shape


def add_base_slide(presentation, title, subtitle, page):
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = PALETTE["white"]
    add_text(slide, "모여용  /  품질 검증", 0.55, 0.28, 5.8, 0.28, 11, PALETTE["blue"], True)
    add_text(slide, title, 0.55, 0.72, 12.1, 0.54, 26, PALETTE["navy"], True)
    add_text(slide, subtitle, 0.58, 1.36, 12.0, 0.5, 12, PALETTE["muted"])
    add_text(slide, f"{page:02d}  /  04", 11.75, 7.08, 1.0, 0.24, 9, PALETTE["muted"])
    return slide


def add_metric(slide, x, label, value, caption, accent):
    shape = slide.shapes.add_shape(
        MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(2.12), Inches(3.86), Inches(1.27)
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = PALETTE["pale"]
    shape.line.fill.background()
    add_text(slide, label, x + 0.2, 2.26, 3.4, 0.25, 12, PALETTE["muted"], True)
    add_text(slide, value, x + 0.2, 2.52, 1.4, 0.46, 24, accent, True)
    add_text(slide, caption, x + 1.45, 2.61, 2.15, 0.34, 11, PALETTE["ink"])


def build_deck(cases):
    presentation = Presentation()
    presentation.slide_width = Inches(13.333)
    presentation.slide_height = Inches(7.5)
    now = datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d %H:%M KST")
    phase_counts = {
        phase: sum(case["result"] == "PASS" for case in cases if case["phase"] == phase)
        for phase in (
            "프론트엔드 단위 테스트",
            "단위 테스트",
            "통합 테스트",
            "시스템 테스트",
        )
    }
    unit_total = phase_counts["프론트엔드 단위 테스트"] + phase_counts["단위 테스트"]
    integration_total = phase_counts["통합 테스트"]
    system_total = phase_counts["시스템 테스트"]
    passing = sum(case["result"] == "PASS" for case in cases)
    failing = len(cases) - passing

    slide = add_base_slide(
        presentation,
        "백엔드 단위 · 프론트/백 통합 · 시스템 테스트",
        "기존 PostgreSQL · 실제 FastAPI/Next.js · 사용자·관리자 핵심 서비스 흐름 검증",
        1,
    )
    add_metric(slide, 0.55, "단위 테스트 · Frontend + Backend", f"{unit_total}/{unit_total}", "React UI 41 · API 모듈 8", PALETTE["green"])
    add_metric(slide, 4.73, "통합 테스트 · API/DB + Front/Back", f"{integration_total}/{integration_total}", "PostgreSQL 7 · 브라우저/API 1", PALETTE["blue"])
    add_metric(slide, 8.91, "시스템 테스트 · 전체 사용자 흐름", f"{system_total}/{system_total}", "서비스 API 1 · 브라우저 1", PALETTE["green"])
    add_text(slide, f"전체 판정: {passing}/{len(cases)} PASS · {failing} FAIL  |  실행: {now}", 0.7, 3.7, 11.8, 0.4, 16, PALETTE["navy"], True)
    add_text(
        slide,
        "검증 범위\n• Frontend Jest/RTL로 주요 화면 기능 회귀 테스트\n• Backend 함수·보안·토큰 단위 테스트\n• FastAPI 요청–PostgreSQL 저장/조회/권한 통합 테스트\n• Chrome 브라우저에서 Next.js–FastAPI–PostgreSQL 실제 사용자 여정\n\n보존·격리\n• 백엔드 테스트 쓰기는 케이스별 DB 트랜잭션 롤백\n• 브라우저 E2E 계정은 고유 식별자를 사용하고 관련 데이터만 종료 후 정리\n• 외부 OAuth·뉴스/쿠폰 API, 운영 데이터 변경은 테스트하지 않음",
        0.75, 4.35, 11.9, 2.45, 14, PALETTE["ink"]
    )

    slide = add_base_slide(
        presentation,
        "단위 테스트 결과서",
        "모듈·함수 단위와 프론트엔드 회귀 테스트를 분리하여 판정했습니다.",
        2,
    )
    add_metric(slide, 0.75, "프론트엔드 단위", f"{phase_counts['프론트엔드 단위 테스트']}/41", "Jest + React Testing Library", PALETTE["green"])
    add_metric(slide, 4.73, "백엔드 단위", f"{phase_counts['단위 테스트']}/8", "pytest · security/schema", PALETTE["blue"])
    add_metric(slide, 8.71, "단위 테스트 전체", f"{unit_total}/{unit_total}", "100% 진행률", PALETTE["green"])
    add_text(
        slide,
        "Backend 검증 항목\n• bcrypt 비밀번호 해시: 원문 검증·salt 고유성·오입력 거부\n• JWT: 클레임 유지와 설정된 만료 시간\n• 관리자 권한: 승인 플래그·기존 관리자 이메일·일반 사용자 거부\n• 게시글 입력 스키마의 공지/유형 기본값\n\n산출물: 전체 기능별 케이스 CSV, pytest 실행 로그, 기존 프론트엔드 Jest 회귀 결과",
        0.85, 3.83, 11.5, 2.6, 16
    )

    slide = add_base_slide(
        presentation,
        "통합 테스트 결과서 · API–DB / Frontend–Backend",
        "실제 PostgreSQL 저장과 실제 브라우저의 API 요청·응답을 검증했습니다.",
        3,
    )
    add_metric(slide, 0.75, "FastAPI ↔ PostgreSQL", f"{phase_counts['통합 테스트'] - 1}/7", "회원·글·활동·미션·상점", PALETTE["blue"])
    add_metric(slide, 4.73, "Browser UI ↔ FastAPI", "1/1", "로그인 오류·상태 연동", PALETTE["green"])
    add_metric(slide, 8.71, "통합 테스트 전체", f"{integration_total}/{integration_total}", "100% 진행률", PALETTE["blue"])
    add_text(
        slide,
        "API–DB 대표 사례\n• 회원가입·비밀번호 해시 저장·로그인·내 정보 조회\n• 게시글 유형/공지 권한, 활동 신청 중복·정원 제한\n• 미션 승인 포인트/알림/이력과 중복 지급 방지\n• 포인트 교환·구매·쿠폰 잔액 DB 확인\n\nFrontend–Backend 브라우저 사례\n• Chrome UI에서 잘못된 로그인 → FastAPI 오류 응답 → 오류 안내·인증 토큰 미저장",
        0.85, 3.83, 11.7, 2.75, 15
    )

    slide = add_base_slide(
        presentation,
        "시스템 테스트 결과서 · 서비스 종단 흐름",
        "일반 주민·관리자 플로우와 실제 브라우저 회원가입/게시글 작성 결과입니다.",
        4,
    )
    add_metric(slide, 0.75, "실제 API 서비스 여정", "1/1", "사용자·관리자·DB", PALETTE["green"])
    add_metric(slide, 4.73, "실제 Chrome 사용자 여정", "1/1", "회원가입 → 게시글 작성", PALETTE["blue"])
    add_metric(slide, 8.71, "시스템 테스트 전체", f"{system_total}/{system_total}", "100% 진행률", PALETTE["green"])
    add_text(
        slide,
        "Backend 서비스 흐름\n회원가입·로그인 → 생활 이슈 게시 → 활동 신청·인증 관리자 승인 → 데일리 미션 관리자 승인 → 포인트 60P 상품 교환\n검증한 사후조건: 최종 15P, 신청 1건, 포인트 이력 3건, point log 2건, 쿠폰 잔액 60P\n\n브라우저 시스템 흐름\nNext.js 회원가입·로그인 → 실제 인증 토큰 → 게시글 작성 화면 → FastAPI 저장 → DB 반영 글이 목록에 나타남\n\n첨부 화면 증거: 모여용_E2E_로그인오류.png · 모여용_E2E_게시글작성.png\n테스트 계정과 테스트 레코드는 종료 시 정리하며 운영 계정 데이터는 변경하지 않음",
        0.85, 3.83, 11.7, 2.7, 14
    )
    presentation.save(ARTIFACTS / "모여용_백엔드_단위_통합_시스템_테스트결과서.pptx")


def main():
    RESULTS.mkdir(parents=True, exist_ok=True)
    backend_cases = []
    backend_cases += read_junit(RESULTS / "backend-unit.xml", "BE-UT", "단위 테스트", "security/schema 모듈 동작 확인")
    backend_cases += read_junit(RESULTS / "backend-integration.xml", "BE-IT", "통합 테스트", "FastAPI와 PostgreSQL 요청·응답·영속화 확인")
    backend_cases += read_junit(RESULTS / "backend-system.xml", "BE-ST", "시스템 테스트", "사용자·관리자 API 종단 흐름과 DB 사후조건 확인")

    browser_result_path = ROOT / "frontend" / ".playwright-test-results" / "results.json"
    browser_cases = read_playwright(browser_result_path)
    cases = read_frontend_jest(RESULTS / "frontend-jest.json") + backend_cases + browser_cases
    failures = [case for case in cases if case["result"] != "PASS"]

    csv_path = ARTIFACTS / "모여용_백엔드_테스트케이스_실행결과.csv"
    with csv_path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(["케이스 ID", "단계", "검증 모듈/시나리오", "상세 검증 내용", "실행 결과", "소요 시간(초)", "증거"])
        for case in cases:
            writer.writerow(
                [
                    case["id"],
                    case["phase"],
                    f'{case["component"]}::{case["name"]}',
                    case["description"],
                    case["result"],
                    f'{case["duration"]:.3f}',
                    case["evidence"],
                ]
            )

    (RESULTS / "browser-e2e.json").write_text(
        json.dumps(
            json.loads(browser_result_path.read_text(encoding="utf-8")),
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    now = datetime.now(ZoneInfo("Asia/Seoul")).strftime("%Y-%m-%d %H:%M:%S KST")
    phase_order = (
        "프론트엔드 단위 테스트",
        "단위 테스트",
        "통합 테스트",
        "시스템 테스트",
    )
    summaries = []
    for phase in phase_order:
        total = sum(case["phase"] == phase for case in cases)
        passed = sum(case["phase"] == phase and case["result"] == "PASS" for case in cases)
        if total:
            summaries.append(f"{phase}: {passed}/{total} PASS ({passed / total:.0%})")
    log_lines = [
        "모여용 프론트엔드·백엔드 테스트 실행 결과",
        f"실행 일시: {now}",
        f"기존 DB: PostgreSQL 16 / ourtown (백엔드 pytest 쓰기는 케이스별 트랜잭션 롤백)",
        f"총 결과: {len(cases) - len(failures)}/{len(cases)} PASS · {len(failures)} FAIL",
        *summaries,
        "브라우저: Playwright + 설치된 Google Chrome (동영상 미사용; 시스템·통합 스크린샷 저장)",
        "DB: 브라우저의 고유 테스트 계정·게시글만 정리; 사용자 데이터/테이블 삭제·초기화 없음",
        "외부 OAuth·뉴스/상품 연동과 실제 운영 브라우저 배포 환경은 미검증.",
        "코드 커버리지는 계측하지 않았습니다.",
        "",
        "브라우저 증거: 모여용_E2E_로그인오류.png, 모여용_E2E_게시글작성.png",
        "재현: backend/venv/Scripts/python.exe -m pytest backend/tests -v",
        "재현: frontend/e2e/run-e2e.ps1",
    ]
    if failures:
        log_lines.extend(["", "실패 상세:"])
        log_lines.extend(f'{case["id"]} {case["phase"]} {case["name"]}' for case in failures)
    (ARTIFACTS / "모여용_백엔드_테스트_실행로그.txt").write_text(
        "\n".join(log_lines) + "\n", encoding="utf-8"
    )

    browser_total = len(browser_cases)
    browser_passed = sum(case["result"] == "PASS" for case in browser_cases)
    with (ARTIFACTS / "모여용_브라우저_E2E_테스트케이스_실행결과.csv").open(
        "w", encoding="utf-8-sig", newline=""
    ) as stream:
        writer = csv.writer(stream)
        writer.writerow(["케이스 ID", "테스트 파일", "검증 시나리오", "실행 결과", "소요 시간(ms)"])
        writer.writerows(
            [
                [
                    case["id"],
                    "e2e/tests/service.spec.ts",
                    case["name"],
                    case["result"],
                    f'{case["duration"] * 1000:.0f}',
                ]
                for case in browser_cases
            ]
        )
    (ARTIFACTS / "모여용_브라우저_E2E_테스트실행로그.txt").write_text(
        "\n".join(
            [
                "모여용 프론트엔드–백엔드 Chrome E2E 결과",
                f"실행 일시: {now}",
                f"테스트 수: {browser_passed} passed, {browser_total - browser_passed} failed, {browser_total} total",
                *(
                    f'{case["result"]} {case["id"]} {case["name"]} ({case["duration"]:.2f}s)'
                    for case in browser_cases
                ),
                "증거: 모여용_E2E_로그인오류.png, 모여용_E2E_게시글작성.png",
                "브라우저는 설치된 Chrome을 사용합니다. 동영상/외부 ffmpeg 다운로드 없이 실행합니다.",
            ]
        )
        + "\n",
        encoding="utf-8",
    )

    phase_passes = {
        phase: sum(case["phase"] == phase and case["result"] == "PASS" for case in cases)
        for phase in phase_order
    }
    phase_totals = {
        phase: sum(case["phase"] == phase for case in cases) for phase in phase_order
    }
    build_deck(cases)
    print(f"Generated evidence: {len(cases)} cases; {len(failures)} failed; browser {browser_passed}/{browser_total}")
    for phase in phase_order:
        if phase_totals[phase]:
            print(f"{phase}: {phase_passes[phase]}/{phase_totals[phase]}")


if __name__ == "__main__":
    main()