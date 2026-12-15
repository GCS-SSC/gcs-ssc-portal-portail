import { sql } from 'kysely'
import type { Migration } from 'kysely'

type SeedDatabase = Parameters<Migration['up']>[0]
type SeedPublication = {
  agencyId: string
  publicationId: string
  contextId: string
  organizationId: string
  context: { kind: string; streams?: { id: string }[] }
  bundles: { subject: string; forms: { formId: string; revision: number; definition: unknown; otherForm?: unknown }[] }[]
}

export async function seedPublication(db: SeedDatabase, { agencyId, publicationId, organizationId, contextId, context, bundles }: SeedPublication) {
  if (context.kind === 'opportunity') {
    const streams = context.streams?.map(({ id }) => ({ id, revision: 1 }))
    await sql`SELECT business.append_opportunity(
      ${agencyId}, ${contextId}, 1, ${JSON.stringify({ ...context, streams })}::jsonb
    )`.execute(db)
  } else {
    await sql`INSERT INTO business.contexts (agency_id, context_id, revision, context)
      VALUES (${agencyId}, ${contextId}, 1, business.pin_agreement(${agencyId}, ${contextId}, ${JSON.stringify(context)}::jsonb))`.execute(db)
  }
  for (const { forms } of bundles) {
    for (const { formId, revision, definition } of forms) {
      await sql`INSERT INTO business.forms (agency_id, form_id, revision, definition)
        VALUES (${agencyId}, ${formId}, ${revision}, ${JSON.stringify(definition)})
        ON CONFLICT (agency_id, form_id, revision) DO NOTHING`.execute(db)
    }
  }
  const pins = bundles.map(({ subject, forms }) => ({
    subject, forms: forms.map(({ formId, revision, otherForm }) => ({ formId, revision, otherForm })),
  }))
  const payload = {
    formatVersion: 1, agencyId, publicationId, contextKind: context.kind, contextRevision: 1,
    ...(context.kind === 'opportunity' && { applicationRevision: 1, intakePaused: false }),
    bundles: pins,
  }
  const request = {
    ...(context.kind === 'opportunity' ? { applicationRevision: 1 } : { expectedHead: null }),
    publicationId, organizationId, contextId, contextRevision: 1,
    bundles: bundles.map(({ subject, forms }) => ({ subject, forms: forms.map(({ formId, revision }) => ({ formId, revision })) })),
  }
  await sql`INSERT INTO business.publications (agency_id, id, organization_id, context_id, payload, request)
    VALUES (${agencyId}, ${publicationId}, ${organizationId}, ${contextId}, ${JSON.stringify(payload)}, ${JSON.stringify(request)})`.execute(db)
}
