# 모여용 계정 인증·고객지원 설정 가이드

작성 기준: 2026-10-27. 비밀키·SMTP 비밀번호·인증번호는 Git, 프론트엔드 번들, 채팅, 로그에 남기지 않는다.

## 현재 구현 범위

| 항목 | 현재 상태 |
|---|---|
| 쿠폰 조회 오류 | 누락된 `purchases.total_amount`, `remaining_balance` 컬럼 복구. 오류 안내는 쿠폰 탭에서만 표시 |
| 프로필 | JPG·PNG 사진 업로드·교체·삭제(5MB), 닉네임, 가입일. 기존 30일 변경 제한 유지 |
| 계정 정보 | 이메일, 국가(KR), 본인확인한 전화번호 자동 등록, 인증 상태, 로그인 방식, 로그아웃 |
| 비밀번호 변경 | 이메일 가입 계정의 현재 비밀번호 확인 후 변경. 모든 기존 로그인 토큰 만료 |
| 이메일 인증·비밀번호 재설정 | 서버·화면 구현. SMTP 설정 후 실제 발송 가능. 현재 발송 계정은 미설정 |
| 휴대폰 본인확인 | PortOne V2 KG이니시스 통합인증: 요청·복귀·서버 조회·CI 중복 검사 구현. 환경변수 입력 후 활성화. 본인정보가 연결된 계정의 휴대폰 복구 구현 |
| 차단·숨김 | 사용자 관리 메뉴는 제거했으며 기존 서버 설정은 호환 유지. 로그인한 게시물/댓글/지역 참여/인기 글/통합 검색 목록에서 제외. 차단 당사자 간 댓글·좋아요·스크랩·새 활동 신청 제한 |
| 플랫폼 공지 | 관리자 등록·수정·삭제·상단 고정, 고객지원 공개 조회 |
| 고객센터 | 분류·제목·상세 내용 접수, 작성자/관리자만 조회, 관리자 답변, 문의함의 새 답변과 사이트 알림 |
| 약관·정책 | 네 가지 초안과 공식 근거 링크. 최종 운영 정보가 미확정이므로 시행·동의용 확정본 아님 |

새 비밀번호는 가입·변경·재설정 모두 영문·숫자·특수문자를 포함한 10~20자이며 공백·한글은 사용할 수 없다. 기존 비밀번호로 로그인하는 절차에는 새 생성 규칙을 소급 적용하지 않는다.

전화번호는 휴대폰 본인확인 결과로만 등록·변경하고 수동 입력은 제공하지 않는다. 카카오·네이버 OAuth 로그인도 통신사 본인확인을 대신하지 않는다. `phone_enabled`는 서버 환경변수가 준비되면 활성화된다. 테스트 모드는 인증창과 서버 조회까지 확인하지만 실제 본인확인 상태·전화번호·CI를 저장하지 않는다. 가입 이메일 확인은 일반 가입 완료 전에 필수다. 본인확인과 30일 유효한 거주 지역 인증은 글·댓글 작성, 활동 참여·개설, 미션 제출·보상 지급, 포인트 교환·쿠폰 사용 시 서버에서 검사한다. 둘러보기와 로그인·계정 복구·탈퇴는 이 제한을 적용하지 않는다.

## 1. 기존 DB 업데이트와 실행

기존 데이터베이스를 백업한 뒤 루트 `C:\capstone`에서 실행한다. 이 스크립트는 기존 테이블을 삭제하거나 Alembic revision을 임의로 stamp하지 않고 필요한 컬럼·테이블·인덱스만 보완한다.

```powershell
backend\venv\Scripts\python.exe backend\migrate_account_support.py
backend\venv\Scripts\python.exe backend\run_local.py
```

프론트엔드는 다른 터미널에서 실행한다.

```powershell
cd frontend
npm run dev:local
```

