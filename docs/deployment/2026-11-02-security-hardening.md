# 2026-11-02 웹 보안 강화 적용 절차

대상: main ac0f76a 이후 보안 변경. 운영 적용 전 팀원 CI/CD 담당자와 함께 수행한다.
이 문서는 운영 적용 완료 기록이 아니다. 다른 구 게시글 열람과 기존 참여 권한을 변경하지 않는다.

## 배포 전 필수 조건

- 최근 S3 백업 성공 및 복원 가능 여부, 기존 이미지·환경 파일 롤백 사본 확보.
- 변경에는 p116_security_windows 마이그레이션이 있다. 이전 앱도 이 추가 테이블과 공존한다.
- 백엔드 UID/GID는 10001:10001이다. 실제 /app/uploads와 /app/private에 연결되는 경로의 소유권·모드를 먼저 기록하고 해당 디렉터리만 쓰기 권한을 부여한다. DB 데이터 디렉터리에는 적용하지 않는다. chmod 777 금지. root 백업 서비스는 계속 읽을 수 있다.
- PostgreSQL 앱 계정이 슈퍼유저/DB 생성/역할 생성/복제/RLS 우회/DB 또는 public 스키마 생성 권한을 갖고 있으면 production 앱 시작을 거부한다. **계정 분리 전에 새 백엔드로 교체하지 않는다.**
- 운영 Compose/CI 설정은 저장소 개발용 Compose와 다를 수 있다. 기존 네트워크 capstone_default 및 기존 마운트를 유지한다. 전체 compose up/down 대신 앱 서비스만 대상으로 한다.
- Dockerfile만 바꾸어도 기존 호스트 바인드 마운트 소유권은 변경되지 않는다.

## DB 계정 분리

1. 기존 관리자/마이그레이션 계정으로 `alembic upgrade head` 실행. 앱 실행용 DATABASE_URL과 마이그레이션 작업의 DATABASE_URL은 별도 보안 설정으로 관리한다. 관리자 URL을 앱 컨테이너에 전달하지 않는다.
2. public 테이블 소유자와 마이그레이션 실행 계정을 확인한다. 이 계정이 `scripts/provision_app_role.sql`을 실행해야 향후 생성될 테이블의 기본 권한도 적용된다. 다른 소유자가 있으면 그 소유자의 DEFAULT PRIVILEGES도 별도로 맞춘다.
3. SQL은 `ourtown_app`을 새로 생성한다. 이미 존재하면 오류로 중단한다. 기존 역할을 덮어쓰거나 비밀번호를 자동 변경하지 않는다.
4. 암호는 서버에서 암호학적으로 안전하게 생성해 관리자만 읽는 파일에 보관한다. SQL의 psql 변수 `app_password`는 그 파일을 읽어 stdin으로 전달한다. 암호를 명령 인자/셸 기록/공유 로그에 넣지 않는다.
5. SQL은 기존 postgres 역할과 DB 소유권을 유지한다. public 스키마의 PUBLIC CREATE를 회수하고 앱에는 연결, 스키마 사용, 테이블 SELECT/INSERT/UPDATE/DELETE, 시퀀스 USAGE/SELECT만 부여한다. alembic_version 접근은 제외한다. 다른 앱이 PUBLIC CREATE에 의존하는 공유 DB인지 사전 확인한다.
6. 앱 계정으로 준비된 점검용 트랜잭션에서 조회·입력·수정·삭제·시퀀스 사용을 확인한 후 롤백한다. CREATE TABLE, TRUNCATE, alembic_version 변경이 거부되는지 확인한다.
7. 보호된 앱 환경 파일의 DATABASE_URL만 새 계정으로 교체한다. 백업·마이그레이션 자격증명은 유지한다. 앱 시작 권한 검사가 추가 확인한다.

## 컨테이너

