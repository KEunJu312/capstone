## 2026-10-30 — 가입 전 동일인 검증 계약

- 일반 회원은 이메일·카카오·네이버를 통틀어 CI 기준 계정 하나만 생성한다. LOCAL은 이메일 확인 후, 소셜은 브라우저에 묶인 소셜 증명 발급 후 실서비스 휴대폰 본인확인을 진행한다. 관리자 인증 면제는 기존 계정의 이용 권한이며 공개 가입 우회 수단이 아니다.
- `POST /auth/signup/identity/request`: `email_ticket` 또는 `social_ticket` 하나와 필수 동의/정책 버전. 실서비스/유효한 HTTPS 설정이 필요하며 소셜 증명은 동일 브라우저 쿠키 검사. 응답은 SDK 요청 정보와 가입용 일회용 `ticket`.
- `POST /auth/signup/identity/confirm`: `{ticket}`. 서버가 인증기관 결과·채널·시각·CI를 검증하고 기존 회원/탈퇴 제한을 검사한다. 성공은 `{message, verified:true, signup_identity_ticket}`이며 CI/전화번호는 클라이언트에 반환하지 않는다.
- `POST /auth/signup`, `/auth/social/signup`: 기존 입력에 `identity_ticket` 추가. 해당 이메일/소셜 가입 증명에 묶인 실제 본인확인만 허용한다. 누락403, 만료/재사용/다른 가입 증명400, 기존 동일인409, 탈퇴30일 이내403. 정상 가입 저장과 증명 소비는 같은 트랜잭션이다. 증명은10분 유효하며 기존 이메일/OAuth 증명의 별도 만료도 적용한다.
- `GET /account/verification-options`의 `signup_enabled`가 false이면 가입 화면에서 준비 상태를 안내한다. 테스트 인증은 실제 계정 생성에 사용할 수 없다. 현재 운영의 테스트 모드/HTTP에서는 실제 신규 가입 완료가 불가능하다.
- 모든 계정 삭제는 탈퇴 장부를 기록한다. 과거 `record_ledger=False` 예외는 제거됐다. 같은 CI는 이메일·소셜 제공자를 바꾸어도30일 동안 재가입 불가, 정확히30일 경과 후 허용한다.
- 검증 연결: `test_signup_identity.py`, `test_concurrent_different_email_signup_for_same_person_creates_one_account`, `signup-identity.test.tsx`. 실제 외부 인증 완료와 모의 응답 통과는 구분한다. 기존 미인증 계정은 본인확인 전 동일인 여부를 판별할 수 없으며 자동 합병/삭제하지 않는다.

---

> 후속 구현: 동시 `/users/me` GET만 토큰별 병합하고 완료 결과는 캐시하지 않는다. 원래 raw/envelope 계약은 유지한다. API별 통계 endpoints 추가·권한 403 통일·JOIN 보완의 실제 검증은 review-evidence.json/PDF 참조.

# API 계약: 현재 동작과 단계적 통일 결정

## 2026-10-29 소셜 가입 후속 계약

- 회원가입의 소셜 링크는 `GET /auth/{provider}/login?intent=signup`으로 시작한다. intent는 DB state에 묶으며 기본값 login은 기존 로그인 동작을 유지한다.
- 기존 계정이면 `/signup#existing=<일회용 코드>`로 돌아온다. 화면은 fragment를 제거하고 `POST /auth/social/existing`에 `{ticket}`과 HttpOnly 브라우저 쿠키를 보낸다. signup intent의 유효한 login grant에만 로그인 방식·닉네임·지역을 반환한다. 이메일/전화번호/소셜 ID/토큰은 반환하지 않으며 no-store다.
- 사용자 확인 전에는 토큰 교환을 하지 않는다. 확인하면 기존 `POST /auth/social/exchange`로 로그인하고 취소하면 세션을 만들지 않는다. 실제 교환에서도 탈퇴·세션 버전·만료를 다시 검사한다.
- 카카오 KOE010은 설정 오류로 분류해 `/login?error=oauth_configuration`으로 안내한다. 제공자 응답 원문·시크릿·인가 코드는 진단 로그에 넣지 않는다.
- 오프라인 관리용 초기화만 `delete_account(..., record_ledger=False)`를 사용한다. 이 옵션을 받는 공개 API는 없다. 일반 `DELETE /users/me`의 30일 재가입 제한은 유지한다.

아래 본문과 기존 PDF는 앞선 소스 스냅샷이다. 후속 배포·검증은 개발 변경이력과 `docs/deployment/2026-10-29-social-reset.md`를 따른다.

기준과 읽은 파일 해시는 [목차](README.md), [추출 근거](source-inventory.json) 참조. 아래의 **현재**와 **향후 결정**은 구분한다. 이 문서 작성으로 클라이언트나 서버가 바뀌지 않는다.

## 1. 현재 응답 계약

근거: [observability.py](../../backend/app/observability.py), [api_docs.py](../../backend/app/api_docs.py), [공통 API 함수](../../frontend/app/lib/api.ts).

