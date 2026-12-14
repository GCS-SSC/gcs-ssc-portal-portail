import { opportunityState } from '../../../shared/opportunityFilters'
import { applicationCheckErrors, applicationChecksSchema } from '../../../shared/applicationChecks'
import type { ApplicationChecks } from '../../../shared/applicationChecks'
import type { PortalRole } from '../../../shared/auth/portal'
import type { ApiErrorDetail } from 'gcs-common-api-errors'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { defineEventHandler, getQuery } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { answersSchema, baseQuestionId, emptyClaimAnswer, readClaimAnswer, readUploadAnswer, resolveSurvey, validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import { requirePortalAccess } from '../auth/access'
import { requireSameOrigin } from '../auth/request'
import { getAuthDb } from '../auth/runtime'
import { lock, transaction } from '../database/transaction'
import { body, fail, id, param, parse, revision, sequence } from './http'
import { publication, runLimitReached, subject } from './publication'
import type { category, Publication, Subject } from './publication'
import { assessFinancial, financialContext } from './financial'

export const formAnswers = z.array(z.strictObject({ formId: id, answers: answersSchema })).min(1).max(100)
const correction = z.strictObject({ submissionId: id, sequence: revision, publicationId: id, revision })
const draftRequest = z.strictObject({ expectedRevision: sequence, publicationId: id, forms: formAnswers, applicationChecks: applicationChecksSchema.optional(), correction: correction.optional() })
const reviewRequest = z.strictObject({ expectedRevision: revision })
const submitRequest = reviewRequest.extend({ reviewToken: z.string().regex(/^[a-f0-9]{64}$/) })

type Scope = { agencyId: string; organizationId: string; contextId: string; subject: Subject; formId?: string }
type Draft = {
  id: string; publication_id: string; revision: number; answers: z.infer<typeof formAnswers>
  application_checks: ApplicationChecks | null
  review_token: string | null; submission_id: string | null; correction_sequence: number | null; cancelled: boolean; submitted_revision: number | null
}
type PublicationRow = { payload: unknown }
export type Submission = {
  id: string; agency_id: string; organization_id: string; context_id: string; subject: Subject;
  publication_id: string; revision: number; sequence: number;
  submission_state: 'submitted' | 'withdrawn' | 'cancelled'; business_status: { terminal: boolean } | null;
}

const scopeSelectors = z.object({ agencyId: id.optional(), formId: id.optional() })
const submissionScope = scopeSelectors.extend({ contextId: id, subject })

type ApplicantRoute = z.infer<typeof submissionScope> & { organizationId: string }

function contextRoute(event: H3Event): ApplicantRoute {
  const organizationId = param(event, 'organizationId')
  const opportunity = Boolean(event.context.params?.opportunityId)
  const contextId = param(event, opportunity ? 'opportunityId' : 'agreementId')
  const requestedSubject = opportunity ? 'application' : parse(subject.exclude(['application']), param(event, 'subject'))
  const { agencyId, formId } = parse(scopeSelectors, getQuery(event))
  return { organizationId, contextId, subject: requestedSubject, agencyId, formId }
}

async function requireApplicantSubject(event: H3Event, scope: Scope, action: 'view' | 'edit' | 'submit', db: PoolClient) {
  return requirePortalAccess(event, {
    action, organizationId: scope.organizationId, subject: {
      kind: scope.subject === 'application' ? 'opportunity' : 'agreement',
      id: scope.contextId, agencyId: scope.agencyId, subject: scope.subject,
    },
  }, db)
}

function keys(scope: Scope) {
  return [scope.agencyId, scope.organizationId, scope.contextId, scope.subject]
}

const publicationSelect = `SELECT DISTINCT ON (agency_id,context_id) payload
  FROM business.resolved_publications WHERE organization_id=$1`
const publicationOrder = ' ORDER BY agency_id, context_id, sequence DESC'

export async function applicant<T>(event: H3Event, action: 'view' | 'edit' | 'submit', run: (
  db: PoolClient, scope: Scope, userId: string, current: Publication, subjectRole: PortalRole | undefined
) => Promise<T>, historical = false, route: ApplicantRoute = contextRoute(event)) {
  const { organizationId, contextId, agencyId, subject: requestedSubject, formId } = route
  const kind = requestedSubject === 'application' ? 'opportunity' : 'agreement'
  if (formId && requestedSubject !== 'agreement') fail(400, 'Form selection requires an agreement')
  return transaction(getAuthDb(), async db => {
    const sql = publicationSelect + ' AND context_id=$2 AND ($3::text IS NULL OR agency_id=$3)' + publicationOrder
    const heads = (await db.query<PublicationRow>(sql, [organizationId, contextId, agencyId])).rows
    const permitted = []
    for (const head of heads) {
      const current = publication.parse(head.payload)
      if (current.context.kind !== kind) continue
      const scope = { agencyId: current.agencyId, organizationId, contextId, subject: requestedSubject, formId }
      try {
        const identity = await requireApplicantSubject(event, scope, action, db)
        permitted.push({ scope, ...identity })
      } catch (error) {
        if (!denied(error)) throw error
      }
    }
    if (!permitted.length) fail(heads.length ? 403 : 404, heads.length ? 'Subject access denied' : 'Publication not found')
    if (permitted.length !== 1) fail(409, 'Specify agencyId for this context')
    const authorized = permitted[0]
    if (!authorized) fail(403, 'Subject access denied')
    const { scope, userId } = authorized
    const subjectRole = 'subjectRole' in authorized ? authorized.subjectRole : undefined
    if (event.method !== 'GET' || (scope.subject === 'application' && action === 'edit'))
      await lock(db, 'publication', scope.agencyId, organizationId, contextId)
    const row = (await db.query<PublicationRow>(sql, [organizationId, contextId, scope.agencyId])).rows[0]
    if (!row) fail(404, 'Publication not found')
    const current = publication.parse(row.payload)
    if (!historical && (current.retired || !current.bundles.some(bundle => bundle.subject === scope.subject)))
      fail(404, 'Subject publication not found')
    if (event.method !== 'GET' && scope.formId)
      await lock(db, 'other-form', scope.agencyId, contextId, scope.formId)
    return run(db, scope, userId, current, subjectRole)
  })
}

export async function applicantWrite<S extends z.ZodType, T>(event: H3Event, schema: S,
  action: 'edit' | 'submit', run: (db: PoolClient, scope: Scope, userId: string, current: Publication, input: z.output<S>) => Promise<T>,
  historical = false) {
  requireSameOrigin(event)
  const input = await body(event, schema)
  return applicant(event, action, (db, scope, userId, current) => run(db, scope, userId, current, input), historical)
}

function denied(error: unknown) {
  return typeof error === 'object' && error !== null && 'statusCode' in error && error.statusCode === 403
}

export const listPublications = defineEventHandler(async event => {
  const organizationId = param(event, 'organizationId')
  const kind = event.path.split('?')[0]?.endsWith('/opportunities') ? 'opportunity' : 'agreement'
  return transaction(getAuthDb(), async db => {
    const rows = (await db.query<PublicationRow>(publicationSelect + publicationOrder, [organizationId])).rows
    const visible = []
    for (const row of rows) {
      const current = publication.parse(row.payload)
      if (current.retired || current.context.kind !== kind) continue
      const bundles = []
      const categories = new Map<string, z.infer<typeof category>>()
      for (const bundle of current.bundles) {
        try {
          await requireApplicantSubject(event, {
            agencyId: current.agencyId, organizationId, contextId: current.contextId, subject: bundle.subject,
          }, 'view', db)
          if (bundle.subject !== 'agreement') bundles.push(bundle)
          else {
            for (const form of bundle.forms) {
              const category = form.otherForm?.category
              if (category) categories.set(category.id, category)
            }
            bundles.push(bundle)
          }
        } catch (error) {
          if (!denied(error)) throw error
        }
      }
      if (bundles.length) visible.push({ ...visiblePublication(current, bundles), otherFormCategories: [...categories.values()] })
    }
    return visible
  })
})

async function activeRunCounts(db: PoolClient, current: Publication) {
  const { rows } = await db.query<{ formId: string; count: number }>(`
    SELECT runs.form_id AS "formId", count(*)::integer AS count
    FROM (
      SELECT d.answers->0->>'formId' AS form_id
      FROM business.drafts d
      WHERE d.agency_id=$1 AND d.context_id=$2
        AND d.subject='agreement' AND NOT d.cancelled AND d.submission_id IS NULL
      UNION ALL
      SELECT e.payload->'items'->0->>'formId'
      FROM business.submissions s
      JOIN business.submission_evidence e ON e.submission_id=s.id AND e.revision=s.revision
      WHERE s.agency_id=$1 AND s.context_id=$2
        AND s.subject='agreement' AND s.submission_state='submitted'
    ) runs GROUP BY runs.form_id`, [current.agencyId, current.contextId])
  return new Map(rows.map(row => [row.formId, row.count]))
}

async function formLimitReached(db: PoolClient, current: Publication, form: Publication['bundles'][number]['forms'][number] | undefined) {
  if (typeof form?.otherForm?.maxRuns !== 'number') return false
  const counts = await activeRunCounts(db, current)
  return runLimitReached(form.otherForm.maxRuns, counts.get(form.formId) ?? 0)
}

export const getPublication = defineEventHandler(event => applicant(event, 'view', async (db, scope, _user, current, subjectRole) => {
  if (current.retired) fail(404, 'Subject publication not found')
  const bundles = [bundleFor(current, scope)]
  const atCapacity = await formLimitReached(db, current, bundles[0]?.forms[0])
  return {
    ...visiblePublication(current, bundles), atCapacity,
    ...(scope.subject !== 'agreement' ? { subjectRole } : {}),
  }
}, true))

function visiblePublication(current: Publication, bundles: Publication['bundles']): Publication {
  return { ...current, bundles }
}

function bundleFor(snapshot: Publication, scope: Scope) {
  const bundle = snapshot.bundles.find(item => item.subject === scope.subject)
  if (!bundle) fail(409, 'Published bundle changed')
  if (scope.subject !== 'agreement') return bundle
  const forms = scope.formId
    ? bundle.forms.filter(form => form.formId === scope.formId)
    : bundle.forms.filter(form => !form.otherForm)
  if (!forms.length) fail(404, 'Published form not found')
  return { ...bundle, forms }
}

async function requireAvailable(db: PoolClient, scope: Scope, current: Publication) {
  const form = bundleFor(current, scope).forms[0]
  if (await formLimitReached(db, current, form)) fail(409, 'This form has reached its submission limit')
}

function streamIds(context: Publication['context']) {
  return 'streams' in context ? context.streams.map(stream => stream.id).sort() : [context.streamId]
}

async function pinned(db: PoolClient, scope: Scope, current: Publication, publicationId: string) {
  if (publicationId === current.publicationId) return current
  const prior = (await db.query<PublicationRow>(
    'SELECT payload FROM business.resolved_publications WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND id=$4',
    [scope.agencyId, scope.organizationId, scope.contextId, publicationId],
  )).rows[0]
  if (!prior) fail(409, 'Pinned publication is unavailable')
  const previous = publication.parse(prior.payload)
  if (scope.subject === 'application' && !isDeepStrictEqual(applicationTerms(previous).eligibility, applicationTerms(current).eligibility))
    fail(409, 'Published eligibility changed')
  if (previous.retired || previous.organizationId !== current.organizationId || previous.contextId !== current.contextId
      || !isDeepStrictEqual(streamIds(previous.context), streamIds(current.context))
      || ((scope.subject !== 'claim' && scope.subject !== 'forecast')
        && !isDeepStrictEqual(bundleFor(previous, scope), bundleFor(current, scope))))
    fail(409, 'Published definition or recipient changed')
  return previous
}

function applicationTerms(snapshot: Publication) {
  const information = snapshot.context.kind === 'opportunity' ? snapshot.context.information : undefined
  if (!information?.eligibility || information.minimumCents === undefined || information.maximumCents === undefined)
    fail(409, 'Application terms are unavailable')
  return information
}

function requireOpen(publication: Publication) {
  const { opensAt, closesAt } = publication.context
  const state = opportunityState({ opensAt, closesAt, intakePaused: publication.intakePaused }, Date.now())
  if (state === 'paused') fail(409, 'Applications are paused')
  if (state !== 'open') fail(409, 'Submission window is closed')
  if (publication.context.kind === 'opportunity') applicationTerms(publication)
}

async function getScopedDraft(db: PoolClient, scope: Scope, draftId: string) {
  return (await db.query<Draft>(
    'SELECT * FROM business.drafts WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND subject=$4 AND id=$5'
      + " AND ($6::text IS NULL OR (jsonb_array_length(answers)=1 AND answers->0->>'formId'=$6))",
    [...keys(scope), draftId, scope.formId ?? null],
  )).rows[0]
}

function draftResponse(draft: Draft) {
  return {
    ...(draft.application_checks && { applicationChecks: draft.application_checks }),
    id: draft.id, revision: draft.revision, publicationId: draft.publication_id, forms: draft.answers,
    submissionState: draft.cancelled ? 'cancelled' : draft.submitted_revision ? 'submitted' : 'draft',
    status: null, terminal: draft.cancelled, requestsPending: false,
    reviewToken: draft.review_token, submissionId: draft.submitted_revision ? draft.submission_id : null,
  }
}

export const listDrafts = defineEventHandler(event => applicant(event, 'edit', async (db, scope) => {
  const { rows } = await db.query<Pick<Draft, 'id' | 'revision' | 'answers'> & {
    saved_at: Date | null; payload: unknown; version: number
  }>(
    `SELECT d.id, d.revision, d.answers, d.saved_at, p.payload, COALESCE(s.revision + 1, 1) AS version
     FROM business.drafts d
     JOIN business.resolved_publications p ON p.agency_id=d.agency_id AND p.id=d.publication_id
     LEFT JOIN business.submissions s ON s.id=d.submission_id
     WHERE d.agency_id=$1 AND d.organization_id=$2 AND d.context_id=$3 AND d.subject=$4
       AND d.submitted_revision IS NULL AND NOT d.cancelled
       AND ($5::text IS NULL OR (jsonb_array_length(d.answers)=1 AND d.answers->0->>'formId'=$5))
     ORDER BY d.id LIMIT 100`, [...keys(scope), scope.formId ?? null],
  )
  return rows.map(row => {
    const summary = { id: row.id, revision: row.revision }
    if (scope.subject !== 'claim' && scope.subject !== 'forecast') return summary
    for (const form of bundleFor(publication.parse(row.payload), scope).forms) {
      const field = form.definition.questions.find(question => question.type === scope.subject)
      if (field?.type !== 'claim' && field?.type !== 'forecast') continue
      const answer = row.answers.find(item => item.formId === form.formId)?.answers[field.id]
      const claim = field.type === 'claim' ? readClaimAnswer(answer ?? '') ?? emptyClaimAnswer() : undefined
      return { ...summary, financial: {
        fiscalStart: field.config.periodStart, version: row.version, savedAt: row.saved_at?.toISOString() ?? null,
        ...(claim && { reporting: { start: claim.periodStart, end: claim.periodEnd } }),
      } }
    }
    return summary
  })
}))

export const allocateDraftId = defineEventHandler(event => applicantWrite(event, z.strictObject({ correction: correction.optional() }), 'edit',
  async (db, scope, _userId, current, input) => {
    if (scope.subject === 'application') {
      requireOpen(current)
      if (!input.correction) {
        const { rows } = await db.query<{ id: string }>(
          `INSERT INTO business.application_starts (agency_id, organization_id, context_id, publication_id)
           VALUES ($1, $2, $3, $4) RETURNING draft_id AS id`,
          [scope.agencyId, scope.organizationId, scope.contextId, current.publicationId],
        )
        return rows[0]
      }
    }
    if (input.correction) {
      const submission = await confirmCorrection(db, scope, current, input.correction)
      const existing = (await db.query<{ id: string }>(
        'SELECT id FROM business.drafts WHERE submission_id=$1 AND correction_sequence=$2',
        [submission.id, input.correction.sequence],
      )).rows[0]
      if (existing) return existing
    }
    const { rows } = await db.query<{ id: string }>("SELECT nextval('public.record_id_seq')::text AS id")
    return rows[0]
  }))

export const readDraft = defineEventHandler(event => {
  const route = contextRoute(event)
  return applicant(event, route.subject === 'application' ? 'edit' : 'view', async (db, scope, _userId, current) => {
    const draft = await getScopedDraft(db, scope, param(event, 'draftId'))
    if (!draft) fail(404, 'Draft not found')
    const snapshot = await pinned(db, scope, current, draft.publication_id)
    return { ...draftResponse(draft), bundle: bundleFor(snapshot, scope) }
  }, false, route)
})

function prepareForms(snapshot: Publication, current: Publication, scope: Scope, input: Draft['answers'],
  mode: 'draft' | 'submit') {
  const bundle = bundleFor(snapshot, scope)
  if (input.length !== bundle.forms.length) fail(400, 'Answers must match the ordered bundle')
  const signatures: unknown[] = []
  const advisories = []
  const issues: ApiErrorDetail[] = []
  const items: {
    itemId: string; formId: string; formRevision: number; definition: Publication['bundles'][number]['forms'][number]['definition']
    answers: Draft['answers'][number]['answers']; attachments: Array<NonNullable<ReturnType<typeof readUploadAnswer>>[number] & { answerId: string }>
    balanceContext: ReturnType<typeof financialContext>
  }[] = []
  for (const [index, form] of bundle.forms.entries()) {
    const entry = input[index]
    if (!entry || entry.formId !== form.formId) fail(400, 'Answers must match the ordered bundle')
    const definition = mode === 'submit' ? {
      ...form.definition, questions: form.definition.questions.map(question => question.type === 'claim' || question.type === 'forecast'
        ? { ...question, config: { ...question.config, balanceEnforcement: 'advisory' as const } } : question),
    } : form.definition
    const checked = validateSurveyAnswers(definition, entry.answers, mode)
    if (mode === 'submit' && resolveSurvey(definition, entry.answers).ending) {
      issues.push({ path: `forms.${index}`, code: 'end', message: 'This form ends here.' })
    }
    const attachments = []
    let balanceContext: ReturnType<typeof financialContext>
    for (const [answerId, raw] of Object.entries(checked.answers)) {
      const question = form.definition.questions.find(item => item.id === baseQuestionId(answerId))
      if (question?.type === 'upload') {
        attachments.push(...(readUploadAnswer(raw) ?? []).map(file => ({ ...file, answerId })))
      }
      if ((question?.type === 'claim' || question?.type === 'forecast') && mode === 'submit' && raw) {
        const year = financialContext(current, question.config)
        if (!year) fail(409, 'Fiscal year is no longer published')
        balanceContext = year
        const financial = assessFinancial(question, raw, year)
        signatures.push(financial.signature)
        for (const issue of financial.issues) {
          issues.push({ path: `forms.${index}.answers.${answerId}.${issue.path}`, code: issue.code, message: 'Check this financial value.' })
        }
        if (financial.advisories.length) advisories.push({ formId: form.formId, answerId, issues: financial.advisories })
      }
    }
    for (const [answerId, code] of Object.entries(checked.errors)) {
      issues.push({ path: `forms.${index}.answers.${answerId}`, code, message: 'Check this answer.' })
    }
    items.push({
      itemId: form.formId, formId: form.formId, formRevision: form.revision, definition: form.definition, answers: checked.answers,
      attachments, balanceContext,
    })
  }
  return { items, issues, advisories, signatures }
}

export async function getSubmission(db: PoolClient, scope: Scope, submissionId: string, forUpdate = false) {
  const row = (await db.query<Submission>(
    'SELECT * FROM business.submissions WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND subject=$4 AND id=$5'
      + (forUpdate ? ' FOR UPDATE' : ''), [...keys(scope), submissionId],
  )).rows[0]
  if (!row) fail(404, 'Submission not found')
  return row
}

const receiptProjection = `e.payload || (to_jsonb(l)-'id')`

async function evidence(db: PoolClient, submissionId: string, revision: number, formId?: string) {
  const row = (await db.query<{ payload: unknown }>(
    `SELECT ${receiptProjection} AS payload
      FROM business.submission_evidence e JOIN business.submissions s ON s.id=e.submission_id
      JOIN business.submission_lifecycle l ON l.id=e.submission_id WHERE e.submission_id=$1 AND e.revision=$2
      AND ($3::text IS NULL OR (jsonb_array_length(payload->'items')=1 AND payload->'items'->0->>'formId'=$3))`,
    [submissionId, revision, formId ?? null],
  )).rows[0]
  if (!row) fail(404, 'Submission revision not found')
  return row.payload
}

export async function confirmCorrection(db: PoolClient, scope: Scope, current: Publication, input: z.infer<typeof correction>) {
  const submission = await getSubmission(db, scope, input.submissionId, true)
  if (submission.submission_state !== 'submitted' || submission.business_status?.terminal) fail(409, 'Submission is terminal')
  if (submission.revision !== input.revision || current.retired || current.publicationId !== input.publicationId)
    fail(409, 'Correction publication or revision changed')
  const confirmation = (await db.query(
    "SELECT 1 FROM business.follow_ups WHERE submission_id=$1 AND revision=$2 AND sequence=$3 AND payload->>'action'='return-confirmed'",
    [submission.id, submission.revision, input.sequence],
  )).rows[0]
  if (!confirmation) fail(409, 'Return pickup has not been confirmed')
  return submission
}

export const putDraft = defineEventHandler(event => applicantWrite(event, draftRequest, 'edit', async (db, scope, _userId, current, input) => {
  const draftId = param(event, 'draftId')
  const draft = await getScopedDraft(db, scope, draftId)
  if ((draft?.revision ?? 0) !== input.expectedRevision || draft?.submitted_revision || draft?.cancelled)
    fail(409, 'Draft revision changed')
  if (draft && input.publicationId !== draft.publication_id) fail(409, 'Draft publication cannot change')
  if (draft && input.correction) fail(400, 'Correction is supplied only when creating a draft')
  if (!draft) await requireAvailable(db, scope, current)
  const snapshot = await pinned(db, scope, current, input.publicationId)
  const correctionSubmission = input.correction ? await confirmCorrection(db, scope, current, input.correction) : null
  if (!draft && (scope.subject === 'claim' || scope.subject === 'forecast')) {
    const source = correctionSubmission ? (await db.query<{ publication_id: string }>(
      "SELECT payload->>'publicationId' AS publication_id FROM business.submission_evidence WHERE submission_id=$1 AND revision=$2",
      [correctionSubmission.id, correctionSubmission.revision],
    )).rows[0]?.publication_id : current.publicationId
    if (source !== input.publicationId) fail(409, 'Draft must use its originating publication')
  }
  if (scope.subject === 'application' || (!correctionSubmission && !draft?.correction_sequence)) requireOpen(current)
  if (scope.subject === 'application') {
    if (!input.applicationChecks || (!draft && !input.applicationChecks.eligible))
      fail(422, 'Confirm eligibility before starting an application')
  } else if (input.applicationChecks) fail(400, 'Checks require an application')
  const preserve = draft && input.applicationChecks?.eligible === false
  const checks = preserve ? { ...draft.application_checks, eligible: false } : input.applicationChecks
  const answers = preserve ? draft.answers : prepareForms(snapshot, current, scope, input.forms, 'draft')
    .items.map(item => ({ formId: item.formId, answers: item.answers }))
  const next = input.expectedRevision + 1
  const result = draft ? await db.query<Draft>(
    'UPDATE business.drafts SET revision=$2,answers=$3,application_checks=$4,review_token=NULL,saved_at=now() WHERE id=$1 RETURNING *',
    [draftId, next, JSON.stringify(answers), checks],
  ) : await db.query<Draft>(
    `INSERT INTO business.drafts (agency_id,organization_id,context_id,subject,id,publication_id,revision,answers,submission_id,correction_sequence,application_checks)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING *`,
    [...keys(scope), draftId, input.publicationId, next, JSON.stringify(answers), correctionSubmission?.id ?? null, input.correction?.sequence ?? null, checks],
  )
  const saved = result.rows[0]
  if (!saved) fail(409, 'Draft ID is unavailable')
  return { ...draftResponse(saved), bundle: bundleFor(snapshot, scope) }
}))

function reviewToken(draft: Draft, signatures: unknown[]) {
  return createHash('sha256').update(JSON.stringify([draft.id, draft.revision, signatures])).digest('hex')
}

async function validateDraft(db: PoolClient, scope: Scope, current: Publication, draft: Draft) {
  const snapshot = await pinned(db, scope, current, draft.publication_id)
  if (scope.subject === 'application' || !draft.correction_sequence) requireOpen(current)
  const checked = prepareForms(snapshot, current, scope, draft.answers, 'submit')
  if (scope.subject === 'application') {
    const checks = applicationChecksSchema.safeParse(draft.application_checks)
    if (!checks.success) fail(422, 'Complete the application checks')
    const errors = applicationCheckErrors(checks.data, applicationTerms(current))
    for (const [field, code] of Object.entries(errors))
      checked.issues.push({ path: `applicationChecks.${field}`, code, message: 'Check this application value.' })
    checked.signatures.push(current.publicationId, checks.data)
  }
  return { snapshot, ...checked, token: reviewToken(draft, checked.signatures) }
}

export const reviewDraft = defineEventHandler(event => applicantWrite(event, reviewRequest, 'edit', async (db, scope, _userId, current, input) => {
  const draft = await getScopedDraft(db, scope, param(event, 'draftId'))
  if (!draft) fail(404, 'Draft not found')
  if (draft.revision !== input.expectedRevision || draft.submitted_revision || draft.cancelled) fail(409, 'Draft revision changed')
  const checked = await validateDraft(db, scope, current, draft)
  if (checked.issues.length) fail(422, 'Validate answers before review', { details: checked.issues })
  await db.query('UPDATE business.drafts SET review_token=$2 WHERE id=$1', [draft.id, checked.token])
  return { reviewToken: checked.token, advisories: checked.advisories }
}))

export async function submitDraft(event: H3Event) {
  requireSameOrigin(event)
  const input = await body(event, submitRequest)
  const route = { organizationId: param(event, 'organizationId'), ...parse(submissionScope, getQuery(event)) }
  const draftId = param(event, 'draftId')
  return applicant(event, 'submit', async (db, scope, userId, current) => {
    const draft = await getScopedDraft(db, scope, draftId)
    if (!draft) fail(404, 'Draft not found')
    if (draft.cancelled || draft.revision !== input.expectedRevision || draft.review_token !== input.reviewToken)
      fail(409, 'Review the current draft before submitting')
    if (draft.submission_id && draft.submitted_revision) return evidence(db, draft.submission_id, draft.submitted_revision)
    if (current.retired || !current.bundles.some(bundle => bundle.subject === scope.subject)) fail(409, 'Publication closed')
    const submittedAt = new Date().toISOString()
    const checked = await validateDraft(db, scope, current, draft)
    if (checked.token !== input.reviewToken)
      fail(409, scope.subject === 'application' ? 'Publication changed. Review the draft again' : 'Relevant balances changed. Review the draft again')
    if (checked.issues.length) fail(422, 'Validate answers before submitting', { details: checked.issues })
    const publicationId = scope.subject === 'application' ? current.publicationId : checked.snapshot.publicationId
    let submission: Submission | undefined
    if (draft.submission_id && draft.correction_sequence) {
      const previous = await getSubmission(db, scope, draft.submission_id, true)
      await confirmCorrection(db, scope, current, {
        submissionId: previous.id, sequence: draft.correction_sequence,
        revision: previous.revision, publicationId: current.publicationId,
      })
      submission = (await db.query<Submission>(
        'UPDATE business.submissions SET revision=revision+1 WHERE id=$1 RETURNING *', [previous.id],
      )).rows[0]
    } else {
      submission = (await db.query<Submission>(
        `INSERT INTO business.submissions (agency_id,organization_id,context_id,subject,publication_id)
         VALUES ($1,$2,$3,$4,$5) RETURNING *`,
        [...keys(scope), publicationId],
      )).rows[0]
    }
    if (!submission) fail(500, 'Submission was not written')
    const receipt = {
      formatVersion: 1, submissionId: submission.id, revision: submission.revision, agencyId: scope.agencyId,
      organizationId: scope.organizationId, subject: scope.subject,
      publicationId, contextId: scope.contextId,
      contextRevision: current.contextRevision, context: current.context, submittedAt, submittedBy: userId,
      ...(scope.subject === 'application' && {
        originatingPublicationId: checked.snapshot.publicationId,
        applicationChecks: draft.application_checks, eligibility: applicationTerms(current).eligibility,
        applicationRevision: current.applicationRevision,
      }),
      items: checked.items,
    }
    await db.query('INSERT INTO business.submission_evidence (submission_id,revision,payload) VALUES ($1,$2,$3)',
      [submission.id, submission.revision, JSON.stringify(receipt)])
    await db.query('UPDATE business.drafts SET submission_id=$2,submitted_revision=$3 WHERE id=$1',
      [draft.id, submission.id, submission.revision])
    return evidence(db, submission.id, submission.revision)
  }, true, route)
}

export const readSubmission = defineEventHandler(event => applicant(event, 'view', async (db, scope) => {
  const submission = await getSubmission(db, scope, param(event, 'submissionId'))
  const version = getQuery(event).revision
  return evidence(db, submission.id, version === undefined ? submission.revision : parse(z.coerce.number().pipe(revision), version), scope.formId)
}, true))

export const listSubmissions = defineEventHandler(event => applicant(event, 'view', async (db, scope) => {
  const rows = (await db.query<{ payload: unknown }>(`
    SELECT ${receiptProjection} AS payload
    FROM business.submissions s JOIN business.submission_lifecycle l ON l.id=s.id JOIN business.submission_evidence e
      ON e.submission_id=s.id AND e.revision=s.revision
    WHERE s.agency_id=$1 AND s.organization_id=$2 AND s.context_id=$3 AND s.subject=$4
      AND ($5::text IS NULL OR (jsonb_array_length(e.payload->'items')=1 AND e.payload->'items'->0->>'formId'=$5))
    ORDER BY e.sequence DESC LIMIT 100`, [...keys(scope), scope.formId ?? null])).rows
  return rows.map(row => row.payload)
}, true))

export const cancelDraft = defineEventHandler(event => applicantWrite(event, reviewRequest, 'edit', async (db, scope, _userId, _current, input) => {
  const draft = await getScopedDraft(db, scope, param(event, 'draftId'))
  if (!draft) fail(404, 'Draft not found')
  if (draft.revision !== input.expectedRevision || draft.submitted_revision) fail(409, 'Draft revision changed')
  await db.query('UPDATE business.drafts SET cancelled=true,review_token=NULL WHERE id=$1 AND NOT cancelled', [draft.id])
  return draftResponse({ ...draft, cancelled: true, review_token: null })
}, true))

export const withdrawSubmission = defineEventHandler(event => applicantWrite(event, reviewRequest, 'submit', async (db, scope, _userId, _current, input) => {
  const submission = await getSubmission(db, scope, param(event, 'submissionId'), true)
  if (submission.revision !== input.expectedRevision) fail(409, 'Submission revision changed')
  await evidence(db, submission.id, submission.revision, scope.formId)
  const changed = await db.query(`
    UPDATE business.submissions SET submission_state='withdrawn'
    WHERE id=$1 AND (submission_state='withdrawn' OR (submission_state='submitted'
      AND NOT COALESCE((business_status->>'terminal')::boolean, false)))`, [submission.id])
  if (!changed.rowCount) fail(409, 'Submission is terminal')
  return evidence(db, submission.id, submission.revision)
}, true))

export const listApplicantActivity = defineEventHandler(event => {
  const organizationId = param(event, 'organizationId')
  const applications = parse(z.literal('application').optional(), getQuery(event).subject)
  return transaction(getAuthDb(), async db => {
    const { rows: scopes } = await db.query<Pick<Scope, 'agencyId' | 'contextId' | 'subject'> & { drafts: boolean }>(`
      SELECT agency_id AS "agencyId", context_id AS "contextId", subject, bool_or(draft) AS drafts
      FROM (
        SELECT agency_id, context_id, subject, true AS draft
        FROM business.drafts WHERE organization_id=$1 AND NOT cancelled AND submitted_revision IS NULL
        UNION ALL
        SELECT agency_id, context_id, subject, false FROM business.submissions WHERE organization_id=$1
      ) candidates
      WHERE ($2::text IS NULL OR subject=$2)
      GROUP BY agency_id, context_id, subject`, [organizationId, applications ?? null])
    const authorized = []
    for (const scope of scopes) {
      const scoped = { ...scope, organizationId }
      let edit = false
      try {
        await requireApplicantSubject(event, scoped, 'view', db)
      } catch (error) {
        if (denied(error)) continue
        throw error
      }
      if (scope.drafts) {
        try {
          await requireApplicantSubject(event, scoped, 'edit', db)
          edit = true
        } catch (error) {
          if (!denied(error)) throw error
        }
      }
      authorized.push({ ...scope, edit })
    }
    if (!authorized.length) return []
    const { rows } = await db.query(`
      WITH allowed AS (
        SELECT * FROM jsonb_to_recordset($2::jsonb) AS grants("agencyId" text, "contextId" text, subject text, edit boolean)
      )
      SELECT d.id, d.agency_id AS "agencyId", d.context_id AS "contextId", d.subject,
        CASE WHEN d.subject='agreement' AND jsonb_array_length(d.answers)=1 THEN d.answers->0->>'formId' END AS "formId",
        p.payload->'context'->'title' AS title,
        (SELECT f->'definition'->'title'
          FROM jsonb_array_elements(p.payload->'bundles') b, jsonb_array_elements(b->'forms') f
          WHERE b->>'subject'=d.subject AND f->>'formId'=d.answers->0->>'formId' LIMIT 1) AS "formTitle",
        NULL::text AS "submittedAt", 'draft' AS state
      FROM business.drafts d
      JOIN business.resolved_publications p ON p.agency_id=d.agency_id AND p.id=d.publication_id
      JOIN allowed g ON g."agencyId"=d.agency_id AND g."contextId"=d.context_id AND g.subject=d.subject AND g.edit
      WHERE d.organization_id=$1 AND NOT d.cancelled AND d.submitted_revision IS NULL
      UNION ALL
      SELECT s.id, s.agency_id, s.context_id, s.subject,
        CASE WHEN s.subject='agreement' AND jsonb_array_length(e.payload->'items')=1 THEN e.payload->'items'->0->>'formId' END,
        e.payload->'context'->'title', e.payload->'items'->0->'definition'->'title', e.payload->>'submittedAt', s.submission_state
      FROM business.submissions s
      JOIN allowed g ON g."agencyId"=s.agency_id AND g."contextId"=s.context_id AND g.subject=s.subject
      JOIN business.submission_evidence e ON e.submission_id=s.id AND e.revision=s.revision
      WHERE s.organization_id=$1
      ORDER BY "submittedAt" DESC NULLS FIRST, id`, [organizationId, JSON.stringify(authorized)])
    return rows
  })
})
