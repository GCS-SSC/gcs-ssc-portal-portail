CREATE ROLE portal_publisher NOLOGIN;
CREATE ROLE admin_runtime LOGIN PASSWORD 'admin-runtime-test';
CREATE ROLE portal_runtime LOGIN PASSWORD 'portal-runtime-test';
CREATE ROLE admin_portal_runtime LOGIN PASSWORD 'admin-portals-test';
CREATE ROLE admin_portal_audit_reader LOGIN PASSWORD 'admin-portal-audit-test';
GRANT portal_publisher TO admin_portal_runtime;

CREATE DATABASE gcs_admin;
CREATE DATABASE gcs_portal;
REVOKE ALL ON DATABASE gcs_admin FROM PUBLIC;
REVOKE ALL ON DATABASE gcs_portal FROM PUBLIC;
GRANT CONNECT ON DATABASE gcs_admin TO admin_runtime;
GRANT CONNECT ON DATABASE gcs_portal TO portal_runtime, admin_portal_runtime, admin_portal_audit_reader;
