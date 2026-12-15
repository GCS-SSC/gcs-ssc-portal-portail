import type { Pool } from 'pg'

export async function withRejectedPauseCommit(database: Pool, attempt: () => Promise<void>) {
  await database.query(`
    CREATE FUNCTION business.reject_setup_commit() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      RAISE EXCEPTION 'Simulated Admin commit failure';
    END;
    $$;
    CREATE CONSTRAINT TRIGGER reject_setup_commit AFTER INSERT ON business.application_setups
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.command->>'action' = 'unpublish')
      EXECUTE FUNCTION business.reject_setup_commit();
  `)
  try {
    await attempt()
  } finally {
    await database.query(`
      DROP TRIGGER reject_setup_commit ON business.application_setups;
      DROP FUNCTION business.reject_setup_commit();
    `)
  }
}
