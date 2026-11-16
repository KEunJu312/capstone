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
from sqlalchemy import text, func, select, union_all, literal, case
from app.database import SessionLocal
from app.models import NewsArticle, NewsSyncRun, NewsFeedback, NewsComment, NewsDailyStat, Region
from zoneinfo import ZoneInfo
logger = logging.getLogger('app.news')
logger.setLevel(logging.INFO)
if not logger.handlers:
    logger.addHandler(logging.StreamHandler())
logger.propagate = False


def region_query(name):
    if name and name.startswith("경기도 용인시 ") and name.rsplit(" ", 1)[-1] in ("기흥구", "수지구", "처인구"):
        return name + " 뉴스"
    return "용인시"


def configured_queries():
    defaults = '용인시,경기도 용인시 기흥구 뉴스,경기도 용인시 수지구 뉴스,경기도 용인시 처인구 뉴스'
    return defaults.split(',')


def normalize(item, query, now):
    link = item.get('originallink') or item['link']
    url = urlsplit(link)
    if url.scheme not in ('http', 'https') or not url.hostname:
        raise ValueError('Invalid article URL')
    title = re.sub(r'<[^>]*>', '', html.unescape(item['title'])).strip()
    published = parsedate_to_datetime(item['pubDate'])
    if not title or published.tzinfo is None:
        raise ValueError('Invalid article metadata')
    description = re.sub(r'<[^>]*>', '', html.unescape(item.get('description', ''))).strip()
    return dict(query=query, link=link, link_hash=hashlib.sha256(link.encode()).hexdigest(),
                title=title[:250], description=description[:300], published_at=published, fetched_at=now,
                edition_date=now.astimezone(ZoneInfo('Asia/Seoul')).date())


def source_region(query):
    return query.removesuffix(' 뉴스').rsplit(' ', 1)[-1]


def archive_edition(db, articles):
    """Persist aggregate cells only; small regional cells never enter the archive."""
    events = union_all(select(NewsFeedback.article_id.label('article_id'), NewsFeedback.user_id.label('user_id'),
        NewsFeedback.region_id.label('region_id'), NewsFeedback.reaction.label('kind')).where(NewsFeedback.reaction.in_(['LIKE', 'DISLIKE'])),
        select(NewsComment.article_id, NewsComment.user_id, NewsComment.region_id, literal('COMMENT')).where(NewsComment.deleted.is_(False))).subquery()
    measures = [func.sum(case((events.c.kind == kind, 1), else_=0)) for kind in ('LIKE', 'DISLIKE', 'COMMENT')]
    measures.append(func.count(func.distinct(events.c.user_id)))
    totals = {row[0]: row[1:] for row in db.query(events.c.article_id, *measures).group_by(events.c.article_id)}
    regional = {}
    for article_id, name, *counts in db.query(events.c.article_id, Region.name, *measures).join(
            Region, Region.id == events.c.region_id).group_by(events.c.article_id, Region.name):
        regional.setdefault(article_id, []).append((source_region(region_query(name)), counts))
    for article in articles:
        if article.edition_date is None:
            continue
        cells = [('전체', totals.get(article.id, (0, 0, 0, 0)))] + regional.get(article.id, [])
        for region, counts in cells:
            likes, dislikes, comments, participants = counts
            if region != '전체':
                likes, dislikes, comments = [v if participants >= 20 and v >= 20 else None for v in (likes, dislikes, comments)]
            db.merge(NewsDailyStat(edition_date=article.edition_date, link_hash=article.link_hash,
                source_region=source_region(article.query), participant_region=region, title=article.title, link=article.link,
                likes=likes, dislikes=dislikes, comments=comments, participants=participants if participants >= 20 else None))


def article_data(db, articles, user=None):
    ids = [a.id for a in articles]
    counts = {(a, r): n for a, r, n in db.query(NewsFeedback.article_id, NewsFeedback.reaction, func.count()).filter(
        NewsFeedback.article_id.in_(ids), NewsFeedback.reaction.in_(['LIKE'])).group_by(NewsFeedback.article_id, NewsFeedback.reaction)}
    comments = dict(db.query(NewsComment.article_id, func.count()).filter(NewsComment.article_id.in_(ids),
        NewsComment.deleted.is_(False)).group_by(NewsComment.article_id))
    reactions = dict(db.query(NewsFeedback.article_id, NewsFeedback.reaction).filter(NewsFeedback.article_id.in_(ids),
        NewsFeedback.user_id == user.id, NewsFeedback.reaction.in_(['LIKE']))) if user else {}
    return [dict(id=a.id, title=a.title, description=a.description, link=a.link, source=urlsplit(a.link).hostname,
        date=a.published_at.strftime('%d %b %Y'), published_at=a.published_at.isoformat(), region=source_region(a.query),
        like_count=counts.get((a.id, 'LIKE'), 0), comment_count=comments.get(a.id, 0), reaction=reactions.get(a.id)) for a in articles]


