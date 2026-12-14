import assert from 'node:assert/strict'
import { nanoid } from 'nanoid'
import { Pool } from 'pg'

const adminOrigin = process.env.TEST_ADMIN_ORIGIN
const portalOrigin = process.env.TEST_PORTAL_ORIGIN
const rootEmail = process.env.TEST_ADMIN_ROOT_EMAIL
const rootPassword = process.env.TEST_ADMIN_ROOT_PASSWORD
const adminFixtureDatabase = process.env.ADMIN_MIGRATION_DATABASE_URL
const portalFixtureDatabase = process.env.PORTAL_MIGRATION_DATABASE_URL
if (!adminOrigin || !portalOrigin || !rootEmail || !rootPassword) {
  throw new Error('Use disposable databases and set TEST_ADMIN_ORIGIN, TEST_PORTAL_ORIGIN, TEST_ADMIN_ROOT_EMAIL, and TEST_ADMIN_ROOT_PASSWORD.')
}
assert.ok(adminFixtureDatabase && portalFixtureDatabase, 'Use the disposable PostgreSQL test runner')

async function waitForBlockedQuery(database: Pool, blocker: number, waitEvent: string, message: string) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await database.query(
      'SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) AND wait_event = $2',
      [blocker, waitEvent],
    )
    if (result.rowCount) return
    await Bun.sleep(50)
  }
  assert.fail(message)
}

class RuntimeClient {
  requestId: string | null = null
  private cookies = new Map<string, string>()

  constructor(private origin: string, private token?: string) {}

  async request(path: string, { method = 'GET', body, status = 200 }: { method?: string, body?: unknown, status?: number } = {}) {
    const headers = new Headers({ origin: this.origin, accept: 'application/json' })
    if (this.token) headers.set('authorization', 'Bearer ' + this.token)
    if (body !== undefined) headers.set('content-type', 'application/json')
    const cookie = [...this.cookies.entries()].map(([key, value]) => key + '=' + value).join('; ')
    if (cookie) headers.set('cookie', cookie)
    const result = await fetch(new URL(path, this.origin), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    this.requestId = result.headers.get('x-request-id')
    for (const header of result.headers.getSetCookie()) {
      const [pair] = header.split(';')
      const delimiter = pair.indexOf('=')
      this.cookies.set(pair.slice(0, delimiter), pair.slice(delimiter + 1))
    }
    assert.match(result.headers.get('content-type') ?? '', /^application\/json\b/i, method + ' ' + path)
    const response = await result.json()
    assert.equal(result.status, status, method + ' ' + path + (typeof response?.message === 'string' ? ': ' + response.message : ''))
    return response
  }
}

const admin = new RuntimeClient(adminOrigin)
const owner = new RuntimeClient(portalOrigin)
const applicant = new RuntimeClient(portalOrigin)
const fixture = nanoid()
const ownerEmail = 'owner-' + fixture + '@example.test'
const applicantEmail = 'member-' + fixture + '@example.test'
const applicantPassword = 'test-only-member-' + fixture

for (const [origin, path] of [
  [adminOrigin, '/api/auth/get-session'],
  [portalOrigin, '/api/auth/get-session'],
  [adminOrigin, '/api/access'],
  [portalOrigin, '/api/organizations'],
]) {
  const result = await fetch(new URL(path, origin), { redirect: 'manual' })
  const isSpaFallback = result.status === 200 && result.headers.get('content-type')?.startsWith('text/html')
  assert.ok(result.status === 404 || isSpaFallback, 'Retired API must not dispatch or redirect: ' + path)
  await result.body?.cancel()
}

const unauthenticated = await admin.request('/v1/access', { status: 401 })
assert.equal(unauthenticated.data.code, 'AUTH_UNAUTHORIZED')
await admin.request('/v1/audit', { status: 401 })
await admin.request('/v1/audit/access', { status: 401 })
const staff = new RuntimeClient(adminOrigin)
await admin.request('/v1/auth/sign-in/email', { method: 'POST', body: { email: rootEmail, password: rootPassword } })
await admin.request('/v1/access')
await admin.request('/v1/access/accounts', { method: 'POST', status: 201, body: { name: 'Fictional Staff', email: 'staff-' + fixture + '@example.test', password: applicantPassword } })

await staff.request('/v1/auth/sign-in/email', { method: 'POST', body: { email: 'staff-' + fixture + '@example.test', password: applicantPassword } })
await staff.request('/v1/audit?source=portal', { status: 403 })
await staff.request('/v1/audit/access?source=portal', { status: 403 })

await owner.request('/v1/auth/sign-up/email', { method: 'POST', body: { name: 'Fictional Owner', email: ownerEmail, password: applicantPassword } })
const organization = await owner.request('/v1/organizations', { method: 'POST', status: 201, body: { name: 'Test Organization ' + fixture } })
assert.equal(organization.role, 'owner')
assert.equal(typeof organization.id, 'string')
const organizationPath = '/v1/organizations/' + organization.id

await applicant.request('/v1/auth/sign-up/email', { method: 'POST', body: { name: 'Fictional Member', email: applicantEmail, password: applicantPassword } })
const forbiddenOrganization = await applicant.request(organizationPath, { status: 403 })
assert.equal(forbiddenOrganization.data.code, 'AUTH_FORBIDDEN')
const revokedInvitation = await owner.request(organizationPath + '/invitations', {
  method: 'POST', status: 201, body: { email: applicantEmail }
})
await owner.request(organizationPath + '/invitations/' + revokedInvitation.id, { method: 'DELETE' })
await applicant.request('/v1/organizations/invitations/accept', {
  method: 'POST', status: 404, body: { token: revokedInvitation.token }
})
await applicant.request(organizationPath, { status: 403 })
const invitation = await owner.request(organizationPath + '/invitations', { method: 'POST', status: 201, body: { email: applicantEmail } })
await owner.request('/v1/organizations/invitations/accept', { method: 'POST', status: 404, body: { token: invitation.token } })
await applicant.request('/v1/organizations/invitations/accept', { method: 'POST', body: { token: invitation.token } })
await applicant.request('/v1/organizations/invitations/accept', { method: 'POST', status: 404, body: { token: invitation.token } })
const memberView = await applicant.request(organizationPath)
assert.equal(memberView.role, 'member')
await applicant.request(organizationPath + '/invitations', { method: 'POST', body: { email: ownerEmail }, status: 403 })
const ownedView = await owner.request(organizationPath)
assert.equal(ownedView.members.length, 2)
process.stdout.write('Runtime identity, root account provisioning, organization registration, scoped invitation and owner checks passed.\n')

const agencyName = { en: 'Test Agency', fr: 'Agence de test' }
const agencyInput = { acronym: 'TA', name: agencyName }
for (const body of [agencyInput, { ...agencyInput, source: 'invalid' }]) {
  await admin.request('/v1/access/agencies', { method: 'POST', status: 400, body })
}
const { id: agencyId } = await admin.request('/v1/access/agencies', { method: 'POST', status: 201, body: {
  ...agencyInput, source: 'connected'
} })
const agencyAccessPath = '/v1/access/agencies/' + agencyId
await admin.request(agencyAccessPath, { method: 'PUT', status: 400, body: { acronym: '   ', name: agencyName } })
const editedAgency = await admin.request(agencyAccessPath, { method: 'PUT', body: { acronym: 'TSTA', name: agencyName } })
assert.equal(editedAgency.acronym, 'TSTA')
const connectionId = 'connection-' + fixture
const contextId = '301'
const linkId = 'link-' + fixture
const formId = 'form-' + fixture
const publicationId = 'publication-' + fixture
const proponentId = '101'
const operations = ['connection:read']

const budget = {
  currency: 'CAD', agreementValue: '1000.00', alreadyClaimed: '0.00', asOf: '2026-01-01T00:00:00Z',
  periodStart: '2026-04', cadence: 'quarterly', balanceEnforcement: 'advisory',
  categories: [{ id: 'delivery', label: { en: 'Delivery', fr: 'Prestation' }, subsections: [{
    id: 'staff', label: { en: 'Staff', fr: 'Personnel' }, allocatedAmount: '1000.00', alreadyClaimed: '0.00'
  }] }]
}
const budgetYear = { fiscalYearId: '401', balance: budget, lines: [{
  categoryId: 'delivery', subsectionId: 'staff', budgetLineItemId: '501'
}] }

const integrationPath = '/v1/integration'
const agencyPath = '/v1/business/agencies/' + agencyId
const staffSession = await staff.request('/v1/auth/get-session')
const setStaffRole = (role: 'viewer' | 'editor' | null) => admin.request('/v1/access/grants', {
  method: 'PUT', body: { userId: staffSession.user.id, agencyId, role }
})
const { id: otherAgencyId } = await admin.request('/v1/access/agencies', { method: 'POST', status: 201, body: {
  acronym: 'ATA', source: 'manual', name: { en: 'Another Test Agency', fr: 'Autre agence de test' },
} })
const adminProfile = await admin.request('/v1/access/me')
const connectedAgency = adminProfile.agencies.find((agency: { id: string }) => agency.id === agencyId)
assert.equal(connectedAgency.acronym, 'TSTA')
assert.equal(connectedAgency.source, 'connected')
assert.equal(adminProfile.agencies.find((agency: { id: string }) => agency.id === otherAgencyId).source, 'manual')
await setStaffRole('viewer')
await staff.request(agencyPath)
await staff.request('/v1/business/agencies/' + otherAgencyId, { status: 403 })
const missingAgencyPath = '/v1/business/agencies/missing-' + fixture
await staff.request(missingAgencyPath, { status: 403 })
await admin.request(missingAgencyPath, { status: 404 })
const localRecord = await admin.request(agencyPath + '/record-ids', { method: 'POST', body: {} })
assert.match(localRecord.id, /^[0-9]+$/)
const subjectPath = '/v1/business/organizations/' + organization.id + '/agreements/' + contextId + '/subjects/agreement'
await admin.request('/v1/access/keys', { method: 'POST', status: 400, body: {
  agencyId, connectionId, operations: ['submissions:read']
} })
await staff.request('/v1/access/keys', { method: 'POST', status: 403, body: {
  agencyId, connectionId, operations
} })
const key = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId, operations
} })
assert.equal(typeof key.token, 'string')
const keyClient = new RuntimeClient(adminOrigin, key.token)
await admin.request(integrationPath + '/connection', { status: 401 })
assert.deepEqual(await keyClient.request(integrationPath + '/connection'), {
  agencyId, connectionId, agencyName: { en: 'Test Agency', fr: 'Agence de test' }
})
await keyClient.request(agencyPath, { status: 401 })
await keyClient.request('/v1/access/keys', { method: 'POST', status: 401, body: {
  agencyId, connectionId, operations
} })
const agreement = {
  kind: 'agreement', title: { en: 'Test Agreement', fr: 'Entente de test' },
  streamId: '201', opensAt: '2026-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z', proponentIds: [proponentId],
  financial: [budgetYear]
}

