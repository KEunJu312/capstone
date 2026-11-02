-- Execute as the existing migration owner with psql in ourtown.
-- Supply app_password through a protected psql input file, never shell arguments.
-- This script creates a NEW role; never alters the existing owner/backup role.
\set ON_ERROR_STOP on
BEGIN;
CREATE ROLE ourtown_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE ourtown TO ourtown_app;
GRANT USAGE ON SCHEMA public TO ourtown_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ourtown_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ourtown_app;
REVOKE ALL ON TABLE public.alembic_version FROM ourtown_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ourtown_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ourtown_app;
COMMIT;
