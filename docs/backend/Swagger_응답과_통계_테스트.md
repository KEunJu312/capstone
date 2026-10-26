# Swagger에서 응답 형식과 API 통계 확인

## 코드 업데이트

프로젝트 폴더에서 최신 코드를 받은 뒤 실행한다. 수정한 로컬 파일이 있으면 먼저 보존한다.

```powershell
git pull --ff-only origin main
docker compose up -d --build backend
```

브라우저에서 `http://localhost:8000/docs`를 열고 Ctrl+F5로 새로고침한다.

## 인증

1. `POST /auth/login`의 Try it out에서 관리자 이메일·비밀번호를 JSON으로 입력한다.
2. 로그인 요청의 `X-API-Envelope`를 `1`로 두면 토큰은 응답의 `data.access_token`에 있다. `0`이면 기존처럼 `access_token`에 있다.
3. 오른쪽 위 Authorize를 눌러 HTTPBearer에 토큰 값만 넣는다. `Bearer `는 앞에 쓰지 않는다. OAuth2PasswordBearer 항목은 제거되었으므로 HTTPBearer 하나만 보이는 것이 정상이다.
4. `/admin/api-metrics`를 Execute한 후 Curl 표시 영역에 `Authorization: Bearer ...`와 `X-API-Envelope: 1`이 포함되는지 확인한다. Curl 화면에는 실제 토큰이 보이므로 공유할 때 가린다.

관리자는 DB의 `users.is_admin`이 true인 계정이어야 한다. 일반 계정 토큰은 403을 반환한다.

## 성공 응답과 통계

`GET /admin/api-metrics` → Try it out → `X-API-Envelope` 기본값 `1` → Execute.

```json
{
  "success": true,
  "status": 200,
  "request_id": "…",
  "data": {
    "total": 10,
    "success": 8,
    "failure": 2,
    "success_rate": 0.8,
    "failure_rate": 0.2,
    "scope": "current_process_since_start",
    "requests": []
  }
}
```

위 숫자는 예시다. `data.success`는 성공 요청 건수이고 바깥의 `success`는 이번 통계 조회의 성공 여부다. 비율 0.8은 80%다. 통계 조회 자신은 요청 완료 후 집계되므로 다음 조회에 반영된다. 서버 재시작 시 초기화되고 여러 워커의 값은 합산되지 않는다.

## 실패 응답

- 401: Authorize에서 Logout하고 통계 조회를 실행한다.
- 403: 일반 사용자로 로그인한 토큰을 Authorize에 넣고 통계 조회를 실행한다.
- 422: `GET /posts`에서 page를 `0`으로 입력하고 실행한다.
- 404: `GET /posts/{post_id}`에서 존재하지 않는 게시글 ID를 입력한다.

실제 HTTP 코드와 JSON의 `status`가 같고 `success:false`, `message`, `request_id`가 있는지 확인한다. Swagger 아래쪽의 Responses/Example Value는 문서 예시이고, Execute 후 나오는 Server response/Response body가 실제 실행 결과다. 오류 코드도 문서에 등록해 Undocumented 표시를 해소했다. 강제로 500 오류를 만드는 공개 테스트 API는 추가하지 않았다.

## 로그 대조

Docker Desktop → Containers → capstone → backend → Logs에서 `request_id`를 찾는다. 응답 본문/헤더와 동일한 요청 ID의 로그에 status·route·duration_ms가 있어야 한다. 토큰·비밀번호는 공유하지 않는다.

Swagger에는 header 입력만 추가했다. 기존 UI 요청의 성공 응답은 그대로이며, `X-API-Envelope:1`을 보낸 요청에만 성공 envelope를 적용한다. 삭제 성공 204에는 JSON 본문이 없다.
