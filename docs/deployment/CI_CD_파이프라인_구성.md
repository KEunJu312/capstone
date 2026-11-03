# 모여용 CI/CD 파이프라인 구성

작성일: 2026-11-03. README 대신 현재 코드·실행 설정을 기준으로 작성했다.

## 현재 상태와 이번 범위

| 항목 | 상태 |
|---|---|
| FastAPI / Next.js Dockerfile, 별도 worker | 기존 구현 재사용 |
| PostgreSQL, Caddy HTTPS, 영구 업로드·비공개 파일 저장 | 기존 운영 구성 재사용 |
| Alembic 마이그레이션 검사, API·프런트 테스트 | 기존 검사 재사용 |
| S3 백업 스크립트·systemd 서비스/타이머 | 기존 구현 재사용. 새 백업 시스템을 만들지 않음 |
| GitHub Actions | 작업 시작 시 `.github` 없음. 이번에 워크플로 추가 |
| CI 이미지 배포·자동 복구 | 이번에 서버 배포 스크립트 추가 |
| GitHub Secrets / production Environment / SSH 접근 허용 | 저장소·클라우드 관리자 설정 필요. 코드 작성과 설정 완료를 구분 |
| GitHub에서 실행된 첫 운영 CD | 아직 수행하지 않음. 기존 수동 배포 성공과 다른 검증 항목 |

로컬 고정 소스 검사 610개, 타입 검사, actionlint, 마이그레이션·운영 이미지 빌드/기동 검사는 통과했다. GitHub main에는 반영했으나 반영 직후 Actions API의 실행 기록은 0건이었다. 따라서 **GitHub에서 CI/CD가 실행되어 성공했다고 기록하지 않는다.** Actions 실행 허용과 최초 실행 결과는 가이드에 따라 확인해야 한다.

파일은 [워크플로](../../.github/workflows/ci-cd.yml), [배포 스크립트](../../scripts/deploy_ec2.py), [실행 가이드](클라우드_서버_배포_가이드.md)다. 이번 작업은 제품 UI와 업무 API를 변경하지 않는다.

### 첫 자동 배포의 코드 기준

이전 운영 배포는 main 전체가 아니라 기능 패치를 현재 운영 소스에 적용하는 방식이었다. 2026-11-03 원문 비교에서 14개 앱 파일 차이를 확인했다. 대부분 import 순서·동일한 브라우저 요청 어댑터 사용 차이지만, **main에는 운영에서 아직 쓰지 않는 로그인·거주지 확인의 DB 요청 제한(`security_windows.py`, `routers/auth.py`, `routers/account.py`)과 worker 시작 시 DB 역할 검사가 있다.** 이번 작업에서 그 보안 코드를 수정하거나 운영에 적용하지 않았다.

Actions는 이후 **main 전체를 일관된 이미지로 배포**한다. 첫 `DEPLOY_ENABLED=true` 전환 전에 보안 담당 팀원이 이 기존 차이의 운영 반영 범위를 확인해야 한다. 운영 환경변수를 보존한다는 설명은 코드 내용까지 과거 운영 버전으로 유지한다는 뜻이 아니다. 확인 전에는 CI만 실행한다.

## 실행 흐름

```mermaid
flowchart TD
    PR[main 대상 Pull Request] --> CI
    PUSH[main push / 수동 Run workflow] --> CI
    subgraph CI[GitHub 호스팅 Ubuntu 러너]
      BE[Python 3.12 / PostgreSQL 16<br/>API·SQLite·배포 스크립트 테스트<br/>마이그레이션 반복·모델 비교]
      FE[Node 22 / npm ci<br/>Jest·운영 타입 검사<br/>Next.js production build]
    end
    BE --> GATE{두 작업 성공<br/>main의 push 또는 수동 실행<br/>DEPLOY_ENABLED=true}
    FE --> GATE
    GATE --> ENV[production 환경 규칙·Secrets]
    ENV --> BUILD[커밋 SHA가 붙은 Docker 이미지 2개<br/>운영 프런트 이미지 HTTP 확인]
    BUILD --> PACKAGE[images.tar.gz + SHA-256 + 이미지 ID manifest]
    PACKAGE --> HEAD{현재 main과 동일 커밋인가}
    HEAD --> SSH[고정 호스트 키 검증 후 SCP / SSH]
    SSH --> UNIT[EC2 systemd 일회성 배포 작업]
    UNIT --> BACKUP[현재 설정 보존 / 앱 중지<br/>DB·파일 백업 / Alembic upgrade]
    BACKUP --> SWAP[backend·frontend·worker만 교체]
    SWAP --> HEALTH{HTTPS / API ready<br/>backend·worker healthy}
    HEALTH -->|성공| CURRENT[capstone-current 원자 전환]
    HEALTH -->|실패| ROLLBACK[이전 앱 컨테이너 재시작<br/>DB downgrade 없음]
```

