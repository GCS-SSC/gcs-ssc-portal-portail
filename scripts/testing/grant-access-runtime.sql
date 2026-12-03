CREATE ROLE admin_audit_writer LOGIN PASSWORD 'admin-audit-writer-test';
CREATE ROLE portal_audit_writer LOGIN PASSWORD 'portal-audit-writer-test';
CREATE ROLE audit_reader LOGIN PASSWORD 'audit-reader-test';
GRANT USAGE ON SCHEMA audit TO admin_audit_writer, portal_audit_writer, audit_reader;
GRANT INSERT ON audit.access_event TO admin_audit_writer, portal_audit_writer;
GRANT SELECT ON audit.access_event TO audit_reader;