def active_news(db):
    now = datetime.now(timezone.utc)
    return db.query(NewsArticle).filter(NewsArticle.published_at >= now-timedelta(hours=24),
                                      NewsArticle.published_at <= now)


def expire_news(db, now=None):
    now = now or datetime.now(timezone.utc)
    expired = db.query(NewsArticle).filter(NewsArticle.published_at < now-timedelta(hours=24)).order_by(
        NewsArticle.id).with_for_update().all()
    archive_edition(db, expired)
    db.query(NewsArticle).filter(NewsArticle.id.in_([a.id for a in expired])).delete(synchronize_session=False)
    db.query(NewsSyncRun).filter(NewsSyncRun.completed_at < now-timedelta(days=365)).delete()
    return len(expired)


def collect_news(force=False, fill_missing=False):
    key, secret = os.getenv('NAVER_NEWS_CLIENT_ID'), os.getenv('NAVER_NEWS_CLIENT_SECRET')
    if not key or not secret:
        logger.warning('news_sync_missing_credentials')
        return {'status': 'missing_credentials', 'upserted': 0}
    now = datetime.now(timezone.utc)
    with SessionLocal() as db:
        if not db.execute(text('SELECT pg_try_advisory_xact_lock(83172641)')).scalar():
            return {'status': 'already_running', 'upserted': 0}
        run_date = now.astimezone(ZoneInfo('Asia/Seoul')).date().isoformat()
        # Repeated jobs must not erase today's resident conversations, even when forced.
        completed = db.get(NewsSyncRun, run_date) or db.query(NewsArticle.id).filter(
                NewsArticle.edition_date == now.astimezone(ZoneInfo('Asia/Seoul')).date()).first()
        if completed and not fill_missing:
            return {'status': 'already_completed', 'upserted': 0}
        supplement = bool(completed and fill_missing)
        existing = active_news(db).all() if supplement else []
        previous = db.query(func.max(NewsSyncRun.completed_at)).scalar()
        cutoff = max(now-timedelta(hours=24), previous) if previous and not supplement else now-timedelta(hours=24)
        def fetch(query):
            response = requests.get('https://openapi.naver.com/v1/search/news.json',
                headers={'X-Naver-Client-Id': key, 'X-Naver-Client-Secret': secret},
                params={'query': '용인 ' + source_region(query) if query != '용인시' else query,
                        'display': 100, 'sort': 'date'}, timeout=(3, 10))
            response.raise_for_status()
            items = response.json()['items']
            if not isinstance(items, list):
                raise ValueError('Invalid provider payload')
            return [normalize(item, query, now) for item in items[:100]]
        from concurrent.futures import ThreadPoolExecutor
        with ThreadPoolExecutor(max_workers=4) as pool:
            batches = list(pool.map(fetch, configured_queries()))
        rows, seen = [], {row.link_hash for row in existing}
        for batch in batches:
            selected = sum(article.query == batch[0]['query'] for article in existing) if batch else 0
            for row in sorted(batch, key=lambda r: r['published_at'], reverse=True):
                if selected >= 3:
                    break
                if not cutoff <= row['published_at'] <= now or (previous and not supplement and row['published_at'] <= previous):
                    continue
                if row['link_hash'] in seen:
                    continue
                if row['query'] == '용인시' and any(d in row['title'] for d in ('기흥구', '수지구', '처인구')):
                    continue
                seen.add(row['link_hash']); rows.append(row); selected += 1
                if selected == 3:
                    break
        if not supplement:
            old = db.query(NewsArticle).order_by(NewsArticle.id).with_for_update().all()
            archive_edition(db, old)
            db.query(NewsArticle).delete(synchronize_session=False)
        db.add_all([NewsArticle(**row) for row in rows])
        if not supplement:
            db.query(NewsDailyStat).filter(NewsDailyStat.edition_date < now.astimezone(ZoneInfo('Asia/Seoul')).date()-timedelta(days=365)).delete()
            db.query(NewsSyncRun).filter(NewsSyncRun.completed_at < now-timedelta(days=365)).delete()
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


def read_news(db, query='용인시', user=None):
    rows = active_news(db).filter(NewsArticle.query == query).order_by(
        NewsArticle.published_at.desc(), NewsArticle.id.desc()).limit(3).all()
    return article_data(db, rows, user)


if __name__ == '__main__':
    result = scheduled_collect_news()
    print(result)
    raise SystemExit(0 if result['status'] in ('success', 'already_running', 'already_completed') else 1)
