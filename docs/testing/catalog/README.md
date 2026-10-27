# 테스트 목록과 실행 근거 관리

- 정식 목록: [테스트_목록_및_실행결과.xlsx](../테스트_목록_및_실행결과.xlsx).
- 누적 변경이력: [개발변경이력.md](../../개발변경이력.md).
- `latest_results.json`은 실제 pytest/Jest 결과를 정제한 근거다. 캡처된 로그·환경 변수 값·토큰을 저장하지 않는다.
- 영역은 중복 없이 분류한다. 백엔드=단위/SQLite 회귀, 프론트=Jest/Cypress, 통합=API·DB/서버 스모크/일부 브라우저, 시스템=전체 업무 흐름. 상세 수준은 Excel에서 필터링한다.
- Excel의 기존 브라우저 테스트는 소스에서 수집한 목록일 뿐 이번 통과 결과가 아니다. `향후테스트`는 별도 계획이며 실행 합계에 넣지 않는다.

## Excel만 다시 만들기

Python에 openpyxl이 필요하다(이번 실행 버전 3.1.5). 애플리케이션 requirements에는 추가하지 않았다.

```bash
python scripts/export_test_catalog.py
```

앱·테스트 소스 지문이 실행 근거와 다르면 이전 결과를 미실행으로 바꾼다. 원본 테스트명에 수식처럼 보이는 문자열이 있어도 Excel 수식으로 실행하지 않는다.

## 새 실행 결과로 전체 갱신하기 (Linux 클라우드)

DB와 API 서버가 준비돼 있어야 한다. 다음 명령은 저장소 루트에서 실행한다. `set -e`로 테스트 실패 시 다음 단계로 넘어가지 않는다. 실패 결과를 기록해야 한다면 종료 코드를 확인하고 실패 원인을 검토한 뒤 해당 보고서를 명시적으로 가져온다. 실패를 통과로 바꾸지 않는다.

```bash
set -e
mkdir -p /workspace/capstone-runtime/test-catalog
python scripts/export_test_catalog.py --capture-source /workspace/capstone-runtime/test-catalog/source.json
(cd backend && venv/bin/python -m pytest tests/unit tests/integration tests/system -q --junitxml=/workspace/capstone-runtime/test-catalog/backend.xml)
# SQLite 회귀 파일은 다른 프로세스로 실행: import 시 DATABASE_URL을 바꾸는 기존 구조 때문이다.
(cd backend && venv/bin/python -m pytest tests/test_issue_regressions.py -q --junitxml=/workspace/capstone-runtime/test-catalog/regression.xml)
(cd backend && TEST_API_BASE_URL=http://127.0.0.1:8000 venv/bin/python -m pytest tests/test_api_smoke.py -q --junitxml=/workspace/capstone-runtime/test-catalog/smoke.xml)
(cd frontend && npm test -- --config jest.config.mjs --watch=false --json --outputFile=/workspace/capstone-runtime/test-catalog/jest.json)
python scripts/export_test_catalog.py \
  --run-manifest /workspace/capstone-runtime/test-catalog/source.json \
  --pytest-report /workspace/capstone-runtime/test-catalog/backend.xml \
  --pytest-report /workspace/capstone-runtime/test-catalog/regression.xml \
  --pytest-report /workspace/capstone-runtime/test-catalog/smoke.xml \
  --jest-report /workspace/capstone-runtime/test-catalog/jest.json
```

검증 전에 소스를 캡처해야 한다. 코드가 캡처 이후 바뀌었거나 보고서의 실행 시각이 캡처보다 오래됐으면 새 결과로 가져오지 않는다. 기존 결과를 코드 변경 후 새 통과 결과처럼 포장하는 것을 막기 위한 절차다.

일부 보고서만 가져오면 해당 보고서의 목록만 갱신되므로 **정식 전체 목록은 위 네 보고서를 모두 지정**한다. pytest의 파라미터별 사례와 Jest의 실행별 사례를 개별 행으로 기록한다. 테스트가 추가됐다면 전체 수집/실행 명령도 확인한다.

Ponytail 사후 리뷰·검증 결과·실패/미실행·남은 작업은 새 파일을 만들지 말고 누적 문서에 추가한다.