확인은 `http://localhost:3000`에서 한다. 현재 카카오 지도 설정은 `127.0.0.1:3000`을 거절하므로 두 주소를 섞지 않는다. 이미 실행 중인 백엔드를 추가로 켜지 않는다.

Docker에서는 백엔드 컨테이너에서 `python migrate_account_support.py`를 먼저 실행한다. 새 코드 배포 전에 같은 DB에 스키마 변경을 적용한다. Alembic으로 이력을 관리하는 환경에서는 새 revision `e205_account_support`, `f306_post_image`, `g407_profile_photo`, `h508_account_verification`를 기존 정상 revision 다음에 적용한다. 현재 로컬처럼 revision 이력이 없는 DB에 `alembic upgrade head`를 무조건 실행하거나 임의로 stamp하지 않는다.

예전 쿠폰에 금액 컬럼 자체가 없었던 경우에는 현재 상품 가격으로 총액을 복원하고, 사용 완료 쿠폰 잔액은 0으로 채운다. 이미 존재하는 잔액은 덮어쓰지 않는다. 과거 발행 시점의 가격이 달랐다면 원래 거래 기록과 대조해 보정해야 한다.

## 2. 이메일 인증을 실제로 켜는 방법

현재 코드는 Python 표준 `smtplib`·`ssl`·`email.message`를 사용한다. 새 메일 패키지는 필요 없다.

1. SMTP 발송 서비스를 준비한다. AWS 환경이면 SES를 사용할 수 있고, 이미 계약한 다른 SMTP 서비스도 TLS를 지원하면 사용할 수 있다.
2. 발신 이메일 또는 도메인의 소유권을 확인하고, 발송 도메인의 DKIM/SPF 등 제공자가 안내하는 설정을 완료한다.
3. 발송 리전의 SMTP 접속 주소와 **SMTP 전용** 자격증명을 발급한다. AWS 일반 액세스 키를 SMTP 비밀번호 자리에 넣지 않는다.
4. `backend/.env.account.example`의 SMTP 항목을 `backend/.env`에 병합한다. 실제 값은 커밋하지 않는다.

```dotenv
SMTP_HOST=발송서비스의_SMTP_접속주소
SMTP_PORT=587
SMTP_FROM=인증된_발신이메일
SMTP_USER=SMTP_전용_사용자명
SMTP_PASSWORD=SMTP_전용_비밀번호
```

587은 STARTTLS, 465는 SSL/TLS 연결을 사용한다. 암호화 없는 SMTP 연결은 사용하지 않는다. 기존 `SECRET_KEY`는 긴 무작위 값으로 유지한다. SMTP 환경변수를 저장한 뒤 **백엔드를 재시작**한다. 환경변수 변경만으로 프론트엔드를 다시 설치할 필요는 없다.

5. SES 샌드박스에서는 발신자뿐 아니라 수신자도 검증된 주소여야 한다. 운영 사용자에게 보내려면 리전별 프로덕션 액세스 신청과 발송 한도·반송/불만 처리를 준비한다.
6. 계정 정보 → 이메일 인증에서 본인이 관리하는 테스트 메일로 수신 여부를 확인한다. 이어 로그인 화면 → 비밀번호 찾기에서 이메일 재설정을 확인한다. 실제 고객의 비밀번호로 시험하지 않는다.

연결된 API:

- `GET /account/verification-options`: 설정 상태만 반환하며 비밀키를 반환하지 않는다.
- `POST /account/email-verification/request`, `/confirm`: 로그인한 본인의 연결 이메일 인증.
- `POST /account/password-reset/request`, `/confirm`: 이메일 가입 계정의 비밀번호 재설정.
- `POST /account/password`: 로그인 후 현재 비밀번호를 확인하고 변경.

