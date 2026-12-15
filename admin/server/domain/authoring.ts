import { isDeepStrictEqual } from 'node:util'
import { createHash } from 'node:crypto'
import { defineEventHandler, getQuery } from 'h3'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { sql } from 'kysely'
import { agreementBudgetYear, budgetInCents, manualBudgetCurrency } from '../../app/domain/agreement-budget'
import { questionnaireReady, questionnaireSuccessor } from '../../app/domain/applicationBuilder'
import { pausedRelease } from '../../app/domain/opportunityAudience'
import { getAuthDb } from '../auth/runtime'
import { listingComplete } from '../../../shared/opportunitySetup'
import { applicationHead } from './application-store'
import { releaseMatches } from './application-release'
import { designerSurveySchema, financialConfigurationReady, validateDefinition } from '@gcs-ssc-portal-portail/forms'
import { auditAdminAccess } from '../auth/accounts'
import { requireSameOrigin } from '../auth/request'
import { lock } from '../database/transaction'
import { readAgencyFiscalYears } from './agency-fiscal-years'
import { readFundingCatalogue } from './manual-funding'
import { verifyBudgetStreams } from './budget-streams'
import { agencyTransaction, portalPublicationReader, portalPublisher } from '../database/portal'
import { body, exact, fail, id, param, revision, sequence } from './http'
import { fundingContextPage } from './funding-browse'
import { distributionCommand } from '../../app/domain/otherFormDistribution'
import { resolveDistribution } from './other-form-review'
import { distributeQuestionnaire } from './other-form-distribution'
import { hasPublicationAction, recoverPublicationAction } from './publication-audit'
import type { PublishedRow } from './publication-audit'
import { context, formPin, publication, subject } from './publication'
import type { Context, Publication } from './publication'
import type { PoolClient } from 'pg'

type ContextRow = { revision: number; context: Context }
type Recipient = { organizationId: string; contextId: string }
const manualContext = z.strictObject({ expectedRevision: sequence, context })
  .refine(({ context }) => context.kind === 'agreement', 'Configure opportunities in the agency catalogue')
const formRequest = z.strictObject({ expectedRevision: sequence, definition: designerSurveySchema })
const publishRequest = z.strictObject({
  expectedHead: id.nullable().optional(),
  applicationRevision: revision.optional(),
  publicationId: id, organizationId: id, contextId: id, contextRevision: revision,
  bundles: z.array(z.strictObject({ subject: subject.extract(['agreement', 'application']), forms: z.array(formPin).min(1).max(12) })).max(2),
  financialWorkflows: z.array(z.strictObject({
    subject: subject.extract(['claim', 'forecast']), fiscalYearId: id,
    cadence: z.enum(['monthly', 'quarterly']),
    questions: z.array(formPin.extend({ beforeAmounts: z.boolean().optional() })).max(11),
  })).max(2).optional(),
}).refine(({ bundles, expectedHead }) => bundles.some(bundle => bundle.subject === 'application')
  ? expectedHead === undefined : expectedHead !== undefined, { path: ['expectedHead'], message: 'Review the current agreement publication' })
  .refine(value => new Set(value.bundles.map(bundle => bundle.subject)).size === value.bundles.length,
    'Publish at most one bundle per subject')
  .refine(value => value.bundles.every(bundle => new Set(bundle.forms.map(form => form.formId)).size === bundle.forms.length),
    'Form IDs must be unique within each bundle')
  .refine(({ financialWorkflows = [] }) => new Set(financialWorkflows.map(item => item.subject)).size === financialWorkflows.length
    && financialWorkflows.every(item => (item.subject === 'forecast' || item.cadence === 'monthly')
      && new Set(item.questions.map(pin => pin.formId)).size === item.questions.length), 'Invalid financial workflow configuration')

async function fundingContext(db: PoolClient, agencyId: string, contextId: string) {
  const row = (await db.query<ContextRow>(
    `SELECT revision, context FROM (
      SELECT revision, context FROM business.resolved_contexts WHERE agency_id=$1 AND context_id=$2
      UNION ALL
      SELECT revision, context FROM business.resolved_opportunities WHERE agency_id=$1 AND id=$2
    ) candidates
    ORDER BY revision DESC LIMIT 1`,
    [agencyId, contextId],
  )).rows[0]
  if (!row?.context.opensAt || !row.context.closesAt) return
  return { revision: row.revision, context: context.parse(row.context) }
}

