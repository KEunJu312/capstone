## 2026-11-02 — 페이지·HTTP 경계 방어 확장

- `POST /auth/logout`은 Bearer 인증 후 계정 session_version을 원자적으로 증가시키고 204 반환. 기존 모든 기기/복사 토큰이 무효화되며 새 로그인은 가능. 프론트는 서버 성공 또는 이미 무효인 토큰(401) 확인 후 로컬 토큰 삭제, 통신 실패 시 성공으로 표시하지 않는다.
- API 요청은 파싱 전 JSON 등 1MiB, multipart 전체 6MiB 제한. Content-Length 초과/중복/부정확한 길이 및 chunked 실제 바이트 검증, 수신 전체 30초 제한. 실제 이미지 자체는 기존 5MiB 제한 유지. 413/400/408 및 no-store 응답. 동시 연결 수나 분산 DDoS 방어는 별도 인프라 영역이다.
- 브라우저 변경 요청(POST/PUT/PATCH/DELETE)에 Origin이 있으면 FRONTEND_URL과 비교하고 외부/null Origin 거절. Origin 없는 Bearer 클라이언트는 기존대로 인증/권한 검사. OAuth GET 콜백은 기존 state/브라우저 증명 검사 유지.
- APP_ENV=production에서 /docs, /redoc, /openapi.json 비공개. Host는 FRONTEND_URL/BACKEND_PUBLIC_URL의 hostname 및 localhost/127.0.0.1로 제한. API 응답에 nosniff, DENY, Referrer-Policy, 운영 HSTS 및 실행 차단 CSP 추가. 새 API 도메인은 BACKEND_PUBLIC_URL에 정확히 설정해야 한다.
- 프론트 proxy.ts는 요청마다 nonce를 생성하고 caller x-nonce/CSP를 덮어쓴다. 운영 스크립트는 nonce/strict-dynamic, 이벤트 핸들러·object·base·iframe embedding 차단. 스크립트 unsafe-inline/unsafe-eval 미허용(개발 eval만 허용). React·지도 스타일을 위해 style unsafe-inline 유지, 지도·인증사의 HTTPS 연결/frame 허용은 호환성을 위한 잔여 범위다.
- nonce가 정적 HTML에 고정되지 않도록 root layout connection()으로 동적 렌더링, HTML 응답 private/no-store. 정적 export 또는 HTML CDN 전체 캐시와 병용하지 않는다. Next.js 서버 실행이 필요하며 기존 SSG 대비 서버 부하 변화 확인 필요. 기존 앱 디자인은 유지.
- 외부 뉴스 링크는 http/https만 허용하고 자격증명 URL 차단. 알림 이동은 내부 경로만 허용하며 역슬래시·프로토콜 상대주소·제어문자 및 인코딩 우회 거절.
- 의존성: follow-redirects 1.16.2, PyJWT 2.15.1, urllib3 2.8.0, certifi 2026.10.23, Pillow 13.0.0. npm ci 및 backend requirements 재설치 필요. 기존 localStorage 토큰 저장은 유지하므로 XSS·브라우저/확장프로그램 침해 위험이 완전히 없어지는 것은 아니다.
- CI/CD 전달: backend/frontend 함께 재빌드, production URL/APP_ENV 확인, CSP nonce를 CDN이 고정하지 않도록 HTML 캐시 비활성 유지. 운영 적용 후 지도/PortOne/소셜 로그인 SDK 실제 호환성 점검. 이번 작업에서 EC2·보안 그룹·Caddy·CI/CD 워크플로는 수정하지 않았다.

## 2026-11-02 — 익명 응답·민감 요청 제한·이미지 검증 강화

