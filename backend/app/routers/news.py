"""Daily editions: viewing filters never restrict participation from other districts."""
from datetime import date, datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel
from sqlalchemy import case, func, or_
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert
from app.database import get_db
from app.models import User, NewsArticle, NewsFeedback, NewsComment, NewsDailyStat, NewsSyncRun
from app.schemas import CommentCreate
from app.security import get_current_user, get_optional_user, require_community_access
from app.permissions import permission_dependency, has_permission
from app.services.news import region_query, read_news, article_data, active_news
from app.services.comments import comment_page, comment_data, reply_parent, remove_comment
from app.services.withdrawals import workbook_bytes

router = APIRouter(tags=["Regional news"])


@router.get('/news')
def local_news(db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)):
    return read_news(db, '용인시', user)


@router.get('/news/board')
def board(district: Literal['기흥구', '수지구', '처인구'] | None = None,
          search: str = Query('', max_length=100),
          db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)):
    query = active_news(db)
    if district:
        query = query.filter(NewsArticle.query.in_(['용인시', region_query('경기도 용인시 ' + district)]))
    if search.strip():
        query = query.filter(or_(NewsArticle.title.icontains(search.strip(), autoescape=True),
                                 NewsArticle.description.icontains(search.strip(), autoescape=True)))
    articles = query.order_by(case((NewsArticle.query == '용인시', 0), else_=1), NewsArticle.query,
        NewsArticle.published_at.desc(), NewsArticle.id.desc()).limit(12).all()
    latest_run = db.query(func.max(NewsSyncRun.run_date)).scalar()
    edition = date.fromisoformat(latest_run) if latest_run else db.query(func.max(NewsArticle.edition_date)).scalar()
    now = datetime.now(ZoneInfo('Asia/Seoul'))
    refresh = now.replace(hour=8, minute=0, second=0, microsecond=0)
    return dict(items=article_data(db, articles, user), edition_date=edition,
        delayed=now >= refresh and (edition is None or edition < now.date()))


def locked_article(db, article_id):
    article = active_news(db).filter_by(id=article_id).with_for_update(read=True, key_share=True).first()
    if not article:
        raise HTTPException(404, '새 뉴스로 갱신되어 이 기사는 더 이상 제공되지 않습니다. 목록을 새로 불러와 주세요.')
    return article


class FeedbackInput(BaseModel):
    reaction: Literal['LIKE']


@router.put('/news/{article_id}/reaction')
def feedback(article_id: int, data: FeedbackInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    user = db.query(User).filter_by(id=user.id).populate_existing().with_for_update().one()
    locked_article(db, article_id)
    values = dict(region_id=user.region_id, reaction=data.reaction, analytics_allowed=False, updated_at=datetime.utcnow())
    db.execute(insert(NewsFeedback).values(article_id=article_id, user_id=user.id, **values)
        .on_conflict_do_update(index_elements=[NewsFeedback.article_id, NewsFeedback.user_id], set_=values))
    count = db.query(func.count()).select_from(NewsFeedback).filter_by(article_id=article_id, reaction='LIKE').scalar()
    db.commit()
    return {'reaction': data.reaction, 'like_count': count}


@router.delete('/news/{article_id}/reaction', status_code=204)
def clear_feedback(article_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    locked_article(db, article_id)
    db.query(NewsFeedback).filter_by(article_id=article_id, user_id=user.id).delete()
    db.commit()


@router.get('/news/{article_id}/comment-page')
def comments(article_id: int, page: int = Query(1, ge=1, le=100000), focus_id: int | None = Query(None, ge=1), db: Session = Depends(get_db),
             user: User | None = Depends(get_optional_user)):
    locked_article(db, article_id)
    return comment_page(db, NewsComment, NewsComment.article_id, article_id, user, page, focus_id)


@router.post('/news/{article_id}/comments')
def add_comment(article_id: int, data: CommentCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_community_access(user)
    locked_article(db, article_id)
    parent = reply_parent(db, NewsComment, NewsComment.article_id, article_id, data.parent_id, user)
    if data.is_anonymous:
        raise HTTPException(422, '뉴스 댓글은 닉네임으로 작성합니다.')
    comment = NewsComment(article_id=article_id, user_id=user.id, region_id=user.region_id, content=data.content,
        parent_id=data.parent_id)
    db.add(comment); db.commit(); db.refresh(comment)
    return comment_data(comment, user, parent)


@router.delete('/news/{article_id}/comments/{comment_id}', status_code=204)
def delete_comment(article_id: int, comment_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    locked_article(db, article_id)
    comment = db.query(NewsComment).filter_by(id=comment_id, article_id=article_id).with_for_update().first()
    if not comment:
        raise HTTPException(404, '댓글을 찾을 수 없습니다.')
    if comment.user_id != user.id and not has_permission(user, 'posts.moderate'):
        raise HTTPException(403, '삭제 권한이 없습니다.')
    remove_comment(db, NewsComment, comment)
    db.commit()


def analytics_rows(db, start, end):
    today = datetime.now(ZoneInfo('Asia/Seoul')).date()
    start, end = start or today-timedelta(days=30), end or today
    if start > end or (end-start).days > 365:
        raise HTTPException(422, '조회 기간은 시작일 이후 최대 365일로 지정해주세요.')
    return db.query(NewsDailyStat).filter(NewsDailyStat.edition_date >= max(start, today-timedelta(days=365)),
        NewsDailyStat.edition_date <= end).order_by(NewsDailyStat.edition_date.desc(), NewsDailyStat.likes.desc().nullslast(),
        NewsDailyStat.comments.desc().nullslast(), NewsDailyStat.title, NewsDailyStat.participant_region)


@router.get('/admin/news/analytics', dependencies=[Depends(permission_dependency('analytics.read'))])
def analytics(start: date | None = None, end: date | None = None, db: Session = Depends(get_db)):
    query = analytics_rows(db, start, end)
    fields = ('edition_date', 'title', 'link', 'source_region', 'participant_region', 'likes', 'comments', 'participants')
    return dict(items=[{k: getattr(row, k) for k in fields} for row in query.limit(100)], total=query.count(),
        minimum_sample=20, retention_days=365,
        notice='갱신이 끝난 뉴스의 집계입니다. 지역별 소수 표본은 숨깁니다. 개인 성향·구매 의도·주민 전체 여론을 뜻하지 않습니다.')


@router.get('/admin/news/analytics/export', dependencies=[Depends(permission_dependency('analytics.read'))])
def export_analytics(start: date | None = None, end: date | None = None, db: Session = Depends(get_db)):
    rows = [['뉴스 날짜', '제목', '원문 링크', '기사 지역', '참여자 지역', '좋아요', '댓글', '참여 인원']]
    rows += [[str(r.edition_date), r.title, r.link, r.source_region, r.participant_region,
        *[v if v is not None else '표본 부족' for v in (r.likes, r.comments, r.participants)]] for r in analytics_rows(db, start, end)]
    return Response(workbook_bytes(rows, sheet_name='지역 뉴스 반응'), media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        headers={'Content-Disposition': 'attachment; filename="news-reactions.xlsx"', 'Cache-Control': 'no-store'})