const opportunityId = localRecord.id
const cataloguePath = agencyPath + '/catalogue'
const record = (id: string, kind: string, parentId: string | null) => ({
  id, kind, parentId, amountCents: null, title: { en: 'Record ' + id, fr: 'Dossier ' + id }
})
const program = { ...record('101', 'program', null), description: agencyName }
const secondProgram = { ...record('102', 'program', null), description: agencyName }
const streams = [record('201', 'stream', program.id), record('202', 'stream', program.id), record('203', 'stream', secondProgram.id)]
const otherAgreements = ['301', '302', '303'].map((id, index) => ({
  id, context: { ...agreement, agreementNumber: 'CA-00' + (index + 1), streamId: streams[index]!.id,
    financial: index === 0 ? [budgetYear] : [] },
}))
const sharedRecords = [
  program, secondProgram, ...streams,
  ...otherAgreements.map(item => record(item.id, 'agreement', item.context.streamId)),
]
const budgetRecord = { ...record('401', 'budget', contextId), fiscalYear: 2026 }
const records = [...sharedRecords, budgetRecord]
const opportunityCollection = agencyPath + '/opportunities'
const opportunityCommand = (expectedRevision: number, streamIds: string[]) => ({
  id: opportunityId, expectedRevision, streamIds, title: record(opportunityId, 'opportunity', null).title,
  window: { opensAt: agreement.opensAt, closesAt: agreement.closesAt },
})
await admin.request(agencyPath + '/fiscal-years', { method: 'POST', body: {
  year: 2026, label: '2026-27', periodStart: budget.periodStart,
} })
await admin.request('/v1/business/agencies/' + otherAgencyId + '/catalogue', { method: 'PUT', body: {
  expectedRevision: 0, records: [program, record('299', 'stream', program.id)],
} })
const initialCatalogue = { expectedRevision: 0, records: sharedRecords }
await staff.request(cataloguePath, { method: 'PUT', status: 403, body: initialCatalogue })
await admin.request(cataloguePath, { method: 'PUT', status: 400, body: { expectedRevision: 0, records } })
assert.deepEqual(await admin.request(cataloguePath), { revision: 0, records: [] })
assert.equal((await admin.request(cataloguePath, { method: 'PUT', body: initialCatalogue })).revision, 1)
assert.equal((await admin.request(cataloguePath, { method: 'PUT', body: { expectedRevision: 1, records } })).revision, 2)
assert.deepEqual(await staff.request(cataloguePath), { revision: 2, records })
for (const selection of [[], ['301'], ['201', '299'], ['201', '201'], ['missing']]) {
  await admin.request(opportunityCollection, { method: 'PUT', status: 400, body: opportunityCommand(0, selection) })
}
const initialOpportunity = opportunityCommand(0, ['201', '203'])
await staff.request(opportunityCollection, { method: 'PUT', status: 403, body: initialOpportunity })
await staff.request('/v1/business/agencies/' + otherAgencyId + '/opportunities', { status: 403 })
const createdOpportunity = await admin.request(opportunityCollection, { method: 'PUT', body: initialOpportunity })
assert.equal(createdOpportunity.revision, 1)
assert.equal(createdOpportunity.id, opportunityId)
assert.deepEqual(await staff.request(opportunityCollection), [createdOpportunity])
assert.deepEqual(await admin.request('/v1/business/agencies/' + otherAgencyId + '/opportunities'), [])
const streamSearch = '?kind=opportunity&q=203'
const streamMatches = await admin.request(agencyPath + streamSearch)
assert.equal(streamMatches.contexts.length, 1)
assert.equal(streamMatches.contexts[0].contextId, opportunityId)
assert.deepEqual((await admin.request('/v1/business/agencies/' + otherAgencyId + streamSearch)).contexts, [])
await admin.request(opportunityCollection, { method: 'PUT', status: 409, body: opportunityCommand(0, ['202']) })
for (const item of otherAgreements) {
  await admin.request(agencyPath + '/contexts/' + item.id, { method: 'PUT', body: { expectedRevision: 0, context: item.context } })
}
await admin.request(agencyPath + '/links/' + linkId, { method: 'PUT', body: {
  expectedRevision: 0, contextId, organizationId: organization.id, proponentId, active: true
} })
const formTitle = { en: 'Reporting form', fr: 'Formulaire de rapport' }
const definition = {
  schemaVersion: 6,
  title: formTitle,
  attachments: { enabled: false },
  questions: [{ id: 'update', type: 'text', label: { en: 'Update', fr: 'Mise à jour' }, required: true, maxLength: 180 }],
  pages: [{ id: 'report', title: formTitle, questionIds: ['update'], groups: [], branches: [] }]
}
const invalidForm = await admin.request(agencyPath + '/forms/' + formId, {
  method: 'PUT', status: 400, body: { expectedRevision: -1, definition },
})
assert.equal(invalidForm.data.code, 'VALIDATION_FAILED')
assert.equal(invalidForm.data.details[0]?.path, 'expectedRevision')
const staffFormPath = agencyPath + '/forms/' + formId
await staff.request(staffFormPath, { method: 'PUT', body: { expectedRevision: 0, definition }, status: 403 })
await setStaffRole('editor')
assert.deepEqual(await staff.request(staffFormPath, { method: 'PUT', body: { expectedRevision: 0, definition } }), {
  formId, revision: 1
})
await staff.request('/v1/access', { status: 403 })
const policyDatabase = new Pool({ connectionString: adminFixtureDatabase })
const agencyLock = await policyDatabase.connect()
try {
  await agencyLock.query('BEGIN')
  const { rows: [{ pid }] } = await agencyLock.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
  await agencyLock.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['agency', agencyId])])
  const pausedWrite = staff.request(staffFormPath, {
    method: 'PUT', body: { expectedRevision: 1, definition }, status: 403,
  }).then(() => null, (error: unknown) => error)
  await waitForBlockedQuery(policyDatabase, pid, 'advisory',
    'The form write passed the route guard and reached the agency transaction lock')
  await setStaffRole(null)
  await agencyLock.query('COMMIT')
  const writeError = await pausedWrite
  if (writeError) throw writeError
} finally {
  await agencyLock.query('ROLLBACK').finally(() => agencyLock.release())
  await policyDatabase.end()
}
await staff.request(staffFormPath, { method: 'PUT', body: { expectedRevision: 1, definition }, status: 403 })
const publicationCommand = {
  publicationId, linkId, linkRevision: 1, contextRevision: 1,
  bundles: [{ subject: 'agreement', forms: [{ formId, revision: 1 }] }]
}
const published = await admin.request(agencyPath + '/publications', { method: 'POST', body: publicationCommand })
const publicationRequestId = admin.requestId
assert.ok(publicationRequestId)
assert.equal(published.status, 'published')
const retry = await admin.request(agencyPath + '/publications', { method: 'POST', body: publicationCommand })
assert.equal(retry.sequence, published.sequence)
await admin.request(agencyPath + '/publications', { method: 'POST', status: 409, body: {
  ...publicationCommand, contextRevision: 2
} })