async function insertPublication(db: PoolClient, input: { record: Publication; request: unknown }) {
  const { record, request } = input
  const { agencyId, publicationId, contextRevision, organizationId, contextId, bundles } = record
  const payload = {
    formatVersion: record.formatVersion, agencyId, publicationId, contextRevision, contextKind: record.context.kind,
    intakePaused: record.intakePaused, applicationRevision: record.applicationRevision,
    bundles: bundles.map(bundle => ({
      subject: bundle.subject,
      forms: bundle.forms.map(({ formId, revision, definition, otherForm }) => {
        const generated = (bundle.subject === 'claim' || bundle.subject === 'forecast') && formId === 'agreement-' + bundle.subject
        return { formId, revision, otherForm, definition: generated ? definition : undefined }
      }),
    })),
  }
  try {
    const row = (await db.query<{ sequence: number }>(
      `INSERT INTO business.publications (agency_id,id,organization_id,context_id,request,payload)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING sequence`,
      [agencyId, publicationId, organizationId, contextId, JSON.stringify(request), JSON.stringify(payload)],
    )).rows[0]
    if (!row) fail(500, 'Publication was not recorded')
    return { publicationId, sequence: row.sequence, status: 'published' }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === '42501') fail(503, 'Publication unavailable')
    throw error
  }
}

export const saveContext = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const contextId = param(event, 'contextId')
  const input = await body(event, manualContext)
  return agencyTransaction(event, agencyId, async (db, admin) => {
    const { records } = await readFundingCatalogue(admin, agencyId, db)
    const record = records.find(item => item.id === contextId)
    if (!record || input.context.kind !== 'agreement' || record.kind !== 'agreement' || record.parentId !== input.context.streamId)
      fail(409, 'Context must match an agreement and its stream in this agency')
    const stream = records.find(item => item.kind === 'stream' && item.id === record.parentId)
    const program = records.find(item => item.kind === 'program' && item.id === stream?.parentId)
    const nextContext = {
      ...input.context, title: record.title, streamTitle: stream?.title,
      ...(program ? { program: { id: program.id, title: program.title } } : {}),
    }
    const current = (await db.query<ContextRow>(
      "SELECT revision, context FROM business.resolved_contexts WHERE agency_id=$1 AND context_id=$2 ORDER BY revision DESC LIMIT 1",
      [agencyId, contextId],
    )).rows[0]
    if ((current?.revision ?? 0) !== input.expectedRevision) fail(409, 'Context revision changed')
    if (current && current.context.kind !== input.context.kind) fail(409, 'Context kind cannot change')
    const prior = current?.context.kind === 'agreement' ? current.context.financial : []
    const { financial } = input.context
    if (prior.some(item => !financial.some(entry => entry.fiscalYearId === item.fiscalYearId)))
      fail(409, 'Existing agreement budgets must be retained')
    const previousYears = new Map(prior.map(item => [item.fiscalYearId, budgetInCents(item)]))
    const changed = financial.filter(entry => !isDeepStrictEqual(previousYears.get(entry.fiscalYearId), budgetInCents(entry)))
    if (changed.length) {
      const years = await readAgencyFiscalYears(admin, agencyId)
      for (const entry of changed) {
        const budget = records.find(item => item.kind === 'budget' && item.parentId === contextId && item.id === entry.fiscalYearId)
        const year = years.find(item => item.year === budget?.fiscalYear)
        if (!year || year.periodStart !== entry.balance.periodStart) fail(400, 'Financial periods must match the agreement budget’s agency fiscal year')
        const previous = previousYears.get(entry.fiscalYearId)
        if (entry.balance.currency !== manualBudgetCurrency || (previous && previous.balance.currency !== entry.balance.currency))
          fail(409, 'Financial terms must preserve the agreement budget currency')
        const expected = agreementBudgetYear({
          records, budgetId: entry.fiscalYearId, periodStart: year.periodStart,
          balances: entry.balance, asOf: entry.balance.asOf,
        })
        if (!expected.lines.length || !isDeepStrictEqual(budgetInCents(expected), budgetInCents(entry)))
          fail(409, 'Financial terms must match the current agreement budget')
      }
    }
    const next = input.expectedRevision + 1
    await db.query("INSERT INTO business.contexts (agency_id, revision, context_id, context) VALUES ($1,$2,$3,business.pin_agreement($1,$3,$4::jsonb))",
      [agencyId, next, contextId, JSON.stringify(nextContext)])
    return { contextId, revision: next, context: nextContext }
  })
})

