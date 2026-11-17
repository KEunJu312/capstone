from sqlalchemy import func

from app.models import PointLog


def dragon_points(db):
    return db.query(func.sum(PointLog.amount)).filter(PointLog.amount > 0).scalar() or 0


def dragon_stage(points):
    return sum(points >= threshold for threshold in (100, 500, 2000))
