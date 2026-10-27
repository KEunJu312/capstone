"""Only bounded image payloads may be served from the public upload directory."""
from fastapi import HTTPException
MAX_IMAGE_BYTES = 5 * 1024 * 1024


def read_image(upload):
    data = upload.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=400, detail='파일 크기는 5MB를 초과할 수 없습니다.')
    if data.startswith(b'\x89PNG\r\n\x1a\n'):
        extension = 'png'
    elif data.startswith(b'\xff\xd8\xff'):
        extension = 'jpg'
    elif data.startswith(b'RIFF') and data[8:12] == b'WEBP':
        extension = 'webp'
    else:
        raise HTTPException(status_code=400, detail='PNG, JPEG, WebP 이미지 파일만 업로드 가능합니다.')
    return data, extension


def commit_submission(db, new_file=None, old_file=None):
    """Roll back DB changes and remove only this request's new file on failure."""
    try:
        db.commit()
    except Exception:
        db.rollback()
        if new_file:
            from pathlib import Path
            Path(new_file).unlink(missing_ok=True)
        raise
    delete_certification_image(old_file)


def delete_certification_image(url):
    """Delete only generated certification names, after the DB transaction succeeds."""
    import logging
    import re
    from pathlib import Path
    if url and re.fullmatch(r"/uploads/(?:missions/)?[a-f0-9-]{32,36}\.(?:jpg|png|webp)", url):
        root = Path("uploads").resolve()
        path = (root / url.removeprefix("/uploads/")).resolve()
        if path.is_relative_to(root):
            try:
                path.unlink(missing_ok=True)
            except OSError:
                logging.getLogger(__name__).warning("certification_image_cleanup_failed")


def delete_post_image(url):
    """Only delete generated post files; never accept arbitrary paths."""
    import logging
    import re
    from pathlib import Path
    if url and re.fullmatch(r"/uploads/post_[a-f0-9]{32}\.(jpg|png)", url):
        try:
            (Path("uploads") / url.rsplit("/", 1)[1]).unlink(missing_ok=True)
        except OSError:
            logging.getLogger(__name__).warning("post_image_cleanup_failed")


def delete_profile_image(url):
    import logging
    import re
    from pathlib import Path
    if url and re.fullmatch(r"/uploads/profile_[a-f0-9]{32}\.(jpg|png)", url):
        try:
            (Path("uploads") / url.rsplit("/", 1)[1]).unlink(missing_ok=True)
        except OSError:
            logging.getLogger(__name__).warning("profile_image_cleanup_failed")