await applicant.request(subjectPath + '/publication', { status: 403 })
await applicant.request(subjectPath + '/drafts', { method: 'POST', body: {}, status: 403 })
const applicantSession = await applicant.request('/v1/auth/get-session')
const agreementGrant = {
  userId: applicantSession.user.id, agencyId, kind: 'agreement', recordId: contextId, subject: 'agreement'
}
const setAgreementRole = (role: 'contributor' | 'manager' | null, scope: Partial<typeof agreementGrant> = {}) =>
  owner.request(organizationPath + '/grants', { method: 'PUT', body: { ...agreementGrant, ...scope, role } })
for (const wrongScope of [{ agencyId: otherAgencyId }, { recordId: '999' }, { subject: 'claim' }]) {
  await setAgreementRole('manager', wrongScope)
  await applicant.request(subjectPath + '/publication', { status: 403 })
  await setAgreementRole(null, wrongScope)
}
await setAgreementRole('manager', { kind: 'opportunity', recordId: '' })
await applicant.request(subjectPath + '/publication', { status: 403 })
await setAgreementRole(null, { kind: 'opportunity', recordId: '' })
const otherOrganization = await owner.request('/v1/organizations', {
  method: 'POST', status: 201, body: { name: 'Other Test Organization ' + fixture }
})
const otherOrganizationPath = '/v1/organizations/' + otherOrganization.id
const otherInvitation = await owner.request(otherOrganizationPath + '/invitations', {
  method: 'POST', status: 201, body: { email: applicantEmail }
})
await applicant.request('/v1/organizations/invitations/accept', {
  method: 'POST', body: { token: otherInvitation.token }
})
await owner.request(otherOrganizationPath + '/grants', {
  method: 'PUT', body: { ...agreementGrant, role: 'manager' }
})
await applicant.request(subjectPath + '/publication', { status: 403 })
await setAgreementRole('contributor')
const received = await applicant.request(subjectPath + '/publication')
assert.equal(received.publicationId, publicationId)

const { id: draftId } = await applicant.request(subjectPath + '/drafts', { method: 'POST', body: {} })
assert.match(draftId, /^[0-9]+$/)
function submissionPath(draftId: string, target: {
  subject: 'agreement' | 'claim' | 'forecast' | 'application'; formId?: string; contextId?: string
}) {
  const query = new URLSearchParams({ contextId, ...target })
  return `/v1/business/organizations/${organization.id}/submissions/${draftId}?${query}`
}
const agreementSubmit = submissionPath(draftId, { subject: 'agreement' })
const draftPath = subjectPath + '/drafts/' + draftId
const draft = await applicant.request(draftPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId, forms: [{ formId, answers: { update: 'A fictional delivery update.' } }]
} })
assert.deepEqual(await applicant.request(subjectPath + '/drafts'), [{ id: draftId, revision: draft.revision }])
const invalidDraftReview = await applicant.request(draftPath + '/review', {
  method: 'POST', status: 400, body: { expectedRevision: 'one' },
})
assert.equal(invalidDraftReview.data.code, 'VALIDATION_FAILED')
assert.equal(invalidDraftReview.data.details[0]?.path, 'expectedRevision')
const review = await applicant.request(draftPath + '/review', { method: 'POST', body: { expectedRevision: draft.revision } })
assert.equal(typeof review.reviewToken, 'string')
const submitCommand = { expectedRevision: draft.revision, reviewToken: review.reviewToken }
await owner.request(agreementSubmit, { method: 'POST', body: submitCommand, status: 403 })
await applicant.request(agreementSubmit, { method: 'POST', body: submitCommand, status: 403 })
await setAgreementRole('manager')
const portalPolicyDatabase = new Pool({ connectionString: portalFixtureDatabase })
const grantRevocation = await portalPolicyDatabase.connect()
try {
  await grantRevocation.query('BEGIN')
  const { rows: [{ pid }] } = await grantRevocation.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
  const removed = await grantRevocation.query(
    `DELETE FROM portal_subject_grant WHERE organization_id = $1 AND user_id = $2 AND agency_id = $3
     AND kind = $4 AND record_id = $5 AND subject = $6`,
    [organization.id, agreementGrant.userId, agencyId, agreementGrant.kind, contextId, agreementGrant.subject],
  )
  assert.equal(removed.rowCount, 1)
  const pendingSubmit = applicant.request(agreementSubmit, {
    method: 'POST', body: submitCommand, status: 403,
  }).then(() => null, (error: unknown) => error)
  await waitForBlockedQuery(portalPolicyDatabase, pid, 'transactionid',
    'The submission passed the membership guard and reached the transactional grant check')
  await grantRevocation.query('COMMIT')
  const submitError = await pendingSubmit
  if (submitError) throw submitError
  const { rows } = await portalPolicyDatabase.query(
    'SELECT revision, submission_id, submitted_revision FROM business.drafts WHERE id = $1', [draftId],
  )
  assert.deepEqual(rows, [{ revision: draft.revision, submission_id: null, submitted_revision: null }])
} finally {
  await grantRevocation.query('ROLLBACK').finally(() => grantRevocation.release())
  await portalPolicyDatabase.end()
}
await applicant.request(agreementSubmit, { method: 'POST', body: submitCommand, status: 403 })
const revokedDrafts = await applicant.request(subjectPath + '/drafts', { status: 403 })
assert.equal(revokedDrafts.data.code, 'AUTH_FORBIDDEN')
await setAgreementRole('manager')
assert.deepEqual(await applicant.request(subjectPath + '/drafts'), [{ id: draftId, revision: draft.revision }])
await applicant.request(agreementSubmit, { method: 'POST', status: 409, body: {
  expectedRevision: draft.revision, reviewToken: '0'.repeat(64)
} })
await applicant.request(submissionPath(draftId + '-missing', { subject: 'agreement' }), {
  method: 'POST', body: submitCommand, status: 404,
})
const submitted = await applicant.request(agreementSubmit, { method: 'POST', body: submitCommand })
assert.match(submitted.submissionId, /^[0-9]+$/)
const submittedAgain = await applicant.request(agreementSubmit, { method: 'POST', body: submitCommand })
assert.equal(submittedAgain.submissionId, submitted.submissionId)
assert.deepEqual(await applicant.request(subjectPath + '/drafts'), [])
process.stdout.write('Admin agency and transactional grant checks, Portal exact grant scope, and submit denial and recovery passed.\n')

