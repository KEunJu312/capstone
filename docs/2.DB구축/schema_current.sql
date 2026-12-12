-- 모여용 현재 모델 기준 PostgreSQL 16 DDL
-- 작성일: 2026-12-11 / 원격 기준: f97b1d94078eca4e7aead9f681e1e7c1ae8abdd5
-- 모델 SHA256: ffdf093e9e62f5deae0fb45c67729fcf96e1d999531d56aaa12077400584535e
-- Alembic 최신 revision: a127_pet_appearance (참고용; 이력 테이블 생성/stamp 안 함)
-- 테이블 43개. 빈 public 스키마 초기 생성용; 기존 DB 갱신용 아님.
-- 기존 DB 업데이트는 Alembic migration을 사용한다.
-- ORM의 Python default/onupdate는 SQL DEFAULT가 아니므로 이 스크립트에 추가하지 않는다.
-- seed 데이터, 계정/권한, 운영 DB 데이터는 포함하지 않는다.
-- 실제 운영 DB에서 추출한 dump가 아니라 현재 모델의 선언이다.

BEGIN;
SET LOCAL search_path TO public;

CREATE TABLE regions (
	id SERIAL NOT NULL, 
	name VARCHAR NOT NULL, 
	PRIMARY KEY (id), 
	UNIQUE (name)
);

CREATE INDEX ix_regions_id ON regions (id);

