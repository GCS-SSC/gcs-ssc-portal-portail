import { hashPassword } from 'better-auth/crypto'
import { sql } from 'kysely'
import type { Migration } from 'kysely'
import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'

import { fixtureAccounts } from '../dev-fixture'
import { opportunityInformation } from './portal-layout-fixture'
import { seedPublication } from './seed-publication'

const agencyId = '1301'
const contextId = '1304'
const streamId = '1307'
const streamTitle = { en: 'Community access', fr: 'Accès communautaire' }
const opportunityId = '1312'
const opportunityTitle = { en: 'Community project funding', fr: 'Financement de projets communautaires' }
const opportunityWindow = { opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z' }
const agreementTitle = { en: 'Community access agreement', fr: 'Entente d’accès communautaire' }

function demoOpportunity() {
  const source = opportunityInformation(false)
  const information = {
    applicants: [{ id: '74bd15a165b8767a2b82ffc36697942a', title: source.applicants[0].title }],
    regions: [{ id: '27095397bd2c58146e1b5b79ce0db4f7', title: source.regions[0].title }],
    funder: { id: '3d5221f28f8dce0fc1aafaacdbad99a2', title: source.funder.title },
    maximumCents: source.maximumCents,
  }
  return {
    kind: 'opportunity', title: opportunityTitle, ...opportunityWindow, proponentIds: [],
    streams: [{ id: streamId, title: streamTitle }], information: { ...source, ...information },
  }
}

export async function seedManualCatalogue(db: Parameters<Migration['up']>[0]) {
  const catalogue = [
    { id: '1309', kind: 'program', parentId: null, amountCents: null,
      title: { en: 'Community investment', fr: 'Investissement communautaire' },
      description: { en: 'Funding for local services and infrastructure.', fr: 'Financement des services et infrastructures locaux.' } },
    { id: streamId, kind: 'stream', parentId: '1309', amountCents: null, title: streamTitle },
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
  await sql`INSERT INTO business.funding_records (agency_id, id, revision, record)
    SELECT ${agencyId}, record->>'id', 1, record FROM jsonb_array_elements(${JSON.stringify(catalogue)}::jsonb) AS record
    ON CONFLICT DO NOTHING`.execute(db)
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
  const publicationId = '1302'
  const link = { id: '1303', revision: 1, contextId, organizationId: '1305', proponentId: '1306', active: true }
  const context = { kind: 'agreement', title: agreementTitle, streamId,
    opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z', proponentIds: ['1306'], financial: [] }
  const forms = [{ formId: '1308', revision: 1, definition }]
  const opportunityLink = { ...link, id: '1311', contextId: opportunityId }
  const applicationPublicationId = '1313'
  return {
    async up(db) {
      await sql`INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
        VALUES (${identity}, ${name}, ${email}, true, now(), now())`.execute(db)
      await sql`INSERT INTO account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
        VALUES (${identity}, ${identity}, 'credential', ${identity}, ${await hashPassword(password)}, now(), now())`.execute(db)
      if (app === 'admin') {
        await sql`INSERT INTO admin_root (user_id) VALUES (${identity})`.execute(db)
        await sql`INSERT INTO admin_agency (id, name_en, name_fr, acronym)
          VALUES (${agencyId}, 'Community Access Agency', 'Agence d’accès communautaire', 'CAA')`.execute(db)
        await sql`INSERT INTO business.manual_funding (agency_id, revision, records)
          VALUES (${agencyId}, 1, '[]'::jsonb)`.execute(db)
      } else {
        await sql`INSERT INTO portal_organization (id, name)
          VALUES (${link.organizationId}, 'Community Access Society')`.execute(db)
        await sql`INSERT INTO portal_membership (organization_id, user_id, role)
          VALUES (${link.organizationId}, ${identity}, 'owner')`.execute(db)
        await sql`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
          VALUES (${link.organizationId}, ${identity}, ${agencyId}, 'agreement', ${link.contextId}, 'agreement', 'manager')`.execute(db)
        await seedManualCatalogue(db)
        await seedPublication(db, { agencyId, publicationId, link, context, bundles: [{ subject: 'agreement', forms }] })
        const status = { label: { en: 'Reviewed', fr: 'Examiné' }, colour: 'green', terminal: true }
        await sql`INSERT INTO business.submissions
          (id, agency_id, organization_id, context_id, subject, link_id, link_revision, business_status)
          VALUES ('1310', ${agencyId}, ${link.organizationId}, ${link.contextId}, 'agreement', ${link.id}, 1, ${JSON.stringify(status)})`.execute(db)
        const receipt = {
          formatVersion: 1, submissionId: '1310', revision: 1, organizationId: link.organizationId, agencyId,
          subject: 'agreement', publicationId, contextRevision: 1, link, context,
          submittedAt: '2026-11-30T15:00:00.000Z', submittedBy: identity,
          items: [{ formId: '1308', itemId: '1308', formRevision: 1, definition,
            answers: { update: 'The fictional community workshop was completed.' } }],
        }
        await sql`INSERT INTO business.submission_evidence (submission_id, revision, payload)
          VALUES ('1310', 1, ${JSON.stringify(receipt)})`.execute(db)

        const opportunity = demoOpportunity()
        await sql`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
          VALUES (${link.organizationId}, ${identity}, ${agencyId}, 'opportunity', '', 'application', 'manager')`.execute(db)
        await seedPublication(db, {
          agencyId, publicationId: applicationPublicationId, link: opportunityLink,
          context: opportunity, bundles: [{ subject: 'application', forms }],
        })
        for (const submissionId of ['1314', '1315']) {
          await sql`INSERT INTO business.submissions
            (id, agency_id, organization_id, context_id, subject, link_id, link_revision)
            VALUES (${submissionId}, ${agencyId}, ${link.organizationId}, ${opportunityLink.contextId}, 'application', ${opportunityLink.id}, 1)`.execute(db)
          const application = {
            ...receipt, submissionId, subject: 'application', publicationId: applicationPublicationId,
            context: opportunity, link: opportunityLink,
          }
          await sql`INSERT INTO business.submission_evidence (submission_id, revision, payload)
            VALUES (${submissionId}, 1, ${JSON.stringify(application)})`.execute(db)
        }
      }
    }
  }
}