| 요청/응답 | 현재 동작 | 유지할 경계 |
|---|---|---|
| 헤더 없음 또는 `X-API-Envelope: 0` + 성공 JSON | 기존 객체/배열을 그대로 반환 | 기존 화면 호환. `0` 이외의 값도 현재 구현에서는 `1`과 같지 않으면 래핑하지 않음 |
| `X-API-Envelope: 1` + 성공 JSON | 아래 envelope의 `data`에 기존 객체/배열 포함 | 바깥 `status`는 숫자 HTTP 코드. 기존 payload의 `status: "success"`는 data 내부에 남음 |
| HTTPException·입력 오류·처리 전 미처리 예외 | `success:false,status,message,request_id`, 필요한 경우 `detail` | 실제 HTTP 코드 유지. 422 detail에는 loc/type만 포함하며 입력 원문을 되돌리지 않음 |
| 204 | 본문 없음 | JSON·`data:null`·빈 객체를 만들어 반환하지 않음 |
| 이미지·Excel FileResponse | 바이너리 본문 유지 | 성공 파일은 래핑 대상 아님. 파일 오류가 JSON이면 오류 계약 적용 |
| OAuth 3xx | Location·Set-Cookie 기반 리다이렉트 | JSON 래핑하지 않음. state/일회용 티켓·브라우저 쿠키 검증은 별도 |
| 응답 공통 헤더 | `X-Request-ID`, `X-Content-Type-Options: nosniff` | request_id와 헤더를 추적 키로 사용. UI 표시용 오류 문구에 토큰을 섞지 않음 |
| 캐시 | 일반 API `no-store`; 이미지 라우트 `private, no-store`; 탈퇴 Excel `no-store` | 프록시가 인증 사진을 정적 공개 경로로 우회 제공하지 않음 |

```json
{"success":true,"status":200,"request_id":"example-request-id","data":{"items":[],"total_count":0,"total_pages":1,"current_page":1,"page_size":10}}
```

```json
{"success":false,"status":403,"request_id":"example-request-id","message":"권한이 없습니다.","detail":"권한이 없습니다."}
```

위 값은 가상 예시다. 실제 API 응답이나 자격증명이 아니다. `/posts`의 페이지 객체를 `data` 안에 보존한 예다. 다른 목록이 같은 페이지 모양으로 이미 통일됐다는 뜻은 아니다.

Swagger가 제시하는 `X-API-Envelope` 기본값 `1`은 **서버의 헤더 없는 요청 기본값이 아니다**. 현재 미들웨어는 명시적인 `1`만 검사한다. `api_docs.py`는 모든 operation에 헤더를 문서화하고 JSON 2xx의 schema를 변환하지만 파일/리다이렉트의 실제 media type을 완전히 명시하는 것은 아니다. OpenAPI만 보고 파일을 JSON으로 파싱하지 않는다.

## 2. 통일 범위 결정

- 앞으로 새로 연결하거나 수정하는 JSON 요청은 공통 함수가 `X-API-Envelope: 1`을 보내고 **한 번만** `data`를 풀어 화면에는 기존 도메인 타입을 반환하는 방식을 목표로 한다. 화면에서 각자 `.data.data`를 추측하거나 payload의 `status` 이름으로 envelope를 판단하지 않는다.
- 명시적으로 envelope를 요청한 새 함수는 success/status/request_id/data의 형태와 실제 HTTP status를 확인한다. 예기치 않은 raw 본문을 조용히 성공 데이터로 간주하지 않는다. 기존 raw 클라이언트와의 호환은 명시적인 전환 단위로 보존한다.
- 이행 기간에는 서버의 기존 성공 응답 기본값을 유지한다. 모든 호출부 전환과 회귀 검증 후에만 별도 호환성 변경으로 기본값을 검토한다. 이번 문서에서는 전역 기본값을 변경하지 않는다.
- 목록의 payload 구조까지 동시에 바꾸지 않는다. 현재 `/posts`와 `/volunteers`는 모두 items와 페이지 메타데이터를 담은 객체지만, `/posts`는 page_size 필드/입력이고 `/volunteers`는 limit 입력이며 응답에 page_size가 없다. 일부 내 목록은 100건 단위 배열이다. 상한·페이지 인자는 각각 유지하고, 페이지 필드의 추가 통일은 별도 호환성 변경으로 다룬다.
- 파일은 별도 binary 함수 또는 명시적인 `blob()` 호출을 사용한다. 인증·실패 판정 후 Blob을 만들며 오류 JSON의 message를 읽는다. 204는 `undefined/void`로 처리한다. JSON parser의 실패를 성공 `{}`로 숨기는 패턴을 새 공통 계약으로 삼지 않는다.
- 금전성 변경인 구매·쿠폰 차감의 `Idempotency-Key`는 유지한다. 네트워크 재시도는 같은 작업에 같은 키, 다른 요청은 새 키를 사용한다. envelope 전환이 멱등성을 대체하지 않는다.
- 새 JSON 함수는 multipart에 Content-Type을 강제로 지정하지 않는다. 브라우저가 boundary를 정하게 한다. Bearer, timeout/AbortSignal, OAuth `credentials: include`, 401 세션 처리도 보존한다.
- 장래의 무한 JSON 스트림/SSE는 현재 래퍼에 넣지 않는다. 현재 미들웨어는 JSON 전체 본문을 모으므로 스트림 확장 전 별도 계약이 필요하다. 현재 선언에서 스트리밍 API를 제공한다는 의미는 아니다.

