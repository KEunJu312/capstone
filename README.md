# 🏘 모여용

### 생활 문제를 근거 있는 공동 제안과 지역 활동으로 연결하는 플랫폼

주민이 생활 문제의 장소·시점·영향을 정리하고, 경험·근거·대안·우려를 모아
출처를 확인할 수 있는 제안 초안을 만듭니다. 연결된 봉사 활동과 데일리 미션,
참여 포인트를 통해 건강한 지역을 만드는 실천을 지원합니다.

용인시의 공식 민원 서비스가 아닌 캡스톤 시제품입니다. 실제 수요와 효과는
[주민 검증 과제와 사용법](docs/생활의견_공동제안_사용법.md)에 따라 검증할 예정입니다.

---

## 📌 프로젝트 개요

- 프로젝트명: 모여용
- 대상 지역: 용인시 기흥구·수지구·처인구
- 프로젝트 유형: 주민 참여 기반 지역 생활 플랫폼
- 개발 인원: 2명

## 🎯 주요 기능

### 사용자
- 지역별 동네 소식
- 생활 의견 및 지역 이슈
- 문제 정리·유형별 주민 의견·출처가 표시된 제안 초안 다운로드
- 댓글 / 좋아요 / 신고
- 관심 이슈 팔로우
- 주민 참여 활동
- 데일리 미션 및 사진 인증
- 포인트 및 상점
- 알림 / 마이페이지

### 관리자
- 게시글 및 이슈 관리
- 신고 관리
- 활동 관리
- 미션 인증 승인/반려
- 포인트 관리
- 통계 및 운영 현황

## 🛠 기술 스택

| 구분 | 기술 |
|---|---|
| Frontend | Next.js, TypeScript, Tailwind CSS |
| Backend | FastAPI, Python |
| Database | PostgreSQL |
| Authentication | JWT, Naver OAuth, Kakao OAuth |
| Version Control | Git, GitHub |

## 💻 실행 방법

프론트엔드 패키지는 `frontend`에서만 설치합니다: `cd frontend` 후 `npm ci`. 루트 npm 설정은 사용하지 않습니다.

### 로컬 UI 확인 (PowerShell)

프로젝트 루트에서 실행합니다. `backend/.env`와 `frontend/.env`는 기존 개발 환경 설정을 사용합니다.

```powershell
docker compose up -d db backend
Copy-Item frontend/.env.development.example frontend/.env.development.local
cd frontend
npm run dev:local
```

브라우저에서 `http://127.0.0.1:3000`에 접속합니다. 이미 로컬 설정 파일이 있으면 복사 단계를 생략합니다.
Docker 백엔드 대신 Python으로 직접 실행하려면 8000 포트의 백엔드를 종료한 뒤, 루트의 별도 터미널에서 `backend/venv/Scripts/python.exe backend/run_local.py`를 실행합니다.
소셜 로그인은 제공자 콘솔에 `http://localhost:8000/auth/kakao/callback`, `http://localhost:8000/auth/naver/callback` 등록이 필요합니다.

개발환경 및 실행 방법은
[개발환경 가이드](docs/개발환경가이드_모여용.pdf)를 참고

### 회귀 검사 (2026-10-27)

`.venv`에 `backend/requirements-test.txt`를 설치하고 프론트에서 `npm ci`를 실행한 뒤,
루트에서 `powershell -File scripts/check_feedback.ps1`로 백엔드 회귀·Jest·앱 타입·Webpack 프로덕션 빌드를 순서대로 검사합니다.
로컬 PostgreSQL이 필요합니다. `scripts/run_backend_tests.py`는 임시 스키마에 현재 모델을 만들고 종료 시 제거하므로 개발 테이블을 변경하지 않습니다.
이 검사는 선택된 회귀 테스트이며 전체 브라우저·실제 외부 인증 검증을 대신하지 않습니다. 마이그레이션은 별도로 검사합니다.

### 운영 전환과 업로드 백업

- 기본 Compose는 로컬 개발용입니다. 운영 시 `docker compose -f docker-compose.yml -f docker-compose.production.yml ...`를 사용합니다.
  `POSTGRES_PASSWORD`, `FRONTEND_URL`, `NEXT_PUBLIC_API_URL`을 실행 환경에서 주입하고 `backend/.env`의 DB 연결 정보도 같은 비밀번호로 맞춥니다. 기존 DB의 비밀번호는 환경변수 변경만으로 바뀌지 않습니다.
