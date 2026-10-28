# 2026-10-28 운영 안정성·복구 확인

## 상태와 범위

- 대상: EC2 `32.237.53.49`. 과거 기록 대신 2026-10-28 실제 SSH·외부 HTTP 조회를 수행했다.
- 소스 커밋: `8a46bad5b56c690bc436d7830b9b370f6aeafed5`. 기존 배포의 Dockerfile·Next/package-lock 수정 3개만 먼저 커밋했다. 기존 main 브랜치를 유지했고 push는 하지 않았다.
- 이미지·소스·백업 연결: [이미지 매니페스트](2026-10-28-image-manifest.json). 현재 실행 이미지를 재배포한 것이 아니라 기존 이미지와 이번 커밋의 동일 소스를 검증해 연결했다.
- UI 디자인·업무 기능 변경 없음. 별도 검증 이미지는 로컬에만 빌드했고 운영에는 적용하지 않았다.
- 사용자가 보유 도메인이 없다고 확인했다. 도메인·HTTPS와 실제 소셜 로그인은 **미완료**다. 전체 운영 준비 완료로 판정하지 않는다.

## 디스크와 롤백 보존

- 최초 실측: 20GiB EBS, 루트 ext4 약 19GiB, 사용률 98%, 여유 522MiB. `/var/lib/containerd` 약 12GiB(스냅샷 약 8.9GiB, 콘텐츠 약 3.0GiB)가 주원인이다. journal은 48MiB여서 로그만 지워 해결할 상황이 아니다.
- 실행 중 backend/frontend/db와 기존 롤백 컨테이너를 유지한다. 볼륨·운영 데이터·기존 릴리스는 정리 대상에서 제외한다.
- 중지된 빌드 컨테이너 `capstone-frontend-detail-build`, `capstone-frontend-map-build`, `capstone-frontend-build-check`의 inspect·docker diff를 서버 백업 및 로컬 비공개 폴더에 저장했다.
- 각 컨테이너의 파일 변경분을 `capstone-build-archive:<컨테이너명>` 이미지로 commit했다. 원본 이미지 3개와 보존 이미지 3개를 `build-images.tar.gz`에 저장했다. 이는 Git 커밋이 아니라 Docker 파일시스템 보존이다.
- 아카이브 1,801,843,928바이트를 로컬 Docker에 로드해 6개 이미지 ID를 확인한 뒤 그 빌드 컨테이너 3개·이미지 태그만 제거했다. 공유 레이어 때문에 정리 후에도 여유 689MiB/97%여서 오래된 배포 컨테이너 보존·정리를 이어갔다.
- 압축 아카이브는 서버 디스크에 만들지 않고 SSH로 로컬에 스트리밍했다. 최초 전송은 보존 이미지 준비 전 시작돼 실패했고 20바이트 산출물을 폐기했다. `pipefail`을 적용하고 이미지 준비 완료 후 다시 전송했다. 로드 검증 전에는 삭제하지 않았다.
- 추가로 `frontend-before-detail-id`, `frontend-before-map-link`, `capstone-frontend-rehearsal`, `frontend-before-d83e1cc`, `backend-before-d83e1cc`의 설정·diff·변경분 이미지 5개와 원본 이미지 4개를 외부 보존했다. `legacy-images.tar.gz` 2,277,844,301바이트를 로컬 Docker에 로드해 9개 전체 이미지 ID를 대조한 뒤 이 중지 컨테이너 5개와 이미지 태그만 제거했다. 해시는 매니페스트에 기록했다. 로그·복구 설정은 제한 ACL 폴더에 보존했다.
- 최종 정리 직후 실측: **80%, 여유 3,935,068,160바이트(약 3.7GiB)**. 정리 대상은 합계 8개 중지 컨테이너이며 볼륨 삭제·일괄 prune은 하지 않았다. 운영 3개와 직전 롤백 3개의 이미지 ID가 전후 동일하고 backend healthy/frontend running/db running을 확인했다. 나머지 직전 롤백·상세 확인 컨테이너는 보존했다.
- 구형 컨테이너를 다시 살려야 하면 로컬의 해당 이미지 아카이브를 `docker load`하고 보존한 inspect 설정·마운트를 참고해 보존 이미지에서 새 컨테이너를 구성한다. 이는 설정/파일 변경분 보존 및 이미지 로드 검증이며 구형 컨테이너 8개를 실제 재기동해 업무 흐름까지 검증한 것은 아니다.

## 서버 밖 백업과 실제 복원