- backend: USER 10001:10001, cap_drop ALL, security_opt no-new-privileges:true, Uvicorn 동시 처리 한도 100.
- frontend production target: 기존 USER node 유지, cap_drop ALL, no-new-privileges:true.
- 서버 바인드 포트: frontend 127.0.0.1:3000, backend 127.0.0.1:8000, db 127.0.0.1:5432 유지. 프록시만 80/443 공개.
- 읽기 전용 루트 파일시스템은 이번에 활성화하지 않는다. 업로드·보고서·Next 캐시 경로를 확인하지 않고 활성화하면 기능을 중단시킬 수 있다.
- 저장소 Compose의 개발용 DB 암호 기본값은 제거했다. 최초 구성에는 POSTGRES_PASSWORD를 보호된 배포 환경으로 전달한다. 이 값을 바꾸어도 기존 PostgreSQL 볼륨 안 계정의 암호가 바뀌지는 않는다.
- 프록시가 전달하는 실제 클라이언트 IP를 Uvicorn이 신뢰할 수 있도록 실제 프록시 주소만 허용한다. `FORWARDED_ALLOW_IPS=*`를 사용하지 않는다. 미설정이면 여러 사용자가 같은 IP 예산을 공유할 수 있다.

## 브라우저 세션 전환

- 프런트엔드/백엔드를 함께 배포한다. 새 프런트는 모든 API fetch/axios 요청에 credentials include 및 X-Browser-Session:1을 붙이고 Authorization을 제거한다.
- 브라우저 로그인 응답의 access_token은 인증 능력이 없는 무작위 세션 표시값이다. localStorage에는 표시값만 저장된다. 실제 JWT는 API 호스트 전용 __Host-moyeoyong-session 쿠키(HttpOnly, Secure, SameSite=Lax, Path=/, 1일)에 보관한다. Domain은 설정하지 않는다.
- 쿠키 요청 또는 브라우저 세션 요청의 변경 메서드는 정확한 FRONTEND_URL Origin이 필수다. Origin 누락/null/다른 사이트는 거부한다. 인증 값은 서버가 검증하며 localStorage 표시값으로 권한을 판단하지 않는다.
- 브라우저 쿠키가 있으면 X-Browser-Session을 생략해도 토큰 발급 응답을 쿠키로 변환한다. 네이티브 Bearer API 호환은 유지한다. Capacitor 등 다른 사이트 문맥의 쿠키 동작은 별도 검증 대상이다.
- 기존 localStorage JWT 세션은 새 프런트에서 사용하지 않는다. 배포 후 다시 로그인해야 한다. 전환 시 모든 기존 토큰도 폐기하려면 전체 사용자의 session_version 증가를 별도 운영 작업으로 계획한다(이 변경은 자동 수행하지 않는다).
- 운영의 웹/API는 https://moyeoyong.me 와 https://api.moyeoyong.me 처럼 같은 사이트여야 한다. 임의의 다른 사이트 API에서는 SameSite=Lax 쿠키가 전송되지 않는다.
- 계정 삭제/비밀번호 변경 시 DB session_version으로 쿠키 속 토큰도 무효화된다. 로그아웃은 서버 무효화 성공 후 쿠키와 화면 표시값을 삭제한다.

## 로그인·거주 지역

- 기존 IP 메모리 제한에 더해 DB 공유 예산: 로그인 IP당 15분 100회, 계정당 15분 20회(성공/실패 모두 포함). 모든 워커에서 공유하며 원문 이메일/IP는 저장하지 않는다. 제한 중 Retry-After 제공.
- 거주 인증은 계정당 10분 5회, 같은 계정·채집시각 요청 재사용 180초 차단. 실패한 외부 조회도 예산에 포함하고 재시도 시 새 위치를 채집한다. 원문 좌표는 이 제한 테이블에 저장하지 않는다.
- 기존 정확도·좌표 범위·시간·동의·지역 조회 검증 유지. 브라우저의 임의 좌표 조작을 완전히 차단하거나 실제 주민임을 증명하지는 않는다. 지역별 글 읽기/쓰기 권한을 변경하지 않는다.

