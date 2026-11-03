"""Administrator Swagger for the explicitly allowlisted test deployment only."""
import os
import secrets

TEST_WEB = "https://moyeoyong-test.me"
TEST_API = "https://api.moyeoyong-test.me"


def test_docs_enabled():
    return (
        os.getenv("APP_ENV") == "production"
        and os.getenv("DEPLOYMENT_ENV") == "test"
        and os.getenv("TEST_SWAGGER_ENABLED") == "1"
        and os.getenv("FRONTEND_URL", "").rstrip("/") == TEST_WEB
        and os.getenv("BACKEND_PUBLIC_URL", "").rstrip("/") == TEST_API
    )


def install_test_api_docs(app):
    if not test_docs_enabled():
        return
    from fastapi import Depends, HTTPException, Request
    from fastapi.openapi.docs import get_swagger_ui_html
    from fastapi.responses import HTMLResponse, JSONResponse
    from app.security import get_current_user

    def administrator(user=Depends(get_current_user)):
        if not user.is_admin:
            raise HTTPException(403, "관리자만 API 문서에 접근할 수 있습니다.")
        return user

    @app.get("/openapi.json", include_in_schema=False)
    def schema(user=Depends(administrator)):
        return JSONResponse(app.openapi(), headers={"Cache-Control": "private, no-store"})

    @app.get("/docs", include_in_schema=False)
    def docs(request: Request, user=Depends(administrator)):
        nonce = secrets.token_urlsafe(24)
        request.scope.setdefault("state", {})["test_docs_nonce"] = nonce
        response = get_swagger_ui_html(
            openapi_url="/openapi.json", title="모여용 TEST API — 관리자",
            swagger_favicon_url="",
            swagger_ui_parameters={
                "persistAuthorization": False, "withCredentials": True,
                "tryItOutEnabled": True,
                "supportedSubmitMethods": ["get", "put", "post", "delete", "options", "head", "patch"],
            },
        )
        html = response.body.decode().replace("<script>", f'<script nonce="{nonce}">')
        return HTMLResponse(html, headers={"Cache-Control": "private, no-store"})
