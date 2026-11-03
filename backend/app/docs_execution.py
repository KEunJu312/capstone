"""Explicit opt-in for the isolated test deployment; never inferred from Host."""
import os

TEST_API_ORIGIN = "https://api.moyeoyong-test.me"
TEST_WEB_ORIGIN = "https://moyeoyong-test.me"


def docs_execution_enabled():
    return (
        os.getenv("APP_ENV") == "production"
        and os.getenv("DEPLOYMENT_ENV") == "staging"
        and os.getenv("SWAGGER_TRY_IT_OUT") == "1"
        and os.getenv("BACKEND_PUBLIC_URL", "").rstrip("/") == TEST_API_ORIGIN
        and os.getenv("FRONTEND_URL", "").rstrip("/") == TEST_WEB_ORIGIN
    )
