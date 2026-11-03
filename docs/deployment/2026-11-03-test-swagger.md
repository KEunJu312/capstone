# 2026-11-03 테스트 Swagger 설정 — 배포 전

대상은 별도 EC2의 `moyeoyong-test.me` / `api.moyeoyong-test.me`이다.
현재 서버 배포 기준 커밋은 `e149664c13a9c354ade35ad00b005999b02acb8a`이다.
최신 main에서 관련 파일을 읽어 차이를 확인했으며, 무관한 변경을 서버에 함께 반영하지 않는다.
로컬 git fetch 결과는 별도 기록한다. 성공하지 않은 fetch를 최신 동기화 완료로 간주하지 않는다.

## 변경

- `/docs`와 `/openapi.json`은 기존 get_current_user 인증 후 관리자만 접근한다.
- APP_ENV=production, DEPLOYMENT_ENV=test, TEST_SWAGGER_ENABLED=1 및 두 HTTPS 주소가 모두 정확히 일치해야 활성화된다.
- 운영 URL 또는 스위치 누락 시 문서 경로를 등록하지 않는다. 기존 운영 기본 문서 설정을 변경하지 않는다.
- 테스트 전용 `__Host-moyeoyong-test-session` 쿠키를 사용한다. Secure/HttpOnly/host-only 속성은 유지한다.
- 테스트 API 자체 Origin을 CSRF 허용 목록에 추가한다. 운영 환경에는 이 예외를 적용하지 않는다.
- 관리자 Swagger HTML에만 nonce와 Swagger CDN 허용 CSP를 적용한다. 다른 API의 CSP를 유지한다.
- Swagger 인증 보존은 끄고 브라우저 쿠키를 사용한다. API별 기존 권한 검사는 변경하지 않는다.
- 앱 UI 파일, DB 스키마, 운영 서버는 수정하지 않았다.

## 검증

격리 FastAPI 앱에 기존 인증 함수의 대체 함수를 연결한 30개 assertion이 통과했다.
관리자/일반/익명 문서 권한, no-store, nonce CSP, 실제 실행 활성화 파라미터,
테스트/운영 Origin 허용·거부, 운영 URL에서 문서 미등록, 쿠키 이름 분리를 검사했다.
Python compileall 통과. 프로젝트 테스트 파일은 추가·수정하지 않았고 테스트 목록 Excel도 변경하지 않았다.
이는 실제 DB 인증, Docker 빌드, 원격 배포 또는 브라우저 실검증 결과가 아니다.

## Ponytail 사후 리뷰

[공식 지침](https://github.com/dietrichgebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)을 구현 후 읽었다.
단일 테스트 EC2의 소수 관리자 사용을 가정하고 main, security.get_current_user,
BrowserSessionMiddleware, SecurityBoundary, api_docs 호출 관계를 검토했다.
전체 API에 CSP 예외를 적용하면 안 되므로 인증된 `/docs`의 nonce가 있는 응답으로 제한했다.
Origin 예외와 쿠키 이름이 운영에 전파되지 않도록 동일한 환경 가드를 공유했다.
격리 검사 범위에서 추가 필수 결함은 발견하지 못했다. 외부 분석기를 실행한 것은 아니다.
원격 배포와 실제 로그인 검증 전에는 운영 완료로 판정하지 않는다.

## 남은 작업

1. 브라우저 연결 복구 후 테스트 EC2에서 git fetch 및 사용자 변경 확인.
2. 네 파일과 전용 환경 스위치 적용, 백엔드 빌드·재기동, 실패 시 기존 이미지로 복구.
3. 빈 테스트 DB에 테스트 관리자/일반 회원·지역 준비. 운영 회원·사진·비밀번호를 복사하지 않는다.
4. 테스트 웹에서 관리자 로그인 후 `/docs` 및 `/openapi.json` 실제 접근과 등록/수정/삭제 권한 확인.
5. 네이버: 서비스 URL `https://moyeoyong-test.me`, Callback `https://api.moyeoyong-test.me/auth/naver/callback`.
6. 카카오: Redirect `https://api.moyeoyong-test.me/auth/kakao/callback`, 지도 JS 도메인 `https://moyeoyong-test.me`.
7. 소셜 공급자 테스트용 자격증명·등록은 아직 없으며 실제 연동을 검증하지 않았다. SMTP/SMS 실발송은 활성화하지 않는다.
8. 임시 SSH 규칙을 사용했다면 배포 후 제거한다. 현재 턴에서는 새 SSH 허용 규칙을 저장하지 않았다.