인증번호는 6자리, 유효기간 5분, 확인 실패 5회 제한, 60초 재발송 간격, 이메일당 시간당 5회·요청 IP당 시간당 20회 제한이다. DB에는 번호 원문이 아닌 HMAC을 저장한다. 지난 요청은 다음 발급 시 정리한다. 가입 여부 노출을 줄이기 위해 비밀번호 복구 요청은 대상 계정이 아니어도 같은 안내 형식을 사용한다. 가입·로그인한 본인의 이메일 인증은 SMTP 서버가 수락한 뒤에만 성공으로 응답한다. 발송 실패 시 인증 요청을 폐기하고 502 오류를 표시한다. 계정 찾기·비밀번호 복구는 가입 여부 노출을 막기 위해 백그라운드에서 보내며, 발송 실패는 인증번호·이메일 원문을 포함하지 않는 `verification_delivery_failed` 로그로 확인한다.

`email_enabled=true`는 SMTP 필수 설정값이 있다는 뜻이며 실제 전달 성공을 보장하지 않는다. 인증번호 요청 버튼은 이 플래그로 미리 차단하지 않으며, 요청한 결과를 화면에 안내한다. 메일이 오지 않으면 발신자 인증, 리전/호스트, 전용 비밀번호, 수신자 샌드박스 제한, 스팸함, 네트워크와 발송 로그를 확인한다. 프록시 운영 시에는 Uvicorn이 신뢰할 프록시를 정확히 설정해야 IP별 제한이 제대로 동작한다. 임의의 `X-Forwarded-For`를 무조건 신뢰하면 안 된다.

공식 자료: [SES SMTP 자격증명](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html), [발신자/도메인 확인](https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html), [샌드박스 해제](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html).

## 3. PortOne V2 KG이니시스 통합인증 설정

현재 구현은 로그인한 계정의 **계정 정보 → 휴대폰 본인확인**이다. 카카오·네이버 OAuth 키는 재사용하지 않는다. 화면의 PG `apikey`는 포트원 채널 설정에 입력하는 값이며, 아래 `PORTONE_API_SECRET`은 **포트원 V2 API Secret**이다. 서로 다른 값이다.

### 입력할 위치

`backend/.env.account.example`을 참고해 **backend/.env**에 다음 항목을 추가한다. 기존 DB·OAuth·JWT 설정은 유지한다. 프론트엔드에는 키를 입력하지 않는다.

```dotenv
PORTONE_API_SECRET=포트원_V2_API_Secret
PORTONE_STORE_ID=store-상점_ID
PORTONE_IDENTITY_CHANNEL_KEY=channel-key-통합인증_채널키
IDENTITY_HASH_KEY=직접_생성한_64자리_랜덤_16진수
PORTONE_IDENTITY_MODE=test
FRONTEND_URL=http://localhost:3000
```

- V2 API Secret: 포트원 관리자 콘솔의 **연동 정보 → 식별코드·API Keys → V2 API Secret**에서 발급한다. 채널 설정 화면의 PG apikey를 넣지 않는다.
- Store ID: 사용할 상점의 `store-...` 값. Secret과 채널 모두 이 상점에 접근할 수 있어야 한다.
- 채널키: **연동 정보 → 채널 관리 → 본인인증 / inicis_unified / V2** 채널의 `channel-key-...` 값. 첨부 화면의 채널키를 이 변수에 직접 입력한다.
- `IDENTITY_HASH_KEY`: 아래 명령으로 한 번 생성해 출력값을 입력한다. JWT `SECRET_KEY`와 별도로 보관하며, 배포/재시작 때 바꾸지 않는다. 바꾸면 기존 동일인 판별값이 달라진다.

```powershell
backend\venv\Scripts\python.exe -c "import secrets; print(secrets.token_hex(32))"
```

설정 뒤 **기존 백엔드를 종료하고 다시 실행**한다. `.env` 변경만으로 reload가 보장되지 않는다. 로컬 실행기는 복귀 주소를 `http://localhost:3000`으로 설정하므로 같은 주소로 접속한다.

```powershell
backend\venv\Scripts\python.exe backend\migrate_account_support.py
backend\venv\Scripts\python.exe backend\run_local.py
```

