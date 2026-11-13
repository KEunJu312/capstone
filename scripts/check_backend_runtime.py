"""Exercise native libraries in the release image without network or resident data."""
import io
import importlib.util
import json
import os
import ssl
from pathlib import Path
from zoneinfo import ZoneInfo
from datetime import datetime

import bcrypt
import greenlet
import httptools
import jwt
import psycopg2
from PIL import Image
from sqlalchemy import create_engine


def main():
    assert os.getuid() == 10001, 'Release must run as the app user'
    assert importlib.util.find_spec('pip') is None and importlib.util.find_spec('ensurepip') is None
    assert importlib.util.find_spec('_sqlite3') is None
    assert not list(Path('/usr/lib').glob('libsqlite3.so*'))
    assert 'P:sqlite-libs\n' not in Path('/lib/apk/db/installed').read_text()
    assert ssl.create_default_context().cert_store_stats()['x509_ca'] > 0
    assert datetime(2026, 1, 1, tzinfo=ZoneInfo('Asia/Seoul')).utcoffset().total_seconds() == 32400
    password = b'runtime-test-only'
    assert bcrypt.checkpw(password, bcrypt.hashpw(password, bcrypt.gensalt(rounds=4)))
    key = 'runtime-test-signing-key-not-for-production'
    assert jwt.decode(jwt.encode({'sub': 'runtime'}, key, algorithm='HS256'), key, algorithms=['HS256'])['sub'] == 'runtime'
    engine = create_engine('postgresql+psycopg2://')
    assert engine.dialect.name == 'postgresql'
    engine.dispose()
    for kind in ('PNG', 'JPEG', 'WEBP'):
        stream = io.BytesIO()
        Image.new('RGB', (3, 2), '#86bdff').save(stream, format=kind)
        stream.seek(0)
        with Image.open(stream) as restored:
            restored.load()
            assert restored.size == (3, 2)
    assert greenlet.getcurrent() and psycopg2.__libpq_version__ > 0
    assert httptools.HttpRequestParser
    print(json.dumps({'uid': os.getuid(), 'sqlite_removed': True, 'installers_removed': True, 'checks': ['CA certificates', 'Korea timezone', 'bcrypt', 'JWT', 'SQLAlchemy/PostgreSQL driver', 'PNG/JPEG/WebP', 'greenlet', 'libpq', 'httptools']}, ensure_ascii=False))


if __name__ == '__main__':
    main()