- 익명 게시글/댓글 응답의 `user_id`는 `null`, `author_nickname`은 `익명 주민`이다. 익명 글의 프로필 이미지 및 관리자 작성자 표시도 숨긴다. 서버 DB 소유자 ID는 유지하며 쓰기 권한은 서버에서 검사한다. 기존 일반 글 작성자 ID는 유지한다.
- 응답에 `is_anonymous`, `is_owner` 추가. `is_owner`는 해당 요청의 인증 사용자와 실제 작성자가 일치할 때만 true. 목록/상세/댓글/내 글/구독 글에도 적용. 상세 GET에 Bearer 토큰을 전송해야 본인 여부를 받을 수 있다. 프론트 상세 수정·삭제 버튼은 is_owner를 사용하며 디자인 변경 없음. 구독 글 목록도 PostResponse로 제한해 ORM 원본 노출 방지.
- `POST /account/password`: IP별 분당 5회 및 계정별 5분당 5회. `/regions/location`과 `/account/residence-verification`: IP별 공유 분당 30회. 초과 시 429 및 Retry-After 반환. 인증된 사용자 ID만 계정 키로 사용한다. 기존 단일 프로세스 메모리 제한기를 사용하므로 재시작 시 초기화되고 다중 worker/인스턴스 사이에는 공유되지 않는다. CI/CD에서 확장 시 별도의 공유 제한기/게이트웨이 정책 필요.
- 신규 이미지 업로드: 5MB 입력 제한, 실제 PNG/JPEG/WebP 디코딩·검증, 최대 2천만 화소, 다중 프레임 거절. EXIF 회전 적용 후 픽셀만 새 이미지에 복사해 EXIF/GPS/텍스트/ICC/추가 바이트 제거, 재인코딩 후에도 5MB 이하. 기존 게시글·프로필의 JPEG/PNG 형식 제한 유지. Pillow 12.3.0 설치 필요.
- 과거 업로드 파일은 이번 변경으로 다시 처리하지 않는다. 이미지 URL과 기존 파일은 유지한다. 요청 전체 크기 제한, 프록시/CI/CD, 토큰 보관 방식 변경은 이번 범위에서 제외.
- 백엔드와 프론트를 함께 반영해야 익명 작성자의 본인 수정/삭제 버튼이 유지된다. DB 마이그레이션 없음. 운영 배포 및 실제 사이트 검증은 별도.

## 2026-11-02 — 위치 진단과 90일 재인증 (현행)

- `/regions/location?latitude=...&longitude=...&diagnostic=true`는 인증에 쓰는 동일한 카카오 행정구역 조회로 `{region_name, supported}`를 반환한다. 용인시 밖도 측정 위치 확인용으로 반환하지만 인증 허용을 뜻하지 않는다. 기본 조회와 `/account/residence-verification`의 용인시/500m 조건은 유지한다.
- 위치 인증 화면은 브라우저의 1차 정밀/2차 일반 요청별 측정 구와 예상 오차(m)를 보여준다. 오차 초과로 인증이 거절돼도 조회 정보는 표시한다. 원시 좌표는 이 기능으로 DB·로그에 새로 저장하지 않는다.
- 서버 `RESIDENCE_VALID_DAYS=90`을 유효성 판정·가입자 정보 만료 시각·인증 성공 응답에 공통 적용한다. 정확히90일 경과하면 만료되며 기존 인증도 원래 인증 시각부터90일로 계산한다. 탈퇴30일/닉네임30일 등 다른 정책은 변경하지 않는다.

## 2026-11-02 — 졸업작품 전화번호 기준 인증 계약 (아래 이전 정책보다 우선)

