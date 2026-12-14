import { sql } from 'kysely'
import type { Migration } from 'kysely'

type SeedDatabase = Parameters<Migration['up']>[0]
type SeedPublication = {
  agencyId: string
  publicationId: string
  link: { id: string; revision: number; contextId: string; organizationId: string; proponentId: string; active: boolean }
  context: { kind: string; streams?: { id: string }[] }
  bundles: { subject: string; forms: { formId: string; revision: number; definition: unknown; otherForm?: unknown }[] }[]
}

export async function seedPublication(db: SeedDatabase, { agencyId, publicationId, link, context, bundles }: SeedPublication) {
  if (context.kind === 'opportunity') {
    const streams = context.streams?.map(({ id }) => ({ id, revision: 1 }))
    await sql`INSERT INTO business.opportunities (agency_id, id, revision, context)
      VALUES (${agencyId}, ${link.contextId}, 1, ${JSON.stringify({ ...context, streams })})`.execute(db)
  } else {
    await sql`INSERT INTO business.contexts (agency_id, context_id, revision, context)
      VALUES (${agencyId}, ${link.contextId}, 1, business.pin_agreement(${agencyId}, ${link.contextId}, ${JSON.stringify(context)}::jsonb))`.execute(db)
  }
  await sql`INSERT INTO business.links (agency_id, link_id, revision, context_id, organization_id, proponent_id, active)
    VALUES (${agencyId}, ${link.id}, ${link.revision}, ${link.contextId}, ${link.organizationId}, ${link.proponentId}, ${link.active})`.execute(db)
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
    link: { id: link.id, revision: link.revision }, bundles: pins,
  }
  const request = {
    publicationId, linkId: link.id, linkRevision: link.revision, contextRevision: 1,
    bundles: bundles.map(({ subject, forms }) => ({ subject, forms: forms.map(({ formId, revision }) => ({ formId, revision })) })),
  }
  await sql`INSERT INTO business.publications (agency_id, id, organization_id, context_id, payload, request)
    VALUES (${agencyId}, ${publicationId}, ${link.organizationId}, ${link.contextId}, ${JSON.stringify(payload)}, ${JSON.stringify(request)})`.execute(db)
}