await admin.request(agencyPath + '/forms/' + formId, { method: 'PUT', body: {
  expectedRevision: 1, definition: { ...definition, title: { en: 'Changed', fr: 'Modifié' } }
} })
const history = await applicant.request(subjectPath + '/submissions/' + submitted.submissionId)
assert.deepEqual(history.items[0].definition.title, formTitle)

assert.equal(history.items[0].answers.update, 'A fictional delivery update.')
const forecastForm = 'agreement-forecast'
const forecastPath = subjectPath.replace(/agreement$/, 'forecast')
const forecastPublicationId = publicationId + '-forecast'
const forecastWorkflow = { subject: 'forecast', fiscalYearId: budgetYear.fiscalYearId, cadence: 'quarterly', questions: [] }
const forecastPublication = {
  ...publicationCommand, publicationId: forecastPublicationId,
  financialWorkflows: [forecastWorkflow]
}
await admin.request(agencyPath + '/publications', { method: 'POST', status: 422, body: {
  ...forecastPublication, publicationId: forecastPublicationId + '-invalid',
  financialWorkflows: [{ ...forecastWorkflow, fiscalYearId: '999' }]
} })
const forecastPublished = await admin.request(agencyPath + '/publications', { method: 'POST', body: forecastPublication })
assert.equal(forecastPublished.status, 'published')
assert.ok(BigInt(forecastPublished.sequence) > BigInt(published.sequence))
assert.deepEqual(await admin.request(agencyPath + '/publications/' + publicationId), published)
assert.equal((await applicant.request(subjectPath + '/publication')).publicationId, forecastPublicationId)
await applicant.request(forecastPath + '/publication', { status: 403 })
await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'agreement', recordId: contextId, subject: 'forecast', role: 'manager'
} })
const forecastDraftPath = forecastPath + '/drafts/' + draftId + '-forecast'
const forecast = await applicant.request(forecastDraftPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: forecastPublicationId,
  forms: [{ formId: forecastForm, answers: { amounts: JSON.stringify({
    version: 1, rows: [{ categoryId: 'delivery', subsectionId: 'staff', amounts: ['12.34', '0.00', '1.25', '4.56'] }]
  }) } }]
} })
const initialFinancialReview = await applicant.request(forecastDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: forecast.revision
} })
await admin.request(agencyPath + '/contexts/' + contextId, { method: 'PUT', body: {
  expectedRevision: 1, context: {
    ...otherAgreements[0]!.context, financial: [{ ...budgetYear, balance: { ...budget, alreadyClaimed: '15.00' } }],
  },
} })
const refreshedId = forecastPublicationId + '-balance'
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  ...forecastPublication, publicationId: refreshedId, contextRevision: 2,
} })
assert.equal((await applicant.request(forecastPath + '/publication')).contextRevision, 2)
await applicant.request(submissionPath(forecast.id, { subject: 'forecast' }), { method: 'POST', status: 409, body: {
  expectedRevision: forecast.revision, reviewToken: initialFinancialReview.reviewToken
} })
const updatedFinancialReview = await applicant.request(forecastDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: forecast.revision
} })
const financialReceipt = await applicant.request(submissionPath(forecast.id, { subject: 'forecast' }), { method: 'POST', body: {
  expectedRevision: forecast.revision, reviewToken: updatedFinancialReview.reviewToken
} })
assert.equal(financialReceipt.items[0].balanceContext.balance.alreadyClaimed, '15.00')
assert.deepEqual(JSON.parse(financialReceipt.items[0].answers.amounts).rows[0].amounts, ['12.34', '0.00', '1.25', '4.56'])
const forecastSubmissionPath = forecastPath + '/submissions/' + financialReceipt.submissionId
const fence = (sequence: number) => ({
  revision: 1, sequence, linkId, linkRevision: 1, commandId: 'test-' + nanoid()
})
const applicantFollowUp = forecastSubmissionPath + '/follow-ups'
const requestId = 'request-' + fixture

