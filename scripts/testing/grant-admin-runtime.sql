GRANT USAGE ON SCHEMA public, business TO admin_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO admin_runtime;
REVOKE INSERT, UPDATE, DELETE ON public.admin_root FROM admin_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON business.agency_fiscal_years, business.manual_funding TO admin_runtime;
GRANT SELECT, INSERT ON business.application_setups TO admin_runtime;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public, business TO admin_runtime;
GRANT USAGE ON SCHEMA audit TO admin_runtime;
GRANT SELECT ON audit.change_event TO admin_runtime;