- 현재 TEST 채널도 서버 조회에서 VERIFIED·요청 ID·채널·시각과 유효한 전화번호를 확인하면 기존 계정 연결/LOCAL·소셜 신규 가입에 사용할 수 있다. 같은 인증 전화번호는 계정 하나에만 연결한다. CI가 없는 현재 방식으로 여러 번호의 동일인을 판별한다고 주장하지 않는다.
- `POST /account/phone-verification/confirm` 성공은 `{message, verified:true}`이며 DB 전화번호·완료 시각·구분된 식별 해시·인증 방식을 저장한다. 화면에는 본인인증 완료로 표시한다. 사용자가 입력한 전화번호를 인증 결과 대신 신뢰하지 않는다.
- TEST 모드는 `portone:test-phone:` 영역의 전화번호 HMAC, LIVE는 기존 CI HMAC을 사용한다. `users.identity_verification_method`는 TEST_PHONE/LIVE_CI다. 기존 값 NULL은 이전 기록이며 임의 추정으로 갱신하지 않는다. TEST 해시를 실제 CI로 취급하지 않는다.
- 가입용 일회용 증명/이메일·소셜 바인딩/10분 만료/최종 저장 직전 중복 검사/DB 고유 인덱스는 유지한다. 같은 번호로 이메일·소셜 제공자를 바꾸어도 중복409, 같은 TEST 전화번호 해시로 탈퇴30일 이내 재가입403. 번호 변경·재할당의 동일인 판별은 제공하지 않는다.
- `signup_enabled`는 유효한 인증 설정이면 TEST에서도 true다. 가입/계정 연결만 변경하며 테스트 인증으로 계정 찾기/비밀번호 재설정은 여전히 허용하지 않는다.
- 기존 LIVE 기록을 TEST로 덮어쓰거나 TEST 기록을 LIVE CI로 자동 전환하지 않는다. 운영 모드 전환은 별도 검증·마이그레이션 정책이 필요하다.

## 2026-10-30 — 가입 전 동일인 검증 계약 (이전 기록)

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


## 2026-11-02 미션 예약 API 추가

- 관리자 Bearer 인증 `POST /missions/admin/schedule`: `{missions:[{mission_date,title,description,reward_points}]}`. 1~366개, KST 오늘부터365일 이내 날짜. 성공 `{created,unchanged,message}`, 동일 내용 재전송은 unchanged, 날짜 중복/범위 오류422, 기존 다른 내용/동시 날짜 충돌409. 배치 검증 후 한 트랜잭션으로 저장한다.
- 관리자 `DELETE /missions/admin/schedule/{id}`: 미공개 예약만 취소200, 없음404, 이미 공개/일반 미션409. 공개 처리와 행 잠금으로 직렬화한다.
- 기존 관리자 목록에 nullable `scheduled_publish_at`(UTC), `is_active` 포함. 예약은 inactive이며 기존 `/missions/daily`에는 공개 전 노출하지 않는다.
- 공개 공지 API는 기존 계약을 유지한다. 목록 UI만 제목 표시로 축소하고 선택 시 본문을 표시한다.
- 관리자 화면/API 사용법: [미션 예약등록 사용법](../deployment/미션_예약등록_사용법.md).

### 후속 변경: 관리자 수정·삭제

`PUT /missions/admin/{id}`는 기존 생성 필드로 수정, `DELETE /missions/admin/{id}`는 삭제한다. DB 관리자 권한 필수. 미션 없음404, 참여 인증 존재/날짜 충돌409, 수정 날짜 범위 오류422. 기존 예약 또는 날짜 변경은08KST 재예약, 공개 미션의 날짜 유지 수정은 공개 상태 유지. 참여 제출과 수정·삭제는 동일 미션 행을 잠근다. 참여 기록이 있으면 대기/승인/반려 모두 수정·삭제 금지. 기존 API는 호환성을 위해 유지하지만 신규 UI는 예약 등록만 사용한다. CSV 스크립트/전용 테스트는 사용자 요청으로 제거했다.


## 2026-11-02 관리자 자신의 활동 지역 변경

`PUT /account/admin-region`, body `{district:"기흥구"|"수지구"|"처인구"}`. DB 관리자 권한 필수이며 요청자 자신의 region_id만 변경한다. 다른 사용자 ID 입력/임의 지역은 지원하지 않는다. 일반 사용자403, 미지원 구422, 지역 기본 데이터 없음503. 성공은 message/region_id/region_name/access_token/token_type. 프론트는 토큰 교체와 auth-changed, 계정 정보 재조회를 수행한다. 기존 게시물 지역은 유지하고 이후 작성 글은 새 DB region_id를 사용한다.

## 2026-11-02 생활 의견 공동 제안