- 현재 일관 백업: `/home/ubuntu/capstone-backups/20261028-stability-8a46bad` (디렉터리 700, 파일 600).
- 로컬 사본: `C:/capstone/backend/private/operations/20261028/20261028-stability-8a46bad`. 상위 operations 디렉터리는 상속을 끄고 현재 사용자·SYSTEM·Administrators만 허용했다. `backend/private/`는 Git 제외다. 비밀값·개인정보가 있는 원본을 문서나 Excel에 넣지 않았다.
- DB custom dump, uploads, 비공개 withdrawals.xlsx, backend/frontend 환경 파일, 실제 컨테이너 설정, 기존 배포 매니페스트와 활성화 스크립트를 보존했다. API 쓰기를 잠시 중지하고 DB·사진·비공개 파일을 함께 백업했으며 EXIT trap으로 재시작했다.
- 첫 시도에서 비공개 Excel의 읽기 권한 때문에 tar가 실패했다. 권한을 완화하지 않고 `sudo tar`의 표준출력으로 다시 백업했으며 성공한 3개 파일의 SHA256을 서버와 로컬에서 대조했다. 실패한 시도도 backend는 trap으로 재시작됐다.
- 운영과 별개인 로컬 PostgreSQL 컨테이너 `capstone-restore-drill-20261028`에 실제 `pg_restore --exit-on-error --no-owner --no-privileges`를 실행했다. 네트워크는 `none`, 호스트 포트 공개 없음. trust 인증은 이 격리 실습 컨테이너에만 적용했다.
- 배포 전 백업은 `d172b_priority` 상태에서 현재 이미지의 `alembic upgrade head`를 실행해 `k811_withdrawal_ledger`로 올라갔다. 회원 4·게시물 1·활동 1건 유지. 현재 시점 백업도 다른 DB `restore_current`에 복원해 같은 이력·건수를 확인했다. 운영 DB를 복원본으로 덮어쓰지 않았다.
- uploads는 루트 18개 + missions 4개 = **22개 파일**이며 아카이브와 복원 파일 각각의 SHA256이 모두 일치했다. 과거 기록의 18개는 전체 재귀 파일 수가 아니었다.
- 현재 비공개 Excel도 추출했고 파일 권한 600을 확인했다. 복원 디렉터리 700 및 비인가 OS 사용자 읽기 거부를 확인했다.
- 격리 복원 API는 같은 네트워크 네임스페이스의 loopback에서만 실행하고 `--lifespan off`로 예약 작업·외부 수집을 막았다. readiness·게시물 조회 200, 익명 관리자 export 401을 실제 확인했다.
- 백업에 미션/인증 행이 없어 기존 데이터만으로 소유자 사진 접근 성공을 검사할 수 없었다. 복원 DB에만 임시 미션·인증 연결을 만들고 실제 복원 사진으로 익명 401 / 다른 회원 404 / 소유자·관리자 200 및 파일 길이 일치를 확인했다. 토큰은 복원 전용 키로 발급했고 출력하지 않았다. 임시 행은 제거했다.
- 초기 권한 실습은 미션 행 부재, 루트 사진과 미션 라우팅의 차이, 임시 행 삭제 순서 때문에 실패했다. 미션 하위 경로로 수정하고 FK 순서대로 제거한 최종 실행은 통과했다. 운영 데이터에 실습 행을 만들지 않았다.

## 소스·이미지 재현성

- 배포 `source.tar`의 361개 파일이 기준 `fe083e2`와 CRLF/LF 정규화 후 모두 일치했다. 이후 적용된 프론트 3개 파일은 서버 실제 파일·로컬 파일·기존 매니페스트의 SHA256이 일치한다.
- 이 수정만 커밋한 `8a46bad`를 서버 `DEPLOYMENT_MANIFEST.json`의 `verified_source_commit`에 연결했다. 기존 매니페스트는 현재 백업에 보존했고 JSON 파싱도 확인했다.
- 실행 중 backend/frontend의 이미지 ID를 확인하고 `moyeoyong-backend:8a46bad`, `moyeoyong-frontend:8a46bad` 별칭을 추가했다. 태그는 변경 가능하므로 복구 시 매니페스트의 전체 SHA256 ID를 대조한다. 기존 이미지 내부 OCI 라벨이 새 커밋으로 바뀌었다고 주장하지 않는다.
- 운영과 동일 ID의 프론트·백엔드 이미지를 로컬 `runtime-images.tar`로도 저장했다. 서버 유실 시 `docker load -i runtime-images.tar`로 동일 이미지를 가져올 수 있다.
- `runtime-images.tar`도 실제 Docker load에 성공했다. 커밋 전체 소스를 `git archive 8a46bad`로 별도 보존했다. 아카이브 해시는 공개 매니페스트에 기록했다. 이미지 내부의 backend/app·alembic Python 소스 45개가 커밋과 일치함도 확인했다.
- 커밋 소스로 Linux 프로덕션 이미지를 다시 빌드했다. TypeScript·26개 정적 페이지 생성 통과. 의존성 설치 레이어는 기존 Docker 캐시를 사용했으며 완전히 빈 캐시의 빌드로 표현하지 않는다.
- 검증 이미지에는 OCI revision 라벨을 넣었고 운영 반영은 하지 않았다. mutable `node:22-alpine`과 빌드 시점 입력 때문에 비트 단위 동일 재빌드를 보장하지 않는다. 당시 베이스 digest와 검증 이미지 ID는 매니페스트에 기록했다. 동일 바이너리 복구는 보존한 운영 이미지로 한다.