async function seedReviewEvent(payload: Record<string, string>) {
  const database = new Pool({ connectionString: portalFixtureDatabase })
  try {
    const result = await database.query(`
      WITH changed AS (
        UPDATE business.submissions SET sequence=sequence+1 WHERE id=$1 RETURNING id, sequence, revision
      )
      INSERT INTO business.follow_ups (submission_id, sequence, revision, actor_id, payload)
      SELECT id, sequence, revision, $2, $3::jsonb FROM changed`,
    [financialReceipt.submissionId, 'agency:' + agencyId, JSON.stringify({ ...payload, commandId: nanoid() })])
    assert.equal(result.rowCount, 1)
  } finally {
    await database.end()
  }
}
await seedReviewEvent({ action: 'information-requested', requestId, threadId: requestId, message: 'When is delivery?', reviewerName: 'Morgan Lee' })
const notificationsPath = '/v1/business/organizations/' + organization.id + '/notifications'
assert.equal((await applicant.request(applicantFollowUp)).entries.find(
  (entry: { payload: { action: string } }) => entry.payload.action === 'information-requested',
)?.payload.reviewerName, 'Morgan Lee')
const pendingQuestion = await applicant.request(notificationsPath)
assert.equal((await applicant.request(forecastSubmissionPath)).requestsPending, true)
assert.equal(pendingQuestion[0]?.action, 'information-requested')
assert.equal(pendingQuestion[0]?.submissionId, financialReceipt.submissionId)
assert.deepEqual(await owner.request(notificationsPath), [])
const agreementFollowUpsPath = subjectPath.replace('/subjects/agreement', '/follow-ups?agency=' + encodeURIComponent(agencyId))
const pendingThreads = await applicant.request(agreementFollowUpsPath)
assert.deepEqual(pendingThreads.map((row: { kind: string; status: string }) => [row.kind, row.status]), [['communications', 'pending']])
await owner.request(agreementFollowUpsPath, { status: 403 })
const reply = { ...fence(1), action: 'information-reply', requestId, message: 'The plan assumes a spring delivery.' }
await owner.request(applicantFollowUp, { method: 'POST', status: 403, body: reply })
const acceptedReply = await applicant.request(applicantFollowUp, { method: 'POST', body: reply })
await applicant.request(applicantFollowUp, { method: 'POST', status: 409, body: { ...reply, message: 'Changed reply' } })
assert.deepEqual(await applicant.request(applicantFollowUp, { method: 'POST', body: reply }), acceptedReply)
assert.equal((await applicant.request(forecastSubmissionPath)).requestsPending, false)
assert.deepEqual(await applicant.request(notificationsPath), [])
assert.equal((await applicant.request(agreementFollowUpsPath))[0]?.status, 'resolved')
const returnId = 'return-' + fixture
const withdrawnReturnId = returnId + '-withdrawn'
await seedReviewEvent({ action: 'return-offered', returnId: withdrawnReturnId, message: 'Review the second quarter.' })
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-offered')
await seedReviewEvent({ action: 'return-withdrawn', returnId: withdrawnReturnId })
assert.deepEqual(await applicant.request(notificationsPath), [])
await applicant.request(applicantFollowUp, { method: 'POST', status: 409, body: {
  ...fence(4), action: 'return-pickup', returnId: withdrawnReturnId
} })
await seedReviewEvent({ action: 'return-offered', returnId, message: 'Review the first quarter.', reviewerName: 'Samira Roy' })
assert.equal((await applicant.request(applicantFollowUp)).entries.find(
  (entry: { payload: { returnId?: string; action: string } }) => entry.payload.action === 'return-offered' && entry.payload.returnId === returnId,
)?.payload.reviewerName, 'Samira Roy')
const openReturns = (await applicant.request(agreementFollowUpsPath)).filter((row: { kind: string }) => row.kind === 'revisions')
assert.deepEqual(openReturns.map((row: { followUpId: string; status: string }) => [row.followUpId, row.status]), [[returnId, 'offered']])
const pickup = { ...fence(5), action: 'return-pickup', returnId }
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-offered')
await applicant.request(applicantFollowUp, { method: 'POST', body: pickup })
assert.deepEqual(await applicant.request(notificationsPath), [])
const forecastDrafts = forecastDraftPath.slice(0, forecastDraftPath.lastIndexOf('/'))
const correctionDraft = {
  expectedRevision: 0, publicationId: financialReceipt.publicationId,
  forms: [{ formId: forecastForm, answers: { amounts: JSON.stringify({
    version: 1, rows: [{ categoryId: 'delivery', subsectionId: 'staff', amounts: ['13.34', '0', '1.25', '4.56'] }]
  }) } }],
  correction: { submissionId: financialReceipt.submissionId, sequence: 6, linkId, linkRevision: 1, revision: 1 }
}
await applicant.request(forecastDrafts, { method: 'POST', status: 409, body: { correction: correctionDraft.correction } })
await seedReviewEvent({ action: 'return-confirmed', returnId })
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-confirmed')
correctionDraft.correction.sequence = 7
const correctionAllocation = { method: 'POST', body: { correction: correctionDraft.correction } }
const allocatedCorrection = await applicant.request(forecastDrafts, correctionAllocation)
assert.match(allocatedCorrection.id, /^[0-9]+$/)
const correctionPath = forecastDrafts + '/' + allocatedCorrection.id
const correction = await applicant.request(correctionPath, { method: 'PUT', body: correctionDraft })
assert.deepEqual(await applicant.request(forecastDrafts, correctionAllocation), allocatedCorrection)
const correctionReview = await applicant.request(correctionPath + '/review', { method: 'POST', body: {
  expectedRevision: correction.revision
} })
const correctionSubmit = { expectedRevision: correction.revision, reviewToken: correctionReview.reviewToken }
const corrected = await applicant.request(submissionPath(correction.id, { subject: 'forecast' }), { method: 'POST', body: correctionSubmit })
assert.equal(corrected.submissionId, financialReceipt.submissionId)
assert.equal(corrected.revision, 2)
assert.deepEqual(await applicant.request(submissionPath(correction.id, { subject: 'forecast' }), { method: 'POST', body: correctionSubmit }), corrected)
assert.deepEqual(await applicant.request(forecastSubmissionPath + '?revision=1'), financialReceipt)
assert.deepEqual(await applicant.request(forecastSubmissionPath), corrected)
const followUps = await applicant.request(applicantFollowUp)
assert.equal(followUps.revision, 2)
assert.equal(followUps.entries.length, 7)

const reviewStatus = { label: { en: 'Under review', fr: 'En cours d’examen' }, colour: 'blue', terminal: false }
await admin.request(agencyPath + '/submissions/status', { method: 'POST', body: {
  submissionId: financialReceipt.submissionId, revision: 2, status: reviewStatus,
} })
assert.deepEqual((await applicant.request(forecastSubmissionPath)).status, reviewStatus)
await owner.request(forecastSubmissionPath + '/withdraw', { method: 'POST', body: { expectedRevision: 2 }, status: 403 })
const withdrawnForecast = await applicant.request(forecastSubmissionPath + '/withdraw', { method: 'POST', body: { expectedRevision: 2 } })
assert.equal(withdrawnForecast.submissionState, 'withdrawn')
assert.deepEqual(withdrawnForecast.status, reviewStatus)

const claimForm = 'agreement-claim'
const claimPublicationId = publicationId + '-claim'
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  ...forecastPublication, publicationId: claimPublicationId, contextRevision: 2,
  financialWorkflows: [forecastWorkflow, { subject: 'claim', fiscalYearId: budgetYear.fiscalYearId, cadence: 'monthly', questions: [{ formId, revision: 1 }] }]
} })
await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'agreement', recordId: contextId, subject: 'claim', role: 'manager'
} })
const claimDraftPath = subjectPath.replace(/agreement$/, 'claim') + '/drafts/' + draftId + '-claim'
const claim = await applicant.request(claimDraftPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: claimPublicationId,
  forms: [{ formId: claimForm, answers: { expenses: JSON.stringify({
    version: 1, periodStart: 0, periodEnd: 2, isFinal: false, rows: [
      { id: 'r_first', categoryId: 'delivery', subsectionId: 'staff', description: 'First expense', amount: '10.25' },
      { id: 'r_second', categoryId: 'delivery', subsectionId: 'staff', description: 'Second expense', amount: '2.05' }
    ]
  }) } },
    { formId, answers: { update: 'Expenses supported three community workshops.' } }]
} })
const claimReview = await applicant.request(claimDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: claim.revision
} })
const claimReceipt = await applicant.request(submissionPath(claim.id, { subject: 'claim' }), { method: 'POST', body: {
  expectedRevision: claim.revision, reviewToken: claimReview.reviewToken
} })
assert.equal(claimReceipt.subject, 'claim')
assert.equal(claimReceipt.items[1].answers.update, 'Expenses supported three community workshops.')
assert.deepEqual(claimReceipt.items[0].balanceContext.lines, budgetYear.lines)
assert.deepEqual(JSON.parse(claimReceipt.items[0].answers.expenses).rows.map((row: { amount: string }) => row.amount), ['10.25', '2.05'])
const opportunityLinkId = linkId + '-opportunity'
await admin.request(agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: {
  expectedRevision: 0, contextId: opportunityId, organizationId: organization.id, proponentId, active: true
} })
const applicationPublicationId = publicationId + '-application'
const supplementalForm = formId + '-supplemental'
await admin.request(agencyPath + '/forms/' + supplementalForm, { method: 'PUT', body: { expectedRevision: 0, definition } })
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  publicationId: applicationPublicationId, linkId: opportunityLinkId, linkRevision: 1, contextRevision: 1,
  bundles: [{ subject: 'application', forms: [{ formId, revision: 1 }, { formId: supplementalForm, revision: 1 }] }]
} })
const opportunityPath = '/v1/business/organizations/' + organization.id + '/opportunities/' + opportunityId
await applicant.request(opportunityPath + '/publication', { status: 403 })
await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'opportunity', subject: 'application', role: 'manager'
} })
await owner.request(opportunityPath + '/publication', { status: 403 })
const opportunitySnapshot = await applicant.request(opportunityPath + '/publication')
const selectedStreams = [streams[0]!, streams[2]!].map(({ id, title }) => ({ id, title }))
const adminOpportunities = await admin.request(agencyPath + '?kind=opportunity')
assert.equal(adminOpportunities.contexts.length, 1)
assert.equal(adminOpportunities.contexts[0].contextId, opportunityId)
assert.equal(adminOpportunities.contexts[0].revision, 1)
assert.deepEqual(adminOpportunities.contexts[0].context.streams, selectedStreams)
assert.deepEqual(opportunitySnapshot.context.streams, selectedStreams)
const opportunityCatalogue = await applicant.request('/v1/business/organizations/' + organization.id + '/opportunities')
assert.deepEqual(opportunityCatalogue.find((entry: { link: { contextId: string } }) => entry.link.contextId === opportunityId)?.context.streams,
  selectedStreams)