로그인 사용자용 `/posts/{post_id}/workspace`에 GET 목록, PUT `/brief`, PUT `/contributions/{kind}`, DELETE `/contributions/{id}`, GET `/proposal`을 추가했다. 일반 글/공지에는404, 비로그인401. 문제 정리는 작성자·관리자, 의견은 인증된 해당 구 계정(관리자 면제)만 저장한다. 충돌 revision409, 경험/근거 확인일 누락422. 초안은 자동 제출하지 않는 원문 텍스트이며 계정 개인정보 필드를 포함하지 않는다. 기존 API 응답 방식과 accountRequest를 유지한다. 상세 필드·한도·UI는 [사용법](../생활의견_공동제안_사용법.md)을 따른다.

## 2026-11-02 생활 의견 최초 작성에 문제 정보 통합

`POST /posts`에서 post_type=ISSUE 및 is_notice=false이면 issue_brief 객체가 필수다. location(1~200자), observed_on(오늘까지의 날짜)은 필수, affected(최대1000자), desired_change(최대2000자)는 선택이며 누락/공백은 빈 문자열로 저장한다. 일반 글/공지에 issue_brief를 보내면422. `/posts/with-image`는 동일 객체를 issue_brief 폼 필드의 JSON 문자열로 받는다. 글과 문제 정보는 한 트랜잭션으로 저장하고 실패 시 신규 사진도 제거한다. DB 스키마 변경 없음.

공통 422 응답의 안전한 detail.loc/type를 유지하며 미래 날짜는 issue_future_date로 구분한다. 프론트는 “발생·확인 날짜를 확인해 주세요. 오늘 이후 날짜는 선택할 수 없습니다.”로 안내한다. 공통 오류에 입력 원문을 추가하지 않는다. 기존 문제 정보 PUT의 revision 충돌/권한 검사 유지.

## 2026-11-02 브라우저 쿠키 세션·공유 요청 제한

- 브라우저는 API에 `X-Browser-Session: 1`, credentials include를 전송한다. 로그인/소셜 교환/관리자 지역 변경의 응답 access_token은 인증 능력이 없는 `cookie-session.<random>` 화면 표시값이며 token_type은 cookie이다. 실제 JWT는 API 호스트 전용 HttpOnly 쿠키에만 전달된다. 기존 네이티브 Bearer 계약은 유지한다.
- 쿠키가 있는 요청은 브라우저 헤더가 없어도 토큰 발급 응답을 쿠키 방식으로 반환한다. 쿠키 또는 브라우저 헤더를 사용한 POST/PUT/PATCH/DELETE 등 변경 요청은 정확한 FRONTEND_URL Origin이 필수이며 누락/null/불일치는 403이다.
- 운영 쿠키: __Host-moyeoyong-session, Secure, HttpOnly, SameSite=Lax, Path=/, 86400초. 개발 HTTP 쿠키는 moyeoyong-session. 로그아웃은 전체 세션 버전 무효화 및 쿠키 삭제. 사용자/관리자 권한은 기존 DB 조회를 유지한다.
- 로그인 추가 제한: IP당 15분 100회, 정규화 이메일당 15분 20회, 성공/실패 모두 집계. security_windows에 HMAC 키만 저장하며 PostgreSQL 트랜잭션 잠금으로 워커 간 공유한다. 초과 시 429 + Retry-After.
- /account/residence-verification: 계정당 10분 5회 및 같은 채집시각 재사용 180초 제한. 실패 후 새 위치를 채집해 재시도한다. 타 지역 게시글 열람·기존 참여 권한은 변경하지 않는다. 좌표 조작 완전 방지/실제 거주 증명으로 표현하지 않는다.


### 생활 의견 해결안 검토 (2026-11-02)

GET `/posts/{post_id}/workspace/proposal`에 구조화된 `document`와 원문 지문 `fingerprint`를 추가하고 기존 `text`를 유지한다. POST `/posts/{post_id}/workspace/proposal/export`는 지문과 해결안별 출처 연결·확인 질문을 검증한 뒤 서버 원문으로 텍스트를 반환한다. 변경된 원문/공개 범위409, 잘못된 연결/질문422, 비로그인401. 연결 자체는 사실 확인이나 합의를 뜻하지 않으며 서버에 검토본을 저장하지 않는다. 전체 원문 보존·한도는 사용법을 따른다.


