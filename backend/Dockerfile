FROM python:3.15-alpine3.24 AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apk upgrade --no-cache
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --upgrade pip==26.3 \
    && pip install --no-cache-dir -r requirements.txt \
    && addgroup -g 10001 app \
    && adduser -u 10001 -G app -D -H app
COPY app ./app
COPY alembic ./alembic
COPY alembic.ini .
RUN mkdir -p /app/uploads /app/private && chown -R app:app /app/uploads /app/private
USER 10001:10001
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--limit-concurrency", "100"]

FROM base AS test
USER root
RUN pip install --no-cache-dir pytest httpx
COPY tests ./tests
COPY pytest.ini .
USER 10001:10001

FROM base AS production
USER root
# Production uses PostgreSQL; keep SQLite only in the test stage.
RUN runtime_deps="$(python -c "from pathlib import Path; p=next(p for p in Path('/lib/apk/db/installed').read_text().split('\n\n') if 'P:.python-rundeps\n' in p); d=next(s[2:].split() for s in p.splitlines() if s.startswith('D:')); assert 'so:libsqlite3.so.0' in d; print(' '.join(s for s in d if s != 'so:libsqlite3.so.0'))")" \
    && apk add --no-cache --virtual .app-rundeps $runtime_deps \
    && apk del .python-rundeps \
    && rm -f /usr/local/lib/python3.12/lib-dynload/_sqlite3*.so \
    && python -m pip uninstall --yes pip \
    && rm -rf /usr/local/lib/python3.12/ensurepip
USER 10001:10001