### 동작과 테스트

1. 마이페이지 → 계정 정보에서 휴대폰 본인확인을 누른다. SDK는 공식 CDN에서 필요한 화면에만 불러오며 npm 패키지는 추가하지 않았다.
2. 서버가 로그인 계정에 묶인 임의 ID를 생성한다. 10분 만료, 사용자 시간당 5회·IP 시간당 20회, 재시도 간격 30초다.
3. KG이니시스 인증창에서 인증한다. `flgFixedUser=N`으로 이름·생년월일 등을 모여용에서 따로 수집하지 않는다.
4. PC 반환 또는 모바일 `/account/identity/callback` 복귀 후 서버가 `GET https://api.portone.io/identity-verifications/{id}?storeId=...`를 V2 Secret으로 호출한다.
5. 요청 계정·로그인 세션 버전·채널키·PG·VERIFIED·인증 시각·유효기간을 검사한다. 완료 ID는 1회만 처리한다.
6. `test` 모드이면 테스트 완료 문구만 표시한다. 전화번호와 실제 본인확인 상태는 변경하지 않는다. 테스트 MID를 사용 중인 첨부 화면에서는 이 모드를 유지한다.
7. 실제 계약·운영 채널을 준비한 뒤 해당 채널키와 `PORTONE_IDENTITY_MODE=live`를 설정한다. LIVE 채널인지 확인하며 테스트 MID/채널은 거절한다. 운영 FRONTEND_URL은 HTTPS 주소여야 한다.
8. 실제 인증은 제공자가 반환한 번호와 CI만 사용한다. CI는 별도 키로 HMAC 처리해 저장하며 이름·생년월일·CI 원문은 저장하지 않는다. 이미 다른 계정에 연결된 CI·인증된 전화번호는 거절한다.

KG이니시스는 DI를 제공하지 않으며 카카오 인증의 CI는 별도 신청이 필요하다. 실운영에서 CI가 누락되면 인증 완료로 처리하지 않는다. CI가 제공되는 다른 인증수단을 선택하거나 제공자에게 신청한다. 휴대폰 본인확인은 가입 후 활동 전 필수이며 중복 CI 계정은 활동 인증을 완료할 수 없다. 로그인 전 아이디 찾기·비밀번호 재설정은 이전에 연결한 CI로 해당 계정을 찾은 뒤에만 허용한다. 이메일 비밀번호 복구는 기존 SMTP 설정으로 동작한다. 테스트 모드에서는 계정 정보나 재설정 권한을 반환하지 않는다.

오류 시 503은 필수 환경변수·모드·복귀 주소, 502는 V2 Secret·상점 권한·외부 API 연결, 400은 취소·만료·다른 채널·CI 미제공·테스트 채널 사용, 409는 기존 본인정보와 불일치/중복, 429는 요청 횟수·간격을 확인한다. 제공자 원문 응답이나 Secret은 사용자 화면과 로그에 출력하지 않는다.

운영 채널 계약·동의문·도메인 등록은 포트원/PG 안내대로 완료한다. 인증 성공 후 계정 정보에 본인확인 완료 및 기관에서 확인한 번호가 나오는지 PC와 모바일에서 각각 확인한다. 실제 Secret이 없는 상태에서는 이 외부 인증 절차까지 실행하지 않았다.

