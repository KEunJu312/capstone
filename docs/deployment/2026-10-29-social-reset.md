# 2026-10-29 카카오 인증·기존 계정 확인·소셜 계정 초기화

- 실제 카카오 token 요청의 401/KOE010을 확인했다. 사용자 수정 Client Secret을 비공개 경로로 반영한 뒤 무효 진단 코드는 400/KOE320으로 바뀌었다. 이는 클라이언트 인증 통과/무효 코드 거부 진단이며 정상 로그인 성공 자체로 표현하지 않는다. 사용자가 실제 카카오 동의 후 회원가입 화면 도달을 확인했다. 미가입 계정의 정상 동작이다.
- 회원가입 링크는 intent=signup을 DB state에 묶는다. 기존 계정이면 /signup#existing=일회용코드로 돌아와 POST /auth/social/existing에서 브라우저 증명·만료·세션 버전을 확인한 후 provider/nickname/region만 보여준다. 기존 모달로 ‘이미 가입된 계정이 있습니다. 해당 계정으로 로그인할까요?’ 확인 후에만 exchange한다. 취소하면 세션을 만들지 않는다. 이메일/소셜ID/토큰 원문을 계정 요약에 넣지 않는다.
- 사용자의 마지막 지시는 ‘재가입 제한 없이 삭제’였다. 쓰기를 잠시 중지해 DB·사진·설정 백업 후 NAVER 1개·KAKAO 0개를 초기화했다. 다른 계정3개/기존 탈퇴 장부를 보존하고 새 탈퇴 기록/30일 제한을 추가하지 않았다. 일치하는 기존 grant도 제거했다. 일반 DELETE /users/me는 기존 30일 정책을 유지하며 record_ledger=False를 받는 공개 API는 없다. 이후 사용자가 새로 가입하는 계정을 다시 지우지 않는다.
- 실제 배포: backend sha256:8551ebf3f53db08ad15bf03d132fc39988b1c8d8684a6a7752b3fbbfd3467d35, frontend sha256:224b4770849208317bb75d47bbf8c00687c8fc4b9b8c8a53db19e33b1f8562db. [이미지·소스·백업 지문](2026-10-29-social-reset-manifest.json). 패치 기준7f84ec1 + 파일 지문, 당시 새 Git commit/push 없음. 전체 로컬 변경을 배포한 것이 아니며 백엔드 auth/accounts만 교체했고 프론트는 기존 서버 원본에 signup/로그인 오류 안내만 이식했다. 로컬의 별도 loginHistory/UI 변경은 이 배포에 포함하지 않았다.
- 프론트 원본의 Next16.3.4/운영 의존성3건(critical1/high2)을 확인해 저장소의 기존 보안 수정 Next16.4.3·잠금 파일로 재빌드했다. 최종 운영 의존성 audit0, 전체 개발 포함 경고13은 별도다. 기존 번들 지도 키도 유지했다. Next16.3.4 초기 검증 이미지는 운영에 반영하지 않았다.
- 검증: 격리 DB 백엔드201건·Jest75건(14 suites), 로컬 TypeScript 및 Webpack26페이지, Linux 최종 이미지 TypeScript/26페이지 빌드 통과. 폐기 예정 경고1364건. 로컬 모의 응답으로 확인창/취소를 시각 확인했다. 실제 운영 회원가입 폼/두 소셜 intent 링크·ready200·미증명 요약401·Next16.4.3·지도 키 유지·migration k811 유지를 확인했다. 실제 기존 계정의 확인창/로그인 완료는 사용자 실계정으로 아직 검증하지 않았다.
- 최초 로컬 빌드는 EPERM으로 중단→권한 확보 후 별도 출력 폴더에서 통과. 첫 번들 검사는 webpack 하위 폴더를 누락→재귀 검사로 수정해 통과. UI 미리보기 종료 후 로컬 모의 서버/Next를 정지하고 next-env 원래 바이트를 복구했다. 생성 폴더는 비공개 경로로 이동했다.
- 사후 리뷰: 구현 후 공식 GitHub Ponytail 리뷰 지침을 읽고 auth/state/요약·교환 호출/계정 삭제 기본값/프론트 확인 및 취소/테스트/배포·롤백을 검토했다. 기준7f84ec1 + 실행 지문4022d5a77f0d67e22ea623e0faa35d701d5825309e1c27ab83a6eefd936fbd3a. 공통 모달·기존 삭제 순서 재사용, 공개 초기화 우회 없음, 추가 필수 결함은 확인하지 못했다. Ponytail은 리뷰 지침이며 외부 분석기 아님.

## 운영·복구

현재 Compose `/home/ubuntu/capstone-social-20261029/compose.runtime.json`, 프로젝트 `capstone-social-20261029`. 비밀 환경값이 포함되므로 비공개/root 권한을 유지한다. 과거 capstone-current나 이전 Compose를 현재 배포 근거로 사용하지 않는다.

```sh
sudo docker compose -p capstone-social-20261029 -f /home/ubuntu/capstone-social-20261029/compose.runtime.json up -d --no-deps backend frontend
```

롤백 컨테이너 backend-rollback-social-20261029/frontend-rollback-social-20261029와 이전 이미지·설정을 보존했다. 해당 새 컨테이너를 정지/충돌 없는 다른 이름으로 보존한 후 롤백 것을 원래 이름으로 복구해 시작한다. DB/사진은 별도 복원 결정이 필요하며 컨테이너 롤백이 계정 초기화를 취소하지 않는다. 자동 DB downgrade/복원을 하지 않는다. 직전 백엔드는 잘못된 카카오 Secret을 갖고 있으므로 그대로 복귀하면 인증 오류도 돌아온다.

서버 백업은 같은 전용 폴더, 서버 외부 사본은 Git 제외 backend/private/operations/social-reset-20261029/server-backup.tar.gz에 있다. DB dump 목록/외부 사본 해시는 검증했지만 이번 새 dump의 복원은 미실행. 환경파일·개인자료는 공개 문서/Excel에 넣지 않았다. source 아카이브와 고정 base image 및 지문으로 배포 소스를 식별한다. DB migration은 미실행(l912 미포함), HTTPS는 후속이다.