export const saveForm = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const formId = param(event, 'formId')
  const input = await body(event, formRequest)
  const validated = validateDefinition(input.definition)
  if (validated.kind === 'invalid') fail(422, 'Form definition is invalid', {
    details: validated.issues.map(issue => ({ ...issue, path: issue.path.join('.') })),
  })
  return agencyTransaction(event, agencyId, async (db, admin) => {
    const prior = (await db.query<{ revision: number }>(
      'SELECT revision FROM business.forms WHERE agency_id=$1 AND form_id=$2 ORDER BY revision DESC LIMIT 1', [agencyId, formId],
    )).rows[0]
    if ((prior?.revision ?? 0) !== input.expectedRevision) fail(409, 'Form revision changed')
    await verifyBudgetStreams(validated.definition, { agencyId, admin, portal: db })
    const next = input.expectedRevision + 1
    await db.query('INSERT INTO business.forms VALUES ($1,$2,$3,$4)',
      [agencyId, formId, next, JSON.stringify(validated.definition)])
    return { formId, revision: next }
  })
})

async function publicationHead(db: PoolClient, agencyId: string, recipient: Recipient) {
  const query = sql`SELECT payload FROM business.resolved_publications
    WHERE agency_id=${agencyId} AND context_id=${recipient.contextId} AND organization_id=${recipient.organizationId}
    ORDER BY sequence DESC LIMIT 1`.compile(portalPublicationReader())
  const row = (await db.query<{ payload: unknown }>(query.sql, [...query.parameters])).rows[0]
  const head = row && publication.parse(row.payload)
  return head?.retired ? undefined : head
}

export async function pauseApplication(db: PoolClient, input: {
  agencyId: string; opportunityId: string; revision: number; organizationId?: string; publicationId?: string
}) {
  const { agencyId, opportunityId, revision: released, organizationId, publicationId } = input
  if (organizationId && publicationId) {
    await lock(db, 'publication', agencyId, organizationId, opportunityId)
    const head = await publicationHead(db, agencyId, { contextId: opportunityId, organizationId })
    if (!head || head.applicationRevision !== released) fail(409, 'Selected publication changed')
    const pauseId = 'pause-' + createHash('sha256').update(JSON.stringify([organizationId, publicationId])).digest('hex')
    if (head.intakePaused && head.publicationId === pauseId) return
    if (head.publicationId !== publicationId || head.intakePaused) fail(409, 'Selected publication changed')
    await insertPublication(db, {
      record: { ...head, publicationId: pauseId, intakePaused: true },
      request: { kind: 'application.pause', organizationId, publicationId, applicationRevision: released },
    })
    return
  }
  const audience = await db.query(`SELECT 1 FROM (
      SELECT DISTINCT ON (organization_id) payload FROM business.publications
      WHERE agency_id=$1 AND context_id=$2 ORDER BY organization_id, sequence DESC
    ) heads WHERE payload->>'applicationRevision'=$3 AND NOT (payload @> '{"retired":true}') LIMIT 1`, [agencyId, opportunityId, String(released)])
  if (audience.rowCount) fail(409, 'Select a publication for this application')
}