const outsideOrganization = await applicant.request('/v1/organizations', {
  method: 'POST', status: 201, body: { name: 'Unlinked test organization ' + fixture },
})
await applicant.request('/v1/business/organizations/' + outsideOrganization.id + '/opportunities/' + opportunityId + '/publication', { status: 404 })
const applicationPath = opportunityPath + '/drafts/' + draftId + '-application'
const applicationDraft = await applicant.request(applicationPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: applicationPublicationId,
  forms: [
    { formId, answers: { update: 'A fictional funding application.' } },
    { formId: supplementalForm, answers: { update: 'A fictional supplemental application form.' } },
  ]
} })
const applicationReview = await applicant.request(applicationPath + '/review', { method: 'POST', body: {
  expectedRevision: applicationDraft.revision
} })
const applicationReceipt = await applicant.request(submissionPath(applicationDraft.id, { subject: 'application', contextId: opportunityId }), { method: 'POST', body: {
  expectedRevision: applicationDraft.revision, reviewToken: applicationReview.reviewToken
} })
const applicantApplication = opportunityPath + '/submissions/' + applicationReceipt.submissionId

await owner.request(applicantApplication, { status: 403 })
assert.deepEqual(await applicant.request(opportunityPath + '/submissions'), [applicationReceipt])
assert.deepEqual(applicationReceipt.items.map((item: { answers: { update: string } }) => item.answers.update),
  ['A fictional funding application.', 'A fictional supplemental application form.'])
assert.deepEqual(applicationReceipt.context.streams, selectedStreams)
const updatedOpportunity = await admin.request(opportunityCollection, { method: 'PUT', body: opportunityCommand(1, ['202']) })
assert.equal(updatedOpportunity.revision, 2)
assert.deepEqual(await admin.request(opportunityCollection), [updatedOpportunity])
assert.deepEqual((await admin.request(cataloguePath)).records, records)
assert.deepEqual((await applicant.request(opportunityPath + '/publication')).context.streams, selectedStreams)
const editedOpportunity = (await admin.request(agencyPath + '?context=' + opportunityId)).selectedContext
assert.equal(editedOpportunity.revision, 2)
assert.deepEqual(editedOpportunity.context.streams, [{ id: '202', title: streams[1]!.title }])
let failedPublicationRequestId: string | null = null
const maintenance = new Pool({ connectionString: portalFixtureDatabase })
const adminStorage = new Pool({ connectionString: adminFixtureDatabase })
try {
  const stored = await maintenance.query(
    'SELECT revision, context FROM business.resolved_opportunities WHERE agency_id=$1 AND id=$2 ORDER BY revision', [agencyId, opportunityId],
  )
  assert.deepEqual(stored.rows, [{ revision: 1, context: createdOpportunity.context }, { revision: 2, context: updatedOpportunity.context }])
  const streamPins = await maintenance.query(
    "SELECT context->'streams' AS streams FROM business.opportunities WHERE agency_id=$1 AND id=$2 ORDER BY revision",
    [agencyId, opportunityId],
  )
  assert.deepEqual(streamPins.rows, [
    { streams: [{ id: '201', revision: 1 }, { id: '203', revision: 1 }] },
    { streams: [{ id: '202', revision: 1 }] },
  ])
  const agreementPins = await maintenance.query(
    'SELECT context FROM business.contexts WHERE agency_id=$1 AND context_id=$2 AND revision=1', [agencyId, contextId],
  )
  const storedAgreement = agreementPins.rows[0].context
  assert.equal(storedAgreement.title, undefined)
  assert.equal(storedAgreement.agreementRevision, 1)
  assert.equal(storedAgreement.streamTitle, undefined)
  assert.equal(storedAgreement.streamRevision, 1)
  assert.deepEqual(storedAgreement.program, { id: program.id, revision: 1 })
  const setup = await adminStorage.query('SELECT records FROM business.manual_funding WHERE agency_id=$1', [agencyId])
  assert.deepEqual(setup.rows, [{ records: [budgetRecord] }])
  const shared = await maintenance.query(
    'SELECT record FROM business.funding_records WHERE agency_id=$1 ORDER BY id', [agencyId],
  )
  assert.deepEqual(shared.rows.map(row => row.record), sharedRecords)
  for (const [id, kind, sourceLink, reference] of [
    [publicationId, 'agreement', linkId, contextId],
    [applicationPublicationId, 'opportunity', opportunityLinkId, opportunityId],
  ] as const) {
    const pin = await maintenance.query(
      `SELECT stored.payload, resolved.payload AS resolved
       FROM business.publications stored JOIN business.resolved_publications resolved USING (agency_id, id)
       WHERE stored.agency_id=$1 AND stored.id=$2`, [agencyId, id],
    )
    assert.equal(pin.rowCount, 1)
    const { payload, resolved } = pin.rows[0]
    assert.equal(payload.contextKind, kind)
    assert.equal(payload.contextRevision, 1)
    assert.equal(payload.context, undefined)
    assert.deepEqual(payload.link, { id: sourceLink, revision: 1 })
    assert.deepEqual(payload.bundles[0].forms[0], { formId, revision: 1 })
    assert.equal(resolved.link.contextId, reference)
    assert.equal(resolved.context.kind, kind)
    if (kind === 'agreement') {
      assert.deepEqual(resolved.context.title, record(reference, 'agreement', agreement.streamId).title)
      assert.deepEqual(resolved.context.streamTitle, streams[0]!.title)
      assert.deepEqual(resolved.context.program, { id: program.id, title: program.title })
    }
    assert.deepEqual(resolved.bundles[0].forms[0].definition.title, formTitle)
  }
} finally {
  await adminStorage.end()
}
const recoveryPublicationId = applicationPublicationId + '-recover'
const recoveryPublication = {
  publicationId: recoveryPublicationId, linkId: opportunityLinkId, linkRevision: 1, contextRevision: 2,
  bundles: [{ subject: 'application', forms: [{ formId, revision: 2 }] }]
}
await admin.request(agencyPath + '/publications', { method: 'POST', status: 409, body: {
  ...recoveryPublication, contextRevision: 1,
} })
const unlinkCommand = {
  expectedRevision: 1, contextId: opportunityId, organizationId: organization.id, proponentId, active: false,
}
try {
  await maintenance.query('REVOKE INSERT ON business.publications FROM portal_publisher')
  await admin.request(agencyPath + '/publications', { method: 'POST', status: 503, body: recoveryPublication })
  failedPublicationRequestId = admin.requestId
  assert.equal((await maintenance.query(
    'SELECT id FROM business.publications WHERE agency_id=$1 AND id=$2', [agencyId, recoveryPublicationId],
  )).rowCount, 0)
  await admin.request(agencyPath + '/publications/' + recoveryPublicationId, { status: 404 })
  await admin.request(agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: unlinkCommand, status: 503 })
  const linksAfterFailure = await maintenance.query(
    'SELECT revision, active FROM business.links WHERE agency_id=$1 AND link_id=$2', [agencyId, opportunityLinkId],
  )
  assert.deepEqual(linksAfterFailure.rows, [{ revision: 1, active: true }])
  const lastGood = await applicant.request(opportunityPath + '/publication')
  assert.equal(lastGood.publicationId, applicationPublicationId)
} finally {
  await maintenance.query('GRANT INSERT ON business.publications TO portal_publisher')
  await maintenance.end()
}
const recovered = await admin.request(agencyPath + '/publications', { method: 'POST', body: recoveryPublication })
assert.equal(recovered.status, 'published')
assert.deepEqual(await admin.request(agencyPath + '/publications/' + recoveryPublicationId), recovered)
const revisedOpportunity = await applicant.request(opportunityPath + '/publication')
assert.equal(revisedOpportunity.publicationId, recoveryPublicationId)
assert.equal(revisedOpportunity.bundles[0].forms[0].revision, 2)
assert.deepEqual(revisedOpportunity.bundles[0].forms[0].definition.title, { en: 'Changed', fr: 'Modifié' })
assert.equal(revisedOpportunity.contextRevision, 2)
assert.deepEqual(revisedOpportunity.context.streams, editedOpportunity.context.streams)
assert.deepEqual(await applicant.request(applicantApplication), applicationReceipt)
await admin.request(agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: unlinkCommand })
const opportunitiesPath = '/v1/business/organizations/' + organization.id + '/opportunities'
const afterUnlink = await applicant.request(opportunitiesPath)
assert.ok(!afterUnlink.some((publication: { link: { contextId: string } }) => publication.link.contextId === opportunityId))
await applicant.request(opportunityPath + '/publication', { status: 404 })
const archivedApplication = await applicant.request(applicantApplication + '?revision=1')
assert.deepEqual(archivedApplication, applicationReceipt)
assert.equal(archivedApplication.items[0].formRevision, 1)

