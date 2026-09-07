from datetime import datetime
from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime
from sqlalchemy.orm import relationship
from app.database import Base

class Region(Base):
    __tablename__ = "regions"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(50), nullable=False, unique=True)  # 예: 경기도 용인시 기흥구

    # 관계 설정: 한 지역에 여러 유저, 여러 게시글이 속함
    users = relationship("User", back_populates="region")
    posts = relationship("Post", back_populates="region")


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(100), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # 관계 설정: 유저는 한 지역에 속하고, 여러 게시글을 작성할 수 있음
    region = relationship("Region", back_populates="users")
    posts = relationship("Post", back_populates="author")


class Post(Base):
    __tablename__ = "posts"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String(200), nullable=False)
    content = Column(Text, nullable=False)
    user_id = Column(Integer, ForeignKey("users.id"), nullable=False)
    region_id = Column(Integer, ForeignKey("regions.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)

    # 관계 설정: 글은 작성한 유저와 소속 지역에 매핑됨
    author = relationship("User", back_populates="posts")
    region = relationship("Region", back_populates="posts")