"""Region is chosen by the authenticated account, never by a caller-supplied query."""
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, cast
from sqlalchemy.orm import Session
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.dialects.postgresql import JSONB
from app.database import get_db
from app.models import User, Region, NewsArticle, NewsFeedback
from app.security import get_current_user, get_optional_user
from app.permissions import permission_dependency
from app.services.news import region_query, read_news

router = APIRouter(tags=["Regional news"])
TOPICS = {"CULTURE": "문화·전시", "FOOD": "먹거리", "HOBBY": "취미·체험", "GREEN": "산책·환경"}
MIN_SAMPLE = 20


@router.get("/news")
def local_news(db: Session = Depends(get_db), user: User | None = Depends(get_optional_user)):
    query = region_query(user.region.name if user else None)
    rows = read_news(db, query)
    reactions = dict(db.query(NewsFeedback.article_id, NewsFeedback.reaction).filter(
        NewsFeedback.user_id == user.id, NewsFeedback.article_id.in_([r['id'] for r in rows])).all()) if user else {}
    return [{**row, "region": query.removesuffix(" 뉴스"), "reaction": reactions.get(row['id'])} for row in rows]


class FeedbackInput(BaseModel):
    reaction: Literal["INTERESTED", "LESS"]


@router.put("/news/{article_id}/reaction")
def feedback(article_id: int, data: FeedbackInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    # Serialize against preference withdrawal, so a stale consent value cannot be reintroduced.
    user = db.query(User).filter_by(id=user.id).populate_existing().with_for_update().one()
    article = db.query(NewsArticle).filter_by(id=article_id).with_for_update(read=True, key_share=True).first()
    if article is None or article.query != region_query(user.region.name):
        raise HTTPException(404, "현재 지역의 뉴스를 찾을 수 없습니다.")
    values = dict(region_id=user.region_id, reaction=data.reaction,
        analytics_allowed=user.analytics_opt_in, updated_at=datetime.utcnow())
    db.execute(insert(NewsFeedback).values(article_id=article_id, user_id=user.id, **values)
        .on_conflict_do_update(index_elements=[NewsFeedback.article_id, NewsFeedback.user_id], set_=values))
    db.commit()
    return {"reaction": data.reaction}


@router.delete("/news/{article_id}/reaction", status_code=204)
def clear_feedback(article_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    db.query(NewsFeedback).filter_by(article_id=article_id, user_id=user.id).delete()
    db.commit()


class PreferenceInput(BaseModel):
    interests: list[Literal["CULTURE", "FOOD", "HOBBY", "GREEN"]] = Field(max_length=4)
    analytics_opt_in: bool


@router.get("/users/me/interests")
def preferences(user: User = Depends(get_current_user)):
    return {"interests": user.interests, "analytics_opt_in": user.analytics_opt_in, "topics": TOPICS}


@router.put("/users/me/interests")
def save_preferences(data: PreferenceInput, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    user = db.query(User).filter_by(id=user.id).populate_existing().with_for_update().one()
    user.interests, user.analytics_opt_in = sorted(set(data.interests)), data.analytics_opt_in
    if not data.analytics_opt_in:
        db.query(NewsFeedback).filter_by(user_id=user.id).update({"analytics_allowed": False})
    db.commit()
    return preferences(user)


@router.get("/admin/regional-interests", dependencies=[Depends(permission_dependency("analytics.read"))])
def regional_interests(db: Session = Depends(get_db)):
    # Only explicit interests; news headlines are not used to infer sensitive traits or buying intent.
    regions = db.query(Region).order_by(Region.id).all()
    rows = []
    since = datetime.utcnow()-timedelta(days=30)
    people = db.query(User.region_id, func.count(User.id)).filter(User.analytics_opt_in.is_(True), User.is_admin.is_(False))
    samples = dict(people.group_by(User.region_id).all())
    topic_counts = {key: dict(people.filter(cast(User.interests, JSONB).contains([key])).group_by(User.region_id).all()) for key in TOPICS}
    reaction_counts = {(region_id, reaction): count for region_id, reaction, count in db.query(
        NewsFeedback.region_id, NewsFeedback.reaction, func.count(func.distinct(NewsFeedback.user_id))).join(
        User, User.id == NewsFeedback.user_id).filter(NewsFeedback.analytics_allowed.is_(True),
        User.analytics_opt_in.is_(True), User.is_admin.is_(False), NewsFeedback.updated_at >= since).group_by(
        NewsFeedback.region_id, NewsFeedback.reaction).all()}
    for region in regions:
        sample = samples.get(region.id, 0)
        topics = [{"topic": key, "label": label, "count": topic_counts[key].get(region.id, 0)} for key, label in TOPICS.items()]
        # Suppress each cell; a large region does not make a one-person interest safe to disclose.
        topics = [{**t, "count": t['count'] if t['count'] >= MIN_SAMPLE else None} for t in topics]
        reactions = [(r, reaction_counts.get((region.id, r), 0)) for r in ("INTERESTED", "LESS")]
        rows.append({"region": region.name, "sample": sample if sample >= MIN_SAMPLE else None,
            "topics": topics, "news_reactions": [{"reaction": r, "participants": n if n >= MIN_SAMPLE else None} for r,n in reactions]})
    return {"minimum_sample": MIN_SAMPLE, "items": rows,
        "notice": "선택 동의한 참여자 표본입니다. 구매 의도·주민 전체 여론을 뜻하지 않습니다. 소수 표본은 공개하지 않습니다."}
