# 모여용 CI/CD 파이프라인 구성

갱신일: 2026-11-03. 현재 방식은 GitHub 호스팅 CI·이미지 빌드와 기존 EC2의 배포 전용 self-hosted runner다. AWS OIDC·플랜 업그레이드·SSH 인바운드 추가를 사용하지 않는다.

## 현재 상태

- 기존 EC2, Docker, PostgreSQL, Caddy HTTPS, 파일 저장, 별도 worker, 백업·마이그레이션 도구를 재사용한다.
- 기존 GitHub CI-CD #2의 backend/frontend 성공과 deploy skipped는 사용자가 제공한 화면으로 확인했다.
- 이번 변경으로 이미지 생성과 배포를 package/deploy 작업으로 분리했다. 새 코드의 GitHub 실행과 실제 CD는 별도로 확인해야 한다.
- EC2에 공식 runner 2.338.2 Linux x64를 설치하고 SHA-256·실행 버전, GitHub 등록·서비스 가동·작업 수신을 확인했다.
- EBS를 30GiB로 확장했다. 실패 릴리스 이미지를 받은 뒤 서버 여유는 약 11GiB다. 일괄 이미지 삭제는 수행하지 않았다.
- 첫 실제 CD는 이미지 검증 단계에서 중단됐다. Docker의 설정 파일 ID와 containerd의 manifest ID를 직접 비교한 것이 원인이며 기존 앱 중지 전이었다. 두 해시의 연결을 확인하는 수정의 서버 읽기 전용 검증은 통과했고, 새 실제 CD 완료는 별도로 확인한다.
- 후속 run 41612862700은 이미지 검증을 통과했지만 PostgreSQL catalog의 내부 char 자료형 연결 오류로 DB 마이그레이션 전에 중단돼 기존 앱을 복구했다. 실제 PostgreSQL 회귀로 오류를 재현하고 text 형변환 및 서비스 중지 전 catalog 검사를 추가했다.

## 실행 구조

```mermaid
flowchart TD
    CODE[PR / main push / 수동 실행] --> BE[GitHub: backend 검사]
    CODE --> FE[GitHub: frontend 검사]
    BE --> ENABLE{main + CI 성공 + DEPLOY_ENABLED=true}
    FE --> ENABLE
    ENABLE --> PKG[GitHub: package / Docker 이미지 빌드·HTTP 확인]
    PKG --> ART[SHA·run attempt로 구분한 artifact / 1일 보관]
    ART --> RUN[EC2 runner가 HTTPS로 다운로드]
    RUN --> HEAD[최신 main·manifest 일치 확인]
    HEAD --> BACKUP[기존 앱 중지 / DB·파일 백업 / migration]
    BACKUP --> START[backend·frontend·worker 교체]
    START --> HEALTH{HTTPS / API·worker 상태}
    HEALTH -->|성공| POINTER[현재 릴리스 포인터 변경]
    HEALTH -->|실패| OLD[이전 앱 복구 / DB downgrade 없음]
```

사이트는 기존 EC2에서 계속 운영한다. Windows PC는 설정을 입력하는 장소이며 runner는 Linux EC2에서 실행된다. 서버는 이미지를 빌드하지 않는다.

## 작업과 검증

| 작업 | 실행 위치 | 검사 |
|---|---|---|
| backend | GitHub Ubuntu | actionlint, PostgreSQL API 테스트, SQLite 회귀, 운영 스크립트 모의 테스트, migration 반복·모델 비교 |
| frontend | GitHub Ubuntu | npm ci, Jest, 운영 타입 검사, Next.js Webpack 빌드 |
| package | GitHub Ubuntu | backend/frontend Docker 빌드, 프런트 HTTP·헤더, 이미지 ID·체크섬 manifest |
| deploy | EC2 Linux x64 | 최신 main, artifact의 release/commit, 서버 공간·기존 설정, 백업·migration·실제 서비스 상태 |

PR은 backend/frontend 검사만 실행한다. DEPLOY_ENABLED=false이면 package/deploy는 건너뛴다. artifact는 같은 실행의 SHA와 attempt로 지정해 다른 실행의 이미지를 가져오지 않는다. artifact에는 이미지와 배포 도구·manifest만 포함하며 운영 DB나 환경변수는 포함하지 않는다.

코드 위치: [워크플로](../../.github/workflows/ci-cd.yml), [기존 배포 도구](../../scripts/deploy_ec2.py), [runner 작업 검사](../../scripts/runner_guard.py), [등록 도우미](../../scripts/register_runner.sh), [actionlint 설정](../../.github/actionlint.yaml).

