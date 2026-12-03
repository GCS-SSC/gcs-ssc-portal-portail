CREATE SEQUENCE public.record_id_seq AS bigint START WITH 2000 MAXVALUE 9007199254740991;

ALTER TABLE "user" ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE account ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE session ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE verification ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE portal_organization ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
ALTER TABLE portal_invitation ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;