공식 자료: [V2 본인인증 흐름](https://developers.portone.io/opi/ko/extra/identity-verification/readme-v2), [KG이니시스 필수 파라미터](https://developers.portone.io/opi/ko/integration/pg/v2/inicis-unified-identity-verification), [브라우저 SDK](https://developers.portone.io/sdk/ko/v2-sdk/readme), [REST API](https://developers.portone.io/api/rest-v2/identityVerification).

## 4. 고객지원과 약관 운영

- 관리자 대시보드 → 고객지원 관리에서 플랫폼 공지를 등록·수정·삭제하고 중요 공지를 고정한다. 동네 게시판 공지와 플랫폼 공지는 목적이 달라 별도 저장한다.
- 고객센터는 문의 분류·제목·상세 내용을 받는다. 문의 목록과 답변은 작성자와 관리자만 접근할 수 있다. 하루 10건 제한이 있다.
- 관리자 답변 후 고객의 문의 내역에 새 답변 표시가 생기고 기존 사이트 알림으로도 연결된다. 외부 이메일·문자 알림은 자동 발송하지 않는다.
- 정책 화면은 서비스 이용약관, 개인정보 처리방침, 운영 정책, 위치기반서비스 이용약관 네 종류를 제공한다. 내용 화면의 뒤로 버튼은 종류 선택 단계로 돌아간다.
- 초안의 운영자 명칭/주소/연락처, 개인정보·위치정보 책임자, 처리 근거와 보관 기간, 위탁/국외 이전, 만 14세 미만 처리, 신고/등록 대상 여부, 업로드 파일/백업 파기 절차 등을 확인해야 최종 공지·동의에 사용할 수 있다. 현재 초안만으로 법령 준수나 신고 완료를 뜻하지 않는다.

공식 검토 자료: [개인정보보호위원회 안내서](https://pipc.go.kr/np/cop/bbs/selectBoardList.do?bbsId=BS217&mCode=D010030020), [개인정보 보호법](https://www.law.go.kr/법령/개인정보보호법), [위치정보법](https://www.law.go.kr/법령/위치정보의보호및이용등에관한법률), [약관규제법](https://www.law.go.kr/법령/약관의규제에관한법률), [대법원 명예훼손·모욕 안내](https://sc.scourt.go.kr/sc/krsc/criterion/criterion_53/defamation_01.jsp).

## 5. 검증 범위

새 인증·고객지원 흐름의 권한, 타인 문의 접근 차단, 관리자 답변, 인증번호 재사용/실패 횟수 제한, 비밀번호 재설정 후 일반/관리자 토큰 만료는 메모리 DB에서 검증한다. SMTP는 테스트 대체 함수를 사용하고 실제 메일을 보내지 않는다.

```powershell
cd backend
venv\Scripts\python.exe -m unittest tests.test_account_support_flow -q
```

실제 SMTP 수신, 인증기관의 휴대폰 본인확인, 운영 도메인의 HTTPS·리다이렉트·개인정보 동의는 계정과 설정을 준비한 후 별도로 확인해야 한다.

## 6. 가입·로그인·지역 인증 적용 정책

- 일반 가입: 필수 약관 동의 → 이메일 코드 요청·확인 → 10분짜리 1회용 이메일 확인 권한 → 비밀번호·닉네임·구 선택 → 가입. 서버는 인증한 이메일과 가입 이메일이 일치하는지, 동의 항목과 문서 버전이 맞는지 검사한다. 미인증 기존 회원은 로그인 후 계정 정보에서 이메일을 확인한다.
- 소셜 가입: 카카오·네이버 OAuth state를 HTTP-only 쿠키와 서버 만료 기록으로 확인한다. 기존 회원은 1회용 로그인 교환권, 신규 회원은 1회용 가입 교환권으로 이동한다. 클라이언트가 보낸 social_id를 믿고 가입하지 않는다. URL에 로그인 JWT를 직접 넣지 않는다.
- 본인확인: 기존 계정의 이메일 확인(일반 가입 계정) 후 PortOne 실인증 결과를 연결한다. 미확인 사용자는 글·댓글 작성, 활동 참여·개설, 미션 제출, 보상 지급, 포인트·쿠폰 이용을 할 수 없다. 관리자도 자신의 주민 활동을 할 때 같은 정책을 적용한다. 관리자 문의 답변·공지 관리·반려/삭제 등 운영 조치는 별도 관리자 권한을 유지한다.
- 지역 인증: 계정 정보에서 위치 이용 동의 후 현재 위치를 요청한다. HTTPS 또는 localhost가 필요하다. 브라우저가 제공한 2분 이내 위치·500m 이하 정확도를 받아 서버가 카카오 REST API로 용인시 구를 확인하고, 기본 지역과 인증 지역을 해당 구로 갱신한다. 30일 유효기간을 서버에서 검사한다. 지역 직접 선택은 조회 필터이며 인증으로 간주하지 않는다.
- 현재 좌표는 DB에 저장하지 않는다. 인증 구·시각·동의 버전만 저장한다. 브라우저 좌표는 사용자가 조작할 수 있으므로 이 기능은 주민등록상 거주 증명이나 기기 위변조 방지를 보장하지 않는다. 더 강한 증명이 필요한 운영 단계에서는 별도 수단이 필요하다.
- 아이디 찾기: 가입 이메일의 OTP 확인 또는 기존에 본인확인한 CI로 확인한 후 이메일을 일부 가려 표시한다. 소셜 계정은 제공자도 안내한다. 인증 전에는 가입 여부를 공개하지 않는다.
- 휴대폰 비밀번호 재설정: 동일한 CI가 연결된 LOCAL 계정에만 5분짜리 1회용 권한을 발급한다. 비밀번호 저장 시 권한을 소비하고 기존 모든 로그인을 만료시킨다. 소셜 계정은 해당 제공자 복구를 안내한다.
- 가입 동의 상세와 고객지원 약관은 같은 `PolicyContent`·`policies.ts` 내용을 사용한다. 동의 버전·시각은 계정에 기록한다. 현재 문서의 운영자·보호책임자·보관 및 위탁 상세 등 미확정 운영 정보는 정식 서비스 전에 확정해야 한다.

기존 SMTP 및 PortOne 환경변수 외에 현재 위치 확인에는 `KAKAO_REST_API_KEY`가 필요하다. 기존 `KAKAO_CLIENT_ID`가 REST 키인 환경은 해당 값을 재사용한다. Kakao Developers에서 로컬 API 사용 권한도 확인한다. 운영 프론트엔드는 HTTPS여야 브라우저 위치 인증이 가능하다.

추가 API: `/auth/signup/email/request`, `/auth/signup/email/confirm`, `/auth/social/info`, `/auth/social/session`, `/account/residence-verification`, `/account/recovery/email/request`, `/account/recovery/email/confirm`, `/account/recovery/phone/request`, `/account/recovery/phone/confirm`, `/account/recovery/phone/reset`.

## 7. 개발용 Gmail 발신 계정

실제 발신 계정은 `backend/.env`의 `SMTP_FROM`과 `SMTP_USER`에 설정한다. 사용자가 회원가입 화면에 입력한 주소는 수신자이며 Gmail·네이버 등 다른 메일이어도 된다.

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_FROM=발신계정@gmail.com
SMTP_USER=발신계정@gmail.com
SMTP_PASSWORD=Google_앱_비밀번호
```

[Google 계정에서 2단계 인증을 활성화한 뒤 앱 비밀번호를 생성](https://support.google.com/accounts/answer/185833?hl=ko)한다. [앱 비밀번호 생성 화면](https://myaccount.google.com/apppasswords)에서 생성한 16자리 값을 `SMTP_PASSWORD`에 입력하며, 일반 로그인 비밀번호를 사용하지 않는다. 비밀값은 채팅이나 Git에 넣지 않는다.

설정을 저장한 뒤 백엔드를 실행한 터미널에서 Ctrl+C로 종료하고 `backend\venv\Scripts\python.exe backend\run_local.py`로 다시 실행한다. `.env`만 저장해도 실행 중인 프로세스에 자동 반영되는 것은 아니다. 가입 이메일 입력과 필수 약관 동의 후 인증번호 받기를 누르면 실제 발송을 시도하며, 발송 실패 시 인증번호 입력 단계로 넘어가지 않는다.