GitHub runner는 작업을 실행하는 프로그램이다. backend/frontend/package는 GitHub가 제공하는 서버에서 실행하고, deploy만 기존 EC2에 설치한 runner가 받는다. EC2 runner가 artifact를 받아 systemd 배포 작업을 실행하면, 배포 도구가 이미지 검증·백업·교체·상태 확인을 수행한다.

GitHub의 classic Docker는 이미지 설정 파일의 해시를 ID로 표시하지만, 서버 Docker 29의 containerd 저장소는 manifest 해시를 표시할 수 있다. 배포 도구는 전송 파일 전체 SHA-256과 커밋 라벨을 확인하고, ID가 다르면 archive 안의 manifest 원문 해시와 config digest 연결을 추가 검증한다. 이후 서버에서 검증된 ID로 실행하고 성공 manifest의 runtime_image_ids에 기록한다. 단순히 ID 검사를 생략하거나 커밋 라벨만으로 승인하지 않는다.

Actions에는 DEPLOYMENT_STAGE로 마지막 시작 단계를 표시하고 실패 종료 코드를 그대로 전달한다. 출력은 고정된 진행 문구로 제한하며 서버의 설정·DB·상세 로그 원문을 Actions에 복사하지 않는다.

앱을 중지하기 전에 검증된 새 백엔드 이미지에서 업로드·비공개 저장 폴더 접근을 확인한다. 검사는 네트워크와 운영 환경변수 없이 실행하며 접근하지 못하면 기존 앱을 유지한다. 기존 운영 환경값은 그대로 검증하되 새 이미지에 포함된 기본 실행 옵션은 허용한다. 이번 첫 배포 준비에서 발견한 root→UID 10001 전환은 사용자 승인 후 두 저장 폴더의 소유권만 맞췄으며 파일 내용·모드는 유지했다.

## runner와 운영 보존

- 전용 라벨은 moyeoyong-production이다. deploy는 production 환경과 main 제한을 사용한다.
- 서버의 root 소유 pre-job hook은 저장소, main, CI-CD 워크플로, deploy 작업, push/수동 이벤트를 확인한다. PR·다른 브랜치/작업·필수 정보 누락 시 실행을 거부한다.
- 비공개 저장소와 신뢰하는 관리자를 전제로 한다. runner는 기존 ubuntu 배포 계정에서 실행하고 해당 계정의 Docker/sudo 권한을 가진다. hook과 라벨은 완전한 보안 격리를 뜻하지 않는다. 저장소 공개 전환이나 신뢰하지 않는 코드 실행용으로 사용하면 안 된다.
- DB/프록시와 기존 앱 환경·포트·마운트·로그·재시작 설정을 보존한다. 릴리스별 Compose 프로젝트로 이전 복구 컨테이너를 남긴다.
- systemd 배포 작업은 runner 연결이 끊겨도 계속될 수 있다. 재실행 전에 서버의 작업 상태와 현재 포인터를 확인한다.
- DB downgrade는 자동으로 하지 않는다. 구버전 앱과 호환되는 migration이 전제이며 백업·교체 중 잠시 서비스 중단이 있다.
- runner 설치와 배포는 기존 EC2 저장 공간·자원을 사용한다. GitHub 이미지 artifact 저장량·빌드 사용량은 계정 한도에 따라 관리한다.

## 첫 전체 main 배포

이전 수동 배포는 기능 패치를 운영 소스에 적용했다. 2026-11-03 비교에서 main에는 운영에 없던 로그인·거주지 확인의 DB 요청 제한과 worker DB 역할 검사가 있었다. 이번 작업은 해당 보안 코드를 수정하지 않았다. Actions는 main 전체를 반영하므로 첫 배포에 포함되는 범위를 확인해야 한다.

완료 기준은 backend/frontend/package/deploy 모두 성공, 서버 manifest의 commit 일치, 사이트·API·worker 확인 및 실제 계정의 핵심 흐름 확인이다. CI 성공이나 runner Idle만으로 CD 성공으로 기록하지 않는다.

설정·명령은 [배포 가이드](클라우드_서버_배포_가이드.md), 실행 근거는 [개발 변경이력](../개발변경이력.md), 자동 테스트는 [Excel](../testing/테스트_목록_및_실행결과.xlsx)에 기록한다.

## 공식 자료

- [GitHub self-hosted runner](https://docs.github.com/en/actions/concepts/runners/self-hosted-runners)
- [runner 등록](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/add-runners)
- [pre-job hook](https://docs.github.com/en/actions/how-tos/manage-runners/self-hosted-runners/run-scripts)
- [통신 요구사항](https://docs.github.com/en/actions/reference/runners/self-hosted-runners#communication)
