"""Authenticated production Swagger; reuses server-side administrator roles."""
import secrets
from fastapi import Depends, Request
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import JSONResponse
from app.dependencies import get_current_admin
from app.docs_execution import docs_execution_enabled, TEST_API_ORIGIN

SWAGGER_ASSETS = "https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.34.1"
SCRIPT_INTEGRITY = "sha384-XFYN47VzPiDY6qPtxYKg0nqUeW/upo20xf1j2SUE7gT/i35FJB4cuS/71Iegzk8Z"
STYLE_INTEGRITY = "sha384-4c3vsE5f+trhFyHrFrLM1fFGUn531NIaC7dcqEWIJdoRQJ5CkJbSuSCwXLpaS1KF"


def install_protected_docs(app):
    @app.get("/docs", include_in_schema=False, dependencies=[Depends(get_current_admin)])
    def protected_swagger(request: Request):
        executable = docs_execution_enabled() and str(request.base_url).rstrip("/") == TEST_API_ORIGIN
        nonce = secrets.token_urlsafe(32)
        # Server-only state is consumed by SecurityBoundary; caller headers cannot set it.
        request.state.swagger_nonce = nonce
        response = get_swagger_ui_html(
            openapi_url=request.scope.get("root_path", "").rstrip("/") + "/openapi.json",
            title="모여용 관리자 API 문서 · " + ("테스트 실행 가능" if executable else "조회 전용"),
            swagger_js_url=SWAGGER_ASSETS + "/swagger-ui-bundle.js",
            swagger_css_url=SWAGGER_ASSETS + "/swagger-ui.css",
            swagger_favicon_url="data:,",
            swagger_ui_parameters={"supportedSubmitMethods": ["get", "post", "put", "patch", "delete", "head", "options"] if executable else [], "validatorUrl": None,
                "persistAuthorization": False, "withCredentials": True},
        )
        html = response.body.decode()
        html = html.replace('<script src=', f'<script integrity="{SCRIPT_INTEGRITY}" crossorigin="anonymous" src=')
        html = html.replace('<link type="text/css"', f'<link integrity="{STYLE_INTEGRITY}" crossorigin="anonymous" type="text/css"')
        html = html.replace('<script>', f'<script nonce="{nonce}">')
        response.body = html.encode()
        response.headers["content-length"] = str(len(response.body))
        response.headers["Cache-Control"] = "private, no-store"
        response.headers["X-Robots-Tag"] = "noindex, nofollow, noarchive"
        return response

    @app.get("/openapi.json", include_in_schema=False, dependencies=[Depends(get_current_admin)])
    def protected_schema(request: Request):
        # OpenAPI is a document, not an API data envelope.
        request.state.raw_openapi = True
        schema = app.openapi()
        if docs_execution_enabled():
            schema = {**schema, "servers": [{"url": TEST_API_ORIGIN}]}
        return JSONResponse(schema, headers={"Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow, noarchive"})
