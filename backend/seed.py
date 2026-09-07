from app.database import SessionLocal
from app.models import Region

def seed_data():
    db = SessionLocal()
    regions = [
        "경기도 용인시 기흥구",
    ]

    for name in regions:
        exists = db.query(Region).filter(Region.name == name).first()
        if not exists:
            db.add(Region(name=name))
            print(f"지역 추가: {name}")

    db.commit()
    db.close()
    print("초기 지역 데이터 삽입 완료!")

if __name__ == "__main__":
    seed_data()