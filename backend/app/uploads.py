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


def commit_submission(db, new_file=None):
    """Roll back DB changes and remove only this request's new file on failure."""
    try:
        db.commit()
    except Exception:
        db.rollback()
        if new_file:
            from pathlib import Path
            Path(new_file).unlink(missing_ok=True)
        raise
