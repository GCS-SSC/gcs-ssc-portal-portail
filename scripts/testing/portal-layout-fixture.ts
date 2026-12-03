import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import { sql } from 'kysely'
import type { Migration } from 'kysely'

export const portalLayoutFixture = {
  agency: 'layout-agency', organization: 'layout-organization', agreement: 'layout-agreement',
  opportunity: 'layout-opportunity', closedOpportunity: 'layout-closed', form: 'layout-report',
  draft: 'layout-claim-draft', receipt: 'layout-claim-receipt', application: 'layout-application',
  forecastDraft: 'layout-forecast-draft', applicationDraft: 'layout-application-draft', reportDraft: 'layout-report-draft',
}

const label = (en: string, fr: string) => ({ en, fr })
const subjects = ['agreement', 'claim', 'forecast', 'application'] as const

async function seedLayoutDrafts(db: Parameters<Migration['up']>[0]) {
  const fixture = portalLayoutFixture
  const forecast = JSON.stringify({ version: 1, rows: [
    { categoryId: 'delivery', subsectionId: 'materials', amounts: Array.from({ length: 12 }, (_, index) => index < 3 ? '40.00' : '0.00') },
    { categoryId: 'delivery', subsectionId: 'travel', amounts: Array.from({ length: 12 }, () => '0.00') },
  ] })
  for (const draft of [
    { id: fixture.forecastDraft, context: fixture.agreement, subject: 'forecast', form: 'layout-forecast', answer: forecast },
    { id: fixture.applicationDraft, context: fixture.opportunity, subject: 'application', form: 'layout-application', answer: 'Four fictional workshops are planned.' },
    { id: fixture.reportDraft, context: fixture.agreement, subject: 'agreement', form: fixture.form, answer: 'The first fictional workshop is complete.' },
  ]) {
    const forms = [{ formId: draft.form, answers: { answer: draft.answer } }]
    await sql`INSERT INTO business.drafts (id, agency_id, organization_id, context_id, subject, publication_id, revision, answers)
      VALUES (${draft.id}, ${fixture.agency}, ${fixture.organization}, ${draft.context}, ${draft.subject}, ${draft.context}, 1, ${JSON.stringify(forms)})
      ON CONFLICT (id) DO NOTHING`.execute(db)
  }
}

function opportunityInformation(closed: boolean) {
  return {
    summary: label('Funding for local learning workshops.', 'Financement des ateliers d’apprentissage locaux.'),
    applicants: [closed
      ? { id: 'municipality', title: label('Municipal governments', 'Administrations municipales') }
      : { id: 'nonprofit', title: label('Non-profit organizations', 'Organismes sans but lucratif') }],
    regions: [closed
      ? { id: 'atlantic', title: label('Atlantic Canada', 'Canada atlantique') }
      : { id: 'canada', title: label('Canada-wide', 'À l’échelle du Canada') }],
    funder: { id: 'layout-agency', title: label('Community Learning Office', 'Bureau de l’apprentissage communautaire') },
    maximumCents: closed ? 7500000 : 5000000,
    objectives: [label('Expand access to local workshops.', 'Élargir l’accès aux ateliers locaux.')],
    support: label('Prepare a workshop schedule.', 'Préparez un calendrier des ateliers.'),
  }
}