### 해결안 실행 방향 (2026-11-02)

POST `/posts/{post_id}/workspace/proposal/export`의 각 reviews에 `resident_action`, `administration_request`(각 선택·plain text 최대1,000자), `volunteer_id`(선택·양의 정수)를 추가했다. 기본값은 빈 문자열/null로 기존 요청과 호환된다. 봉사 참조는 현재 issue에 연결돼 있고 주민 활동 내용이 있어야 허용한다(위반422). 기존 지문 검사로 삭제·재연결 시409. 반환 text는 계획/미제출 요청/병행/미정으로 구분하며 실제 봉사 신청·모집·행정 제출이나 DB 쓰기는 수행하지 않는다.


### 활동 보상 조건·승인 결과 (2026-11-02)

GET proposal의 document.activities에 `reward_points` 추가. 관리자 관리 활동(OFFICIAL)의 설정된 보상, 일반 활동은0. 잘못된 보상 설정은 초안409/승인400. POST `/volunteers/certifications/{id}/approve`는 기존 message와 함께 `awarded_points`를 반환하며0일 때 무보상을 명시한다. 기존 승인 권한/잠금/중복 금지 유지, 양수 지급에만 PointHistory/PointLog 기록을 생성하고 활동/인증 번호를 명시한다.


### 봉사 먼저 선택하기 (2026-11-02 후속 수정)

proposal/export의 volunteer_id는 resident_action이 공란이어도 허용한다. 같은 생활 문제의 봉사인지와 원문 지문 검증은 유지한다. 관리자 활동 등록 화면에도 기존 issue_id 선택 입력을 제공한다. 관리자 권한/활동 유형/보상 정책에는 변경이 없다.

### 공동 검토본·문제 결과 재확인 (2026-11-02 후속 고도화)

GET proposal에 저장 가능 여부·저장본·최근20개 버전 메타데이터를 추가한다. PUT `/posts/{id}/workspace/proposal/review`는 작성자/관리자만 현재 지문·revision으로 저장한다. 동시에 바뀐 검토본은409, 잘못된 해결안/선택 이유는422다. export와 저장에 선택한 해결안·이유·담당 역할·예정일을 포함한다. 원문·공개 범위 변경 및 검토 저장자의 숨김/차단/탈퇴 시 과거 payload 재사용을 차단한다. export 자체는 계속 읽기 작업이다.

GET/POST `/posts/{id}/workspace/outcomes`와 PUT `/posts/{id}/workspace/outcomes/{outcome_id}/check`로 전후 관찰과 다른 인증 계정의 최신 결과 재확인을 기록한다. 조회는20건, 재확인은 현재 페이지 전체에서 최근200건+내 기록이다. 해결 조건은 표시 한도와 관계없이 모든 재확인을 검사한다. 새 결과 또는 비개선 재확인 시 해결 상태를 재개한다. PATCH `/posts/{id}/status`는 관리자와 정의된 세 상태만 허용하고 개선 결과/다른 계정 재확인/반대 결과 없음 조건을 검사한다. 기록에는 새 보상이 없다. 세 테이블·q117 migration, 필드·한도·권한은 [사용법 4단계](../생활의견_공동제안_사용법.md)를 따른다.

## 2026-11-03 운영 관리자 전용 Swagger

production에서도 `/docs`와 `/openapi.json`은 DB에서 확인한 관리자 계정에 한해 제공한다. 기존 HttpOnly 세션 쿠키 또는 유효한 관리자 Bearer 인증을 사용하며 비로그인/무효 토큰은 401, 일반 계정은 403이다. `/redoc`은 계속 404이다. `/docs`는 조회 전용(Swagger Try it out 비활성화)이며 앱의 쓰기 권한이나 Origin 정책을 확장하지 않는다. `/openapi.json`은 X-API-Envelope:1에도 표준 OpenAPI 문서를 반환한다. 문서의 응답별 nonce CSP 예외는 인증된 `/docs`에만 적용하며 일반 API의 기본 차단 CSP는 유지한다. 접근 방법과 배포 전제는 `docs/deployment/2026-11-03-protected-swagger.md`를 따른다.