export async function distributeOtherForm(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const input = await body(event, distributionCommand)
  return agencyTransaction(event, agencyId, async (db, admin, actor) => {
    const staffAction = { agencyId, action: 'publication.distribute', targetId: input.commandId } as const
    const query = sql`SELECT id, sequence, organization_id, request FROM business.publications
      WHERE agency_id=${agencyId} AND request->>'commandId'=${input.commandId}`.compile(portalPublicationReader())
    const replay = (await db.query<PublishedRow>(query.sql, [...query.parameters])).rows
    if (replay.length) {
      for (const row of replay) exact(row.request, input)
      await recoverPublicationAction(admin, staffAction, replay)
      return { published: replay.length }
    }
    const { reviewToken, commandId, ...selection } = input
    const { review, targets, form } = await resolveDistribution(db, agencyId, selection)
    if (review.reviewToken !== reviewToken) fail(409, 'Review the changed publication audience')
    for (const target of targets) {
      const { organizationId, contextId } = target
      await lock(db, 'publication', agencyId, organizationId, contextId)
      const head = await publicationHead(db, agencyId, target)
      if (!head || head.publicationId !== target.publicationId) fail(409, 'Agreement publication changed')
      const publicationId = 'other-' + createHash('sha256').update(JSON.stringify([commandId, contextId, organizationId])).digest('hex')
      const record = distributeQuestionnaire(head, { publicationId, form })
      if (!record) fail(422, 'An agreement already uses this questionnaire as an ordinary form')
      await insertPublication(db, { record, request: input })
    }
    await auditAdminAccess(admin, { ...staffAction, actorId: actor.userId })
    return { published: targets.length }
  })
}

