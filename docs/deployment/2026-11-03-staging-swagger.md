# 테스트 서버 Swagger 실행

운영 모드의 HTTPS 쿠키·보안 헤더·DB 권한 검사를 유지하며 테스트 서버에서만 관리자 Swagger 실행을 허용한다. 별도 DB·저장소·JWT 키를 사용하는 테스트 서버가 전제다. 운영 데이터의 복사나 운영 배포는 이 변경에 포함하지 않는다.

## 테스트 backend 컨테이너 설정

테스트 서버에서 사용하는 Compose의 backend.environment에 다음 값을 설정한다. env_file만 수정하면 Compose environment의 기존 값이 우선할 수 있으므로 실제 컨테이너 설정을 확인한다.

```yaml
services:
  backend:
    environment:
      APP_ENV: production
      DEPLOYMENT_ENV: staging
      SWAGGER_TRY_IT_OUT: "1"
      FRONTEND_URL: https://moyeoyong-test.me
      BACKEND_PUBLIC_URL: https://api.moyeoyong-test.me
```

현재 배포에 사용하는 Compose 파일 조합·프로젝트 이름을 그대로 유지하여 backend 이미지를 새 코드로 빌드하고 컨테이너를 재생성한다. 서버마다 파일 조합이 달라 이 문서에서는 임의의 배포 명령으로 덮어쓰지 않는다. 재시작만으로는 이미지/환경변수 변경이 반영되지 않는다.

운영은 SWAGGER_TRY_IT_OUT을 설정하지 않거나 0, DEPLOYMENT_ENV는 production으로 둔다. 두 URL을 포함한 다섯 조건이 모두 맞아야 실행 가능하며, /docs 요청 호스트도 테스트 API여야 한다. Host나 X-Forwarded-Host 헤더만으로 활성화할 수 없다. APP_ENV를 staging/development로 변경하지 않는다.

## 사용

1. 테스트 웹 https://moyeoyong-test.me 에서 테스트 관리자 계정으로 로그인한다.
2. 같은 브라우저에서 https://api.moyeoyong-test.me/docs 를 연다.
3. 제목 '테스트 실행 가능'을 확인한다. 먼저 GET API에서 Try it out → Execute로 확인한다.
4. 등록·수정·삭제는 테스트 데이터로 수행한다. 호출은 실제 테스트 DB에 반영된다. 파일 업로드·외부 발송도 연결된 테스트 자원에 영향을 준다.
5. 로그아웃/세션 만료 시 다시 로그인한다. 쿠키 인증을 사용하므로 Swagger Authorize에 토큰을 붙여 넣을 필요가 없다.

프론트와 백엔드 모두 기존 HttpOnly 쿠키 로그인 구현이 배포돼 있어야 한다. API의 개별 인증·권한·요청 제한은 유지된다. 일반 회원 계정으로서의 동작 검사는 테스트 웹에서 수행한다.

## 보안 경계

- docs/schema는 계속 관리자만 접근 가능(비로그인 401, 일반 회원 403).
- 실행용 OpenAPI 서버 주소는 테스트 API로 고정한다. 공용 캐시된 스키마를 직접 변경하지 않는다.
- 테스트 활성화 조건일 때만 기존 두 CSRF 검사에서 테스트 API Origin을 추가 허용한다. Origin 생략/다른 사이트는 쿠키 쓰기 요청에서 계속 거부한다.
- CSP connect-src self, CDN 버전/SRI, no-store, 외부 스키마 검증기 비활성화는 유지한다.
- 실행 기능은 UI 제어이며 API 자체의 인가를 대체하지 않는다.
- 배포 설정은 신뢰 경계다. 운영 서버에 테스트 서버 설정 전체를 복사해서는 안 된다.

## 검증 범위

자동 테스트는 로컬 격리 DB에서 수행한다. 실제 테스트 서버의 로그인·프록시·CDN·쓰기 동작과 운영 환경은 별도로 배포 후 확인해야 한다. 이 작업은 운영/테스트 EC2에 직접 배포하지 않는다.
