"""Focused checks for account/support security, using only an in-memory database."""
import asyncio
import json
import os
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.models import AccountChallenge, Post, Region, User, Volunteer
from app.routers import account, auth, posts, support, users, volunteers, recovery, shop
from app.security import create_access_token, hash_password


class AccountSupportFlow(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"SECRET_KEY": "isolated-test-key-please-do-not-deploy", "SMTP_HOST": "test.invalid", "SMTP_FROM": "test@example.invalid", "SMTP_USER": "", "SMTP_PASSWORD": "", "PORTONE_API_SECRET": ""})
        self.env.start()
        self.secret = patch("app.security.SECRET_KEY", os.environ["SECRET_KEY"])
        self.secret.start()
        self.sent = {}
        self.mailer = patch("app.routers.account.deliver", side_effect=lambda email, code: self.sent.update({email: code}))
        self.mailer.start()
        self.engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine)
        with self.sessions() as db:
            db.add(Region(id=1, name="경기도 용인시 기흥구"))
            for uid in (1, 2, 3):
                db.add(User(id=uid, email=f"user{uid}@example.invalid", password=hash_password("Old-password-123"), nickname=f"이웃{uid}", region_id=1, is_admin=uid == 3, login_provider="LOCAL", email_verified_at=datetime.utcnow()))
            db.add_all([Post(id=1, title="내 이야기", content="내용", user_id=1, region_id=1), Post(id=2, title="다른 이웃 이야기", content="내용", user_id=2, region_id=1)])
            db.add(Volunteer(id=1, title="이웃 활동", content="함께해요", location="공원", capacity=5,
                start_date=datetime.utcnow() - timedelta(days=1), end_date=datetime.utcnow() + timedelta(days=1), user_id=2, region_id=1))
            db.commit()
        self.app = FastAPI()
        from app.request_limits import RequestLimiter
        self.app.state.request_limiter = RequestLimiter()
        for router in (account.router, support.router, users.router, posts.router, auth.router, volunteers.router, recovery.router, shop.router):
            self.app.include_router(router)

        def database():
            with self.sessions() as db:
                yield db
        self.app.dependency_overrides[get_db] = database
        self.tokens = {uid: create_access_token({"sub": str(uid), "sv": 0}) for uid in (1, 2, 3)}

    def tearDown(self):
        self.engine.dispose()
        self.mailer.stop(); self.secret.stop(); self.env.stop()

    def verified_signup_identity(self, credential):
        from types import SimpleNamespace
        from app.account_flows import digest, issue_flow
        with self.sessions() as db:
            _, ticket = issue_flow(db, SimpleNamespace(client=None), "SIGNUP_IDENTITY_READY", credential,
                context={"credential_hash":digest(credential),"phone":"01012345678","reference":"a"*64})
            return ticket

    async def test_phone_number_can_only_change_through_identity_verification(self):
        self.assertEqual((await self.call("PATCH", "/account/profile", 1, {"phone_number": "01012345678", "country": "KR"}))[0], 400)
        self.assertIsNone((await self.call("GET", "/users/me", 1))[1]["phone_number"])
        with self.sessions() as db:
            user = db.get(User, 1)
            user.phone_number = "01012345678"; user.phone_verified_at = datetime.utcnow(); user.identity_reference_hash = "a" * 64
            db.commit()
        for number in ("01087654321", None):
            self.assertEqual((await self.call("PATCH", "/account/profile", 1, {"phone_number": number}))[0], 400)
        self.assertEqual((await self.call("PATCH", "/account/profile", 1, {"country": "KR"}))[0], 200)
        info = (await self.call("GET", "/users/me", 1))[1]
        self.assertEqual(info["phone_number"], "01012345678"); self.assertIsNotNone(info["phone_verified_at"])

    async def test_signup_email_failure_is_not_reported_as_sent(self):
        import smtplib
        with patch("app.routers.account.deliver", side_effect=smtplib.SMTPAuthenticationError(535, b"isolated failure")):
            status, result = await self.call("POST", "/auth/signup/email/request", payload={"email": "new@example.invalid"})
        self.assertEqual(status, 502); self.assertNotIn("challenge_id", result)
        with self.sessions() as db:
            row = db.query(AccountChallenge).filter_by(purpose="SIGNUP_EMAIL").one()
            self.assertIsNotNone(row.consumed_at)
        with patch.dict(os.environ, {"SMTP_USER": "sender@example.invalid", "SMTP_PASSWORD": ""}):
            self.assertFalse((await self.call("GET", "/account/verification-options"))[1]["email_enabled"])
            self.assertEqual((await self.call("POST", "/auth/signup/email/request", payload={"email": "next@example.invalid"}))[0], 503)

    async def test_signup_requires_verified_email_matching_grant_and_consent(self):
        payload = {"email": "new@example.invalid", "password": "New-password-456!", "region_id": 1, "nickname": "새이웃"}
        self.assertEqual((await self.call("POST", "/auth/signup", payload=payload))[0], 422)
        _, challenge = await self.call("POST", "/auth/signup/email/request", payload={"email": payload["email"]})
        _, confirmation = await self.call("POST", "/auth/signup/email/confirm", payload={"challenge_id": challenge["challenge_id"], "code": self.sent[payload["email"]]})
        payload.update(email_ticket=confirmation["email_ticket"], terms_accepted=True, privacy_accepted=True, policy_version="2026-10-27")
        payload["identity_ticket"] = self.verified_signup_identity(payload["email_ticket"])
        self.assertEqual((await self.call("POST", "/auth/signup", payload={**payload, "email": "different@example.invalid"}))[0], 400)
        self.assertEqual((await self.call("POST", "/auth/signup", payload={**payload, "privacy_accepted": False}))[0], 422)
        status, created = await self.call("POST", "/auth/signup", payload=payload)
        self.assertEqual(status, 201)
        self.assertEqual((await self.call("POST", "/auth/signup", payload=payload))[0], 400)
        with self.sessions() as db:
            user = db.get(User, created["id"])
            self.assertIsNotNone(user.email_verified_at); self.assertIsNotNone(user.consented_at)
            self.assertEqual(user.consent_version, "2026-10-27"); self.assertIsNotNone(user.phone_verified_at)

    async def test_residence_expiry_and_protected_actions_keep_public_browsing(self):
        import time
        for path, payload in (("/posts", {"title": "이야기", "content": "내용"}), ("/shop/products/99/buy", None), ("/volunteers/1/apply", None)):
            self.assertEqual((await self.call("POST", path, 1, payload, extra_headers={"Idempotency-Key": "residence-test-buy"}))[0], 403)

        self.assertEqual((await self.call("GET", "/posts"))[0], 200)
        with self.sessions() as db:
            user = db.get(User, 1)
            user.phone_verified_at = datetime.utcnow(); user.identity_reference_hash = "1" * 64
            user.residence_verified_at = datetime.utcnow() - timedelta(days=90); user.residence_region_id = 1; db.commit()
        self.assertFalse((await self.call("GET", "/users/me", 1))[1]["residence_valid"])
        data = {"latitude": 37.28, "longitude": 127.11, "accuracy": 30, "collected_at": time.time() * 1000, "location_accepted": True, "policy_version": "2026-10-27"}
        with patch("app.routers.regions.locate_region", return_value={"district": "기흥구"}) as locate:
            self.assertEqual((await self.call("POST", "/account/residence-verification", 1, {**data, "accuracy": 501}))[0], 422)
            self.assertEqual((await self.call("POST", "/account/residence-verification", 1, {**data, "location_accepted": False}))[0], 422)
            self.assertEqual((await self.call("POST", "/account/residence-verification", 1, {**data, "collected_at": data["collected_at"] - 121000}))[0], 400)
            locate.assert_not_called()
            locate.side_effect = HTTPException(400, "지역을 직접 선택해 주세요.")
            status, error = await self.call("POST", "/account/residence-verification", 1, data)
            self.assertEqual(status, 400); self.assertNotIn("직접 선택", error["detail"])
            locate.side_effect = None
            data["collected_at"] = time.time() * 1000  # Browser obtains a fresh sample on retry.
            self.assertEqual((await self.call("POST", "/account/residence-verification", 1, data))[0], 200)
        info = (await self.call("GET", "/users/me", 1))[1]
        self.assertTrue(info["residence_valid"])
        self.assertEqual(info["region_name"], "경기도 용인시 기흥구")
        self.assertEqual((await self.call("POST", "/posts", 1, {"title": "인증 후 작성", "content": "내용"}))[0], 200)
        with self.sessions() as db:
            user = db.get(User, 1); user.residence_region_id = 999; db.commit()
        self.assertEqual((await self.call("POST", "/posts", 1, {"title": "지역 불일치", "content": "내용"}))[0], 403)

    async def test_email_lookup_is_private_until_code_confirmation(self):
        status, known = await self.call("POST", "/account/recovery/email/request", payload={"email": "user1@example.invalid"})
        status2, unknown = await self.call("POST", "/account/recovery/email/request", payload={"email": "unknown@example.invalid"})
        self.assertEqual(status, status2); self.assertEqual(set(known), set(unknown))
        self.assertNotIn("unknown@example.invalid", self.sent)
        _, result = await self.call("POST", "/account/recovery/email/confirm", payload={"challenge_id": known["challenge_id"], "code": self.sent["user1@example.invalid"]})
        self.assertEqual(result["account"], {"email": "us***@example.invalid", "provider": "LOCAL"})
        self.assertEqual((await self.call("POST", "/account/recovery/email/confirm", payload={"challenge_id": known["challenge_id"], "code": self.sent["user1@example.invalid"]}))[0], 400)

    async def test_phone_lookup_reset_and_test_mode_do_not_bypass_identity(self):
        config = {"PORTONE_API_SECRET": "test-secret-never-deploy", "PORTONE_STORE_ID": "store-test", "PORTONE_IDENTITY_CHANNEL_KEY": "channel-test", "IDENTITY_HASH_KEY": "isolated-identity-hash-key-32-characters", "PORTONE_IDENTITY_MODE": "live", "FRONTEND_URL": "http://localhost:3000"}
        with self.sessions() as db:
            user = db.get(User, 1); user.identity_reference_hash = "a" * 64; user.phone_verified_at = datetime.utcnow(); db.commit()
        with patch.dict(os.environ, config), patch("app.routers.recovery.fetch_identity", return_value=("01012345678", "a" * 64, False)):
            _, request = await self.call("POST", "/account/recovery/phone/request", payload={"purpose": "FIND_ID"})
            self.assertEqual((await self.call("POST", "/account/recovery/phone/confirm", payload={"ticket": request["ticket"][:-1] + ("b" if request["ticket"][-1] != "b" else "c")}))[0], 400)
            _, result = await self.call("POST", "/account/recovery/phone/confirm", payload={"ticket": request["ticket"]})
            self.assertEqual(result["account"]["email"], "us***@example.invalid")
            self.assertEqual((await self.call("POST", "/account/recovery/phone/confirm", payload={"ticket": request["ticket"]}))[0], 400)
            _, request = await self.call("POST", "/account/recovery/phone/request", payload={"purpose": "RESET_PASSWORD"})
            _, result = await self.call("POST", "/account/recovery/phone/confirm", payload={"ticket": request["ticket"]})
            reset = {"ticket": result["reset_ticket"], "new_password": "Phone-reset-456!"}
            self.assertEqual((await self.call("POST", "/account/recovery/phone/reset", payload=reset))[0], 200)
            self.assertEqual((await self.call("POST", "/account/recovery/phone/reset", payload=reset))[0], 400)
            self.assertEqual((await self.call("GET", "/users/me", 1))[0], 401)
        with patch.dict(os.environ, {**config, "PORTONE_IDENTITY_MODE": "test"}), patch("app.routers.recovery.fetch_identity", return_value=(None, None, True)):
            _, request = await self.call("POST", "/account/recovery/phone/request", payload={"purpose": "RESET_PASSWORD"})
            _, result = await self.call("POST", "/account/recovery/phone/confirm", payload={"ticket": request["ticket"]})
            self.assertFalse(result["verified"]); self.assertNotIn("reset_ticket", result)

    async def test_oauth_state_new_signup_and_existing_login_use_single_use_tickets(self):
        from urllib.parse import parse_qs
        with patch.dict(os.environ, {"KAKAO_CLIENT_ID": "test-client"}), patch("app.routers.auth.provider_identity", return_value=("isolated-social-id", "소셜이웃", "social@example.test")) as provider:
            self.assertEqual((await self.call("POST", "/auth/social/signup", payload={"login_provider": "KAKAO", "social_id": "forged", "region_id": 1, "nickname": "사칭"}))[0], 422)
            await self.call("GET", "/auth/kakao/login")
            state = parse_qs(urlsplit(self.response_headers[b"location"].decode()).query)["state"][0]
            cookie = self.response_headers[b"set-cookie"].decode().split(";", 1)[0]
            await self.call("GET", "/auth/kakao/callback?code=test&state=" + state)
            self.assertIn("error=oauth_failed", self.response_headers[b"location"].decode()); provider.assert_not_called()
            await self.call("GET", "/auth/kakao/callback?code=test&state=" + state, extra_headers={"cookie": cookie})
            location = self.response_headers[b"location"].decode()
            self.assertIn("/signup?ticket=", location); self.assertNotIn("social_id", location)
            ticket = parse_qs(urlsplit(location).query)["ticket"][0]
            browser_cookie = cookie
            self.assertEqual((await self.call("POST", "/auth/social/info", payload={"ticket": ticket}))[0], 401)
            self.assertEqual((await self.call("POST", "/auth/social/info", payload={"ticket": ticket}, extra_headers={"cookie": browser_cookie}))[1]["provider"], "KAKAO")
            payload = {"ticket": ticket, "region_id": 1, "nickname": "소셜이웃", "terms_accepted": True, "privacy_accepted": True, "policy_version": "2026-10-27"}
            payload["identity_ticket"] = self.verified_signup_identity(ticket)
            self.assertEqual((await self.call("POST", "/auth/social/signup", payload=payload, extra_headers={"cookie": browser_cookie}))[0], 200)
            self.assertEqual((await self.call("POST", "/auth/social/signup", payload=payload, extra_headers={"cookie": browser_cookie}))[0], 401)
            await self.call("GET", "/auth/kakao/login")
            state = parse_qs(urlsplit(self.response_headers[b"location"].decode()).query)["state"][0]
            cookie = self.response_headers[b"set-cookie"].decode().split(";", 1)[0]
            await self.call("GET", "/auth/kakao/callback?code=test&state=" + state, extra_headers={"cookie": cookie})
            location = self.response_headers[b"location"].decode(); self.assertIn("/login#code=", location)
            ticket = parse_qs(urlsplit(location).fragment)["code"][0]
            browser_cookie = cookie
            self.assertEqual((await self.call("POST", "/auth/social/session", payload={"ticket": ticket}, extra_headers={"cookie": browser_cookie}))[0], 200)
            self.assertEqual((await self.call("POST", "/auth/social/session", payload={"ticket": ticket}, extra_headers={"cookie": browser_cookie}))[0], 401)

    async def test_portone_owner_server_validation_replay_and_duplicate_identity(self):
        config = {"PORTONE_API_SECRET": "test-secret-never-deploy", "PORTONE_STORE_ID": "store-test", "PORTONE_IDENTITY_CHANNEL_KEY": "channel-test", "IDENTITY_HASH_KEY": "isolated-identity-hash-key-32-characters", "PORTONE_IDENTITY_MODE": "live", "FRONTEND_URL": "http://localhost:3000"}
        with patch.dict(os.environ, config), patch("app.identity.requests.get") as provider:
            _, request = await self.call("POST", "/account/phone-verification", 1)
            self.assertNotIn("test-secret-never-deploy", json.dumps(request))
            vid = request["identityVerificationId"]
            payload = {"identity_verification_id": vid}
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 2, payload))[0], 400)
            provider.assert_not_called()
            result = {"id": vid, "status": "VERIFIED", "verifiedAt": datetime.utcnow().isoformat() + "Z", "channel": {"key": "channel-test", "type": "LIVE", "pgProvider": "INICIS_UNIFIED", "pgMerchantId": "production"}, "verifiedCustomer": {"phoneNumber": "01012345678", "ci": "private-ci"}}
            provider.return_value.json.return_value = result
            result["status"] = "READY"
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 400)
            result["status"] = "VERIFIED"; result["channel"]["type"] = "TEST"
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 400)
            result["channel"]["type"] = "LIVE"; result["verifiedCustomer"]["ci"] = None
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 400)
            result["verifiedCustomer"]["ci"] = "private-ci"
            status, response = await self.call("POST", "/account/phone-verification/confirm", 1, payload)
            self.assertEqual(status, 200); self.assertTrue(response["verified"])
            self.assertEqual(provider.call_args.kwargs["params"], {"storeId": "store-test"})
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 400)
            with self.sessions() as db:
                user = db.get(User, 1)
                self.assertEqual(user.phone_number, "01012345678"); self.assertIsNotNone(user.phone_verified_at)
                self.assertEqual(len(user.identity_reference_hash), 64); self.assertNotEqual(user.identity_reference_hash, "private-ci")
            _, second = await self.call("POST", "/account/phone-verification", 2)
            result["id"] = second["identityVerificationId"]
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 2, {"identity_verification_id": result["id"]}))[0], 409)

    async def test_portone_test_mode_wrong_channel_expiry_and_provider_failure(self):
        config = {"PORTONE_API_SECRET": "test-secret-never-deploy", "PORTONE_STORE_ID": "store-test", "PORTONE_IDENTITY_CHANNEL_KEY": "channel-test", "IDENTITY_HASH_KEY": "isolated-identity-hash-key-32-characters", "PORTONE_IDENTITY_MODE": "test", "FRONTEND_URL": "http://localhost:3000"}
        with patch.dict(os.environ, config), patch("app.identity.requests.get") as provider:
            _, request = await self.call("POST", "/account/phone-verification", 1)
            self.assertEqual((await self.call("POST", "/account/phone-verification", 1))[0], 429)
            vid = request["identityVerificationId"]; payload = {"identity_verification_id": vid}
            result = {"id": vid, "status": "VERIFIED", "verifiedAt": datetime.utcnow().isoformat() + "Z", "channel": {"key": "wrong", "type": "TEST", "pgProvider": "INICIS_UNIFIED"}}
            provider.return_value.json.return_value = result
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 400)
            import requests
            provider.side_effect = requests.Timeout()
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 502)
            provider.side_effect = None; result["channel"]["key"] = "channel-test"
            result["verifiedCustomer"] = {"phoneNumber": "01012345678"}
            status, response = await self.call("POST", "/account/phone-verification/confirm", 1, payload)
            self.assertEqual(status, 200); self.assertTrue(response["verified"])
            with self.sessions() as db:
                user = db.get(User, 1)
                self.assertIsNotNone(user.phone_verified_at)
                self.assertEqual(user.phone_number, "01012345678")
                self.assertEqual(user.identity_verification_method, "TEST_PHONE")
                self.assertEqual(len(user.identity_reference_hash), 64)
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 1, payload))[0], 400)
            _, duplicate = await self.call("POST", "/account/phone-verification", 3)
            result["id"] = duplicate["identityVerificationId"]
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 3, {"identity_verification_id": result["id"]}))[0], 409)
            _, request = await self.call("POST", "/account/phone-verification", 2)
            with self.sessions() as db:
                db.get(AccountChallenge, request["identityVerificationId"]).expires_at = datetime.utcnow() - timedelta(seconds=1); db.commit()
            self.assertEqual((await self.call("POST", "/account/phone-verification/confirm", 2, {"identity_verification_id": request["identityVerificationId"]}))[0], 400)

    async def call(self, method, path, user=None, payload=None, extra_headers=None):
        parsed = urlsplit(path)
        body = json.dumps(payload).encode() if payload is not None else b""
        headers = [(b"content-type", b"application/json")]
        headers.extend((key.lower().encode(), value.encode()) for key, value in (extra_headers or {}).items())
        if user:
            headers.append((b"authorization", f"Bearer {self.tokens[user]}".encode()))
        events, received = [], False

        async def receive():
            nonlocal received
            if not received:
                received = True
                return {"type": "http.request", "body": body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(event):
            events.append(event)
        await self.app({"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": method,
            "scheme": "http", "path": parsed.path, "raw_path": parsed.path.encode(), "query_string": parsed.query.encode(),
            "headers": headers, "client": ("127.0.0.1", 1234), "server": ("test", 80), "root_path": ""}, receive, send)
        status = next(event["status"] for event in events if event["type"] == "http.response.start")
        self.response_headers = dict(next(event["headers"] for event in events if event["type"] == "http.response.start"))
        content = b"".join(event.get("body", b"") for event in events if event["type"] == "http.response.body")
        return status, json.loads(content) if content else None

    async def test_private_tickets_admin_reply_and_notice_permissions(self):
        status, ticket = await self.call("POST", "/support/tickets", 1, {"category": "COUPON", "title": "쿠폰 문의", "content": "잔액 확인 요청"})
        self.assertEqual(status, 200)
        self.assertEqual((await self.call("GET", f"/support/tickets/{ticket['id']}", 2))[0], 404)
        self.assertEqual((await self.call("POST", f"/support/admin/tickets/{ticket['id']}/replies", 2, {"content": "답변"}))[0], 403)
        self.assertEqual((await self.call("POST", f"/support/admin/tickets/{ticket['id']}/replies", 3, {"content": "확인했습니다."}))[0], 200)
        _, rows = await self.call("GET", "/support/tickets", 1)
        self.assertTrue(rows[0]["unread"])
        _, detail = await self.call("GET", f"/support/tickets/{ticket['id']}", 1)
        self.assertEqual(detail["replies"][0]["content"], "확인했습니다.")
        self.assertFalse(detail["unread"])
        notice = {"title": "플랫폼 소식", "content": "변경 안내", "pinned": True}
        self.assertEqual((await self.call("POST", "/support/admin/notices", 1, notice))[0], 403)
        self.assertEqual((await self.call("POST", "/support/admin/notices", 3, notice))[0], 200)
        self.assertEqual(len((await self.call("GET", "/support/notices"))[1]), 1)

    async def test_preferences_hide_lists_and_block_interactions(self):
        self.assertEqual((await self.call("PUT", "/account/user-preferences/2", 1, {"blocked": True, "hidden": True}))[0], 200)
        _, data = await self.call("GET", "/posts", 1)
        self.assertEqual([post["id"] for post in data["items"]], [1])
        _, public = await self.call("GET", "/posts")
        self.assertEqual(len(public["items"]), 2)
        self.assertEqual((await self.call("POST", "/posts/1/comments", 2, {"content": "댓글", "is_anonymous": False}))[0], 403)
        self.assertEqual((await self.call("POST", "/posts/2/like", 1))[0], 403)
        self.assertEqual((await self.call("POST", "/volunteers/1/apply", 1))[0], 403)
        self.assertEqual((await self.call("PUT", "/account/user-preferences/1", 1, {"blocked": True}))[0], 400)
        await self.call("PUT", "/account/user-preferences/2", 1, {"blocked": False, "hidden": False})
        self.assertEqual(len((await self.call("GET", "/posts", 1))[1]["items"]), 2)

    async def test_password_reset_single_use_and_session_revocation(self):
        status, challenge = await self.call("POST", "/account/password-reset/request", payload={"email": "user1@example.invalid"})
        self.assertEqual(status, 200)
        self.assertNotIn("code", challenge)
        payload = {"challenge_id": challenge["challenge_id"], "code": self.sent["user1@example.invalid"], "new_password": "New-password-456"}
        self.assertEqual((await self.call("POST", "/account/password-reset/confirm", payload=payload))[0], 200)
        self.assertEqual((await self.call("POST", "/account/password-reset/confirm", payload=payload))[0], 400)
        self.assertEqual((await self.call("GET", "/users/me", 1))[0], 401)
        self.assertEqual((await self.call("POST", "/auth/login", payload={"email": "user1@example.invalid", "password": "New-password-456"}))[0], 200)
        self.assertEqual((await self.call("POST", "/account/password", 3, {"current_password": "Old-password-123", "new_password": "Admin-new-456!"}))[0], 200)
        self.assertEqual((await self.call("GET", "/support/admin/tickets", 3))[0], 401)

    async def test_rate_limit_attempt_limit_phone_scaffold_and_email_ownership(self):
        _, challenge = await self.call("POST", "/account/email-verification/request", 1)
        self.assertEqual((await self.call("POST", "/account/email-verification/request", 1))[0], 429)
        code = self.sent["user1@example.invalid"]
        self.assertEqual((await self.call("POST", "/account/email-verification/confirm", 2, {"challenge_id": challenge["challenge_id"], "code": code}))[0], 400)
        wrong = "000000" if code != "000000" else "111111"
        for _ in range(5):
            self.assertEqual((await self.call("POST", "/account/email-verification/confirm", 1, {"challenge_id": challenge["challenge_id"], "code": wrong}))[0], 400)
        self.assertEqual((await self.call("POST", "/account/email-verification/confirm", 1, {"challenge_id": challenge["challenge_id"], "code": code}))[0], 400)
        _, expired = await self.call("POST", "/account/email-verification/request", 2)
        with self.sessions() as db:
            db.get(AccountChallenge, expired["challenge_id"]).expires_at = datetime.utcnow() - timedelta(seconds=1)
            db.commit()
        self.assertEqual((await self.call("POST", "/account/email-verification/confirm", 2, {"challenge_id": expired["challenge_id"], "code": self.sent["user2@example.invalid"]}))[0], 400)
        self.assertEqual((await self.call("POST", "/account/phone-verification", 1))[0], 503)
        self.assertFalse((await self.call("GET", "/account/verification-options"))[1]["phone_enabled"])


if __name__ == "__main__":
    unittest.main()
