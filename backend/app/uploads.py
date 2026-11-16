"""Only bounded image payloads may be served from the public upload directory."""
from fastapi import HTTPException
MAX_IMAGE_BYTES = 5 * 1024 * 1024
MAX_REPORT_BYTES = 10 * 1024 * 1024


def read_report(upload):
    """Bound and check document containers; downloads stay private and are never rendered."""
    from io import BytesIO
    from pathlib import PurePosixPath
    import struct
    import zipfile
    import olefile

    extension = PurePosixPath(upload.filename or "").suffix.lower().lstrip(".")
    if extension in ("jpg", "jpeg", "png", "webp"):
        return read_image(upload)
    if extension not in ("pdf", "docx", "hwp", "hwpx"):
        raise HTTPException(400, "사진 또는 PDF·DOCX·HWP·HWPX 파일을 선택해 주세요.")
    data = upload.file.read(MAX_REPORT_BYTES + 1)
    if len(data) > MAX_REPORT_BYTES:
        raise HTTPException(400, "문서 파일 크기는 10MB를 초과할 수 없습니다.")
    try:
        if extension == "pdf":
            if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-1024:]:
                raise ValueError("Invalid PDF")
        elif extension == "hwp":
            with olefile.OleFileIO(BytesIO(data), raise_defects=olefile.DEFECT_INCORRECT) as document:
                header = document.openstream("FileHeader").read(256)
                if len(header) < 40 or header[:32].rstrip(b"\x00") != b"HWP Document File":
                    raise ValueError("Invalid HWP")
                flags = struct.unpack_from("<I", header, 36)[0]
                if flags & ((1 << 1) | (1 << 2) | (1 << 3) | (1 << 4) | (1 << 8) | (1 << 10)):
                    raise ValueError("Protected or scripted HWP")
                if not document.exists("BodyText/Section0"):
                    raise ValueError("Missing HWP body")
        else:
            with zipfile.ZipFile(BytesIO(data)) as document:
                entries = document.infolist()
                names = {entry.filename for entry in entries}
                if len(entries) > 1000 or len(names) != len(entries) or sum(e.file_size for e in entries) > 40 * 1024 * 1024:
                    raise ValueError("Archive too large")
                for entry in entries:
                    name = entry.filename.lower()
                    if entry.flag_bits & 1 or name.startswith("/") or "\\" in name or ".." in PurePosixPath(name).parts or "vbaproject" in name or "/embeddings/" in name:
                        raise ValueError("Unsafe archive entry")
                required = {"[Content_Types].xml", "word/document.xml"} if extension == "docx" else {"mimetype", "Contents/content.hpf", "Contents/section0.xml"}
                if not required <= names or document.testzip() is not None:
                    raise ValueError("Invalid document archive")
                if extension == "hwpx" and document.read("mimetype").strip() != b"application/hwp+zip":
                    raise ValueError("Invalid HWPX")
    except (OSError, ValueError, KeyError, RuntimeError, struct.error, zipfile.BadZipFile, NotImplementedError):
        raise HTTPException(400, "유효한 문서가 아닙니다. 암호·배포용 보호·매크로를 해제하거나 PDF로 저장해 주세요.") from None
    return data, extension


MAX_IMAGE_PIXELS = 20_000_000


def read_image(upload):
    from io import BytesIO
    import warnings
    from PIL import Image, ImageOps, UnidentifiedImageError

    data = upload.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(400, '파일 크기는 5MB를 초과할 수 없습니다.')
    formats = {"PNG": "png", "JPEG": "jpg", "WEBP": "webp"}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(data)) as probe:
                kind = probe.format
                if kind not in formats or probe.width * probe.height > MAX_IMAGE_PIXELS or getattr(probe, "n_frames", 1) != 1:
                    raise ValueError("Unsupported image size or format")
                probe.verify()
            with Image.open(BytesIO(data)) as source:
                source.load()
                oriented = ImageOps.exif_transpose(source)
                mode = "RGB" if kind == "JPEG" else "RGBA"
                # Copy only decoded pixels. EXIF/GPS, text, ICC and appended data are discarded.
                clean = Image.new(mode, oriented.size)
                clean.paste(oriented.convert(mode))
                output = BytesIO()
                clean.save(output, format=kind)
                encoded = output.getvalue()
                if len(encoded) > MAX_IMAGE_BYTES:
                    raise ValueError("Encoded image too large")
                return encoded, formats[kind]
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError,
            Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise HTTPException(400, '유효한 단일 PNG·JPEG·WebP 이미지(2천만 화소 이하)를 업로드해 주세요.') from None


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
    if url and re.fullmatch(r"/uploads/(?:(?:missions/)?[a-f0-9-]{32,36}\.(?:jpg|png|webp)|reports/[a-f0-9-]{32,36}\.(?:pdf|docx|hwp|hwpx))", url):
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
