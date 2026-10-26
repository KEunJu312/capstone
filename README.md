# 🏘 모여용

### 용인 주민을 위한 지역 생활·참여 플랫폼

주민이 우리 동네의 소식과 생활 의견을 공유하고,
지역 이슈를 함께 확인하며,
주민 활동과 데일리 미션에 참여할 수 있는 지역 커뮤니티 플랫폼입니다.

---

## 📌 프로젝트 개요

- 프로젝트명: 모여용
- 대상 지역: 용인시 기흥구
- 프로젝트 유형: 주민 참여 기반 지역 생활 플랫폼
- 개발 인원: 2명

## 🎯 주요 기능

### 사용자
- 지역별 동네 소식
- 생활 의견 및 지역 이슈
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

## 👥 팀원

| 이름 | 역할 |
|---|---|
| 김은주 | Frontend / Backend |
| 장수희 | Frontend / Backend |
