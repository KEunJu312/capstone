# PortOne 임시 필드 진단 — 2026-11-02

## 목적과 범위

사용자가 카카오 인증서로 인증한 뒤 실제 PortOne 서버 응답에 본인인증 처리에 필요한 정보가 존재하는지 확인하기 위한 임시 진단이다. `backend/app/identity.py`에 만료 시각으로 제어하는 로그만 추가했다. DB 스키마·인증 상태·권한·화면은 변경하지 않는다.

기존 서버 조회에서 요청 ID, VERIFIED 상태, 채널 키/종류/제공자, 인증 시각을 확인한 후 `identity_field_diagnostic` 이벤트를 출력한다. 기록은 상태/TEST 또는 LIVE/설정 모드와 이름·생년월일·전화번호·CI·DI 존재 여부, 기존 전화번호/CI 형식 조건 및 LIVE 채널 조건 충족 여부로 한정한다. 값·해시·인증 요청 ID·계정 ID·API Secret·원본 응답은 출력하지 않는다. 형식 조건 충족은 인증업체 계약상 보증이나 DB 저장 완료를 의미하지 않는다.

`IDENTITY_DIAGNOSTICS_UNTIL`이 없거나 잘못된 값/시간대 없는 값/만료된 값이면 로그를 기록하지 않는다. 운영 활성 기한은 **2026-11-03 10:56 KST**이며 이후 자동으로 기록을 멈춘다. 기존 컨테이너 로그 보존 정책은 유지되므로 자동 종료가 이전 로그 삭제를 의미하지는 않는다.

## 검증·리뷰

- git fetch는 최초 sandbox 권한 오류 후 승인된 재시도로 성공. HEAD `315db7da3c71967c084ad25134e1ab9a74ba7727`, upstream 차이0/0. 기존 사용자 변경 보존, 새 커밋/push 없음.
- `backend/tests/test_identity_diagnostics.py` 신규7건 통과: 값 비노출, 테스트 반환 불변, 누락/잘못된 형식, 만료·잘못된 설정, 잘못된 채널의 성공 로그 차단. 합성 응답이며 DB/외부 인증기관을 호출하지 않았다.
- 첫 실행은 .test-venv의 FastAPI 미설치로 수집 실패. 기존 backend/venv에서 재실행해7건 통과. Python 컴파일과 Linux 이미지 컴파일 통과. 전체 백엔드/프론트 회귀는 이번에 재실행하지 않았다.
- 구현 후 [공식 Ponytail 리뷰 지침](https://github.com/dietrichgebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)을 읽고 위 HEAD 대비 변경, account/signup_identity/recovery 호출부 및 테스트를 검토했다. 반환 계약과 기존 테스트/실서비스 정책 유지, 개인정보 원문 비노출, 기한 만료를 확인했다. 추가 필수 결함 미발견. 별도 외부 분석기 실행 아님.
- 기존 exporter로 Excel350건=7통과/343미실행, 별도 계획7건 갱신. 과거 실행 근거는 `docs/testing/catalog/2026-11-02-before-diagnostics.json`에 보존했다. 신규 테스트는 모의 단위 검사로 명시했다.

## 운영 배포와 복구

- 릴리스 `/home/ubuntu/capstone-diagnostic-20261102`; 기존 백엔드 이미지 위에 identity.py 한 파일만 추가한 이미지로 백엔드만 교체했다. API `/health/ready`200 확인. frontend/DB/proxy 컨테이너 동일, 기존 마운트/포트/로그/재시작 정책 유지.
- 이미지 `sha256:d498a818d77f9835bc841adbb4494e3a4e78c64b5446b5348a75b66f6262b7e3`.
- 파일 SHA256 `71e3bfce432bb0882e2bf4468b7bf84f1229d4c6b0f35c6d7b57d8c7212452bc` 운영 일치 확인. 이미지의 원본 revision은 기반 이미지의 것일 수 있으므로 실제 진단 패치는 이 파일 지문과 patch 라벨/배포 manifest로 식별한다.
- 기존 백엔드는 `backend-rollback-diagnostic-20261102`로 보존. 롤백은 새 backend 중지·이름 변경 후 보존 컨테이너를 backend로 복원·시작한다. 실제 장애 주입/복구 훈련은 하지 않았다.
- 임시 백엔드 배포는 독립 Compose 프로젝트다. `capstone-current`는 이전 프론트 릴리스 포인터를 유지한다. 추후 백엔드 재배포 시 이번 환경변수/패치 유지 여부를 명시적으로 결정해야 한다. 전체 compose up을 실행하지 않는다.

## 사용자 확인 대기

계정 관리에서 새 본인인증을 진행하고 완료 시각을 알려주면 해당 시간대의 정제 이벤트만 확인한다. 아직 실제 사용자의 인증 결과를 관측하지 않았으며 CI 제공 여부/실제 동일인 식별 가능 여부는 미확정이다. 여러 사용자가 같은 시간에 인증하면 로그에 계정 식별자가 없으므로 특정 사용자 결과로 단정하지 않는다. 필요 시 다른 인증이 없는 시간에 재현한다. 진단 완료 후 임시 설정/코드를 제거할 수 있다.