## 다시 복원하는 절차

1. 운영과 분리된 신뢰할 수 있는 호스트에 비공개 백업·환경 설정·이미지 아카이브를 옮기고 접근을 제한한다. `SHA256SUMS`와 공개 매니페스트의 이미지 ID를 대조한다. 원본 파일을 이슈나 채팅에 붙이지 않는다.
2. 운영 Docker context가 아닌지 확인한 뒤 PostgreSQL 16의 새 컨테이너·새 볼륨·새 DB에 복원한다. 실습에서는 `--network none`, 호스트 포트 없음, 별도 DB 이름을 사용했다. 운영 DB/볼륨에 `pg_restore --clean`을 실행하지 않는다.
3. `pg_restore --exit-on-error --no-owner --no-privileges`로 custom dump를 복원한다. 과거 백업이면 같은 소스 이미지의 Alembic으로 head까지 적용하고 이력과 주요 테이블 건수를 확인한다. 실패 시 임의 stamp/운영 DB 교체를 하지 않는다.
4. uploads와 private를 별도 경로에 추출한다. 22개 사진의 해시, private 파일 600, 부모 디렉터리 접근 제한을 확인한다. 사진은 API 권한 검사를 거쳐 제공하며 웹 서버의 공개 정적 경로로 우회하지 않는다.
5. 복원 전용 SECRET_KEY와 외부 통신이 차단된 환경으로 API를 띄우고 조회·익명 export 거부·사진 권한을 확인한다. 실제 운영 키로 실습 토큰을 발급하지 않는다.
6. 실제 장애 전환 시에는 새 환경의 DB·마운트·HTTPS·원래 운영 비밀값을 안전하게 연결하고 readiness 및 주소를 확인한 뒤 트래픽을 전환한다. 이번 작업에서는 실제 장애 전환·DB 원위치 복원·DNS 전환을 실행하지 않았다.
7. 현재 컨테이너만 교체해야 할 때는 기존 [배포 기록의 롤백 절차](2026-10-28-ec2.md)를 따른다. DB 스키마 호환성을 먼저 확인하고 DB 자동 downgrade는 하지 않는다.

## HTTPS·OAuth 남은 단계

- 현 서비스/API는 `http://32.237.53.49:3000`, `http://32.237.53.49:8000`. 실제 FRONTEND_URL/BACKEND_PUBLIC_URL과 네이버·카카오 redirect URI도 이 HTTP 주소다. APP_ENV는 현재 컨테이너에서 설정되지 않았다.
- 현재 HTTP 프론트 origin에 대한 CORS 응답은 일치했다. 이는 HTTPS 쿠키·정식 도메인·제공자 등록 일치 검증을 대신하지 않는다.
- 먼저 사용자가 관리할 도메인/DNS를 확보하고 고정 IP 여부와 80/443 접근을 확인한다. 도메인 등록 및 비용 발생은 수행하지 않았다.
- 프록시에 웹/API HTTPS 호스트와 인증서 자동 갱신을 설정한다. [Let's Encrypt 공식 시작 안내](https://letsencrypt.org/getting-started/)에 따라 ACME 클라이언트로 검증하고 갱신을 확인한다. `/uploads`는 FastAPI로 전달한다.
- frontend NEXT_PUBLIC_API_URL을 HTTPS API로 **다시 빌드**하고 backend FRONTEND_URL/BACKEND_PUBLIC_URL·네이버/카카오 콜백을 HTTPS로 맞춘다. 제공자 콘솔에도 정확히 동일한 주소를 등록해야 한다. 이후 APP_ENV=production을 적용해 CORS와 HTTPS 검증을 활성화한다. 현재 주소에서 production만 먼저 바꾸면 OAuth가 503으로 거부되므로 선행 적용하지 않았다.
- 실제 브라우저에서 두 제공자의 기존/신규 로그인·동의 거절·재로그인과 쿠키를 확인한다. 도메인·제공자 콘솔 접근이 없어 이번 작업에서는 실행하지 않았다.
- 새 백업의 정기 생성·보존 주기, 추가 원격/암호화 저장소, 용량 경보와 EBS 확장 여부는 후속 운영 결정이다. 이번 서버 외부 보존은 해당 로컬 PC 사본이며 독립 원격 스토리지까지 확보한 것은 아니다.
