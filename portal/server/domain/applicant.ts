import { createHash, randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { defineEventHandler, getQuery } from 'h3'
import type { H3Event } from 'h3'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { answersSchema, baseQuestionId, readUploadAnswer, validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import { requirePortalAccess } from '../auth/access'
import { requireSameOrigin } from '../auth/request'
import { getAuthDb } from '../auth/runtime'
import { lock, transaction } from '../database/transaction'
import { body, exact, fail, id, param, parse, revision, sequence } from './http'
import { publication, subject } from './publication'
import type { Publication, Subject } from './publication'
import { assessFinancial, financialContext, nativeDelivery } from './financial'

export const formAnswers = z.array(z.strictObject({ formId: id, answers: answersSchema })).min(1).max(12)
const correction = z.strictObject({ submissionId: id, sequence: revision, linkId: id, linkRevision: revision, revision })
const draftRequest = z.strictObject({ expectedRevision: sequence, publicationId: id, forms: formAnswers, correction: correction.optional() })
const reviewRequest = z.strictObject({ expectedRevision: revision })
const submitRequest = reviewRequest.extend({ reviewToken: z.string().regex(/^[a-f0-9]{64}$/) })

type Scope = { agencyId: string; organizationId: string; contextId: string; subject: Subject }
type Draft = {
  id: string; publication_id: string; revision: number; answers: z.infer<typeof formAnswers>
  review_token: string | null; submission_id: string | null; correction_sequence: number | null; submitted_revision: number | null
}
type PublicationRow = { payload: unknown }
export type Submission = {
  id: string; agency_id: string; organization_id: string; context_id: string; subject: Subject;
  connection_id: string | null; link_id: string; link_revision: number; revision: number; sequence: number;
  native_id: string | null; native_submission_id: string | null;
}

function contextRoute(event: H3Event) {
  const organizationId = param(event, 'organizationId')
  const kind = event.context.params?.opportunityId ? 'opportunity' : 'agreement'
  const contextId = param(event, kind === 'opportunity' ? 'opportunityId' : 'agreementId')
  const rawAgency = getQuery(event).agencyId
  const agencyId = rawAgency === undefined ? undefined : parse(id, rawAgency)
  return { organizationId, contextId, kind, agencyId }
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
  FROM business.publications WHERE organization_id=$1`
const publicationOrder = ' ORDER BY agency_id, context_id, sequence DESC'

export async function applicant<T>(event: H3Event, action: 'view' | 'edit' | 'submit', run: (
  db: PoolClient, scope: Scope, userId: string, current: Publication
) => Promise<T>, historical = false) {
  const route = contextRoute(event)
  const requestedSubject: Subject = route.kind === 'opportunity' ? 'application' : parse(subject.exclude(['application']), param(event, 'subject'))
  return transaction(getAuthDb(), async db => {
    const { organizationId, contextId, agencyId } = route
    const sql = publicationSelect + ' AND context_id=$2 AND ($3::text IS NULL OR agency_id=$3)' + publicationOrder
    const heads = (await db.query<PublicationRow>(sql, [organizationId, contextId, agencyId])).rows
    const permitted = []
    for (const head of heads) {
      const current = publication.parse(head.payload)
      if (current.context.kind !== route.kind) continue
      const scope = { agencyId: current.agencyId, organizationId, contextId, subject: requestedSubject }
      try {
        const { userId } = await requireApplicantSubject(event, scope, action, db)
        permitted.push({ scope, userId })
      } catch (error) {
        if (!denied(error)) throw error
      }
    }
    if (!permitted.length) fail(heads.length ? 403 : 404, heads.length ? 'Subject access denied' : 'Publication not found')
    if (permitted.length !== 1) fail(409, 'Specify agencyId for this context')
    const authorized = permitted[0]
    if (!authorized) fail(403, 'Subject access denied')
    const { scope, userId } = authorized
    if (event.method !== 'GET') await lock(db, 'publication', scope.agencyId, organizationId, contextId)
    const row = (await db.query<PublicationRow>(sql, [organizationId, contextId, scope.agencyId])).rows[0]
    if (!row) fail(404, 'Publication not found')
    const current = publication.parse(row.payload)
    if (!historical && (!current.link.active || !current.bundles.some(bundle => bundle.subject === scope.subject)))
      fail(404, 'Subject publication not found')
    return run(db, scope, userId, current)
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
      if (!current.link.active || current.context.kind !== kind) continue
      const bundles = []
      for (const bundle of current.bundles) {
        try {
          await requireApplicantSubject(event, {
            agencyId: current.agencyId, organizationId, contextId: current.link.contextId, subject: bundle.subject,
          }, 'view', db)
          bundles.push(bundle)
        } catch (error) {
          if (!denied(error)) throw error
        }
      }
      if (bundles.length) visible.push(visiblePublication(current, bundles))
    }
    return visible
  })
})

export const getPublication = defineEventHandler(event => applicant(event, 'view', async (_db, scope, _user, current) =>
  visiblePublication(current, current.bundles.filter(bundle => bundle.subject === scope.subject))))

function visiblePublication(current: Publication, bundles: Publication['bundles']): Publication {
  return { ...current, context: visibleContext(current), bundles }
}

function visibleContext(current: Publication): Publication['context'] {
  return { ...current.context, proponentIds: current.context.proponentIds.filter(id => id === current.link.proponentId) }
}

function bundleFor(snapshot: Publication, wanted: Subject) {
  const bundle = snapshot.bundles.find(item => item.subject === wanted)
  if (!bundle) fail(409, 'Published bundle changed')
  return bundle
}

async function pinned(db: PoolClient, scope: Scope, current: Publication, publicationId: string) {
  if (publicationId === current.publicationId) return current
  const prior = (await db.query<PublicationRow>(
    'SELECT payload FROM business.publications WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND id=$4',
    [scope.agencyId, scope.organizationId, scope.contextId, publicationId],
  )).rows[0]
  if (!prior) fail(409, 'Pinned publication is unavailable')
  const previous = publication.parse(prior.payload)
  if (!isDeepStrictEqual(previous.link, current.link)
      || previous.context.streamId !== current.context.streamId
      || !isDeepStrictEqual(bundleFor(previous, scope.subject), bundleFor(current, scope.subject)))
    fail(409, 'Published definition or link changed')
  return previous
}

function requireOpen(publication: Publication) {
  const now = Date.now()
  if (now < Date.parse(publication.context.opensAt) || now >= Date.parse(publication.context.closesAt))
    fail(409, 'Submission window is closed')
}

async function getScopedDraft(db: PoolClient, scope: Scope, draftId: string) {
  return (await db.query<Draft>(
    'SELECT * FROM business.drafts WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND subject=$4 AND id=$5',
    [...keys(scope), draftId],
  )).rows[0]
}

function draftResponse(draft: Draft) {
  return {
    id: draft.id, revision: draft.revision, publicationId: draft.publication_id, forms: draft.answers,
    reviewToken: draft.review_token, submissionId: draft.submitted_revision ? draft.submission_id : null,
  }
}

export const listDrafts = defineEventHandler(event => applicant(event, 'edit', async (db, scope) => {
  const { rows } = await db.query<{ id: string; revision: number }>(
    `SELECT id, revision FROM business.drafts
     WHERE agency_id=$1 AND organization_id=$2 AND context_id=$3 AND subject=$4 AND submitted_revision IS NULL
     ORDER BY id LIMIT 100`, keys(scope),
  )
  return rows
}))

export const readDraft = defineEventHandler(event => applicant(event, 'view', async (db, scope) => {
  const draft = await getScopedDraft(db, scope, param(event, 'draftId'))
  if (!draft) fail(404, 'Draft not found')
  return draftResponse(draft)
}))

function prepareForms(snapshot: Publication, current: Publication, scope: Scope, input: Draft['answers'],
  mode: 'draft' | 'submit', timestamp: string) {
  const bundle = bundleFor(snapshot, scope.subject)
  if (input.length !== bundle.forms.length) fail(400, 'Answers must match the ordered bundle')
  const signatures: unknown[] = []
  const advisories = []
  const issues = []
  const items = []
  for (const [index, form] of bundle.forms.entries()) {
    const entry = input[index]
    if (!entry || entry.formId !== form.formId) fail(400, 'Answers must match the ordered bundle')
    const definition = mode === 'submit' ? {
      ...form.definition, questions: form.definition.questions.map(question => question.type === 'claim' || question.type === 'forecast'
        ? { ...question, config: { ...question.config, balanceEnforcement: 'advisory' as const } } : question),
    } : form.definition
    const checked = validateSurveyAnswers(definition, entry.answers, mode)
    const attachments = []
    let delivery: ReturnType<typeof nativeDelivery> | { kind: 'evidence' } = { kind: 'evidence' }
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
        if (financial.issues.length) issues.push({ formId: form.formId, answerId, issues: financial.issues })
        if (financial.advisories.length) advisories.push({ formId: form.formId, answerId, issues: financial.advisories })
        if (!financial.issues.length && raw) delivery = nativeDelivery(question, raw, current, year, timestamp)
      }
    }
    if (Object.keys(checked.errors).length) issues.push({ formId: form.formId, errors: checked.errors })
    items.push({
      itemId: form.formId, formId: form.formId, formRevision: form.revision, definition: form.definition, answers: checked.answers,
      attachments, delivery, balanceContext,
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

async function evidence(db: PoolClient, submissionId: string, revision: number) {
  const row = (await db.query<{ payload: unknown }>(
    "SELECT payload FROM business.exports WHERE submission_id=$1 AND revision=$2 AND kind='submission'", [submissionId, revision],
  )).rows[0]
  if (!row) fail(404, 'Submission revision not found')
  return row.payload
}

export async function appendExport(db: PoolClient, submission: Submission,
  kind: 'submission' | 'information-reply' | 'return-pickup', payload: unknown) {
  const counter = (await db.query<{ value: string }>(
    'UPDATE business.export_counter SET value=value+1 RETURNING value',
  )).rows[0]
  if (!counter) fail(500, 'Export counter is unavailable')
  await db.query('INSERT INTO business.exports (sequence,submission_id,agency_id,connection_id,revision,kind,payload) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [counter.value, submission.id, submission.agency_id, submission.connection_id, submission.revision, kind, JSON.stringify(payload)])
}

export async function confirmCorrection(db: PoolClient, scope: Scope, current: Publication, input: z.infer<typeof correction>) {
  const submission = await getSubmission(db, scope, input.submissionId, true)
  if (submission.revision !== input.revision || submission.link_id !== input.linkId
      || submission.link_revision !== input.linkRevision || current.link.id !== input.linkId || current.link.revision !== input.linkRevision)
    fail(409, 'Correction link or revision changed')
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
  if ((draft?.revision ?? 0) !== input.expectedRevision || draft?.submitted_revision)
    fail(409, 'Draft revision changed')
  if (draft && input.publicationId !== draft.publication_id) fail(409, 'Draft publication cannot change')
  if (draft && input.correction) fail(400, 'Correction is supplied only when creating a draft')
  const snapshot = await pinned(db, scope, current, input.publicationId)
  const correctionSubmission = input.correction ? await confirmCorrection(db, scope, current, input.correction) : null
  if (!correctionSubmission && !draft?.correction_sequence) requireOpen(current)
  const checked = prepareForms(snapshot, current, scope, input.forms, 'draft', '')
  const answers = checked.items.map(item => ({ formId: item.formId, answers: item.answers }))
  const next = input.expectedRevision + 1
  const result = draft ? await db.query<Draft>(
    'UPDATE business.drafts SET revision=$2,answers=$3,review_token=NULL WHERE id=$1 RETURNING *',
    [draftId, next, JSON.stringify(answers)],
  ) : await db.query<Draft>(
    `INSERT INTO business.drafts (agency_id,organization_id,context_id,subject,id,publication_id,revision,answers,submission_id,correction_sequence)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING RETURNING *`,
    [...keys(scope), draftId, input.publicationId, next, JSON.stringify(answers), correctionSubmission?.id ?? null, input.correction?.sequence ?? null],
  )
  const saved = result.rows[0]
  if (!saved) fail(409, 'Draft ID is unavailable')
  return draftResponse(saved)
}))

function reviewToken(draft: Draft, signatures: unknown[]) {
  return createHash('sha256').update(JSON.stringify([draft.id, draft.revision, signatures])).digest('hex')
}

async function validateDraft(db: PoolClient, scope: Scope, current: Publication, draft: Draft, submittedAt: string) {
  const snapshot = await pinned(db, scope, current, draft.publication_id)
  if (!draft.correction_sequence) requireOpen(current)
  const checked = prepareForms(snapshot, current, scope, draft.answers, 'submit', submittedAt)
  return { snapshot, ...checked, token: reviewToken(draft, checked.signatures) }
}

export const reviewDraft = defineEventHandler(event => applicantWrite(event, reviewRequest, 'edit', async (db, scope, _userId, current, input) => {
  const draft = await getScopedDraft(db, scope, param(event, 'draftId'))
  if (!draft) fail(404, 'Draft not found')
  if (draft.revision !== input.expectedRevision || draft.submitted_revision) fail(409, 'Draft revision changed')
  const checked = await validateDraft(db, scope, current, draft, new Date().toISOString())
  if (checked.issues.length) fail(422, 'Validate answers before review', checked.issues)
  await db.query('UPDATE business.drafts SET review_token=$2 WHERE id=$1', [draft.id, checked.token])
  return { reviewToken: checked.token, advisories: checked.advisories }
}))

export const submitDraft = defineEventHandler(event => applicantWrite(event, submitRequest, 'submit', async (db, scope, userId, current, input) => {
  const draft = await getScopedDraft(db, scope, param(event, 'draftId'))
  if (!draft) fail(404, 'Draft not found')
  if (draft.revision !== input.expectedRevision || draft.review_token !== input.reviewToken)
    fail(409, 'Review the current draft before submitting')
  if (draft.submission_id && draft.submitted_revision) return evidence(db, draft.submission_id, draft.submitted_revision)
  if (!current.link.active || !current.bundles.some(bundle => bundle.subject === scope.subject)) fail(409, 'Publication closed')
  const submittedAt = new Date().toISOString()
  const checked = await validateDraft(db, scope, current, draft, submittedAt)
  if (checked.token !== input.reviewToken) fail(409, 'Relevant balances changed. Review the draft again')
  if (checked.issues.length) fail(422, 'Validate answers before submitting', checked.issues)
  let submission: Submission | undefined
  if (draft.submission_id && draft.correction_sequence) {
    const previous = await getSubmission(db, scope, draft.submission_id, true)
    await confirmCorrection(db, scope, current, {
      submissionId: previous.id, sequence: draft.correction_sequence,
      revision: previous.revision, linkId: previous.link_id, linkRevision: previous.link_revision,
    })
    submission = (await db.query<Submission>(
      'UPDATE business.submissions SET revision=revision+1 WHERE id=$1 RETURNING *', [previous.id],
    )).rows[0]
  } else {
    submission = (await db.query<Submission>(
      `INSERT INTO business.submissions (agency_id,organization_id,context_id,subject,id,connection_id,link_id,link_revision)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [...keys(scope), randomUUID(), current.link.connectionId, current.link.id, current.link.revision],
    )).rows[0]
  }
  if (!submission) fail(500, 'Submission was not written')
  const receipt = {
    formatVersion: 1, submissionId: submission.id, revision: submission.revision, agencyId: scope.agencyId,
    organizationId: scope.organizationId, subject: scope.subject, publicationId: checked.snapshot.publicationId,
    contextRevision: current.contextRevision, link: current.link, context: visibleContext(current), submittedAt, submittedBy: userId,
    items: checked.items,
  }
  await appendExport(db, submission, 'submission', receipt)
  await db.query('UPDATE business.drafts SET submission_id=$2,submitted_revision=$3 WHERE id=$1',
    [draft.id, submission.id, submission.revision])
  return receipt
}, true))

export const readSubmission = defineEventHandler(event => applicant(event, 'view', async (db, scope) => {
  const submission = await getSubmission(db, scope, param(event, 'submissionId'))
  const version = getQuery(event).revision
  return evidence(db, submission.id, version === undefined ? submission.revision : parse(z.coerce.number().pipe(revision), version))
}, true))

export const listSubmissions = defineEventHandler(event => applicant(event, 'view', async (db, scope) => {
  const rows = (await db.query<{ payload: unknown }>(`
    SELECT e.payload FROM business.submissions s JOIN business.exports e
      ON e.submission_id=s.id AND e.revision=s.revision AND e.kind='submission'
    WHERE s.agency_id=$1 AND s.organization_id=$2 AND s.context_id=$3 AND s.subject=$4
    ORDER BY e.sequence DESC LIMIT 100`, keys(scope))).rows
  return rows.map(row => row.payload)
}, true))