PR에서는 CI만 실행된다. 배포 작업은 `pull_request_target`을 사용하지 않으며, PR에 운영 Secrets를 전달하지 않는다. `DEPLOY_ENABLED`가 없거나 `false`이면 CI가 통과해도 서버는 바뀌지 않는다. 이 값은 **Repository Variable**로 설정한다. Environment Variable만 등록하면 작업 시작 전의 `if` 조건에 사용할 수 없다.

## CI 검사

| 작업 | 내용 | 외부 서비스와의 구분 |
|---|---|---|
| `backend` | actionlint, 격리 PostgreSQL API 테스트, 별도 프로세스의 SQLite 회귀, 배포·백업 CLI 모의 테스트 | 실제 주민 DB나 실제 본인인증·결제 호출을 사용하지 않음 |
| `backend` 마이그레이션 | 일회용 DB에 기존 기준→head, 재적용, SQLAlchemy 모델 비교 | 운영 DB 마이그레이션이 아님 |
| `frontend` | 잠금 파일 기준 npm 설치, Jest, `tsconfig.build.json` 타입 검사, Webpack 운영 빌드 | Jest의 API 응답은 모의 응답 |
| `deploy` 이미지 확인 | 저장소 Dockerfile로 새 Linux 이미지를 빌드하고 프런트 실제 HTTP·CSP·보안 헤더 확인 | 운영 계정 로그인·외부 지도/본인인증 전체 흐름은 별도 |

`backend/tests/test_api_smoke.py`는 실제 서버를 요구하므로 CI API 묶음에서 제외한다. `test_issue_regressions.py`는 SQLite 환경변수를 사용하므로 `--noconftest`로 별도 실행한다. 일반 `tsc --noEmit`은 Jest/Cypress 전역 타입이 충돌할 수 있어 프로젝트의 기존 운영 전용 설정을 사용한다.

JUnit/Jest 결과는 GitHub Artifacts에 14일 보관한다. CI에는 합성 계정·테스트 키만 넣는다. 운영 환경변수, DB dump, 사용자 원문은 Actions artifact에 올리지 않는다. Excel 장부는 CI가 Git에 다시 커밋하지 않는다. 저장소의 기존 `scripts/export_test_catalog.py`로 검증한 소스·실행 근거를 기준으로 관리한다.

## 배포 산출물과 서버 보존 범위

별도 이미지 레지스트리를 추가하지 않고 `docker save` 아카이브를 SSH로 전달한다. 현재 단일 EC2에는 이 방식으로 충분하다. 서버는 이미지를 빌드하지 않는다. 대규모 이미지·여러 서버가 필요해지면 GHCR/ECR 전환을 검토한다.

- 태그: `moyeoyong-backend:<40자리 commit SHA>`, `moyeoyong-frontend:<SHA>`.
- 릴리스: `<SHA>-<GitHub run ID>-<attempt>`로 재실행도 구분한다.
- 전체 아카이브 SHA-256, Docker 이미지 ID, 이미지의 커밋 label을 모두 확인한다.
- 현재 `compose.runtime.json`에서 **앱 이미지와 build 필드만** 바꾼다. DB·프록시는 재생성하지 않는다.
- 릴리스마다 Compose 프로젝트 이름을 분리한다. 다음 배포에서도 이전 앱 컨테이너가 Compose에 의해 삭제되지 않도록 보존한다.
- 앱 환경변수·포트·영구 마운트·로그·재시작 설정이 달라지면 성공 처리하지 않는다.
- 프런트 Dockerfile은 기존 Next 설정을 빌드 중 JavaScript로 변환해 운영 이미지에 포함한다. 운영 시작 시 TypeScript를 추가 설치하지 않는다.
- DB 소유자 자격증명은 서버 내부에서 마이그레이션에만 사용하고 임시 Compose 파일을 삭제한다. 앱의 제한된 DB 계정은 그대로 유지한다.
- 새로 생성된 테이블·시퀀스에만 앱 권한을 부여한다. 기존 테이블 권한을 일괄 확대하지 않는다.