const otherFormsPath = agencyPath + '/other-forms'
const category = { id: 'quarterly', title: { en: 'Quarterly Submissions', fr: 'Soumissions trimestrielles' } }
await staff.request(otherFormsPath, { status: 403 })
await staff.request(otherFormsPath + '/categories', { method: 'POST', body: category, status: 403 })
assert.deepEqual(await admin.request(otherFormsPath + '/categories', { method: 'POST', body: category }), category)
assert.deepEqual(await admin.request(otherFormsPath + '/categories', { method: 'POST', body: category }), category)

for (const entry of otherAgreements.slice(1)) {
  await admin.request(agencyPath + '/links/' + linkId + '-' + entry.id, { method: 'PUT', body: {
    expectedRevision: 0, contextId: entry.id, organizationId: organization.id, proponentId, active: true,
  } })
  await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
    userId: applicantSession.user.id, agencyId, kind: 'agreement', recordId: entry.id, subject: 'agreement', role: 'manager',
  } })
}

const limitedForm = 'quarter-one'
const unlimitedForm = 'quarter-two'
for (const otherId of [limitedForm, unlimitedForm, 'program-form', 'stream-form']) {
  await admin.request(agencyPath + '/forms/' + otherId, { method: 'PUT', body: { expectedRevision: 0, definition } })
}
const publishOtherForm = {
  commandId: 'publish-q1', form: { formId: limitedForm, revision: 1 }, maxRuns: 2,
  categoryId: category.id, audience: { kind: 'all' },
}
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 422, body: {
  ...publishOtherForm, audience: { kind: 'agreements', numbers: ['CA-001', 'unknown'] },
} })
for (const invalid of [0, -1, 1.5, 2147483648, '2']) {
  await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 400, body: { ...publishOtherForm, maxRuns: invalid } })
}
await staff.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm, status: 403 })
assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm }), { published: 3 })
assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm }), { published: 3 })
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 409, body: { ...publishOtherForm, maxRuns: null } })
for (const [target, targetForm, publishedCount] of [
  [{ kind: 'program', id: program.id }, 'program-form', 2],
  [{ kind: 'stream', id: '201' }, 'stream-form', 1],
  [{ kind: 'agreements', numbers: ['CA-001', 'CA-002'] }, unlimitedForm, 2],
] as const) {
  assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: {
    commandId: 'publish-' + targetForm, form: { formId: targetForm, revision: 1 }, maxRuns: null, audience: target,
  } }), { published: publishedCount })
}

const agreementCatalogue = '/v1/business/organizations/' + organization.id + '/agreements'
const listOtherFormIds = async () => {
  const rows: { link: { contextId: string }; bundles: { subject: string; forms: { formId: string; otherForm?: unknown }[] }[] }[]
    = await applicant.request(agreementCatalogue)
  return Object.fromEntries(rows.map(row => [row.link.contextId,
    row.bundles.find(bundle => bundle.subject === 'agreement')?.forms.filter(form => form.otherForm).map(form => form.formId).sort()]))
}
const expectedAudience = {
  '301': ['program-form', limitedForm, unlimitedForm, 'stream-form'],
  '302': ['program-form', limitedForm, unlimitedForm],
  '303': [limitedForm],
}
assert.deepEqual(await listOtherFormIds(), expectedAudience)
await owner.request(subjectPath + '/publication?formId=' + limitedForm, { status: 403 })
const submitOtherForm = async (formId: string) => {
  const query = '?formId=' + formId
  const publication = await applicant.request(subjectPath + '/publication' + query)
  assert.deepEqual(publication.bundles[0].forms.map((form: { formId: string }) => form.formId), [formId])
  const url = subjectPath + '/drafts/test-' + nanoid()
  const input = { expectedRevision: 0, publicationId: publication.publicationId, forms: [{ formId, answers: { update: 'Quarter complete.' } }] }
  await applicant.request(url, { method: 'PUT', body: input, status: 400 })
  const saved = await applicant.request(url + query, { method: 'PUT', body: input })
  const review = await applicant.request(url + '/review' + query, { method: 'POST', body: { expectedRevision: saved.revision } })
  const body = { expectedRevision: saved.revision, reviewToken: review.reviewToken }
  const receipt = await applicant.request(submissionPath(saved.id, { subject: 'agreement', formId }), { method: 'POST', body })
  assert.deepEqual(await applicant.request(submissionPath(saved.id, { subject: 'agreement', formId }), { method: 'POST', body }), receipt)
  return { receipt, input, query }
}
const limited = await submitOtherForm(limitedForm)
await submitOtherForm(unlimitedForm)
const openLimitedDraft = subjectPath + '/drafts/test-' + nanoid()
const openDraft = await applicant.request(openLimitedDraft + limited.query, { method: 'PUT', body: limited.input })
assert.equal(openDraft.submissionState, 'draft')
assert.equal((await applicant.request(subjectPath + '/publication' + limited.query)).atCapacity, true)
const newDraft = subjectPath + '/drafts/test-' + nanoid()
await applicant.request(newDraft + limited.query, { method: 'PUT', body: limited.input, status: 409 })
const openReview = await applicant.request(openLimitedDraft + '/review' + limited.query, {
  method: 'POST', body: { expectedRevision: openDraft.revision },
})
const secondRun = await applicant.request(submissionPath(openDraft.id, { subject: 'agreement', formId: limitedForm }), {
  method: 'POST', body: { expectedRevision: openDraft.revision, reviewToken: openReview.reviewToken },
})
assert.equal(secondRun.submissionState, 'submitted')
assert.equal((await applicant.request(subjectPath + '/publication' + limited.query)).atCapacity, true)

const submissionStatusPath = agencyPath + '/submissions/status'
const businessStatus = { label: { en: 'Reviewed', fr: 'Examiné' }, colour: 'green', terminal: true }
const statusBody = { submissionId: limited.receipt.submissionId, revision: limited.receipt.revision, status: businessStatus }
await staff.request(submissionStatusPath, { method: 'POST', body: statusBody, status: 403 })
await admin.request(submissionStatusPath, { method: 'POST', body: { ...statusBody, revision: 999 }, status: 404 })
await admin.request(submissionStatusPath, { method: 'POST', body: { ...statusBody, status: { ...businessStatus, colour: 'invalid' } }, status: 400 })
await admin.request(submissionStatusPath, { method: 'POST', body: statusBody })
const limitedReceiptPath = subjectPath + '/submissions/' + statusBody.submissionId
assert.deepEqual(await applicant.request(limitedReceiptPath + limited.query), {
  ...limited.receipt, status: businessStatus, terminal: true,
})
await applicant.request(limitedReceiptPath + '/withdraw' + limited.query, {
  method: 'POST', body: { expectedRevision: limited.receipt.revision }, status: 409,
})