## CSP 단계적 적용

기존 nonce 스크립트 방어는 계속 강제한다. 연결/프레임/폼의 좁은 도메인 정책을 Content-Security-Policy-Report-Only로 추가한다. 이 단계는 위반을 차단하지 않고 브라우저 콘솔에서 확인한다(서버 수집 엔드포인트 없음).
실제 지도·본인인증·소셜 로그인에서 필요한 호스트를 확인해 CSP_CONNECT_ORIGINS/CSP_FRAME_ORIGINS(공백 구분 HTTPS origin)에 반영한다. 확인 후 CSP_ENFORCE_PROVIDER_POLICY=1로 좁은 정책을 강제할 수 있다. 넓은 https: 허용을 이번에 모두 제거했다고 보고하지 않는다.

## 확인·롤백

앱 readiness 200, 로그인/로그아웃/소셜 로그인/본인인증, 프로필·게시글·활동 업로드, 비공개 사진, 포인트 및 쿠폰, 다른 구 게시글 열람, 지역 인증 재시도를 확인한다. 실제 제공자 호출/운영 계정 검증은 로컬 자동 테스트로 대체하지 않는다.
문제 발생 시 이전 이미지·환경 파일로 돌아간다. 앱 계정/추가 보안 테이블을 삭제하거나 운영 migration downgrade를 자동 실행하지 않는다. 마운트 소유권은 기록을 기준으로 복구한다.

## 로컬 검증과 리뷰

- PostgreSQL 임시 스키마에서 앱 역할 SQL의 DML 성공과 DDL/TRUNCATE/alembic_version 변경 거부 확인. 역할과 권한은 테스트 트랜잭션으로 롤백한다. 별도 두 DB 세션의 동시 요청에서 예산 1회가 200/429로 직렬화되는지 확인한다.
- 쿠키 API 테스트: Origin 누락/다른 Origin 거부, Secure/HttpOnly/host-only 설정, 토큰 본문 미노출, 브라우저 헤더 생략 시에도 쿠키 토큰 응답 보호, 로그아웃 후 복사 토큰 거부.
- 실제 Chromium에서 nonce 변경·인라인 XSS 차단·로그인 화면 동작 확인. 쿠키 전환 테스트의 API 응답은 합성 fixture이며 실제 브라우저 쿠키 저장과 document.cookie/localStorage 미노출을 확인한다. 실제 본인인증/지도 제공자 검증은 포함하지 않는다.
- 일반 Docker 빌드는 빌드 내부 DNS/프록시 오류로 실패했다. 동일 requirements를 호스트에서 wheel로 내려받고, 임시 Dockerfile의 pip 설치 단계만 오프라인 wheel 입력으로 교체해 빌드 성공. 최종 앱 파일·USER/CMD는 저장소와 같다. 해당 이미지에서 UID 10001, 소스 파일 쓰기 불가, uploads/private 쓰기 가능, cap_drop ALL/no-new-privileges 실행을 확인했다. 운영 CI에서는 원본 Dockerfile 빌드가 필요하다.
- 공식 Ponytail review 지침(09c434ab73ca43761c5d8b0c5d341926c2fba710)으로 ac0f76a 대비 변경과 호출부를 검토했다. 별도 분석기가 실행된 것은 아니다. 검토 중 쿠키 클라이언트가 브라우저 헤더를 생략해 토큰을 받을 수 있는 경로, 화면의 JWT 직접 해석, 세션 표시값 재사용에 따른 동시 조회 혼동을 수정했다. Axios 오류 판별 호환과 재시도 위치 샘플 테스트도 보완했다.
- 검토 결론: 코드 통합 가능. 운영 배포는 마이그레이션·앱 DB 계정 분리·마운트 소유권·프록시 실제 IP 전달·웹/API 동시 전환을 선행해야 한다. 공급자 CSP 강제는 실서비스 도메인 검증 후 별도 활성화한다.