## 2026-11-03 추가

오류 응답은 조기 CORS/Host 거부까지 success/status/message/request_id로 정규화하며 성공은 기존 응답 및 X-API-Envelope: 1 선택 계약을 유지한다. 새 경로: /news/{id}/reaction, /users/me/interests, /community/me, /admin/roles, /admin/operations, /admin/regional-interests, /shop/sync-jobs/{id}, /posts/{id}/workspace/reminder·submissions·checks/{id}/review. 기존 상품 동기화 POST는 202+job_id/status를 반환한다. [동작·권한·검증](../서비스_완성도_고도화_2026-11-03.md).


## 2026-11-03 뉴스·답글 후속 변경

앞선 관심 설정 계약은 폐기했다. `/users/me/interests`, `/admin/regional-interests`는 더 이상 제공하지 않는다. `/news`는 계정과 무관하게 용인시3개, `/news/board`는 조회 지역 필터를 받는다. 새 반응은 LIKE/DISLIKE이며 다른 구도 참여할 수 있다. posts/news/volunteers의 comment-page 및 parent_id 답글 계약, 집계 XLSX는 [최신 구현·검증 문서](../뉴스_답글_구현_검증_2026-11-03.md)를 따른다. 기사 교체 실패 시 보존하며 원자료30일·집계365일 상한이다.

### 2026-11-03 테스트 Swagger 실행
APP_ENV=production을 유지한 채 DEPLOYMENT_ENV=staging, SWAGGER_TRY_IT_OUT=1, FRONTEND_URL=https://moyeoyong-test.me, BACKEND_PUBLIC_URL=https://api.moyeoyong-test.me가 모두 맞을 때만 테스트 API 호스트의 관리자 Swagger 실행을 허용한다. 스키마 서버는 테스트 API로 고정한다. 이 경우에만 두 CSRF 미들웨어가 테스트 API Origin을 추가 허용하며 개별 API 인가는 유지한다. 그 외 보호된 Swagger는 조회 전용이다. 배포 절차는 deployment/2026-11-03-staging-swagger.md를 따른다.


### 2026-11-03 뉴스·댓글 후속 변경
- 뉴스 PUT /news/{id}/reaction: LIKE만 허용하며 {reaction, like_count}를 반환. DISLIKE는422, DELETE는204. 공개 기사/집계 JSON과 집계 Excel에서 싫어요 필드를 제거했다. 과거 DB 컬럼은 보존한다.
- 세 게시판 댓글 작성/조회에 author_profile_image_url 추가. 익명·삭제·사진 미설정은 null. 프런트는 기존 안전한 프로필 경로 규칙과 SEED 기본 아이콘을 사용한다.
- 기본 댓글과 답글은 각각 별도 입력창이다. parent_id는 제출한 입력창의 대상에 따라 결정하며 다른 입력창의 초안은 유지한다. 페이지 크기/한 단계 답글 API 계약은 동일하다.


## 2026-11-09 뉴스 검색·24시간 유효 범위

- `GET /news/board?district=수지구&search=산책`: district는 기존 선택 구, search는 선택 항목(최대100자). 제목/요약의 대소문자 무시 부분 검색이며 `%`, `_`도 문자로 검색한다. 공백은 양끝을 제거하고 빈 검색어는 전체 조회다. 선택 구와 용인시 기사만 함께 반환한다. 초과 검색어/지원하지 않는 구는422다.
- `GET /news`는 용인시 최대3건, board는 최대12건이다. 둘 다 발행/제공 시각 기준 최근24시간 기사만 반환하며 미래 기사는 제외한다. 검색 결과0건은 수집 지연을 의미하지 않는다. `edition_date`/`delayed`는 수집 성공 이력을 기준으로 판단한다.
- 만료 기사 댓글/반응 접근은404로 새로고침을 안내한다. 좋아요/댓글 권한과 응답 형식은 유지한다. 이전30일 원자료 보관 설명은 아래 최신 수명 정책으로 대체한다. [구현·검증](../사용성_개선_체크리스트.md).
