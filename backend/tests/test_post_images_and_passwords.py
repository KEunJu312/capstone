import base64
import io
import os
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException, UploadFile
from pydantic import ValidationError
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import Comment, PostLike, Region, User, Post, IssueBrief
from app.passwords import validate_password
from app.routers.account import PasswordChange, ResetConfirm
from app.routers.account import upload_profile_photo, remove_profile_photo
from app.routers.posts import save_post, with_reaction_counts
from app.schemas import PostCreate, UserCreate
from app.uploads import delete_post_image

from PIL import Image
buffer = io.BytesIO()
Image.new("RGB", (2, 2), "red").save(buffer, format="PNG")
PNG = buffer.getvalue()



class PostImagesAndPasswords(unittest.TestCase):
    def setUp(self):
        self.previous = Path.cwd()
        self.directory = tempfile.TemporaryDirectory()
        os.chdir(self.directory.name)
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.db.add(Region(id=1, name="경기도 용인시 기흥구"))
        self.user = User(id=1, email="photo@example.invalid", nickname="사진 이웃", region_id=1, is_admin=False,
            email_verified_at=datetime.utcnow(), phone_verified_at=datetime.utcnow(), identity_reference_hash="1" * 64,
            residence_verified_at=datetime.utcnow(), residence_region_id=1)
        self.db.add(self.user); self.db.commit()

    def tearDown(self):
        self.db.close(); self.engine.dispose()
        os.chdir(self.previous); self.directory.cleanup()

    def upload(self, data=PNG):
        return UploadFile(filename="untrusted-name.png", file=io.BytesIO(data))

    def test_photo_storage_comment_counts_and_safe_cleanup(self):
        post = save_post(PostCreate(title="사진 게시물", content="세로 사진도 보존합니다."), self.db, self.user, self.upload())
        stored = Path(post.image_url.lstrip("/"))
        self.assertEqual(Image.open(stored).size, (2, 2))
        self.db.add(Comment(post_id=post.id, user_id=1, content="댓글"))
        self.db.add(PostLike(post_id=post.id, user_id=1)); self.db.commit()
        row = with_reaction_counts(self.db, [post])[0]
        self.assertEqual((row.comment_count, row.like_count), (1, 1))
        private = Path("private.png"); private.write_bytes(PNG)
        delete_post_image("/uploads/../private.png")
        self.assertTrue(private.exists())
        delete_post_image(post.image_url)
        self.assertFalse(stored.exists())

    def test_invalid_format_size_permissions_and_failed_commit_leave_no_file(self):
        for data in (b"<svg></svg>", b"RIFF0000WEBP0000", PNG + b"x" * (5 * 1024 * 1024)):
            with self.assertRaises(HTTPException):
                save_post(PostCreate(title="사진", content="내용"), self.db, self.user, self.upload(data))
        with self.assertRaises(HTTPException):
            save_post(PostCreate(title="공지", content="내용", is_notice=True), self.db, self.user, self.upload())
        with patch.object(self.db, "commit", side_effect=RuntimeError("isolated failure")):
            with self.assertRaises(RuntimeError):
                save_post(PostCreate(title="사진", content="내용"), self.db, self.user, self.upload())
        self.assertEqual(list(Path("uploads").glob("*")), [])

    def test_issue_and_photo_roll_back_when_brief_commit_fails(self):
        issue = PostCreate(title="문제", content="불편", post_type="ISSUE",
                           issue_brief={"location": "공원", "observed_on": "2026-01-01"})
        with patch.object(self.db, "commit", side_effect=RuntimeError("isolated failure")):
            with self.assertRaises(RuntimeError):
                save_post(issue, self.db, self.user, self.upload())
        self.assertEqual(self.db.query(Post).count(), 0)
        self.assertEqual(self.db.query(IssueBrief).count(), 0)
        self.assertEqual(list(Path("uploads").glob("*")), [])

    def test_password_rule_is_shared_by_signup_change_and_recovery(self):
        for password in ("Valid-new-123!", "Ab1!" + "x" * 16):
            self.assertEqual(validate_password(password), password)
            UserCreate(email="test@example.invalid", password=password, region_id=1, nickname="이웃")
            PasswordChange(current_password="old", new_password=password)
            ResetConfirm(challenge_id="a" * 32, code="123456", new_password=password)
        for password in ("short1!", "a" * 21 + "1!", "lettersOnly!", "1234567890!", "Letters12345", "Password 12!", "비밀번호12345!"):
            with self.assertRaises(ValueError):
                validate_password(password)
            with self.assertRaises(ValidationError):
                UserCreate(email="test@example.invalid", password=password, region_id=1, nickname="이웃")
            with self.assertRaises(ValidationError):
                PasswordChange(current_password="old", new_password=password)
            with self.assertRaises(ValidationError):
                ResetConfirm(challenge_id="a" * 32, code="123456", new_password=password)

    def test_profile_photo_replace_remove_and_failed_commit(self):
        first = upload_profile_photo(self.upload(), self.db, self.user)["profile_image_url"]
        self.assertEqual(Image.open(first.lstrip("/")).size, (2, 2))
        second = upload_profile_photo(self.upload(), self.db, self.user)["profile_image_url"]
        self.assertFalse(Path(first.lstrip("/")).exists())
        with patch.object(self.db, "commit", side_effect=RuntimeError("isolated failure")):
            with self.assertRaises(RuntimeError):
                upload_profile_photo(self.upload(), self.db, self.user)
        self.assertEqual([p.name for p in Path("uploads").glob("*")], [Path(second).name])
        self.assertEqual(self.user.profile_image_url, second)
        for data in (b"<svg></svg>", b"RIFF0000WEBP0000", PNG + b"x" * (5 * 1024 * 1024)):
            with self.assertRaises(HTTPException):
                upload_profile_photo(self.upload(data), self.db, self.user)
        remove_profile_photo(self.db, self.user)
        self.assertIsNone(self.user.profile_image_url)
        self.assertFalse(Path(second.lstrip("/")).exists())


if __name__ == "__main__":
    unittest.main()
