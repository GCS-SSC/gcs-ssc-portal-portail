ALTER TABLE public.admin_access_audit ADD COLUMN recovered_from_request uuid;

CREATE UNIQUE INDEX admin_publication_action ON public.admin_access_audit (agency_id, action, target_id)
  WHERE action IN ('publication.record', 'publication.distribute');
