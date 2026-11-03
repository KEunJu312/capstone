# 운영 관리자 전용 Swagger

## 사용 방법

`APP_ENV=production`을 유지한다. 새 백엔드 배포 후 https://moyeoyong.me 에서 **관리자 계정으로 로그인**하고 같은 브라우저에서 https://api.moyeoyong.me/docs 를 연다.

- `/docs`와 `/openapi.json` 모두 기존 `get_current_admin`으로 DB의 최신 관리자 권한을 검사한다.
- 비로그인/만료/무효화 토큰은 401, 일반 회원/관리자 권한 회수는 403이다. 인증 실패 시 JSON 오류가 보이는 것은 의도된 동작이며 Swagger가 공개되는 것이 아니다.
- `/redoc`과 Swagger OAuth redirect 페이지는 계속 비공개(404)다.
- 문서 조회용이다. `Try it out`은 비활성화했으며 운영 데이터 변경 요청을 Swagger에서 실행하지 않는다. 기존 웹/API 권한과 CSRF Origin 정책은 변경하지 않는다.
- 문서와 명세는 no-store 및 noindex 응답이다. 로그아웃한 뒤 페이지를 새로고침하면 다시 인증이 필요하다. 이미 브라우저에 표시된 문서를 소급해서 지우는 기능은 아니다.

## 로그인 전제

앞선 HttpOnly 쿠키 전환이 웹/API에 함께 반영돼 있어야 한다. 관리자 로그인 응답에 API 호스트 전용 세션 쿠키가 설정되면 브라우저가 문서와 같은 호스트의 명세 요청에 쿠키를 자동 전송한다. localStorage JWT만 쓰는 이전 프런트에서는 일반 주소창 이동에 Bearer 헤더가 붙지 않으므로 먼저 웹/API 버전을 맞춘다. 토큰을 URL에 넣거나 Swagger 공용 비밀번호를 하드코딩하지 않는다. 별도 공유 자격증명이나 새 DB migration은 필요하지 않다.

현재 운영 이미지가 이전 버전이면 이번 코드의 배포만으로 이전 보안 배포 준비를 생략할 수 없다. [보안 전환 절차](2026-11-02-security-hardening.md)의 앱 DB 최소 권한·p116 migration·마운트 권한 조건을 따른다. 서버에 APP_ENV를 development로 설정하지 않는다.

## 문서 화면의 보안 정책

- API 응답의 `default-src 'none'` 정책은 유지한다. 인증된 `/docs` HTML에만 서버가 생성한 응답별 nonce와 고정 Swagger JS/CSS 파일 URL을 허용한다. 클라이언트의 x-nonce/CSP 헤더는 정책을 바꾸지 못한다.
- Swagger UI 5.34.1(JS/CSS)은 cdn.jsdelivr.net에서 로드하며 npm 배포 파일로 계산한 SHA-384 SRI를 검증한다. 버전 변경 시 파일 해시도 함께 갱신해야 한다. CDN의 런타임 가용성과 브라우저 네트워크 정책은 별도 확인 대상이다.
- 외부 validator는 비활성화해 명세를 외부 검증 서비스로 보내지 않는다. 문서 연결은 CSP connect-src self로 제한하고 토큰 저장(persistAuthorization)은 끈다.
- `/openapi.json`은 X-API-Envelope 요청에도 표준 OpenAPI 문서 그대로 응답한다. 다른 API의 envelope 계약은 유지한다.

## 검증

관리자/일반 회원/비로그인, 권한 회수, 세션 무효화, 위조·만료 토큰, nonce 신선도, 일반 API CSP 유지, 원본 OpenAPI 응답을 자동 검사한다.
Chromium에서 실제 고정 버전 Swagger 파일과 production CSP를 사용해 화면/명세 렌더링 및 Try it out 비활성화를 확인했다. 이 브라우저 검사는 로컬 합성 인증 fixture와 로컬에서 공급한 CDN 파일을 사용했으며 운영 계정·실제 CDN 연결 검증은 아니다. 실제 인증 권한은 PostgreSQL 통합 테스트로 별도 검증했다.
운영 서버 설정 변경·배포·실제 계정 로그인은 이 작업에서 수행하지 않는다.