export async function seedPortalLayouts(db: Parameters<Migration['up']>[0]) {
  const marker = await sql`INSERT INTO migrations.applied (name, checksum) VALUES ('fixtures/portal-layout-v1', 'v1')
    ON CONFLICT DO NOTHING RETURNING name`.execute(db)
  const fixture = portalLayoutFixture
  if (!marker.rows.length) {
    for (const contextId of [fixture.opportunity, fixture.closedOpportunity]) {
      const publicationId = contextId + '-information'
      const metadata = JSON.stringify(opportunityInformation(contextId === fixture.closedOpportunity))
      await sql`INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
        SELECT agency_id, ${publicationId},
          (SELECT max(sequence) + 1 FROM business.publications WHERE agency_id = ${fixture.agency}),
          organization_id, context_id, payload || jsonb_build_object(
            'publicationId', ${publicationId}::text,
            'context', (payload->'context') || jsonb_build_object('information', ${metadata}::jsonb))
        FROM business.publications WHERE agency_id = ${fixture.agency} AND id = ${contextId}
          AND NOT (payload->'context' ? 'information')
        ON CONFLICT (agency_id, id) DO NOTHING`.execute(db)
    }
    return seedLayoutDrafts(db)
  }
  const config = {
    currency: 'CAD', agreementValue: '25000.00', alreadyClaimed: '1200.00', asOf: '2026-04-01T00:00:00Z', periodStart: '2026-04',
    categories: [{ id: 'delivery', label: label('Delivery', 'Prestation'), subsections: [
      { id: 'materials', label: label('Materials', 'Matériel'), allocatedAmount: '10000.00', alreadyClaimed: '1200.00' },
      { id: 'travel', label: label('Travel', 'Déplacements'), allocatedAmount: '15000.00', alreadyClaimed: '0.00' },
    ] }],
  }
  const titles = {
    agreement: label('Workshop progress report', 'Rapport d’avancement des ateliers'),
    claim: label('Expense report', 'Rapport de dépenses'),
    forecast: label('Forecast report', 'Rapport de prévisions'),
    application: label('Community workshop proposal', 'Proposition d’ateliers communautaires'),
  }
  const bundles = subjects.map(subject => {
    const title = titles[subject]
    const question = subject === 'claim' || subject === 'forecast'
      ? { id: 'answer', type: subject, label: title, config, required: true }
      : { id: 'answer', type: 'text', label: label('Project summary', 'Résumé du projet'), required: true, maxLength: 180 }
    return { subject, forms: [{ formId: subject === 'agreement' ? fixture.form : 'layout-' + subject,
      revision: 1, definition: designerSurveySchema.parse({ schemaVersion: 6, title, attachments: { enabled: false },
        questions: [question], pages: [{ id: 'details', title, questionIds: ['answer'], groups: [], branches: [] }] }),
      ...(subject === 'agreement' ? { otherForm: { maxRuns: null, category: { id: 'reports', title: label('Reports', 'Rapports') } } } : {}),
    }] }
  })
  const agreementTitle = label('Neighbourhood learning agreement', 'Entente d’apprentissage de quartier')
  await sql`INSERT INTO portal_organization (id, name) VALUES (${fixture.organization}, 'Portal Layout Workshop')`.execute(db)
  await sql`INSERT INTO portal_membership (organization_id, user_id, role)
    SELECT ${fixture.organization}, id, CASE WHEN id='1311' THEN 'owner' ELSE 'member' END
    FROM "user" WHERE id IN ('1311', '1320', '1321')`.execute(db)
  for (const subject of subjects) {
    const application = subject === 'application'
    await sql`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
      SELECT ${fixture.organization}, user_id, ${fixture.agency}, ${application ? 'opportunity' : 'agreement'},
        ${application ? '' : fixture.agreement}, ${subject},
        CASE user_id WHEN '1311' THEN 'manager' WHEN '1320' THEN 'contributor' ELSE 'viewer' END
      FROM portal_membership WHERE organization_id=${fixture.organization}`.execute(db)
  }

  const common = {
    streamId: 'layout-stream', streamTitle: label('Community workshops', 'Ateliers communautaires'),
    program: { id: 'layout-program', title: label('Neighbourhood learning', 'Apprentissage de quartier') },
    opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
  }
  const records = [
    { id: fixture.agreement, context: { ...common, kind: 'agreement', title: agreementTitle,
      agreementNumber: 'LAYOUT-2026', proponentIds: ['901'], financial: [{ fiscalYearId: '902', balance: config, lines: [
        { categoryId: 'delivery', subsectionId: 'materials', budgetLineItemId: '905' },
        { categoryId: 'delivery', subsectionId: 'travel', budgetLineItemId: '906' },
      ] }] } },
    { id: fixture.opportunity, context: { ...common, kind: 'opportunity',
      title: label('Neighbourhood workshop funding', 'Financement des ateliers de quartier'), information: opportunityInformation(false), proponentIds: [] } },
    { id: fixture.closedOpportunity, context: { ...common, kind: 'opportunity', closesAt: '2021-01-01T00:00:00Z',
      title: label('Closed workshop funding', 'Financement fermé des ateliers'), information: opportunityInformation(true), proponentIds: [] } },
  ]
  for (const [index, record] of records.entries()) {
    const link = { id: record.id + '-link', revision: 1, contextId: record.id, organizationId: fixture.organization,
      proponentId: '901', connectionId: 'layout-connection', active: true }
    const assigned = bundles.filter(bundle => (bundle.subject === 'application') === (record.context.kind === 'opportunity'))
    const publication = { formatVersion: 1, agencyId: fixture.agency, publicationId: record.id, contextRevision: 1,
      link, context: record.context, bundles: assigned }
    await sql`INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
      VALUES (${fixture.agency}, ${record.id}, ${index + 1}, ${fixture.organization}, ${record.id}, ${JSON.stringify(publication)})`.execute(db)

    const claim = record.id === fixture.agreement
    if (!claim && record.id !== fixture.opportunity) continue
    const subject = claim ? 'claim' : 'application'
    const pin = assigned.find(bundle => bundle.subject === subject)?.forms[0]
    if (!pin) throw new Error('Missing Portal layout form')
    const answers = { answer: claim ? JSON.stringify({ version: 1, periodStart: 0, periodEnd: 2, isFinal: false,
      rows: [{ id: 'r_materials', categoryId: 'delivery', subsectionId: 'materials', description: 'Workshop supplies', amount: '120.00' }] })
      : 'The fictional applicant will host four workshops.' }
    if (claim) {
      const forms = [{ formId: pin.formId, answers }]
      await sql`INSERT INTO business.drafts (id, agency_id, organization_id, context_id, subject, publication_id, revision, answers)
        VALUES (${fixture.draft}, ${fixture.agency}, ${fixture.organization}, ${record.id}, 'claim', ${record.id}, 1, ${JSON.stringify(forms)})`.execute(db)
    }
    const submissionId = claim ? fixture.receipt : fixture.application
    await sql`INSERT INTO business.submissions
      (id, agency_id, organization_id, context_id, subject, link_id, link_revision, connection_id, sequence, native_id, native_submission_id)
      VALUES (${submissionId}, ${fixture.agency}, ${fixture.organization}, ${record.id}, ${subject},
        ${link.id}, 1, ${link.connectionId}, ${claim ? 1 : 0}, '903', '904')`.execute(db)
    const receipt = {
      formatVersion: 1, submissionId, revision: 1, organizationId: fixture.organization, agencyId: fixture.agency,
      subject, publicationId: record.id, contextRevision: 1, link, context: record.context,
      submittedAt: '2026-11-30T15:00:00Z', submittedBy: '1311',
      items: [{ formId: pin.formId, itemId: pin.formId, formRevision: 1, definition: pin.definition,
        answers, delivery: { kind: 'evidence' } }],
    }
    const { rows } = await sql<{ value: string }>`UPDATE business.export_counter SET value=value+1 RETURNING value`.execute(db)
    await sql`INSERT INTO business.exports (sequence, submission_id, agency_id, connection_id, revision, kind, payload)
      VALUES (${rows[0]?.value}, ${submissionId}, ${fixture.agency}, ${link.connectionId}, 1, 'submission', ${JSON.stringify(receipt)})`.execute(db)
    if (claim) {
      await sql`INSERT INTO business.follow_ups (submission_id, sequence, revision, actor_id, payload)
        VALUES (${submissionId}, 1, 1, 'agency:layout-agency', ${JSON.stringify({
          action: 'information-requested', threadId: 'layout-thread', requestId: 'layout-request',
          message: 'Please confirm the number of workshop participants.',
        })})`.execute(db)
    }
  }
  await seedLayoutDrafts(db)
}