const secondReceiptPath = subjectPath + '/submissions/' + secondRun.submissionId
const withdrawal = { expectedRevision: secondRun.revision }
const withdrawn = await applicant.request(secondReceiptPath + '/withdraw' + limited.query, { method: 'POST', body: withdrawal })
assert.deepEqual(withdrawn, { ...secondRun, submissionState: 'withdrawn', terminal: true })
assert.deepEqual(await applicant.request(secondReceiptPath + '/withdraw' + limited.query, { method: 'POST', body: withdrawal }), withdrawn)
assert.equal((await applicant.request(subjectPath + '/publication' + limited.query)).atCapacity, false)
const replacement = await applicant.request(newDraft + limited.query, { method: 'PUT', body: limited.input })
const cancel = { expectedRevision: replacement.revision }
const cancelled = await applicant.request(newDraft + '/cancel' + limited.query, { method: 'POST', body: cancel })
assert.equal(cancelled.submissionState, 'cancelled')
assert.equal(cancelled.terminal, true)
assert.deepEqual(await applicant.request(newDraft + '/cancel' + limited.query, { method: 'POST', body: cancel }), cancelled)
assert.equal((await applicant.request(subjectPath + '/publication' + limited.query)).atCapacity, false)
await submitOtherForm(unlimitedForm)
process.stdout.write('Other forms audience, limit reservations, status, withdrawal, cancellation and immutable receipts passed.\n')
await admin.request('/v1/access/keys/' + key.id, { method: 'DELETE' })
await keyClient.request(integrationPath + '/connection', { status: 401 })

const auditUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const auditAdmin = new Pool({ connectionString: process.env.ADMIN_MIGRATION_DATABASE_URL })
const auditPortal = new Pool({ connectionString: process.env.PORTAL_MIGRATION_DATABASE_URL })
const auditAccess = new Pool({ connectionString: process.env.ADMIN_ACCESS_LOG_READER_DATABASE_URL })
try {
  const uuidTypes = `SELECT attname, atttypid::regtype::text AS type
    FROM pg_attribute WHERE attrelid = $1::regclass AND attname IN ('id', 'request_id') ORDER BY attname`
  for (const [database, table] of [
    [auditAdmin, 'audit.change_event'], [auditPortal, 'audit.change_event'], [auditAccess, 'audit.access_event'],
  ] as const) {
    const { rows } = await database.query(uuidTypes, [table])
    assert.deepEqual(rows, [{ attname: 'id', type: 'uuid' }, { attname: 'request_id', type: 'uuid' }])
  }

  const membership = (await auditPortal.query(
    `SELECT id, actor_id, request_id, after_key, after_values
     FROM audit.change_event WHERE relation = 'public.portal_membership' AND after_scope = $1
       AND after_values = '{"role":"owner"}'::jsonb`,
    [organization.id],
  )).rows[0]
  assert.match(membership.id, auditUuid)
  assert.match(membership.request_id, auditUuid)
  assert.equal(membership.actor_id, membership.after_key.user_id)
  assert.deepEqual(membership.after_values, { role: 'owner' })

  const adminPublication = (await auditAdmin.query(
    `SELECT actor_id, request_id, after_values
     FROM audit.change_event WHERE relation = 'public.admin_access_audit' AND operation = 'INSERT'
       AND after_scope = $1 AND after_values->>'target_id' = $2 AND after_values->>'action' = 'publication.record'`,
    [agencyId, publicationId],
  )).rows[0]
  const portalPublication = (await auditPortal.query(
    `SELECT actor_id, request_id, database_actor, after_values
     FROM audit.change_event WHERE relation = 'business.publications' AND operation = 'INSERT'
       AND after_scope = $1 AND after_key->>'id' = $2`,
    [organization.id, publicationId],
  )).rows[0]
  assert.ok(adminPublication?.actor_id)
  assert.equal(adminPublication.request_id, publicationRequestId)
  assert.match(adminPublication.request_id, auditUuid)
  assert.equal(portalPublication.actor_id, adminPublication.actor_id)
  assert.equal(portalPublication.request_id, adminPublication.request_id)
  assert.equal(portalPublication.database_actor, 'admin_portal_runtime')
  assert.deepEqual(Object.keys(portalPublication.after_values), ['sequence'])
  const portalAudit = await admin.request('/v1/audit?source=portal&operation=INSERT&requestId=' + adminPublication.request_id)
  assert.ok(portalAudit.items.some((item: { after_key?: { id?: string } }) => item.after_key?.id === publicationId))
  const accessPath = '/v1/audit/access?source=admin&requestId=' + adminPublication.request_id
  let queryObserved = false
  for (let attempt = 0; attempt < 20 && !queryObserved; attempt++) {
    const history = await admin.request(accessPath)
    for (const item of history.items) {
      assert.match(item.id, auditUuid)
      assert.equal(item.request_id, adminPublication.request_id)
    }
    queryObserved = history.items.some((item: { target: string; operation: string; transaction_outcome: string; actor_id: string }) =>
      item.target === 'portal' && item.operation === 'INSERT' && item.transaction_outcome === 'committed'
      && item.actor_id === adminPublication.actor_id)
    if (!queryObserved) await new Promise(resolve => setTimeout(resolve, 250))
  }
  assert.ok(queryObserved, 'Expected a correlated access event for the publisher write')
  assert.ok(failedPublicationRequestId)
  let rollbackObserved = false
  for (let attempt = 0; attempt < 40 && !rollbackObserved; attempt++) {
    const history = await admin.request('/v1/audit/access?source=admin&outcome=failed&requestId=' + failedPublicationRequestId)
    rollbackObserved = history.items.some((item: { target: string; operation: string; transaction_outcome: string }) =>
      item.target === 'portal' && item.operation === 'INSERT' && item.transaction_outcome === 'rolled_back')
    if (!rollbackObserved) await new Promise(resolve => setTimeout(resolve, 250))
  }
  assert.ok(rollbackObserved, 'Expected the failed publication insert to be recorded as rolled back')
  const portalAccess = await admin.request('/v1/audit/access?source=portal&requestId=' + membership.request_id)
  assert.ok(portalAccess.items.some((item: { actor_id: string; operation: string }) =>
    item.actor_id === membership.actor_id && item.operation === 'INSERT'))

  for (const path of ['/v1/audit', '/v1/audit/access']) {
    await admin.request(path + '?requestId=abcdefghijklmnopqrstu', { status: 400 })
    const first = await admin.request(path)
    assert.ok(first.next)
    const second = await admin.request(path + '?before=' + encodeURIComponent(first.next))
    const firstIds = new Set(first.items.map((item: { id: string }) => item.id))
    assert.ok(second.items.length > 0)
    for (const item of second.items) {
      assert.match(item.id, auditUuid)
      assert.ok(!firstIds.has(item.id))
    }
  }

  const client = await auditPortal.connect()
  try {
    await client.query('BEGIN')
    const predicate = "relation = 'public.portal_organization' AND operation = 'DELETE' AND before_scope = $1"
    const scratchId = nanoid()
    await client.query("INSERT INTO public.portal_organization (id, name) VALUES ($1, 'Rollback fixture')", [scratchId])
    await client.query('DELETE FROM public.portal_organization WHERE id = $1', [scratchId])
    assert.equal((await client.query('SELECT id FROM audit.change_event WHERE ' + predicate, [scratchId])).rowCount, 1)
    await client.query('ROLLBACK')
    assert.equal((await client.query('SELECT id FROM audit.change_event WHERE ' + predicate, [scratchId])).rowCount, 0)
  } finally {
    client.release()
  }
} finally {
  await Promise.all([auditAdmin.end(), auditPortal.end(), auditAccess.end()])
}
process.stdout.write('Audit membership attribution, cross-database publication correlation, allowed fields and rollback passed.\n')

process.stdout.write('Audit UUID schemas, cross-app attribution, access persistence, pagination and rollback passed.\n')