export const createPublication = defineEventHandler(async event => {
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  const input = await body(event, publishRequest)
  return agencyTransaction(event, agencyId, async (db, admin, actor) => {
    const staffAction = { agencyId, action: 'publication.record', targetId: input.publicationId } as const
    const query = portalPublicationReader().withTables<{ 'business.publications': PublishedRow & { agency_id: string } }>()
      .selectFrom('business.publications').select(['id', 'sequence', 'organization_id', 'request'])
      .where('agency_id', '=', agencyId).where('id', '=', input.publicationId).compile()
    const prior = (await db.query<PublishedRow>(query.sql, [...query.parameters])).rows[0]
    if (prior) {
      exact(prior.request, input)
      await recoverPublicationAction(admin, staffAction, [prior])
      return { publicationId: input.publicationId, sequence: prior.sequence, status: 'published' }
    }
    const { organizationId, contextId } = input
    await lock(db, 'publication', agencyId, organizationId, contextId)
    const recipient = sql`SELECT id FROM business.publication_organizations WHERE id=${organizationId}`.compile(portalPublicationReader())
    if (!(await db.query(recipient.sql, [...recipient.parameters])).rowCount) fail(404, 'Portal organization not found')
    const source = await fundingContext(db, agencyId, contextId)
    if (!source || source.revision !== input.contextRevision) fail(409, 'Context revision changed')
    const workflows = input.financialWorkflows ?? []
    if (input.bundles.some(bundle => (bundle.subject === 'application') !== (source.context.kind === 'opportunity'))
      || (workflows.length && source.context.kind !== 'agreement'))
      fail(400, 'Publication must match the selected context')
    const head = await publicationHead(db, agencyId, input)
    if (source.context.kind === 'opportunity') {
      const { setup } = await applicationHead(admin, agencyId, contextId)
      if (!listingComplete(source.context, true) || !releaseMatches(setup, {
        revision: input.applicationRevision, forms: input.bundles[0]?.forms ?? [],
        eligibility: source.context.information?.eligibility,
      })) fail(409, 'Review the listing and published application')
      if (pausedRelease(head, setup.revision)) fail(409, 'Release the application again before reopening intake')
    } else {
      if (input.applicationRevision !== undefined) fail(400, 'Unexpected application revision')
      if (input.expectedHead !== (head?.publicationId ?? null)) fail(409, 'Agreement publication changed')
    }
    const distributed = head?.bundles.find(bundle => bundle.subject === 'agreement')?.forms.filter(form => form.otherForm) ?? []
    if (!input.bundles.length && !workflows.length && !distributed.length)
      fail(400, 'A publication requires at least one form or financial workflow')
    const ordinary = input.bundles.find(bundle => bundle.subject === 'agreement')
    if (ordinary?.forms.some(pin => distributed.some(form => form.formId === pin.formId)))
      fail(422, 'An Other form cannot also be an ordinary agreement form')
    const application = source.context.kind === 'opportunity'
    async function questionnaire(pin: z.infer<typeof formPin>) {
      const form = (await db.query<{ definition: unknown }>(
        'SELECT definition FROM business.forms WHERE agency_id=$1 AND form_id=$2 AND revision=$3', [agencyId, pin.formId, pin.revision],
      )).rows[0]
      if (!form) fail(404, 'Form revision not found')
      const definition = designerSurveySchema.parse(form.definition)
      if (application && !questionnaireReady(definition))
        fail(422, 'Invalid application questionnaire')
      if (definition.questions.some(question => question.type === 'claim' || question.type === 'forecast'))
        fail(422, 'Financial fields are provided by the agreement workflow')
      return { ...pin, definition }
    }
    const bundles: Publication['bundles'] = await Promise.all(input.bundles.map(async bundle => ({
      subject: bundle.subject, forms: await Promise.all(bundle.forms.map(questionnaire)),
    })))
    const agreementContext = source.context
    if (agreementContext.kind === 'agreement') {
      for (const workflow of workflows) {
        const year = agreementContext.financial.find(item => item.fiscalYearId === workflow.fiscalYearId)
        const config = year && { ...year.balance, cadence: workflow.cadence }
        if (!config || !financialConfigurationReady({ type: workflow.subject, config, required: true }))
          fail(422, 'The selected fiscal year needs an agreement budget')
        const claim = workflow.subject === 'claim'
        const title = claim ? { en: 'Claim expenses', fr: 'Dépenses de la demande' }
          : { en: 'Forecast amounts', fr: 'Montants prévus' }
        const questionId = claim ? 'expenses' : 'amounts'
        const formId = 'agreement-' + workflow.subject
        if (workflow.questions.some(pin => pin.formId === formId)) fail(422, 'Reserved financial entry identifier')
        const progress = { en: 'Progress', fr: 'Progrès' }
        const supportingDocuments = { en: 'Supporting documents', fr: 'Documents justificatifs' }
        const definition = designerSurveySchema.parse({
          schemaVersion: 6, title, attachments: { enabled: true },
          questions: [
            { id: questionId, type: workflow.subject, label: title, config, required: true },
            ...(claim ? [
              { id: 'progress-description', type: 'textarea', required: false,
                label: { en: 'Describe progress this period', fr: 'Décrivez les progrès réalisés pendant cette période' } },
            ] : []),
            { id: 'supporting-documents', type: 'upload', label: supportingDocuments, required: false },
          ],
          pages: [
            { id: workflow.subject, title, questionIds: [questionId, 'supporting-documents'], groups: [], branches: [] },
            ...(claim ? [{ id: 'progress', title: progress, questionIds: ['progress-description'], groups: [], branches: [] }] : []),
          ],
        })
        const extraForms = await Promise.all(workflow.questions.map(async ({ beforeAmounts, ...pin }) => ({
          beforeAmounts, form: await questionnaire(pin),
        })))
        const forms = [
          ...extraForms.filter(entry => entry.beforeAmounts).map(entry => entry.form),
          { formId, revision: source.revision, definition },
          ...extraForms.filter(entry => !entry.beforeAmounts).map(entry => entry.form),
        ]
        if (forms.length > 100 || new Set(forms.map(form => form.formId)).size !== forms.length)
          fail(422, 'Financial forms must have unique identifiers and fit the submission limit')
        bundles.push({ subject: workflow.subject, forms })
      }
    }
    if (distributed.length) {
      const agreement = bundles.find(bundle => bundle.subject === 'agreement')
      if (agreement) agreement.forms.push(...distributed)
      else bundles.push({ subject: 'agreement', forms: distributed })
    }
    const record = publication.parse({
      formatVersion: 1, agencyId, publicationId: input.publicationId, contextRevision: input.contextRevision,
      applicationRevision: input.applicationRevision, intakePaused: input.applicationRevision ? false : undefined,
      organizationId, contextId, context: source.context, bundles,
    })
    const result = await insertPublication(db, { record, request: input })
    await auditAdminAccess(admin, { ...staffAction, actorId: actor.userId })
    return result
  })
})

