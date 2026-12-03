GRANT USAGE ON SCHEMA public, business TO portal_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public, business TO portal_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public, business TO portal_runtime;
GRANT USAGE ON SCHEMA public TO portal_publisher;
GRANT USAGE ON SCHEMA audit TO admin_portal_audit_reader;
GRANT SELECT ON audit.change_event TO admin_portal_audit_reader;