## 3. 현재 공통 함수와 전환 순서

`accountRequest<T>`는 현재 Bearer·JSON body의 Content-Type·12초 기본 timeout·401 토큰 제거/로그인 이동을 제공하지만, envelope 헤더를 보내거나 data를 풀지 않는다. 성공 204도 JSON 파싱 실패 후 `{}`로 취급한다. `readApiError`는 공통 오류 문구 해석이며 성공 응답 통일 기능은 아니다. `readAllPages`는 100건 미만이면 끝나는 **배열 목록 전용**으로 `/posts`·`/volunteers`의 객체 페이지에 바로 적용할 수 없다.

| 단계 | 호출부 | 변경 단위와 수용 기준 | 현재 상태 |
|---|---|---|---|
| 0 | 서버 래퍼·Swagger·공통 오류 | raw/envelope/오류/204/파일/3xx 경계 고정. 미지의 성공 JSON을 자동으로 감싸는 화면 코드 금지 | 기존 구현 확인; 이 문서로 경계 명시 |
| 1 | `frontend/app/lib/api.ts` | 공통 JSON 함수의 명시 헤더·1회 unwrap·204 void 및 binary 분리. 기존 호출부를 한 번에 깨지 않도록 적용과 테스트를 같은 변경에서 수행 | **미구현 계획** |
| 2 | 가입·계정·고객지원·OAuth 티켓 교환 | 기존 accountRequest 사용 화면부터 전환. 토큰 반환·티켓 쿠키·401·422·FormData·204를 확인 | 기존 raw 함수 사용, 전환 전 |
| 3 | 게시글·활동 목록/상세·미션·마이페이지·관리자 | 각 화면의 fetch/axios 응답 해석을 실제 호출부별로 교체. 페이지 모양·권한·abort·기존 디자인 유지 | 직접 fetch/axios와 공통 오류 함수 혼용 |
| 4 | 상점·쿠폰·파일 다운로드 | 구매/차감 키 및 재시도 보존, Excel/이미지 Blob 처리 분리. 같은 작업 재시도와 이중 차감을 검증 | 기존 코드 유지, 전환 전 |
| 5 | 서버 기본값 변경 검토 | 전체 호출부 조사 0건 미전환, API/화면 회귀 통과, 외부 소비자 호환성 확인 후 별도 결정 | **실행하지 않음** |

## 4. 파일·204·특수 응답 목록

| API | 성공 응답 | 권한/클라이언트 처리 |
|---|---|---|
| `GET /uploads/{name:path}` | 이미지 FileResponse 200 | post/profile 규칙은 공개; 인증 사진은 소유자/관리자. `blob()` 또는 해당 인증 로더 |
| `GET /users/admin/withdrawals/export` | XLSX FileResponse 200, attachment filename | 관리자, `no-store`; 실패는 503 JSON 가능. 공개 링크로 고정하지 않음 |
| `DELETE /posts/{post_id}` | 204, 빈 본문 | 작성자/관리자. 파싱하지 않음 |
| `DELETE /posts/comments/{comment_id}` | 204, 빈 본문 | 댓글 작성자/관리자. 파싱하지 않음 |
| `DELETE /volunteers/{volunteer_id}` | 204, 빈 본문 | 주최자/관리자. 파싱하지 않음 |
| `DELETE /users/me`, `/account/profile-photo`, `/support/admin/notices/{notice_id}` | **현재 200 JSON** | DELETE라는 이유만으로 204로 가정하지 않음 |
| `GET /auth/kakao/login`, `/auth/naver/login`, `/auth/{provider}/callback` | 리다이렉트 | provider/callback/state/쿠키 조건; 실제 계정 인증은 이번 문서에서 검증하지 않음 |

## 5. 연결한 테스트와 미검증 범위

기존 소스: `backend/tests/integration/test_backend_hardening.py::test_envelope_legacy_204_errors_and_metrics`, `::test_swagger_single_bearer_and_envelope_controls`, `::test_unhandled_error_contract_and_safe_request_log`; `backend/tests/test_feedback_regressions.py::test_certification_image_access_and_withdraw_cleanup`, `::test_public_images_and_path_guards`; `backend/tests/integration/test_priority_idempotency.py`; `backend/tests/integration/test_priority_oauth.py`.

테스트의 존재와 관련 assertion을 확인한 것이며 이번 실행 통과를 표시하지 않는다. 이행 단계 1의 공통 함수 unwrap/204/binary 회귀와 실제 provider/브라우저 쿠키 검증은 앞으로 구현할 때 추가·실행해야 한다. 기존 테스트 Excel의 결과를 이 계획의 완료 근거로 재사용하지 않는다.
