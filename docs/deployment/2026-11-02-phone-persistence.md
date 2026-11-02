# 2026-11-02 — 전화번호 하나당 계정 하나, 인증 완료 저장

## 확정한 범위

사용자는 졸업작품의 한계를 받아들이고 TEST 채널의 서버 검증된 전화번호 하나당 계정 하나를 허용하기로 했다. 일반·소셜 신규 가입과 기존 계정 연결에 동일하게 적용한다. 인증 성공은 DB에 저장하고 계정 관리/복귀 화면에 본인인증 완료로 표시한다. 여러 번호 사용자를 동일인으로 판별하지 않으며 CI 제공이나 CI/CD 구축을 완료한 것으로 표현하지 않는다. 서비스는 EC2 수동 배포 상태다.

## 구현

- `backend/app/identity.py`: 기존 요청 ID/VERIFIED/채널/시각 검증 후 TEST에서도 유효한 010 전화번호를 요구한다. `portone:test-phone:` 영역의 HMAC을 반환하며 실제 CI 해시와 구분한다. LIVE는 기존 CI 검증을 유지한다.
- `backend/app/routers/account.py`: TEST 성공도 번호·인증 시각·식별 해시를 저장한다. 기존 다른 신원 연결 금지, 다른 계정의 인증 번호 중복409, 탈퇴30일 검사, 재사용 차단을 유지한다.
- `backend/app/routers/signup_identity.py`: TEST 채널의 가입 요청과 완료를 허용한다. 일반·소셜 가입은 기존 일회용/10분/가입 증명 바인딩/최종 중복 검사/DB 고유 인덱스를 공유한다. TEST_PHONE 또는 LIVE_CI 방식도 최종 User에 저장한다.
- `backend/app/models.py`, `backend/alembic/versions/m013_identity_method.py`: nullable `users.identity_verification_method VARCHAR(20)` 추가. 기존 NULL을 임의 추정/갱신하지 않는다. 실제 CI가 없는 TEST 기록을 LIVE로 자동 승격하지 않는다.
- frontend의 `account/identity/callback/page.tsx`, `components/AccountSettings.tsx`, `signup/page.tsx`: 완료 표시와 가입 준비 문구 변경. 직전 반응형 카드/기존 디자인 유지. 사용자 요청과 백엔드 연동에 필요한 범위만 변경했다.
- 이름·생년월일·CI 원문은 새로 저장하지 않는다. TEST 인증으로 계정 찾기/비밀번호 재설정은 여전히 차단한다. 이메일/거주 지역·소유권 등 다른 권한 요건은 그대로다. 관리자 기존 인증 면제도 유지한다.

## 검증과 사후 리뷰

- 시작 git fetch 성공, 기준 HEAD315db7da3c71967c084ad25134e1ab9a74ba7727/upstream0/0. 기존 ERD/PDF/문서/직전 인증·HTTPS 변경 보존. 이번 변경은 미커밋 패치이며 새 commit/push 없음.
- 일회용 PostgreSQL·별도 Docker 네트워크에서 백엔드231건 통과. 운영 DB를 테스트에 사용하지 않았다. 인증 제공자/메일 응답은 모의 데이터다. 계정 연결 저장·재사용·다른 계정 중복·TEST 가입·탈퇴30일 제한과 기존 일반/소셜/동시가입 회귀를 포함한다.
- 프론트17 suites/93건 및 TypeScript 통과. Linux Next Webpack·TypeScript·26페이지 생성 통과.
- migration은 새 모델의 일회용 DB에서 신규 컬럼을 제거하고 l912로 stamp한 뒤 m013 upgrade 및 반복 upgrade로 검증했다. 전체 과거 migration 체인을 빈 DB부터 재검증한 것은 아니다.
- 초기 Windows backend/venv의 모의 단위7건 이후 계정 테스트가 진행되지 않아 중단했다. 이 부분 결과는 통과로 기록하지 않고 Linux 전체 결과로 대체했다. 프론트 이미지 빌드 완료 전에 실행한 첫 배포 명령은 manifest 부재로 서버 변경 전에 종료됐으며 완료 후 재실행했다.
- 구현 후 [공식 Ponytail 리뷰 지침](https://github.com/dietrichgebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)을 읽고 기준 커밋 대비 코드·account/signup/auth/recovery/security/withdrawals 호출·테스트를 직접 검토했다. 내부 인증 출처 분리, LIVE 정책 유지, TEST 복구 차단, API/DB 중복 차단 및 탈퇴 제한을 확인했다. 추가 필수 결함 미발견. 외부 분석기를 실행했다는 의미는 아니다.
- 테스트 목록은 기존 exporter와 실행 전 지문/정제된 pytest·Jest 결과로 갱신했다.350건 중324통과/26미실행, 별도 계획7건. 과거 결과는 catalog/2026-11-02-before-phone-persistence.json으로 보존했다.

## 실제 배포

- 릴리스 `/home/ubuntu/capstone-identity-save-20261102`; current 포인터 갱신.
- backend `sha256:046b33381b904156103513c400a0a933701869f57639addff41dcaa2eecd7a1f`.
- frontend `sha256:9855bb1ded6687f49b5d94e9cfa0b0763a551b13c6c8c0415320306e386a98b8`.
- 기반 이미지 위에 변경 파일/새 .next를 조립했다. 기존 revision 라벨만으로 이번 미커밋 패치를 판정하면 안 되며 patch 라벨과 release hashes.json/manifest를 함께 확인한다. 백엔드 변경5개 파일의 운영 해시를 대조했다. npm 의존성 변경 없음.
- 백엔드 중지 후 DB custom dump 생성·pg_restore 목록 검사. SHA256 `6b96a96597559d4af7d0a67d0cbebeaea1be1d99e59cc934deaf23435db4d8cf`. 실제 dump 복원훈련과 서버 외부 사본은 이번에 수행하지 않았다.
- m013_identity_method 적용 후 실제 DB version 확인. DB/프록시 컨테이너 동일, 포트/마운트/로그/재시작 설정 유지. 이전 앱은 backend/frontend-rollback-identity-save-20261102로 보존했다. 실패 복구는 새 앱 중지/이름 변경 후 이전 앱 이름 복원·시작이며 nullable 컬럼은 구버전과 호환되므로 자동 삭제하지 않는다. 실제 장애 주입 훈련은 미실행.
- 운영 readiness/가입 페이지200, 공개 verification-options의 signup_enabled=true/phone_enabled=true 확인. 임시 진단 환경변수는 새 배포에서 제거했다. 기존 로그를 삭제하지는 않았다.
- 이번 빌드의 node_modules/.next/이미지 조립 폴더만 경로 검증 후 정리. 최종 여유2,466,234,368바이트(약2.30GiB). 기존 실행 이미지·DB·사진·백업은 보존했다.

## 남은 확인

- 사용자가 새 인증을 완료해 DB 저장과 계정 화면을 확인해야 한다. 과거 소비된 진단 요청을 재사용하거나 기존 미인증 계정을 강제로 완료 처리하지 않았다.
- TEST 번호의 변경·재할당/여러 번호 보유자를 같은 사람으로 묶지 않는다. TEST/LIVE 정책 전환 시 식별 해시 전환은 별도 작업이다.
- CI/CD 자동화는 이번 범위에 포함하지 않는다. CI(동일인 식별 정보)는 인증업체 계약/제공 조건의 문제이며 CI/CD로 생성할 수 없다.
