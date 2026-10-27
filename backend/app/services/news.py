"""Daily news ingestion; user requests only read PostgreSQL."""
import hashlib
import html
import logging
import os
import re
import time
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from urllib.parse import urlsplit
import requests
from sqlalchemy import text
from sqlalchemy.dialects.postgresql import insert
from app.database import SessionLocal
from app.models import NewsArticle, NewsSyncRun
from zoneinfo import ZoneInfo
logger = logging.getLogger('app.news')
logger.setLevel(logging.INFO)
if not logger.handlers:
    logger.addHandler(logging.StreamHandler())
logger.propagate = False


def configured_queries():
    return list(dict.fromkeys(q.strip() for q in os.getenv('NEWS_QUERIES',
        '용인시,경기도 용인시 기흥구 뉴스').split(',') if q.strip()))[:30]


def normalize(item, query, now):
    link = item.get('originallink') or item['link']
    url = urlsplit(link)
    if url.scheme not in ('http', 'https') or not url.hostname:
        raise ValueError('Invalid article URL')
    title = re.sub(r'<[^>]*>', '', html.unescape(item['title'])).strip()
    published = parsedate_to_datetime(item['pubDate'])
    if not title or published.tzinfo is None:
        raise ValueError('Invalid article metadata')
    return dict(query=query, link=link, link_hash=hashlib.sha256(link.encode()).hexdigest(),
                title=title, published_at=published, fetched_at=now)


def collect_news(force=False):
    key, secret = os.getenv('NAVER_NEWS_CLIENT_ID'), os.getenv('NAVER_NEWS_CLIENT_SECRET')
    if not key or not secret:
        logger.warning('news_sync_missing_credentials')
        return {'status': 'missing_credentials', 'upserted': 0}
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        if not db.execute(text('SELECT pg_try_advisory_xact_lock(83172641)')).scalar():
            return {'status': 'already_running', 'upserted': 0}
        run_date = now.astimezone(ZoneInfo('Asia/Seoul')).date().isoformat()
        if not force and db.get(NewsSyncRun, run_date):
            return {'status': 'already_completed', 'upserted': 0}
        rows = []
        for query in configured_queries():
            response = requests.get('https://openapi.naver.com/v1/search/news.json',
                headers={'X-Naver-Client-Id': key, 'X-Naver-Client-Secret': secret},
                params={'query': query, 'display': 20, 'sort': 'date'}, timeout=(3, 10))
            response.raise_for_status()
            items = response.json()['items']
            if not isinstance(items, list):
                raise ValueError('Invalid provider payload')
            rows.extend(normalize(item, query, now) for item in items[:20])
        for row in rows:
            db.execute(insert(NewsArticle).values(**row).on_conflict_do_update(
                constraint='uq_news_query_link',
                set_={k: row[k] for k in ('title', 'published_at', 'fetched_at')}))
        db.query(NewsArticle).filter(NewsArticle.fetched_at < now-timedelta(days=30)).delete()
        db.merge(NewsSyncRun(run_date=run_date, completed_at=now))
        db.commit()
    logger.info('news_sync_completed upserted=%d', len(rows))
    return {'status': 'success', 'upserted': len(rows)}


def scheduled_collect_news():
    for attempt in range(3):
        try:
            return collect_news()
        except (requests.Timeout, requests.ConnectionError):
            if attempt < 2:
                time.sleep(2 ** attempt)
                continue
            logger.error('news_sync_failed error_type=NetworkError attempts=3')
        except Exception as exc:
            logger.error('news_sync_failed error_type=%s', type(exc).__name__)
        return {'status': 'failed', 'upserted': 0}


def read_news(db, query):
    rows = db.query(NewsArticle).filter(NewsArticle.query == query).order_by(
        NewsArticle.published_at.desc(), NewsArticle.id.desc()).limit(3).all()
    return [dict(id=a.id, title=a.title, link=a.link, date=a.published_at.strftime('%d %b %Y')) for a in rows]


if __name__ == '__main__':
    result = scheduled_collect_news()
    print(result)
    raise SystemExit(0 if result['status'] in ('success', 'already_running', 'already_completed') else 1)
