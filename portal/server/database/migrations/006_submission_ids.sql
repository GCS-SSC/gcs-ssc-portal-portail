ALTER TABLE business.submissions ALTER COLUMN id SET DEFAULT nextval('public.record_id_seq')::text;

SELECT setval('public.record_id_seq',
  greatest(1999, coalesce(max(id::bigint), 0)))
FROM (
  SELECT id FROM public."user"
  UNION ALL SELECT id FROM public.account
  UNION ALL SELECT id FROM public.session
  UNION ALL SELECT id FROM public.verification
  UNION ALL SELECT id FROM public.portal_organization
  UNION ALL SELECT id FROM public.portal_invitation
  UNION ALL SELECT id FROM business.drafts
  UNION ALL SELECT id FROM business.submissions
) records
WHERE id ~ '^[1-9][0-9]{0,14}$';