export const readPublication = defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  const publicationId = param(event, 'publicationId')
  const row = (await sql<{ sequence: number; direct: boolean }>`
    SELECT sequence, request ? 'bundles' AS direct FROM business.publications
    WHERE agency_id=${agencyId} AND id=${publicationId}`.execute(portalPublicationReader())).rows[0]
  if (!row) fail(404, 'Publication not found')
  if (row.direct && !await hasPublicationAction(getAuthDb(), { agencyId, action: 'publication.record', targetId: publicationId }))
    fail(503, 'Retry the original publication command')
  return { publicationId, sequence: row.sequence, status: 'published' }
})

const agencyBrowse = z.strictObject({
  q: z.string().trim().max(120).default(''),
  kind: z.enum(['agreement', 'opportunity']).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  context: id.optional(),
  browse: z.literal('none').optional(),
})

async function applicationQuestionnaires(agencyId: string, opportunityId: string) {
  const { setup } = await applicationHead(getAuthDb(), agencyId, opportunityId)
  const successor = setup.workingDefinition && questionnaireSuccessor(setup.workingDefinition.formId, setup.forms)
  const requested = successor ? [...setup.forms, successor] : setup.forms
  if (!requested.length) return
  const { rows } = await sql<{ formId: string; revision: number; definition: unknown }>`
    SELECT f.form_id AS "formId", f.revision, f.definition
    FROM jsonb_array_elements(${JSON.stringify(requested)}::jsonb) WITH ORDINALITY AS pin(value, position)
    JOIN business.forms f ON f.agency_id=${agencyId}
      AND f.form_id=pin.value->>'formId' AND f.revision=(pin.value->>'revision')::bigint
    ORDER BY pin.position
  `.execute(portalPublicationReader())
  const workingSuccessor = successor && rows.find(form => form.formId === successor.formId && form.revision === successor.revision)
  const pinnedForms = rows.filter(form => form !== workingSuccessor)
  return { ...(pinnedForms.length && { pinnedForms }), workingSuccessor }
}

export const readAgency = defineEventHandler(async event => {
  const agencyId = param(event, 'agencyId')
  const parsed = agencyBrowse.safeParse(getQuery(event))
  if (!parsed.success) fail(400, 'Invalid catalogue filters')
  const { q, kind, page, context: selectedId, browse } = parsed.data
  const db = portalPublisher()
  const [contexts, forms, organizations, publications, questionnaires] = await Promise.all([
    fundingContextPage(portalPublicationReader(), { agencyId, q, kind, page, selectedId, browse }),
    db.query(`SELECT DISTINCT ON (form_id) form_id AS "formId",revision,definition
      FROM business.forms WHERE agency_id=$1 ORDER BY form_id,revision DESC`, [agencyId]),
    selectedId ? sql`SELECT id, name FROM business.publication_organizations ORDER BY lower(name), id`
      .execute(portalPublicationReader()) : undefined,
    sql`WITH scoped AS (
        SELECT id, organization_id, sequence FROM business.publications
        WHERE agency_id=${agencyId} AND context_id=${selectedId ?? null}
      ), selected AS (
        (SELECT id FROM scoped ORDER BY sequence DESC LIMIT 100)
        UNION
        (SELECT DISTINCT ON (organization_id) id FROM scoped ORDER BY organization_id, sequence DESC)
      )
      SELECT p.id AS "publicationId", p.sequence, p.payload, p.published_at AS "publishedAt",
        CASE WHEN p.request->>'kind'='application.pause' THEN p.request->>'publicationId' END AS "pausedPublicationId"
      FROM business.resolved_publications p JOIN selected ON selected.id=p.id
      WHERE p.agency_id=${agencyId} ORDER BY p.sequence DESC`.execute(portalPublicationReader()),
    selectedId ? applicationQuestionnaires(agencyId, selectedId) : undefined,
  ])
  return { ...contexts, forms: forms.rows, ...questionnaires,
    publications: publications.rows, organizations: organizations?.rows ?? [] }
})
