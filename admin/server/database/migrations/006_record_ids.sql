SELECT setval('public.record_id_seq',
  greatest(1999, coalesce(max(id::bigint), 0)))
FROM (
  SELECT id FROM public."user"
  UNION ALL SELECT id FROM public.account
  UNION ALL SELECT id FROM public.session
  UNION ALL SELECT id FROM public.verification
  UNION ALL SELECT id FROM public.admin_agency
  UNION ALL SELECT id FROM public.agency_integration_key
  UNION ALL SELECT item->>'id' FROM business.manual_funding CROSS JOIN LATERAL jsonb_array_elements(records) item
) records
WHERE id ~ '^[1-9][0-9]{0,14}$';
