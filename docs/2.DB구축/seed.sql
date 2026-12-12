-- 1. 지역(동네) 기준 데이터 등록 (현재 서비스 타겟 지역)
INSERT INTO regions (id, name) 
VALUES (1, '기흥구');

-- 2. 시스템 통합 관리자 계정 세팅 
-- (비밀번호는 Bcrypt로 해싱된 더미 암호이며, region_id는 기흥구(1)에 매핑)
INSERT INTO users (email, password, nickname, login_provider, is_admin, region_id, total_point) 
VALUES (
    'admin@test.com', 
    '$2b$12$wnK.Hdqa4ZrIg0wILf3jqeEi7vVcUXR..ofWv/EcpUiIvF.k434BW', 
    '기흥구보안관', 
    'LOCAL', 
    TRUE, 
    1, 
    0
);

-- 3. 초기 시연용 포인트 상점 상품 1건 등록
INSERT INTO products (name, description, price, category, image_url, is_active)
VALUES (
    '기흥구 카페 10% 할인권', 
    '기흥구 내 제휴 카페에서 사용 가능한 쿠폰입니다.', 
    500, 
    'COUPON', 
    '/images/shop/cafe_coupon.png', 
    TRUE
);

-- 4. 초기 시연용 데일리 미션 1건 등록
INSERT INTO daily_missions (title, description, reward_points, mission_date, is_active)
VALUES (
    '기흥 호수공원 쓰레기 줍기', 
    '기흥 호수공원 산책로의 쓰레기를 줍고 인증해주세요!', 
    50, 
    '2026-09-30', 
    TRUE
);