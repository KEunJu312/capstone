# GitHub 이슈별 회귀 테스트 통합 리포트

## 1. 리포트 요약

| 항목 | 내용 |
|---|---|
| 대상 프로젝트 | `KEunJu312/capstone` |
| 대상 GitHub Issue | [#83](https://github.com/KEunJu312/capstone/issues/83), [#84](https://github.com/KEunJu312/capstone/issues/84), [#85](https://github.com/KEunJu312/capstone/issues/85), [#87](https://github.com/KEunJu312/capstone/issues/87), [#88](https://github.com/KEunJu312/capstone/issues/88), [#89](https://github.com/KEunJu312/capstone/issues/89) |
| 회귀 테스트 실행 일시 | Cypress·EC2 smoke: 2026-10-13 16:19–16:20 KST; SQLite 백엔드 재실행: 2026-10-14 23:01 KST |
| 대상 EC2 서비스 | 프론트엔드 `http://32.237.53.49:3000`, 백엔드 `http://32.237.53.49:8000` |
| 도구 | Cypress 16.1.1 / Electron 146, Pytest 9.1.1, SQLite in-memory |
| 전체 결과 | **17/17 통과** — Cypress 7/7, 격리 SQLite 백엔드 로직 7/7, EC2 GET smoke 3/3 |
| Cypress 소요 시간 | 약 15초 |
| 작업 디렉터리 | `C:\capstone` |

이 문서는 이슈 요약, 실행한 검증 절차와 관찰 결과를 한 곳에 모은 최종 기록이다. 테스트 통과는 각 행에 명시된 검증 범위 안에서의 결과이며, 이슈 전체의 수정·배포·종결을 일괄 보증하지 않는다.

## 2. 실행 방식과 데이터 안전성

### 실제 EC2에 수행한 작업

- EC2 백엔드 루트, `/regions`, `/community/dragon-status`, `/volunteers/1` 등 **조회용 GET** 요청만 보냈다.
- EC2 프론트엔드에서 가입 지역 표시, 홈 마스코트 수치, 활동 상세 및 카카오 지도 렌더링을 확인했다.
- 운영 계정으로 로그인하거나 EC2 운영 DB에 데이터를 추가·수정·삭제하지 않았다.
- EC2에서 상품 구매, 미션 제출/승인, 활동 신청, 포인트 적립/차감, 컨테이너 재시작은 하지 않았다.

### 모의 응답 및 격리된 검증

- Cypress의 #89 구매 API 성공/실패 응답은 `cy.intercept`로 모의했다. 테스트용 포인트와 쿠폰 데이터로 화면 흐름을 검증했으며, 구매 POST는 EC2 백엔드에 전달되지 않았다.
- #83 쿠폰함과 #89 상점 UI는 테스트용 토큰 및 모의 API 데이터를 사용했다.
- #88·#89의 실제 백엔드 함수 검증은 SQLite in-memory 데이터베이스를 사용했다. 매 테스트마다 임시 테이블을 만들고 끝난 뒤 삭제했으며, EC2 운영 DB와 분리했다.
- EC2 포트를 대상으로 한 Docker 재기동/포트 충돌 유발은 서비스 중단 위험 때문에 수행하지 않았다.

## 3. GitHub Issue별 버그 요약과 검증 판정

| Issue | 보고된 버그와 이슈에 기재된 원인/수정 | 회귀 검증 판정 | 판정 범위 |
|---|---|---|---|
| [#83](https://github.com/KEunJu312/capstone/issues/83) | 쿠폰 바코드 화면에서 `react-barcode` 모듈을 찾지 못해 화면이 빌드/렌더링되지 않는 문제. 이슈에는 의존성 추가 후 프론트엔드를 재빌드한 것으로 기록됨. | **통과** | 마이페이지 모의 쿠폰의 바코드 SVG·바코드 값·잔액 UI를 확인. EC2 실제 사용자 쿠폰 데이터 조회는 하지 않음. |
| [#84](https://github.com/KEunJu312/capstone/issues/84) | EC2에서 주민 활동 상세 화면의 카카오맵 SDK 로드가 실패해 지도 영역이 비어 보이는 문제. 이슈에는 카카오 플랫폼 Web 도메인 설정에 AWS 주소를 등록한 것으로 기록됨. | **통과** | EC2 실제 활동 상세 조회, SDK 존재, 지도 컨테이너 렌더링을 확인. 참여 신청은 하지 않음. |
| [#85](https://github.com/KEunJu312/capstone/issues/85) | Docker 백엔드 컨테이너 실행 중 8000번 포트 바인딩 충돌이 발생한다는 문제. | **서비스 응답 확인 통과 / Docker 충돌 재현 미검증** | 현재 EC2가 HTTP 요청에 응답하는 것은 확인. 컨테이너 재기동이나 포트 점유 상황을 만들지 않아 보고된 시작 실패의 재현·수정 검증으로 판정할 수 없음. |
| [#87](https://github.com/KEunJu312/capstone/issues/87) | 초기 데이터 시딩이 빠져 `/regions`가 빈 배열을 반환하고 가입 지역 선택 UI가 비는 문제. 이슈에는 지역 데이터 삽입 후 정상 응답을 확인한 것으로 기록됨. | **통과** | EC2 실제 `/regions` 응답의 비어 있지 않은 배열과 기흥구 항목, 회원가입 화면 표시를 확인. |
| [#88](https://github.com/KEunJu312/capstone/issues/88) | 미션 보상 포인트가 마스코트 에너지 합산 로그에 기록되지 않고, 과거 프로젝트 시작일 기준 일일 감쇠가 누적돼 에너지가 비정상적으로 낮아지는 문제. 이슈에는 시작일 조정과 미션 승인 시 `PointLog` 저장을 수정한 것으로 기재됨. | **백엔드 로직 회귀 통과 / EC2 마스코트 표시 통과** | 격리 DB에서 미션 보상·포인트 로그 기록과 에너지 감쇠 산식을 검증하고, EC2의 API 값을 홈 화면에서 표시하는지 확인. 운영 계정으로 미션을 수행하지 않음. |
| [#89](https://github.com/KEunJu312/capstone/issues/89) | 보유 5,000P인 계정이 3,000P 상품을 교환할 때 단순 뺄셈으로 추가 결제 금액 `-2,000P`가 표기되는 문제. 이슈에는 음수 대신 0으로 제한하는 화면 계산 수정을 기록함. | **화면 흐름 및 백엔드 로직 회귀 통과** | Cypress에서 성공/잔액 부족 UI 흐름을 모의 응답으로 검증하고, 격리 DB에서 백엔드 차감·쿠폰 생성·잔액 부족 시 무변경을 검증. EC2 실구매는 하지 않음. |

## 4. Cypress 브라우저 회귀 테스트 상세

실행 명령:

```powershell
$env:CYPRESS_BASE_URL='http://32.237.53.49:3000'
npm --prefix frontend run test:e2e
```

테스트 구현: [`frontend/cypress/e2e/issue-regressions.cy.js`](../../frontend/cypress/e2e/issue-regressions.cy.js)

| # | Issue | 시나리오 및 입력 | 검증한 조건 | 실제 결과 |
|---:|---|---|---|---|
| 1 | #85, #87 | EC2 백엔드 `/`와 `/regions` GET | 두 응답 HTTP 200, 루트 응답 정상 동작 문구, 지역 응답이 비어 있지 않은 배열이며 `{ id: 1, name: "경기도 용인시 기흥구" }` 포함 | **통과.** 현재 서비스 응답 및 지역 seed 확인. Docker 충돌 상황은 재현하지 않음. |
| 2 | #87 | EC2 프론트엔드 `/signup` 접근, 실제 `/regions` API 응답 대기 | 회원가입 지역 선택 `<select>`에 `경기도 용인시 기흥구` 표시 | **통과.** API 항목이 가입 UI까지 전달됨. 가입 제출은 하지 않음. |
| 3 | #88 | EC2 `/community/dragon-status` GET 후 홈 화면 접근 | API의 `current_dragon_point`가 숫자이며, 쉼표 포맷을 포함한 같은 수치가 홈의 `현재 에너지 … P`에 표시 | **통과.** 실행 시 실제 API 값과 홈 UI를 비교. 포인트 적립 요청은 하지 않음. |
| 4 | #84 | 테스트 토큰으로 EC2 `/volunteers/1?id=1` 활동 상세 조회 | 상세 GET HTTP 200, `#kakao-map` 표시, `window.kakao.maps` 존재, 지도 컨테이너에 렌더링 자식 요소 존재, 로드 실패 문구 없음 | **통과.** 실제 활동 자료와 카카오 지도 SDK 렌더링 확인. 신청 버튼은 누르지 않음. |
| 5 | #89 | 모의 상품 3,000P, 모의 잔액 5,000P에서 교환 확인 | 초기 잔액/상품 표시, `-2,000` 표시 없음, 확인 문구에 `차감 포인트: 3000P`, 모의 성공 응답 뒤 성공 알림 및 잔액 2,000P 표시, 음수 없음 | **통과.** 구매 POST 성공과 잔액 갱신 화면 흐름 검증. 성공 API는 Cypress stub이며 EC2에는 전송하지 않음. |
| 6 | #89 | 모의 상품 3,000P, 모의 잔액 2,000P에서 교환 시도 | 잔액 부족이어도 음수 추가 금액이 나타나지 않음, 확인 문구가 상품 가격 3,000P, 모의 HTTP 400 응답 후 `포인트가 부족합니다.` 알림, 잔액 2,000P 유지 | **통과.** 실패 응답의 UI 처리 및 표시 잔액 불변 확인. 구매 POST는 Cypress stub. |
| 7 | #83 | 모의 쿠폰을 내 쿠폰함에 표시하고 `바코드 열기` 선택 | SVG 존재 및 `CPN-999999-77` 문자열, 현재 남은 잔액 `3,000원` 표시 | **통과.** 바코드 및 쿠폰 상세 UI 렌더링 확인. 실제 계정 쿠폰 조회는 하지 않음. |

**Cypress 결과:** 7 tests, 7 passing, 0 failing, 약 15초. #89의 성공/실패 API를 Cypress가 모의하므로 이 두 케이스만으로 실제 백엔드 구매 처리를 입증하지는 않는다.

## 5. 격리 SQLite 백엔드 회귀 테스트 상세

실행 명령:

```powershell
cd backend
.\venv\Scripts\python.exe -m pytest tests\test_issue_regressions.py -q
```

테스트 구현: [`backend/tests/test_issue_regressions.py`](../../backend/tests/test_issue_regressions.py)

| # | Issue | 입력 및 실행 | 검증한 DB/API 조건 | 실제 결과 |
|---:|---|---|---|---|
| 1 | #88 | 일반 사용자 5,000P, 관리자, 300P 미션, `PENDING` 인증을 in-memory DB에 생성하고 미션 승인 실행 | 사용자 잔액 5,300P, `PointHistory.amount=300`, `PointLog.amount=300`, 사용자 알림 1건 | **통과.** 승인 시 잔액과 포인트 적립 로그가 기록됨. |
| 2 | #88 | 같은 `PENDING` 인증을 1회 승인한 뒤, 동일 인증에 대해 승인 함수를 다시 호출 | 재호출 HTTP 400, 잔액 5,300P 유지, `PointHistory`·`PointLog`·알림 각 1건 유지 | **통과.** 독립 pytest testcase로 중복 승인과 중복 지급 차단을 검증. XML에 `test_mission_duplicate_approval_is_rejected_without_extra_points`로 별도 기록됨. |
| 3 | #88 | 획득 로그 +1,700P, 사용 로그 -900P, 고정 시각 2026-10-13 적용. 시작일 2026-10-07로부터 6일 경과 | 사용 로그는 획득 합계에서 제외: 총 획득 1,700P. 감쇠는 6×200=1,200P. 현재 에너지는 500P | **통과.** 양수 로그 합산과 시간 감쇠 계산 확인. |
| 4 | #88 | 획득 로그 +100P, 사용 로그 -500P, 동일한 고정 시각 적용 | 총 획득 100P, 감쇠 1,200P, 현재 에너지 음수 대신 0P | **통과.** 감쇠 후 에너지 하한 0 확인. |
| 5 | #89 | 잔액 5,000P인 사용자와 3,000P 상품을 생성하고 실제 `buy_product` 함수 호출 | 잔액 2,000P, `PointHistory.amount=-3000`, 쿠폰 구매 내역 생성, `total_amount=3000`, `remaining_balance=3000`, 미사용 상태 | **통과.** 정확한 상품 가격 차감과 구매/쿠폰 잔액 기록 확인. |
| 6 | #89 | 잔액 3,000P와 가격 3,000P 상품으로 구매 함수 호출 | 잔액 0P, 구매·쿠폰·차감 내역 생성 및 금액이 상품 가격과 일치 | **통과.** 잔액과 가격이 정확히 같은 경계 조건 확인. |
| 7 | #89 | 잔액 2,999P, 가격 3,000P 상품으로 구매 함수 호출 | HTTP 400, 잔액 2,999P 유지, `Purchase`와 `PointHistory` 레코드 각각 0건 | **통과.** 포인트 부족 요청에서 부분 차감/구매 기록이 남지 않음. |

재실행한 `backend-issue-regressions.xml`에는 총 **7개 pytest testcase**가 기록되어 있다. 구성은 미션 승인 및 로그 검증 1건, 독립 중복 승인 검증 1건, 에너지 감쇠 2건, 상품 구매 3건이다. 에너지 계산 2건과 상품 구매 3건은 파라미터화된 테스트 케이스다. 전체 **7 passed**다.

결과 파일: [`backend-issue-regressions.xml`](./results/backend-issue-regressions.xml)

## 6. EC2 읽기 전용 API smoke 테스트

실행 명령:

```powershell
cd backend
$env:TEST_API_BASE_URL='http://32.237.53.49:8000'
.\venv\Scripts\python.exe -m pytest tests\test_api_smoke.py -q
```

기존 smoke 테스트 3건 모두 통과했다.

| 테스트 | 실제 검증 |
|---|---|
| `test_root_endpoint_returns_success` | EC2 `/` GET이 HTTP 200이며 JSON `message` 필드가 존재 |
| `test_regions_endpoint_returns_a_list` | EC2 `/regions` GET이 HTTP 200이며 JSON 배열 반환 |
| `test_giheung_gu_is_registered` | 반환된 지역 목록 중 이름에 `기흥구` 포함 |

결과 파일: [`ec2-api-smoke.xml`](./results/ec2-api-smoke.xml)

## 7. 미검증 항목 및 해석

### #85 — Docker 컨테이너 기동 및 포트 충돌

확인한 것은 EC2의 현재 API health/지역 조회 응답뿐이다. 컨테이너를 재시작하거나 8000 포트를 일부러 점유해 보고된 오류를 재현하지 않았으므로 **이슈 핵심인 Docker 기동/포트 충돌의 회귀 검증은 미완료**다. EC2 운영 컨테이너 조작은 서비스 중단 위험이 있다. 또한 현재 저장소의 [`docker-compose.yml`](../../docker-compose.yml)은 PostgreSQL 서비스만 정의하고 백엔드 Dockerfile도 제공하지 않아, 배포 때 사용한 백엔드 컨테이너와 동일한 로컬 재현 환경도 구성할 수 없다. 배포 설정을 확보한 뒤 별도 스테이징 서버에서 테스트해야 한다.

### #88 — 운영 미션 적립 흐름

백엔드의 미션 승인 함수와 포인트 로그 기록은 실제 SQLite DB transaction으로 검증했다. EC2에서 일반 사용자로 미션을 제출하고 관리자 승인을 실행하는 종단 흐름이나 운영 사용자의 실제 PointLog는 검사하지 않았다. 홈 화면 API 수치 표시만 실제 EC2에서 확인했다.

### #89 — 운영 상품 구매

백엔드 상품 구매 함수의 포인트·구매·쿠폰 데이터 변경은 실제 격리 SQLite DB로 검증했다. 브라우저에서 보는 네트워크 성공/실패 응답은 모의 응답이며 EC2 운영 API에 구매를 요청하지 않았다. 따라서 실제 로그인 사용자와 운영 PostgreSQL을 통한 종단 구매까지 이번 리포트가 보증하지 않는다.

### #83·#84·#87

- #83의 바코드는 Cypress 모의 쿠폰으로 렌더링했다. 실제 로그인/구매로 생성한 운영 쿠폰으로 검증한 것은 아니다.
- #84는 테스트 토큰으로 활동 상세를 읽고 실제 카카오 지도 SDK를 로드했지만, 활동 신청/권한별 동작은 실행하지 않았다.
- #87은 실제 EC2 지역 API 및 가입 화면에서 지역 노출을 확인했다. DB를 초기화한 뒤 재시드하는 절차 자체는 수행하지 않았다.

GitHub Issue 상태와 회귀 테스트 결과는 별개다. 리포트 작성 시 확인된 대상 이슈는 모두 OPEN 상태였다. 이번 테스트에서 확인한 통과는 코드/배포의 모든 환경에서 해당 이슈가 종결됐음을 의미하지 않는다.

## 8. 결과 파일과 재실행 가능한 테스트

| 자료 | 용도 |
|---|---|
| [Mochawesome HTML](./results/cypress-report/mochawesome.html) | Cypress 실행 결과 |
| [Mochawesome JSON](./results/cypress-report/mochawesome.json) | Cypress 테스트별 결과와 실행 시간 |
| [Cypress 실행 영상](./results/cypress-videos/issue-regressions.cy.js.mp4) | 브라우저 회귀 테스트 영상 |
| [Cypress spec](../../frontend/cypress/e2e/issue-regressions.cy.js) | EC2 UI/API Cypress 테스트 코드 |
| [SQLite 회귀 테스트 코드](../../backend/tests/test_issue_regressions.py) | #88·#89 백엔드 로직 회귀 테스트 |
| [SQLite JUnit XML](./results/backend-issue-regressions.xml) | 백엔드 로직 회귀 결과 |
| [EC2 GET smoke 코드](../../backend/tests/test_api_smoke.py) | 실제 EC2 읽기 전용 smoke 테스트 |
| [EC2 smoke JUnit XML](./results/ec2-api-smoke.xml) | 실제 EC2 smoke 결과 |

## 9. 최종 결론

- **검증 통과:** #83 바코드 UI, #84 실제 활동 상세/지도 렌더링, #87 지역 API/가입 UI, #88 미션 포인트 로그와 에너지 계산 로직, #89 구매 UI 흐름 및 백엔드 구매·잔액 부족 로직.
- **부분 확인:** #85 현재 EC2 백엔드 응답. Docker 시작 실패/포트 충돌 자체는 재현하지 않았다.
- **집계:** Cypress 7/7 + 격리 SQLite 7/7 + EC2 GET smoke 3/3 = **17/17 통과**. #85 핵심 Docker 재기동 검증은 위 통과 수에 포함되지 않으며 미실행으로 남는다.