CREATE TABLE products (
	id SERIAL NOT NULL, 
	name VARCHAR, 
	description VARCHAR, 
	price INTEGER, 
	image_url VARCHAR, 
	category VARCHAR, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_products_name ON products (name);

CREATE INDEX ix_products_id ON products (id);

CREATE TABLE notifications (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	message VARCHAR, 
	is_read BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	link VARCHAR, 
	dedupe_key VARCHAR(160), 
	PRIMARY KEY (id), 
	UNIQUE (dedupe_key)
);

CREATE INDEX ix_notifications_id ON notifications (id);

CREATE INDEX ix_notifications_user_id ON notifications (user_id);

CREATE TABLE issue_histories (
	id SERIAL NOT NULL, 
	post_id INTEGER, 
	status VARCHAR, 
	admin_memo VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_issue_histories_post_id ON issue_histories (post_id);

CREATE INDEX ix_issue_histories_id ON issue_histories (id);

CREATE TABLE reports (
	id SERIAL NOT NULL, 
	post_id INTEGER, 
	user_id INTEGER, 
	reason VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	status VARCHAR, 
	admin_memo VARCHAR, 
	processed_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_reports_post_id ON reports (post_id);

CREATE INDEX ix_reports_id ON reports (id);

CREATE INDEX ix_reports_user_id ON reports (user_id);

CREATE TABLE issue_follows (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	post_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	reminder_opt_in BOOLEAN DEFAULT 'false' NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_issue_follow_user_post UNIQUE (user_id, post_id)
);

CREATE INDEX ix_issue_follows_user_id ON issue_follows (user_id);

CREATE INDEX ix_issue_follows_id ON issue_follows (id);

CREATE INDEX ix_issue_follows_post_id ON issue_follows (post_id);

CREATE TABLE daily_missions (
	id SERIAL NOT NULL, 
	title VARCHAR NOT NULL, 
	description VARCHAR NOT NULL, 
	reward_points INTEGER, 
	mission_date VARCHAR NOT NULL, 
	scheduled_publish_at TIMESTAMP WITHOUT TIME ZONE, 
	is_active BOOLEAN, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_daily_mission_date UNIQUE (mission_date)
);

CREATE INDEX ix_daily_missions_id ON daily_missions (id);

CREATE INDEX ix_daily_missions_mission_date ON daily_missions (mission_date);

CREATE TABLE news_articles (
	id SERIAL NOT NULL, 
	query VARCHAR(200) NOT NULL, 
	link TEXT NOT NULL, 
	link_hash VARCHAR(64) NOT NULL, 
	title TEXT NOT NULL, 
	published_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	fetched_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	edition_date DATE, 
	description TEXT DEFAULT '' NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_news_query_link UNIQUE (query, link_hash)
);

CREATE INDEX ix_news_articles_query ON news_articles (query);

CREATE INDEX ix_news_articles_query_published_at_id ON news_articles (query, published_at, id);

CREATE INDEX ix_news_articles_edition_date ON news_articles (edition_date);

CREATE TABLE news_sync_runs (
	run_date VARCHAR(10) NOT NULL, 
	completed_at TIMESTAMP WITH TIME ZONE NOT NULL, 
	PRIMARY KEY (run_date)
);

CREATE TABLE auth_grants (
	token_hash VARCHAR(64) NOT NULL, 
	purpose VARCHAR(16) NOT NULL, 
	browser_hash VARCHAR(64) NOT NULL, 
	payload TEXT NOT NULL, 
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (token_hash)
);

CREATE INDEX ix_auth_grants_expires_at ON auth_grants (expires_at);

CREATE TABLE withdrawals (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	account_label VARCHAR(300) NOT NULL, 
	login_provider VARCHAR(16) NOT NULL, 
	email_hash VARCHAR(64), 
	social_hash VARCHAR(64), 
	identity_hash VARCHAR(64), 
	reason VARCHAR(24) NOT NULL, 
	detail VARCHAR(500) NOT NULL, 
	withdrawn_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	rejoin_available_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id)
);

CREATE INDEX ix_withdrawals_email_hash ON withdrawals (email_hash);

CREATE INDEX ix_withdrawals_rejoin_available_at ON withdrawals (rejoin_available_at);

CREATE INDEX ix_withdrawals_identity_hash ON withdrawals (identity_hash);

CREATE INDEX ix_withdrawals_social_hash ON withdrawals (social_hash);

CREATE TABLE security_windows (
	key VARCHAR(64) NOT NULL, 
	count INTEGER NOT NULL, 
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (key)
);

CREATE INDEX ix_security_windows_expires_at ON security_windows (expires_at);

CREATE TABLE news_daily_stats (
	edition_date DATE NOT NULL, 
	link_hash VARCHAR(64) NOT NULL, 
	source_region VARCHAR(20) NOT NULL, 
	participant_region VARCHAR(20) NOT NULL, 
	title TEXT NOT NULL, 
	link TEXT NOT NULL, 
	likes INTEGER, 
	dislikes INTEGER, 
	comments INTEGER, 
	participants INTEGER, 
	PRIMARY KEY (edition_date, link_hash, source_region, participant_region)
);

CREATE TABLE api_metrics (
	hour TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	method VARCHAR(10) NOT NULL, 
	route VARCHAR(200) NOT NULL, 
	status INTEGER NOT NULL, 
	count INTEGER NOT NULL, 
	total_ms FLOAT NOT NULL, 
	max_ms FLOAT NOT NULL, 
	PRIMARY KEY (hour, method, route, status)
);

CREATE TABLE users (
	id SERIAL NOT NULL, 
	email VARCHAR, 
	social_email VARCHAR(254), 
	password VARCHAR, 
	region_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	total_point INTEGER, 
	nickname VARCHAR, 
	profile_image_url VARCHAR, 
	pet_appearance INTEGER, 
	nickname_updated_at TIMESTAMP WITHOUT TIME ZONE, 
	phone_number VARCHAR(32), 
	country VARCHAR(2) DEFAULT 'KR' NOT NULL, 
	phone_verified_at TIMESTAMP WITHOUT TIME ZONE, 
	email_verified_at TIMESTAMP WITHOUT TIME ZONE, 
	identity_reference_hash VARCHAR(64), 
	identity_verification_method VARCHAR(20), 
	session_version INTEGER DEFAULT '0' NOT NULL, 
	residence_verified_at TIMESTAMP WITHOUT TIME ZONE, 
	residence_region_id INTEGER, 
	consented_at TIMESTAMP WITHOUT TIME ZONE, 
	consent_version VARCHAR(32), 
	location_consent_version VARCHAR(32), 
	login_provider VARCHAR NOT NULL, 
	social_id VARCHAR, 
	is_admin BOOLEAN NOT NULL, 
	staff_role VARCHAR(20) DEFAULT 'RESIDENT' NOT NULL, 
	interests JSON DEFAULT '[]' NOT NULL, 
	analytics_opt_in BOOLEAN DEFAULT 'false' NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_users_pet_appearance CHECK (pet_appearance BETWEEN 0 AND 3), 
	CONSTRAINT ck_users_staff_role CHECK (staff_role IN ('RESIDENT','MODERATOR','COORDINATOR','SUPPORT','ANALYST','SHOP_MANAGER')), 
	FOREIGN KEY(region_id) REFERENCES regions (id)
);

CREATE UNIQUE INDEX uq_users_identity_reference_hash ON users (identity_reference_hash);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE UNIQUE INDEX uq_users_verified_phone ON users (phone_number) WHERE phone_verified_at IS NOT NULL;

CREATE UNIQUE INDEX ix_users_social_id ON users (social_id);

CREATE INDEX ix_users_id ON users (id);

CREATE TABLE posts (
	id SERIAL NOT NULL, 
	title VARCHAR NOT NULL, 
	content TEXT NOT NULL, 
	image_url VARCHAR, 
	user_id INTEGER NOT NULL, 
	region_id INTEGER NOT NULL, 
	admin_memo VARCHAR, 
	post_type VARCHAR, 
	issue_status VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	is_notice BOOLEAN, 
	is_anonymous BOOLEAN, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(region_id) REFERENCES regions (id)
);

CREATE INDEX ix_posts_id ON posts (id);

CREATE TABLE volunteers (
	id SERIAL NOT NULL, 
	title VARCHAR NOT NULL, 
	content TEXT NOT NULL, 
	location VARCHAR NOT NULL, 
	service_category VARCHAR(24) DEFAULT 'OTHER' NOT NULL, 
	location_address VARCHAR(300), 
	latitude FLOAT, 
	longitude FLOAT, 
	capacity INTEGER NOT NULL, 
	start_date TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	end_date TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	activity_type VARCHAR, 
	reward_point INTEGER, 
	reward_policy VARCHAR(16) DEFAULT 'LEGACY' NOT NULL, 
	expected_minutes INTEGER, 
	reward_budget INTEGER DEFAULT '0' NOT NULL, 
	reward_spent INTEGER DEFAULT '0' NOT NULL, 
	reward_review_note VARCHAR(500), 
	reward_approved_at TIMESTAMP WITHOUT TIME ZONE, 
	reward_approved_by INTEGER, 
	status VARCHAR, 
	user_id INTEGER NOT NULL, 
	region_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	issue_id INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(reward_approved_by) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(region_id) REFERENCES regions (id)
);

CREATE INDEX ix_volunteers_id ON volunteers (id);

CREATE TABLE point_histories (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	amount INTEGER NOT NULL, 
	description VARCHAR NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_point_histories_id ON point_histories (id);

CREATE TABLE purchases (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	product_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	is_used BOOLEAN, 
	total_amount INTEGER, 
	remaining_balance INTEGER, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	FOREIGN KEY(product_id) REFERENCES products (id)
);

CREATE INDEX ix_purchases_id ON purchases (id);

CREATE TABLE private_messages (
	id SERIAL NOT NULL, 
	sender_id INTEGER NOT NULL, 
	recipient_id INTEGER NOT NULL, 
	sender_name VARCHAR(100) NOT NULL, 
	recipient_name VARCHAR(100) NOT NULL, 
	is_anonymous BOOLEAN NOT NULL, 
	content VARCHAR(2000) NOT NULL, 
	request_key VARCHAR(36) NOT NULL, 
	request_hash VARCHAR(64) NOT NULL, 
	is_read BOOLEAN NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_message_sender_request UNIQUE (sender_id, request_key), 
	CONSTRAINT ck_message_different_users CHECK (sender_id <> recipient_id), 
	FOREIGN KEY(sender_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(recipient_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_message_recipient_created ON private_messages (recipient_id, created_at, id);

CREATE INDEX ix_message_sender_created ON private_messages (sender_id, created_at, id);

CREATE TABLE mission_verifications (
	id SERIAL NOT NULL, 
	mission_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	photo_url VARCHAR NOT NULL, 
	mission_date VARCHAR NOT NULL, 
	submitted_at TIMESTAMP WITHOUT TIME ZONE, 
	status VARCHAR, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	reviewed_by INTEGER, 
	reject_reason VARCHAR, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_user_mission_date UNIQUE (user_id, mission_id, mission_date), 
	FOREIGN KEY(mission_id) REFERENCES daily_missions (id), 
	FOREIGN KEY(user_id) REFERENCES users (id), 
	FOREIGN KEY(reviewed_by) REFERENCES users (id)
);

CREATE INDEX ix_mission_verifications_id ON mission_verifications (id);

CREATE TABLE point_logs (
	id SERIAL NOT NULL, 
	user_id INTEGER, 
	amount INTEGER, 
	description VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_point_logs_id ON point_logs (id);

CREATE TABLE account_challenges (
	id VARCHAR(64) NOT NULL, 
	user_id INTEGER, 
	target_hash VARCHAR(64) NOT NULL, 
	request_hash VARCHAR(64) NOT NULL, 
	purpose VARCHAR(24) NOT NULL, 
	code_hash VARCHAR(64) NOT NULL, 
	attempts INTEGER NOT NULL, 
	expires_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	consumed_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	context JSON, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_account_challenges_target_hash ON account_challenges (target_hash);

CREATE INDEX ix_account_challenges_request_hash ON account_challenges (request_hash);

CREATE TABLE user_preferences (
	owner_id INTEGER NOT NULL, 
	target_id INTEGER NOT NULL, 
	blocked BOOLEAN NOT NULL, 
	hidden BOOLEAN NOT NULL, 
	PRIMARY KEY (owner_id, target_id), 
	FOREIGN KEY(owner_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(target_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE platform_notices (
	id SERIAL NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	content TEXT NOT NULL, 
	pinned BOOLEAN NOT NULL, 
	author_id INTEGER, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE TABLE support_tickets (
	id SERIAL NOT NULL, 
	user_id INTEGER NOT NULL, 
	category VARCHAR(32) NOT NULL, 
	title VARCHAR(200) NOT NULL, 
	content TEXT NOT NULL, 
	status VARCHAR(16) NOT NULL, 
	user_read_at TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_support_tickets_user_id ON support_tickets (user_id);

CREATE TABLE idempotency_records (
	user_id INTEGER NOT NULL, 
	key VARCHAR(128) NOT NULL, 
	request_hash VARCHAR(64) NOT NULL, 
	response_json TEXT NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (user_id, key), 
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE TABLE news_feedback (
	article_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	region_id INTEGER NOT NULL, 
	reaction VARCHAR(20) NOT NULL, 
	analytics_allowed BOOLEAN DEFAULT 'false' NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (article_id, user_id), 
	CONSTRAINT ck_news_feedback_reaction CHECK (reaction IN ('INTERESTED','LESS','LIKE','DISLIKE')), 
	FOREIGN KEY(article_id) REFERENCES news_articles (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(region_id) REFERENCES regions (id)
);

CREATE INDEX ix_news_feedback_region_updated ON news_feedback (region_id, updated_at);

CREATE INDEX ix_news_feedback_user ON news_feedback (user_id);

CREATE TABLE news_comments (
	id SERIAL NOT NULL, 
	article_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	region_id INTEGER NOT NULL, 
	content VARCHAR(1000) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	parent_id INTEGER, 
	deleted BOOLEAN DEFAULT 'false' NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(article_id) REFERENCES news_articles (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(region_id) REFERENCES regions (id), 
	FOREIGN KEY(parent_id) REFERENCES news_comments (id) ON DELETE SET NULL
);

CREATE INDEX ix_news_comments_article_id ON news_comments (article_id);

CREATE INDEX ix_news_comments_parent_id ON news_comments (parent_id);

CREATE INDEX ix_news_comments_user_id ON news_comments (user_id);

CREATE TABLE role_audits (
	id SERIAL NOT NULL, 
	actor_id INTEGER, 
	target_id INTEGER, 
	previous_role VARCHAR(20) NOT NULL, 
	new_role VARCHAR(20) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(actor_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(target_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_role_audits_created_at ON role_audits (created_at);

CREATE TABLE pipeline_jobs (
	id SERIAL NOT NULL, 
	kind VARCHAR(30) NOT NULL, 
	job_key VARCHAR(100) NOT NULL, 
	status VARCHAR(20) NOT NULL, 
	requested_by INTEGER, 
	attempts INTEGER NOT NULL, 
	available_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	locked_until TIMESTAMP WITHOUT TIME ZONE, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	completed_at TIMESTAMP WITHOUT TIME ZONE, 
	result_count INTEGER NOT NULL, 
	error_code VARCHAR(80), 
	PRIMARY KEY (id), 
	CONSTRAINT ck_pipeline_status CHECK (status IN ('PENDING','RUNNING','SUCCEEDED','FAILED')), 
	UNIQUE (job_key), 
	FOREIGN KEY(requested_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_pipeline_ready ON pipeline_jobs (status, available_at);

CREATE TABLE issue_review_versions (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	revision INTEGER NOT NULL, 
	user_id INTEGER, 
	editor_role VARCHAR(20) NOT NULL, 
	fingerprint VARCHAR(64) NOT NULL, 
	payload JSON NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_issue_review_revision UNIQUE (post_id, revision), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_issue_review_versions_post_id ON issue_review_versions (post_id);

CREATE INDEX ix_issue_review_versions_user_id ON issue_review_versions (user_id);

CREATE TABLE issue_outcomes (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER, 
	result VARCHAR(20) NOT NULL, 
	action TEXT NOT NULL, 
	before TEXT NOT NULL, 
	after TEXT NOT NULL, 
	observed_on DATE NOT NULL, 
	next_check_on DATE, 
	volunteer_id INTEGER, 
	evidence_url VARCHAR(2000), 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL, 
	FOREIGN KEY(volunteer_id) REFERENCES volunteers (id) ON DELETE SET NULL
);

CREATE INDEX ix_issue_outcomes_user_id ON issue_outcomes (user_id);

CREATE INDEX ix_issue_outcomes_post_id ON issue_outcomes (post_id);

CREATE TABLE issue_briefs (
	post_id INTEGER NOT NULL, 
	location VARCHAR(200) NOT NULL, 
	observed_on DATE NOT NULL, 
	affected TEXT NOT NULL, 
	desired_change TEXT NOT NULL, 
	success_criterion TEXT DEFAULT '' NOT NULL, 
	revision INTEGER NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (post_id), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE
);

CREATE TABLE issue_contributions (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	kind VARCHAR(20) NOT NULL, 
	content TEXT NOT NULL, 
	observed_on DATE, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_issue_contribution_account_kind UNIQUE (post_id, user_id, kind), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_issue_contributions_post_id ON issue_contributions (post_id);

CREATE TABLE comments (
	id SERIAL NOT NULL, 
	content TEXT NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	is_anonymous BOOLEAN, 
	parent_id INTEGER, 
	deleted BOOLEAN DEFAULT 'false' NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(parent_id) REFERENCES comments (id) ON DELETE SET NULL
);

CREATE INDEX ix_comments_post_created ON comments (post_id, created_at, id);

CREATE INDEX ix_comments_parent_id ON comments (parent_id);

CREATE INDEX ix_comments_id ON comments (id);

CREATE TABLE post_likes (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT uix_post_user_like UNIQUE (post_id, user_id), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_post_likes_id ON post_likes (id);

CREATE TABLE volunteer_applications (
	id SERIAL NOT NULL, 
	volunteer_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	status VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uix_vol_user_app UNIQUE (volunteer_id, user_id), 
	FOREIGN KEY(volunteer_id) REFERENCES volunteers (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_volunteer_applications_id ON volunteer_applications (id);

CREATE TABLE volunteer_certifications (
	id SERIAL NOT NULL, 
	volunteer_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	content TEXT NOT NULL, 
	image_url VARCHAR, 
	status VARCHAR, 
	created_at TIMESTAMP WITHOUT TIME ZONE, 
	reject_reason VARCHAR, 
	revision INTEGER DEFAULT '1' NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE, 
	reward_processed BOOLEAN DEFAULT 'false' NOT NULL, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	resubmission_deadline TIMESTAMP WITHOUT TIME ZONE, 
	activity_started_at TIMESTAMP WITHOUT TIME ZONE, 
	activity_ended_at TIMESTAMP WITHOUT TIME ZONE, 
	break_minutes INTEGER DEFAULT '0' NOT NULL, 
	awarded_points INTEGER, 
	PRIMARY KEY (id), 
	CONSTRAINT uix_vol_user_cert UNIQUE (volunteer_id, user_id), 
	FOREIGN KEY(volunteer_id) REFERENCES volunteers (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_volunteer_certifications_id ON volunteer_certifications (id);

CREATE INDEX ix_certification_user_time ON volunteer_certifications (user_id, activity_started_at, activity_ended_at);

CREATE TABLE support_replies (
	id SERIAL NOT NULL, 
	ticket_id INTEGER NOT NULL, 
	author_id INTEGER, 
	content TEXT NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(ticket_id) REFERENCES support_tickets (id) ON DELETE CASCADE, 
	FOREIGN KEY(author_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_support_replies_ticket_id ON support_replies (ticket_id);

CREATE TABLE volunteer_comments (
	id SERIAL NOT NULL, 
	volunteer_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	content VARCHAR(1000) NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	parent_id INTEGER, 
	deleted BOOLEAN DEFAULT 'false' NOT NULL, 
	PRIMARY KEY (id), 
	FOREIGN KEY(volunteer_id) REFERENCES volunteers (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(parent_id) REFERENCES volunteer_comments (id) ON DELETE SET NULL
);

CREATE INDEX ix_volunteer_comments_user_id ON volunteer_comments (user_id);

CREATE INDEX ix_volunteer_comments_parent_id ON volunteer_comments (parent_id);

CREATE INDEX ix_volunteer_comments_volunteer_id ON volunteer_comments (volunteer_id);

CREATE TABLE issue_submissions (
	id SERIAL NOT NULL, 
	post_id INTEGER NOT NULL, 
	user_id INTEGER, 
	stage VARCHAR(20) NOT NULL, 
	agency VARCHAR(100) NOT NULL, 
	recorded_on DATE NOT NULL, 
	summary TEXT NOT NULL, 
	created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	PRIMARY KEY (id), 
	CONSTRAINT ck_submission_stage CHECK (stage IN ('SUBMITTED','RESPONDED','FOLLOW_UP')), 
	FOREIGN KEY(post_id) REFERENCES posts (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_issue_submissions_post_id ON issue_submissions (post_id);

CREATE INDEX ix_issue_submissions_user_id ON issue_submissions (user_id);

CREATE TABLE issue_outcome_checks (
	id SERIAL NOT NULL, 
	outcome_id INTEGER NOT NULL, 
	user_id INTEGER NOT NULL, 
	result VARCHAR(20) NOT NULL, 
	content TEXT NOT NULL, 
	observed_on DATE NOT NULL, 
	updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL, 
	review_status VARCHAR(20), 
	review_note TEXT, 
	reviewed_by INTEGER, 
	reviewed_at TIMESTAMP WITHOUT TIME ZONE, 
	PRIMARY KEY (id), 
	CONSTRAINT uq_issue_outcome_checker UNIQUE (outcome_id, user_id), 
	FOREIGN KEY(outcome_id) REFERENCES issue_outcomes (id) ON DELETE CASCADE, 
	FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
	FOREIGN KEY(reviewed_by) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_issue_outcome_checks_user_id ON issue_outcome_checks (user_id);

CREATE INDEX ix_issue_outcome_checks_outcome_id ON issue_outcome_checks (outcome_id);

COMMIT;
