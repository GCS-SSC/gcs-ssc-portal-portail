CREATE SEQUENCE public.record_id_seq AS bigint START WITH 2000 MAXVALUE 9007199254740991;

ALTER TABLE "user" ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE account ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE session ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE verification ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE admin_agency ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE agency_integration_key ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
