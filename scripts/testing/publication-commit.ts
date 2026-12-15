import type { Pool } from 'pg'

export async function withRejectedPublicationCommit(database: Pool, attempt: () => Promise<void>) {
  await database.query(`
    CREATE FUNCTION public.reject_publication_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Simulated Admin publication audit commit failure';
    END;
    $$;
    CREATE CONSTRAINT TRIGGER reject_publication_commit AFTER INSERT ON public.admin_access_audit
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.action IN ('publication.record', 'publication.distribute'))
      EXECUTE FUNCTION public.reject_publication_commit();
  `)
  try {
    await attempt()
  } finally {
    await database.query(`
      DROP TRIGGER reject_publication_commit ON public.admin_access_audit;
      DROP FUNCTION public.reject_publication_commit();
    `)
  }
}
