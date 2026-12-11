import { hashPassword } from 'better-auth/crypto'
import { sql } from 'kysely'
import type { Migration } from 'kysely'
import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'

import { fixtureAccounts } from '../dev-fixture'

const seededPublicationSequence = { agreement: 1, application: 2, sharedIntake: 3 }

const agencyId = '1301'
const contextId = '1304'
const streamId = '1307'
const agreementTitle = { en: 'Community access agreement', fr: 'Entente d’accès communautaire' }

export async function seedManualCatalogue(db: Parameters<Migration['up']>[0]) {
  const catalogue = [
    { id: '1309', kind: 'program', parentId: null, amountCents: null,
      title: { en: 'Community investment', fr: 'Investissement communautaire' },
      description: { en: 'Funding for local services and infrastructure.', fr: 'Financement des services et infrastructures locaux.' } },
    { id: streamId, kind: 'stream', parentId: '1309', amountCents: null,
      title: { en: 'Community access', fr: 'Accès communautaire' } },
    { id: contextId, kind: 'agreement', parentId: streamId, amountCents: null, title: agreementTitle },
    { id: '1701', kind: 'program', parentId: null, amountCents: null,
      title: { en: 'Community spaces', fr: 'Espaces communautaires' },
      description: { en: 'Funding for accessible gathering places.', fr: 'Financement de lieux de rassemblement accessibles.' } },
    { id: '1702', kind: 'stream', parentId: '1701', amountCents: null,
      title: { en: 'Accessible facilities', fr: 'Installations accessibles' } },
    { id: '1703', kind: 'stream', parentId: '1701', amountCents: null,
      title: { en: 'Community hubs', fr: 'Carrefours communautaires' } },
    { id: '1704', kind: 'program', parentId: null, amountCents: null,
      title: { en: 'Local resilience', fr: 'Résilience locale' },
      description: { en: 'Support for community preparedness and recovery.', fr: 'Soutien à la préparation et au rétablissement des collectivités.' } },
    { id: '1705', kind: 'stream', parentId: '1704', amountCents: null,
      title: { en: 'Emergency preparedness', fr: 'Préparation aux urgences' } },
    { id: '1706', kind: 'stream', parentId: '1704', amountCents: null,
      title: { en: 'Community recovery', fr: 'Rétablissement communautaire' } },
    { id: '1707', kind: 'program', parentId: null, amountCents: null,
      title: { en: 'Regional outreach', fr: 'Sensibilisation régionale' },
      description: { en: 'Funding to bring local services to more residents.', fr: 'Financement pour étendre les services locaux à davantage de résidents.' } },
    { id: '1708', kind: 'stream', parentId: '1707', amountCents: null,
      title: { en: 'Mobile services', fr: 'Services mobiles' } },
    { id: '1709', kind: 'stream', parentId: '1707', amountCents: null,
      title: { en: 'Rural partnerships', fr: 'Partenariats ruraux' } },
  ]
  await sql`INSERT INTO business.manual_funding AS existing (agency_id, revision, records)
    SELECT ${agencyId}, 1, ${JSON.stringify(catalogue)}::jsonb
    WHERE EXISTS (
      SELECT 1 FROM business.contexts WHERE agency_id=${agencyId} AND source_id='manual' AND context_id=${contextId}
        AND context->>'streamId'=${streamId} AND context->>'kind'='agreement'
    )
    ON CONFLICT (agency_id) DO UPDATE SET
      revision = existing.revision + 1,
      records = existing.records || (
        SELECT jsonb_agg(record) FROM jsonb_array_elements(EXCLUDED.records) AS record
        WHERE NOT existing.records @> jsonb_build_array(jsonb_build_object('id', record->>'id'))
      )
    WHERE EXISTS (
      SELECT 1 FROM jsonb_array_elements(EXCLUDED.records) AS record
      WHERE NOT existing.records @> jsonb_build_array(jsonb_build_object('id', record->>'id'))
    )`.execute(db)
}