## 동시 실행, 실패와 복구

배포 concurrency는 `production-deploy`이며 진행 중인 배포를 새 push로 취소하지 않는다. 서버에서도 파일 잠금을 사용한다. 수동 SSH 배포와 Actions 배포를 동시에 실행하지 않는다. 준비 중 운영 컨테이너가 바뀌면 교체 전에 중단한다. 배포 직전 main이 전진했다면 오래된 실행은 중단하고 최신 실행을 사용한다.

SSH 연결이 끊겨도 교체 작업이 중간에 종료되지 않도록 서버에서는 `systemd-run --wait`로 실행한다. Actions 연결 오류가 났을 때는 무조건 다시 실행하지 말고 서버 작업 상태와 `capstone-current`를 먼저 확인한다.

백업은 앱 쓰기를 멈춘 다음 생성한다. 따라서 잠깐의 서비스 중단이 있는 배포이며 무중단 배포라고 표현하지 않는다. DB 백업 목록 검사 후 마이그레이션을 수행하고, 새 앱이 준비되면 현재 릴리스 포인터를 바꾼다.

실패하면 새 앱 컨테이너를 실패 이름으로 남기고 기존 앱을 복구한다. **DB를 자동으로 이전 버전으로 되돌리지는 않는다.** 새 컬럼 추가처럼 구버전 앱과 호환되는 마이그레이션이 전제다. 컬럼 삭제·의미 변경·데이터 변환은 단계적으로 배포해야 한다. 백업 복원은 배포 이후 사용자 쓰기를 잃을 수 있으므로 별도 판단이 필요하다.

## GitHub에서 필요한 설정

상세 입력 순서는 [배포 가이드](클라우드_서버_배포_가이드.md)에 있다.

| 종류 | 이름 | 의미 |
|---|---|---|
| Repository Variable | `DEPLOY_ENABLED` | 설정 완료 전 `false`, 활성화 시 `true` |
| Repository Variable | `NEXT_PUBLIC_API_URL` | 현재 운영값 `https://api.moyeoyong.me` |
| Repository Variable | `NEXT_PUBLIC_KAKAO_MAP_KEY` | 브라우저용 공개 JavaScript 키. 비공개 REST/Admin 키 금지 |
| production Secret | `DEPLOY_HOST` | 배포 서버 DNS 또는 IPv4 |
| production Secret | `DEPLOY_USER` | 현재 서버는 `ubuntu` |
| production Secret | `DEPLOY_PORT` | SSH 포트. 미등록 시 22 |
| production Secret | `DEPLOY_SSH_KEY` | 배포용 SSH 개인키 |
| production Secret | `DEPLOY_KNOWN_HOSTS` | 별도 신뢰 경로에서 확인한 서버 호스트 공개키 |

워크플로 권한은 `contents: read`다. 패키지 게시·저장소 쓰기·AWS 장기 키를 요구하지 않는다. 배포 SSH 키는 서버의 sudo 권한에 연결되므로 main 보호, 배포 환경의 main 제한, 키 관리가 필요하다. production 승인을 쓰는 경우 GitHub가 해당 승인을 기다린다. 승인 없는 자동 배포도 가능하지만 팀의 설정에 따라 결정한다.

## 완료 확인 기준

1. PR의 `backend`, `frontend` 작업이 성공한다.
2. 설정 완료 후 main에서 수동 `Run workflow`를 한 번 실행한다.
3. deploy 작업 성공, 서버의 새 manifest 커밋 일치, API·worker healthy를 확인한다.
4. 기존 로그인 계정으로 로그인, 게시글·쪽지·사진 업로드를 간단히 확인한다.
5. 이후 main push가 같은 절차로 자동 배포되는지 확인한다.

이 문서와 워크플로가 존재하는 것만으로 2~5를 완료했다고 간주하지 않는다. 이번 실행 근거와 남은 설정은 [개발 변경이력](../개발변경이력.md)의 CI/CD 항목에 기록한다.

## 공식 자료

- [GitHub 배포 환경·동시 실행](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/control-deployments)
- [GitHub Secrets 설정](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)
- [GitHub 변수와 환경 변수 적용 시점](https://docs.github.com/en/actions/reference/workflows-and-actions/variables)
- [Docker 이미지 export/load 방식](https://docs.docker.com/build/ci/github-actions/share-image-jobs/)
