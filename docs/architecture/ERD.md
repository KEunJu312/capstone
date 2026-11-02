# ERD 그림 모음

2026-11-02 추가: users.identity_verification_method VARCHAR(20) NULL 컬럼(m013_identity_method). TEST_PHONE/LIVE_CI 인증 출처를 기록하며 기존 NULL은 그대로 보존한다. 아래 과거 그림/PDF에는 이 컬럼이 아직 없으므로 최신 모델·마이그레이션과 함께 본다.

[가독성 개선 PDF (2026-10-30)](../../output/pdf/모여용_ERD_가독성개선_2026-10-30.pdf): 물음표 대신 NULL 허용/불가 열을 사용하고 관계를 테이블별 짧은 화살표로 분리했다. 아래 그림은 2026-10-29 원본 기록이다.

[확대해서 보는 오프라인 그림 모음](ERD.html) · [편집 가능한 전체 Mermaid 원본](ERD-full.mmd) · [데이터 사전](데이터사전.md) · [삭제·보존 정책](데이터정책.md)

28개 테이블을 6개 영역으로 나눴다. users/regions REF 상자는 여러 그림에서 반복된다. 실선=선언된 FK, 점선=FK 없는 논리 참조, ?=NULL 허용이다. 그림의 선은 관계만 나타내며 삭제 후 보존은 선의 형태에서 추정하지 않는다. 다중 컬럼 UQ는 조합 전체의 고유성이다.

## 계정 · 인증 · 탈퇴

[SVG 원본](accounts.svg) · [PNG](accounts.png)

![계정 · 인증 · 탈퇴](accounts.png)

## 게시글 · 반응 · 신고 · 알림

[SVG 원본](community.svg) · [PNG](community.png)

![게시글 · 반응 · 신고 · 알림](community.png)

## 활동 · 데일리 미션 · 사진 인증

[SVG 원본](activities.svg) · [PNG](activities.png)

![활동 · 데일리 미션 · 사진 인증](activities.png)

## 잔액 · 거래 내역 · 커뮤니티 누적 · 쿠폰

[SVG 원본](points-shop.svg) · [PNG](points-shop.png)

![잔액 · 거래 내역 · 커뮤니티 누적 · 쿠폰](points-shop.png)

## 플랫폼 공지 · 고객지원 문의

[SVG 원본](support.svg) · [PNG](support.png)

![플랫폼 공지 · 고객지원 문의](support.png)

## 뉴스 캐시 · 일별 수집 이력

[SVG 원본](news.svg) · [PNG](news.png)

![뉴스 캐시 · 일별 수집 이력](news.png)



## 2026-11-02 예약 공개 필드 추가

`DailyMission` / `daily_missions`에 `scheduled_publish_at TIMESTAMP NULL` 추가(migration `n114_mission_schedule`). UTC 저장, NULL은 일반/공개 완료 미션, 값이 있고 inactive면 예약이다. 기존 `mission_date` 고유 제약과 관계는 동일하다. 위 기존 렌더 이미지에는 이 새 필드가 아직 반영되지 않았으며 현재 차이는 이 항목과 ORM/migration을 기준으로 한다.