export function demoMigration(app: 'admin' | 'portal', password: string): Migration {
  const { id: identity, email } = fixtureAccounts[app]
  const name = app === 'admin' ? 'Demo Administrator' : 'Demo Applicant'
  const title = { en: 'Project progress report', fr: 'Rapport d’avancement du projet' }
  const definition = designerSurveySchema.parse({
    schemaVersion: 6, title, attachments: { enabled: false },
    questions: [{ id: 'update', type: 'text', label: { en: 'Progress update', fr: 'État d’avancement' }, required: true, maxLength: 180 }],
    pages: [{ id: 'report', title, questionIds: ['update'], groups: [], branches: [] }]
  })
  const payload = {
    formatVersion: 1, agencyId, publicationId: '1302', contextRevision: 1,
    link: { id: '1303', revision: 1, contextId, organizationId: '1305',
      proponentId: '1306', connectionId: null, active: true },
    context: { kind: 'agreement', title: agreementTitle,
      streamId, opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
      proponentIds: ['1306'], financial: [] },
    bundles: [{ subject: 'agreement', forms: [{ formId: '1308', revision: 1, definition }] }]
  }
  const { publicationId, link, context } = payload
  const request = {
    publicationId, linkId: link.id, linkRevision: 1, contextRevision: 1,
    bundles: [{ subject: 'agreement', forms: [{ formId: '1308', revision: 1 }] }]
  }
  return {
    async up(db) {
      await sql`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
        VALUES (${identity}, ${name}, ${email}, true, now(), now())`.execute(db)
      await sql`INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
        VALUES (${identity}, ${identity}, 'credential', ${identity}, ${await hashPassword(password)}, now(), now())`.execute(db)
      if (app === 'admin') {
        await sql`INSERT INTO admin_root (user_id) VALUES (${identity})`.execute(db)
        await sql`INSERT INTO admin_agency (id, name_en, name_fr, source, acronym)
          VALUES (${agencyId}, 'Community Access Agency', 'Agence d’accès communautaire', 'manual', 'CAA')`.execute(db)
        await sql`INSERT INTO business.contexts (agency_id, source_id, revision, context_id, context)
          VALUES (${agencyId}, 'manual', 1, ${link.contextId}, ${JSON.stringify(context)})`.execute(db)
        await seedManualCatalogue(db)
        await sql`INSERT INTO business.links (agency_id, link_id, revision, context_id, organization_id, proponent_id, active)
          VALUES (${agencyId}, ${link.id}, 1, ${link.contextId}, ${link.organizationId}, ${link.proponentId}, true)`.execute(db)
        await sql`INSERT INTO business.forms (agency_id, form_id, revision, definition)
          VALUES (${agencyId}, '1308', 1, ${JSON.stringify(definition)})`.execute(db)
        const result = await sql<{ sequence: number }>`INSERT INTO business.publications (agency_id, publication_id, request, payload, delivered_at)
          VALUES (${agencyId}, ${publicationId}, ${JSON.stringify(request)}, ${JSON.stringify(payload)}, now()) RETURNING sequence`.execute(db)
        if (result.rows[0]?.sequence !== seededPublicationSequence.agreement) throw new Error('The demo requires a fresh Admin database')
        await sql`SELECT setval(pg_get_serial_sequence('business.publications', 'sequence'),
          ${seededPublicationSequence.sharedIntake})`.execute(db)
      } else {
        await sql`INSERT INTO portal_organization (id, name)
          VALUES (${link.organizationId}, 'Community Access Society')`.execute(db)
        await sql`INSERT INTO portal_membership (organization_id, user_id, role)
          VALUES (${link.organizationId}, ${identity}, 'owner')`.execute(db)
        await sql`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
          VALUES (${link.organizationId}, ${identity}, ${agencyId}, 'agreement', ${link.contextId}, 'agreement', 'manager')`.execute(db)
        await sql`INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
          VALUES (${agencyId}, ${publicationId}, ${seededPublicationSequence.agreement}, ${link.organizationId}, ${link.contextId}, ${JSON.stringify(payload)})`.execute(db)
        const status = { label: { en: 'Reviewed', fr: 'Examiné' }, colour: 'green', terminal: true }
        await sql`INSERT INTO business.submissions
          (id, agency_id, organization_id, context_id, subject, link_id, link_revision, business_status)
          VALUES ('1310', ${agencyId}, ${link.organizationId}, ${link.contextId}, 'agreement', ${link.id}, 1, ${JSON.stringify(status)})`.execute(db)
        const receipt = {
          formatVersion: 1, submissionId: '1310', revision: 1, organizationId: link.organizationId, agencyId,
          subject: 'agreement', publicationId, contextRevision: 1, link, context,
          submittedAt: '2026-11-30T15:00:00.000Z', submittedBy: identity,
          items: [{ formId: '1308', itemId: '1308', formRevision: 1, definition,
            answers: { update: 'The fictional community workshop was completed.' }, delivery: { kind: 'evidence' } }],
        }
        const counter = await sql<{ value: string }>`UPDATE business.export_counter SET value=value+1 RETURNING value`.execute(db)
        await sql`INSERT INTO business.exports (sequence, submission_id, agency_id, revision, kind, payload)
          VALUES (${counter.rows[0]?.value}, '1310', ${agencyId}, 1, 'submission', ${JSON.stringify(receipt)})`.execute(db)

        const opportunity = {
          kind: 'opportunity', title: { en: 'Community project funding', fr: 'Financement de projets communautaires' },
          streamId: context.streamId, opensAt: context.opensAt, closesAt: context.closesAt, proponentIds: [],
        }
        const opportunityLink = { ...link, id: '1311', contextId: '1312', connectionId: 'demo-opportunity' }
        const opportunityPublication = {
          ...payload, publicationId: '1313', link: opportunityLink,
          context: { ...opportunity, nativeApplications: [{
            id: '704', proponentId: opportunityLink.proponentId, sharedAt: '2026-12-03T12:00:00Z',
            status: { label: { en: 'Agency review', fr: 'Examen de l’organisme' }, colour: 'blue', terminal: false },
          }] },
          bundles: [{ subject: 'application', forms: [{ formId: '1308', revision: 1, definition }] }],
        }
        await sql`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
          VALUES (${link.organizationId}, ${identity}, ${agencyId}, 'opportunity', '', 'application', 'manager')`.execute(db)
        await sql`INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
          VALUES (${agencyId}, ${opportunityPublication.publicationId}, ${seededPublicationSequence.application}, ${link.organizationId}, ${opportunityLink.contextId}, ${JSON.stringify(opportunityPublication)})`.execute(db)
        const sharedOnly = {
          ...opportunityPublication, publicationId: '1318', bundles: [],
          link: { ...opportunityLink, id: '1316', contextId: '1317' },
          context: {
            ...opportunityPublication.context,
            title: { en: 'Community heritage funding', fr: 'Financement du patrimoine communautaire' },
            nativeApplications: opportunityPublication.context.nativeApplications.map(entry => ({ ...entry, id: '706', status: null })),
          },
        }
        await sql`INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
          VALUES (${agencyId}, ${sharedOnly.publicationId}, ${seededPublicationSequence.sharedIntake}, ${link.organizationId}, ${sharedOnly.link.contextId}, ${JSON.stringify(sharedOnly)})`.execute(db)
        const badge = { label: { en: 'Agency assessment', fr: 'Évaluation de l’organisme' }, colour: 'blue', terminal: true }
        for (const { submissionId, intakeId } of [{ submissionId: '1314', intakeId: '703' }, { submissionId: '1315', intakeId: null }]) {
          await sql`INSERT INTO business.submissions
            (id, agency_id, organization_id, context_id, subject, link_id, link_revision, connection_id, native_id, native_submission_id,
              badge_revision, badge_for_revision, integration_badge)
            VALUES (${submissionId}, ${agencyId}, ${link.organizationId}, ${opportunityLink.contextId}, 'application', ${opportunityLink.id},
              1, ${opportunityLink.connectionId}, ${intakeId}, ${intakeId}, ${intakeId ? 1 : 0},
              ${intakeId ? 1 : null}, ${intakeId ? JSON.stringify(badge) : null})`.execute(db)
          const application = {
            ...receipt, submissionId, subject: 'application', publicationId: opportunityPublication.publicationId,
            context: opportunity, link: opportunityLink,
          }
          const next = await sql<{ value: string }>`UPDATE business.export_counter SET value=value+1 RETURNING value`.execute(db)
          await sql`INSERT INTO business.exports (sequence, submission_id, agency_id, connection_id, revision, kind, payload)
            VALUES (${next.rows[0]?.value}, ${submissionId}, ${agencyId}, ${opportunityLink.connectionId}, 1, 'submission', ${JSON.stringify(application)})`.execute(db)
        }

      }
    }
  }
}