- 프론트 공개 API·지도 키는 **이미지 빌드 시** 주입합니다. Docker 빌드 컨텍스트에서 `.env*`·로컬 업로드·개발 산출물을 제외합니다. 운영 이미지는 `next start`로 실행합니다.
- DB 포트는 호스트 루프백에만 연결합니다. 공개 운영에서는 HTTPS 프록시·방화벽·인증 쿠키·CORS를 별도로 확인합니다. 이 저장소 변경은 실제 배포가 아닙니다.
- 백엔드 `/app/uploads`는 `uploads_data` 볼륨에 보존됩니다. **기존 컨테이너를 교체하기 전에** 쓰기를 중지하고 `docker cp backend:/app/uploads <백업경로>` 등으로 기존 사진을 확보하여 새 볼륨으로 옮깁니다. 빈 볼륨만 연결하면 기존 컨테이너 사진은 자동 이전되지 않습니다.
- DB와 사진을 같은 쓰기 중지 구간에 백업합니다. DB는 `pg_dump -Fc`, 사진은 업로드 볼륨의 tar 사본을 사용합니다. 백업은 접근을 제한하고, 별도 DB·볼륨에 복구한 뒤 사진 경로와 소유자 권한까지 검증합니다. `docker compose down -v`는 보존 볼륨을 삭제하므로 재배포 명령으로 사용하지 않습니다.
- 배포 전 DB 백업 후 `alembic upgrade head`가 필요합니다. `j710_mission_date_unique`는 같은 날짜의 미션이 있으면 데이터를 지우지 않고 중단합니다. 보상·인증 연결을 확인해 중복을 정리한 뒤 재실행합니다.
- 인증 사진은 기존 `/uploads` 주소에서 본인·관리자 토큰으로만 읽습니다. 프록시가 이 경로를 정적 디렉터리로 직접 제공하면 안 됩니다. 프론트는 인증 헤더로 읽은 임시 Blob URL을 사용합니다. 재제출·취소·활동 삭제·탈퇴의 DB 커밋 후 파일을 삭제하고, 삭제 실패는 `certification_image_cleanup_failed` 로그로 확인합니다. 기존 고아 파일과 과거 공개 캐시는 별도 운영 점검 대상입니다.

## 👥 팀원

| 이름 | 역할 |
|---|---|
| 김은주 | Frontend / Backend |
| 장수희 | Frontend / Backend |


### 회원 탈퇴 및 사유 기록

- 고객지원 → 회원 탈퇴(`/support/withdraw`)에서 사유(4종·기타), 삭제 정보 및 30일 재가입 제한을 확인한 뒤 탈퇴합니다. 기존 `/mypage?tab=WITHDRAW`는 새 화면으로 연결됩니다.
- `DELETE /users/me`는 `reason`, `detail`(기타 필수, 최대 500자), `acknowledged: true`, `confirmation: "탈퇴"`를 받습니다. 계정 삭제와 사유 원장을 한 트랜잭션으로 저장합니다.
- 동일 이메일·소셜 계정은 30일간 재가입할 수 없습니다. 같은 본인확인 식별값도 제한 기간에는 다시 인증할 수 없습니다. 날짜 만료는 API에서 즉시 판단하고, 식별 해시·마스킹 계정은 시작 시/매일 00:10 KST 및 Excel 갱신 때 정리합니다.
- 계정·탈퇴 사유는 `withdrawals` 원장에 기록됩니다. API 처리 후 `backend/private/withdrawals.xlsx`를 자동 갱신하며 파일 쓰기가 실패해도 원장은 보존됩니다. 관리자 고객지원의 **탈퇴 사유 Excel 다운로드**는 `GET /users/admin/withdrawals/export`로 파일을 재생성합니다. Bearer 관리자 인증이 필요하며 웹 공개 업로드 폴더에 저장하지 않습니다.
- Excel은 탈퇴 회원 번호·마스킹 계정·로그인 방식·사유·탈퇴일·재가입 가능일만 담습니다. 전화번호·CI·비밀번호·인증 해시는 내보내지 않습니다. 기타 사유에는 개인정보를 적지 않도록 안내하며 내려받은 사본도 운영자가 접근/파기를 관리해야 합니다.
- 운영 DB는 백업 및 이력 확인 후 `alembic upgrade head`로 `k811_withdrawal_ledger`를 적용합니다. 로컬 기존 DB에는 새 테이블만 추가했고 기존 이력을 강제로 stamp하지 않았습니다. Docker 재생성 시 `withdrawal_data:/app/private` 볼륨을 함께 유지합니다.
