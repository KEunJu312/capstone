from sqlalchemy import text, inspect
from app.database import engine

def upgrade_database():
    # 1. DB 종류에 상관없이 테이블 구조를 검사하는 만능 도구(inspect) 사용
    inspector = inspect(engine)
    
    # users 테이블의 컬럼 이름만 추출
    columns = [col['name'] for col in inspector.get_columns('users')]
    
    with engine.connect() as conn:
        # 2. is_admin 컬럼이 없을 때만 안전하게 추가 (PostgreSQL 호환 문법)
        if "is_admin" not in columns:
            print("⏳ users 테이블에 is_admin 컬럼을 추가합니다...")
            # PostgreSQL에서는 'false' 예약어를 사용합니다.
            conn.execute(text("ALTER TABLE users ADD COLUMN is_admin BOOLEAN DEFAULT false NOT NULL;"))
            print("✅ 컬럼 추가 완료!")
        else:
            print("⚡ is_admin 컬럼이 이미 존재합니다. 추가를 건너뜁니다.")

        # 3. 관리자 계정 권한 부여 (파라미터 바인딩으로 SQL 인젝션 방지)
        print("⏳ admin@test.com 계정에 관리자 권한을 부여합니다...")
        result = conn.execute(
            text("UPDATE users SET is_admin = true WHERE email = :email"),
            {"email": "admin@test.com"}
        )
        
        if result.rowcount > 0:
            print("✅ admin@test.com 관리자 권한 부여 완료!")
        else:
            print("❌ DB에 admin@test.com 계정이 없습니다. 웹에서 가입 후 다시 실행해주세요.")
            
        conn.commit()

if __name__ == "__main__":
    upgrade_database()