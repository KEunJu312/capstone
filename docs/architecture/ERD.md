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

## 2026-11-02 추가 관계: 생활 의견 공동 제안

기존 그림/PDF의 생성 시점 이후 `o115_issue_workspace`에서 다음 두 테이블이 추가됐다. 기존 정적 그림을 이번에 재생성한 것은 아니다.

```mermaid
erDiagram
    posts ||--o| issue_briefs : "문제 정리"
    posts ||--o{ issue_contributions : "참여 의견"
    users ||--o{ issue_contributions : "계정별 작성"
    issue_briefs {
        int post_id PK,FK
        string location
        date observed_on
        text affected
        text desired_change
        int revision
        datetime updated_at
    }
    issue_contributions {
        int id PK
        int post_id FK
        int user_id FK
        string kind
        text content
        date observed_on
        datetime updated_at
    }
```

`(post_id,user_id,kind)` UNIQUE, `issue_contributions.post_id` 인덱스. 세 외래 키 모두 ON DELETE CASCADE. 기존 `volunteers.issue_id → posts.id` 연결을 재사용하며 중복 봉사 연결 테이블을 만들지 않는다.


## 2026-11-03 추가

최신 39개 테이블 모델은 [2026-11-03 전체 Mermaid](ERD-2026-11-03.mmd)와 [필드·FK·인덱스 JSON](schema-2026-11-03.json)을 기준으로 본다. r118의 5개 신규 테이블과 기존 컬럼/인덱스 보완은 [그림](service-completion.html)에 정리했다. 기존 도식은 당시 스냅샷으로 보존한다.


## 2026-11-03 뉴스·답글 후속 변경

s119/t120 모델 기준42개 테이블은 [최신 전체 ERD](ERD-daily-news-2026-11-03.mmd)와 [모델 JSON](schema-daily-news-2026-11-03.json)에 기록했다. NewsComment/VolunteerComment 자기참조는 SET NULL, 기사/활동/사용자 삭제는 CASCADE. NewsDailyStat는 사용자 FK 없이 날짜·기사해시·기사지역·참여지역 복합키를 사용한다. 기존 User 관심 컬럼은 호환용으로만 남고 새 서비스는 읽거나 쓰지 않는다. 동작·삭제 경계는 [뉴스·답글 문서](../뉴스_답글_구현_검증_2026-11-03.md) 참조.
