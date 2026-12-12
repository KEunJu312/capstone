from app.database import SessionLocal
from app.models import Region, User
import bcrypt

def seed_data():
    db = SessionLocal()
    
    # 1. 초기 지역 데이터 삽입
    regions = [
        "경기도 용인시 기흥구",
    ]

    for name in regions:
        exists = db.query(Region).filter(Region.name == name).first()
        if not exists:
            db.add(Region(name=name))
            print(f"지역 추가: {name}")

    db.commit()

    # 2. 초기 관리자 계정 생성 (없는 경우에만 생성)
    admin_email = "admin@test.com"
    admin_exists = db.query(User).filter(User.email == admin_email).first()
    
    if not admin_exists:
        default_region = db.query(Region).first()
        region_id = default_region.id if default_region else 1

        # bcrypt를 사용하여 비밀번호 해싱
        raw_password = "123456".encode('utf-8')
        hashed_password = bcrypt.hashpw(raw_password, bcrypt.gensalt()).decode('utf-8')

        admin_user = User(
            email=admin_email,
            password=hashed_password,
            region_id=region_id,
            is_admin=True,  # 관리자 권한 부여
            total_point=0
        )
        db.add(admin_user)
        print(f"관리자 계정 생성 완료: {admin_email} (비밀번호: 123456)")
    else:
        print(f"이미 존재하는 계정입니다: {admin_email}")

    db.commit()
    db.close()
    print("초기 데이터(지역 및 관리자) 삽입 완료!")

if __name__ == "__main__":
    seed_data()