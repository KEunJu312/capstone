# 2026-11-03 테스트 Swagger 실제 배포

## 결과

- 문서: https://api.moyeoyong-test.me/docs, 스키마: /openapi.json.
- 테스트 웹에서 관리자 로그인 후 같은 브라우저에서 문서를 연다. 일반 회원은 403, 익명은 401이다.
- TEST 환경에서만 Try it out을 활성화한다. 운영 서버·DB·main 브랜치는 변경하지 않았다.
- 원격 소스는 e149664c13a9c354ade35ad00b005999b02acb8a 기준이며 네 Python 파일만 준비 커밋 383c9415bcd858d7381a6d5cee177b5b18f7a4db 내용으로 적용했다. 최신 main의 무관한 변경은 반영하지 않았다.
- 원격 git status는 적용 전 깨끗했다. git fetch는 해제된 비공개 인증 때문에 실패했다. 최신 동기화 성공으로 기록하지 않는다.

## 보안과 환경

APP_ENV=production을 유지한다. DEPLOYMENT_ENV=test, TEST_SWAGGER_ENABLED=1 및 정확한 테스트 웹/API URL이 모두 일치할 때만 문서 경로를 등록한다. 운영 URL에서는 플래그를 켜도 등록되지 않는다.

기존 JWT 사용자 조회 뒤 is_admin을 검사한다. 각 API 권한 검사는 유지한다. 테스트 쿠키는 __Host-moyeoyong-test-session으로 분리하며 Secure/HttpOnly/host-only 속성을 유지한다. 테스트 API Origin만 추가로 허용한다. Swagger HTML에서만 nonce와 CDN을 허용하는 CSP를 적용하고, 다른 API의 엄격한 CSP는 유지한다. 인증 정보의 Swagger 보존은 끈다.

원격 디렉터리는 /home/ubuntu/capstone-test, Compose는 compose.test.yml, 프로젝트는 capstone-test이다. 테스트 전용 DB, 업로드/private 볼륨 및 키를 사용한다. DB·앱 포트는 공개하지 않는다. 콜백 주소를 backend.test.env에 준비했으며 공급자 비밀키는 복사하지 않았다.

## 계정과 데이터

테스트 관리자와 수지구 일반 회원을 생성했다. 비밀번호는 저장소·문서에 넣지 않고 컨테이너 private 볼륨의 test-accounts.json(0600)에 저장했다. 테스트 전용 환경 가드를 통과한 경우에만 fixture를 생성했다. 일반 회원의 이메일·본인·거주 인증은 TEST fixture이며 실제 공급자의 인증 성공을 의미하지 않는다. 운영 데이터와 사진은 복사하지 않았다.

## 검증

- 격리 30개 assertion과 compileall 통과. 격리 검사는 인증 대체 함수를 사용했다.
- 실제 HTTPS 14개 검사 통과: 익명 docs/schema 401, 관리자/일반 회원 로그인 200, 일반 회원 docs/schema 403, 관리자 docs/schema 200, Swagger Origin 게시글 등록 200·PATCH 200·삭제 204, 일반 회원의 타인 글 수정 403·공지 등록 403, 외부 Origin 쓰기 403.
- 실제 쿠키에 테스트 이름·Secure·HttpOnly·Domain 미지정 및 토큰 본문 마스킹을 확인했다.
- 검증용 게시글은 finally에서 삭제했다. POST/PUT 혼동으로 최초 검사가 405를 받았고 실제 PATCH 경로로 수정해 전체를 다시 실행했다. 최초 실패를 통과로 기록하지 않았다.
- 실제 브라우저 관리자 로그인, Swagger 자산과 스키마 로드, Execute GET /regions의 200 및 용인시 3개 구 응답 확인.
- Docker 백엔드 빌드와 컨테이너 교체 성공. UI 디자인과 DB 스키마 변경 없음.
- 프로젝트 테스트 파일 추가·수정 없음. 테스트 목록 Excel의 기존 결과를 이번 실행 결과로 덮어쓰지 않았다.

## 복구

이전 이미지 태그 capstone-test-backend:before-swagger-20261103과 비공개 backups/swagger-before-20261103 디렉터리에 이전 소스/환경 파일을 보존했다. 문제가 있으면 이전 이미지로 태그를 복구하고 --force-recreate --no-build로 backend만 재생성한다. DB와 볼륨은 삭제하지 않는다. 복구 실패 분기 실습은 하지 않았다.

## Ponytail 사후 리뷰

[공식 지침](https://github.com/dietrichgebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)을 구현 후 읽고 e149664 대비 383c941 변경 및 main/security/세션/CSP 호출부를 검토했다. 단일 테스트 EC2의 소수 관리자 사용을 가정했다. 환경 가드 공유, 문서 응답에만 CSP 완화, 관리자 스키마 보호, 운영 Origin 차단을 확인했다. 추가 필수 결함 미발견. 별도 외부 분석기 실행이 아니다.

## 남은 외부 설정

테스트용 KAKAO_CLIENT_ID/SECRET, 지도 JS 키, NAVER_CLIENT_ID/SECRET, SMTP 및 PortOne 키는 없다. 실제 소셜 로그인·이메일·문자·본인인증을 검증하지 않았다.

| 공급자 | 등록할 값 |
|---|---|
| 네이버 서비스 URL | https://moyeoyong-test.me |
| 네이버 Callback | https://api.moyeoyong-test.me/auth/naver/callback |
| 카카오 Redirect | https://api.moyeoyong-test.me/auth/kakao/callback |
| 카카오 지도 JS 도메인 | https://moyeoyong-test.me |

임시 EC2 Instance Connect SSH 규칙은 배포 검증 후 제거했고 인바운드 규칙 3개(본인 IP SSH, HTTP, HTTPS)로 돌아온 것을 확인했다. 공급자 설정은 사용자의 테스트 앱 등록·키 입력이 필요하다.
