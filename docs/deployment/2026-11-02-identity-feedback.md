# 2026-11-02 본인인증 안내·위치 재시도 운영 반영

## 원인과 변경 범위

- 사용자는 PortOne 테스트 채널만 보유하고 있으며 비용 때문에 테스트를 유지한다. 운영 설정도 test이다. 기존 백엔드는 테스트 결과에 `verified:false`를 반환하고 실제 `phone_verified_at`을 저장하지 않는다. 미인증 표시는 이 정책의 결과이며 저장 장애로 확인된 것이 아니다. 실제 인증·가입 제한을 우회하지 않았다.
- `frontend/app/account/identity/callback/page.tsx`: 테스트 완료 제목과 계정이 미인증으로 유지되는 이유를 표시한다. 테스트 완료 상태를 별도로 DB에 저장하지 않는다. 중첩 main을 제거했다.
- `frontend/app/globals.css`: 결과 카드 최대 폭640px, 작은 화면에서는 좌우 여백을 두고 축소한다. 한글 단어 줄바꿈과 버튼 줄바꿈을 개선했다. 사용자 요청 범위의 UI 변경이며 기존 디자인을 보존했다.
- `frontend/app/lib/location.ts`: 고정밀 위치 요청이 위치 수신 불가/시간 초과일 때 저정밀 요청으로 한 번 재시도한다. 권한 거부는 재시도하지 않는다. 새 좌표·정확도500m 이내 조건은 유지하며 IP 기반 인증이나 임의 지역 통과는 추가하지 않았다.
- `frontend/app/components/ResidenceVerification.tsx`: PC 위치 서비스·브라우저 권한 확인과 같은 장소의 휴대폰 이용 안내를 추가했다.
- `frontend/app/__tests__/login-location.test.tsx`, `signup-identity.test.tsx`: 재시도/실패 안내와 테스트 인증 결과 표시 회귀를 추가했다.

## 검증과 한계

- Jest17개 suite/92건 통과, TypeScript 검사 통과. Linux Next Webpack 빌드·TypeScript·26페이지 생성 통과.
- 배포된 콜백 화면을 Chromium320/390/1280px에서 확인했다. 카드 폭288/358/640px, 문서 가로 넘침 없음. 인증 응답·로그인 상태는 브라우저 모의 데이터이며 실제 계정 인증 검증이 아니다.
- 실제 공개 위치 API를 용인시청 공개 좌표로 호출해200/처인구 응답 확인. 운영 API readiness200. 사용자의 PC 위치 수신 문제 자체는 사용자 기기에서 재확인이 필요하다.
- 소셜 로그인 성공은 사용자 확인 사항이다. 이번 작업에서 제공자 로그인이나 실제 휴대폰 인증을 새로 수행하지 않았다. 백엔드 전체 회귀는 재실행하지 않았다.
- 실행 전 소스 지문과 Jest 결과를 `scripts/export_test_catalog.py`에 반영했다. Excel343건 중92통과/251미실행, 별도 계획7건. 과거 실행은 `docs/testing/catalog/2026-10-30-before-identity-fix.json`으로 보존하고 이번 버전의 통과로 이월하지 않았다.

## 사후 리뷰·배포·복구

- 시작 git fetch 성공, HEAD315db7da3c71967c084ad25134e1ab9a74ba7727, upstream 차이0/0. 기존 사용자 변경 보존. 새 커밋/push 없음.
- 구현 후 [공식 Ponytail 리뷰 지침](https://github.com/dietrichgebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)을 읽고 위 커밋 대비 작업 변경·인증 백엔드 호출부·위치 처리·테스트를 직접 검토했다. 실제 인증과 테스트 구분, 권한 거부, 정확도 조건, 최대2회 시도, 기존 디자인 보존을 확인했고 추가 필수 결함은 발견하지 못했다. 외부 분석기 실행을 뜻하지 않는다.
- 실제 릴리스 `/home/ubuntu/capstone-identity-20261102`, current 포인터 갱신. 프론트만 교체했고 백엔드·DB·프록시 컨테이너는 동일하다. DB 마이그레이션/계정 데이터 변경 없음.
- 프론트 이미지 `sha256:b843052b36e30b0a51ecffa9a4a5d8fdd43fc13be3aaca9e0236a106da224ae6`. revision은 `315db7da3c71967c084ad25134e1ab9a74ba7727+identity-20261102`; 미커밋 변경을 포함한다. 패치 SHA256 `4a42dfedb73285dc13158c4cb37519b5aef69f2a46bc05a36cc10867a1f7a553`.
- 기존 HTTPS 이미지의 의존성은 유지하고 Linux에서 새로 빌드한 .next로 교체했다. package/lock 변경 없음. 이전 프론트는 `frontend-rollback-identity-20261102`로 보존했다. 복구 시 새 frontend를 중지·이름 변경 후 보존 컨테이너를 frontend로 복원·시작한다. 장애 주입 복구 훈련은 하지 않았다.
- 새 Compose 프로젝트에서는 프론트만 `--no-deps frontend`로 배포했다. 백엔드/프록시는 이전 프로젝트 소속이므로 전체 서비스를 무심코 up하지 않는다. 이번 프론트 배포에서 새 DB 백업을 생성한 것으로 주장하지 않는다.
- 이번 빌드 임시 디렉터리만 경로 검증 후 정리했다. 최종 디스크 여유 약2.50GiB. 기존 이미지·백업·DB·사진은 보존했다.

## 남은 작업과 비용

- PC에서 Windows 위치 서비스와 브라우저 위치 권한을 켜고 재시도한다. 수신이 계속 안 되면 같은 장소의 휴대폰에서 확인한다. 실제 기기 위치 인증 성공은 아직 확인하지 않았다.
- 테스트 채널 유지가 사용자 의도다. 실서비스 전환을 진행하지 않았다. 현행 실제 본인인증/신규가입 제한은 유지된다. 졸업작품 시연용 별도 계정·정책이 필요하면 실제 인증과 분리하여 요구사항을 정해야 한다.
- [PortOne 공식 통합 본인인증 안내](https://faq.portone.io/6a1cba84-a99b-4ee1-a5a8-fffea0092399)는 KG이니시스 성공 건당40원(VAT 별도)과 계약 전 테스트 개발을 안내한다. 이는 해당 상품의 안내이며 모든 제공자의 공통 가격이 아니다. 실제 비용은 선택한 인증업체·계약에 따른다.
