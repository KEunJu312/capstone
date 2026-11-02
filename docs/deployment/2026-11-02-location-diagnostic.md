# 2026-11-02 — 측정 지역·오차 표시와90일 재인증

## 변경 이유와 동작

PC에서500m 초과 오류만 보여 실제 측정 좌표가 기흥구인지, 어느 정도 오차인지 알 수 없었다. 사용자의 요청으로 기존 계정 관리 디자인 안에 위치 측정 결과를 추가했다. 정밀 요청/일반 재요청 각각의 구와 예상 오차(m)를 표시하며, 조회 실패 때도 오차는 표시한다. 용인시 밖이면 측정 지역과 인증 대상 밖 안내를 표시한다. 기존500m 제한·최대2회 요청·위치 동의·새 좌표·서버 인증 조건은 유지한다. 진단 조회 성공을 인증 성공으로 취급하지 않는다.

- `frontend/app/lib/location.ts`: 각 측정 결과를 전달하는 선택 콜백 추가. 기본 RegionPicker 호출 계약은 유지한다.
- `frontend/app/components/ResidenceVerification.tsx`: 측정 지역과 오차를 화면 상태로 표시하고, 실패해도 진단을 유지한다. 원시 좌표를 DB/브라우저 저장소/로그에 추가 보관하지 않는다. 기존 accountRequest의12초 제한과 지역 조회 오류 처리 사용.
- `backend/app/routers/regions.py`: 기존 카카오 좌표→행정구역 API에 `diagnostic=true`를 추가한다. 진단은 `{region_name,supported}`를 반환하며, 기본 조회의 용인시 제한은 그대로다. 키·제공자 오류 원문은 노출하지 않는다.
- `backend/app/security.py`, `routers/account.py`, `routers/users.py`: 공통 RESIDENCE_VALID_DAYS=90으로 실제 인증 판정·성공 응답·내 정보 만료 시각을 일치시킨다. 기존 인증도 원래 시각부터90일로 계산하며 날짜를 다시 저장하지 않는다. 정확히90일이면 만료, 미래 인증/지역 불일치도 거부한다.
- `frontend/app/lib/policies.ts`와 인증 안내는90일로 변경한다. 닉네임·탈퇴·알림 등의30일 정책은 변경하지 않는다. DB schema migration 없음.

## API와 측정 원인

현재도 [브라우저 Geolocation API](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation/getCurrentPosition)로 좌표/오차를 받고 [카카오 Local 좌표→행정구역 API](https://developers.kakao.com/docs/ko/local/dev-guide#coord-to-district)로 구를 조회한다. 이번 진단에 신규 서비스 계약/API 키는 필요하지 않다. 지도 API를 교체한다고 브라우저 좌표의 정확도가 자동 개선되는 것은 아니다. 네이버와의 차이는 같은 PC·브라우저에서 새로 측정한 결과를 비교하기 전까지 미확정이다. 이번 화면은 지역 변환과500m 제한 중 어느 부분에서 거절되는지 구분하기 위한 것이다.

## 검증·리뷰

- git fetch 성공, HEAD315db7da3c71967c084ad25134e1ab9a74ba7727/upstream0/0. 사용자 기존 변경과 직전 인증 저장 변경 보존. 이번 작업 새 commit/push 없음.
- 격리 Linux 컨테이너/일회용 PostgreSQL에서 backend238건 통과. 프론트18 suites/96건, TypeScript, Linux Webpack26페이지 빌드 통과. 제공자 응답은 모의이며 실제 PC 좌표를 사용한 검증이 아니다.
- 신규/변경 테스트: backend `unit/test_region_lookup.py`, `unit/test_residence_period.py`, `test_account_support_flow.py`; frontend `__tests__/residence-diagnostic.test.tsx`. 오차 초과 시 진단 표시/저장 요청 없음, 지역 조회 실패의 원문 비노출, 정확한 좌표의 인증 호출, 용인시 외 진단과 인증 제한 분리, 정확히90일 경계·미래·다른 지역 거부를 확인했다.
- 구현 후 [공식 Ponytail 리뷰 지침](https://github.com/dietrichgebert/ponytail/blob/main/skills/ponytail-review/SKILL.md)을 읽고 위 HEAD 대비 변경·RegionPicker/거주인증/사용자정보/권한 검사/로그 처리/테스트를 검토했다. 선택 콜백의 기존 호출 호환·지역 조회 오류 처리·기한 계산 일치·진단에 의한 인증 우회 없음 확인. 추가 필수 결함 미발견. 별도 외부 분석기 실행 아님.
- 실행 전 소스 지문과 정제된 pytest/Jest 결과로 기존 exporter를 사용해 테스트 Excel 갱신.360건 중334통과/26미실행, 별도 계획7. 이전 결과는 catalog/2026-11-02-before-location-diagnostic.json 보존.

## 빌드 산출물

- 릴리스 경로 `/home/ubuntu/capstone-location-20261102`.
- backend `sha256:9bc9dc133e310e474ea88fe41023677ae34ebd33a7c092db01bed3ed366c5fcd`.
- frontend `sha256:61f6a967095bd7f76483cc2b84e209ba5170b7f6667da06e81134b2501b4fb4b`.
- 기반 이미지 위에 backend4개 변경 파일/새 frontend .next를 조립했다. 의존성 변경 없음. 원본 revision 라벨만으로 미커밋 패치를 판단하지 말고 patch 라벨과 hashes.json/manifest를 함께 확인한다.

## 남은 확인

실제 배포 후 current 포인터 갱신, DB/proxy 동일, 앱 포트/마운트/로그/재시작 설정 보존과 운영 변경4개 파일 해시 일치를 확인했다. 운영90일 상수, readiness/마이페이지200, 공개 용인시청 좌표의 실제 카카오 진단 응답(경기도 용인시 처인구/supported=true) 확인. DB 변경/새 백업 없음, 기존 백업 유지. 이전 앱은 backend/frontend-rollback-location-20261102로 보존하며 실제 복구 훈련은 미실행이다. Chromium390/1280px에서 합성 위치/모의 API로 구·오차 표시, 오차 초과의 인증 요청0건, 가로 넘침 없음 확인했고 모바일 스크린샷을 시각 검토했다. 실제 사용자 위치 검증과 구분한다. 임시 빌드 폴더 정리 후 여유약2.15GiB, 임시 SSH 키 사본 삭제/원본 보존.

사용자가 계정 관리의 현재 위치 인증을 다시 눌러 측정 구와 오차를 확인해야 한다. 아직 사용자의 실제 PC 위치/네이버와의 좌표 차이를 확인하지 않았으며, 위치 정확도 문제가 해결됐다고 주장하지 않는다. 이번 변경은 진단 표시와90일 유효기간 변경이다.
