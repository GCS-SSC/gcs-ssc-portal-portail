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
  [adminOrigin, '/api/integration/v1/submissions'],
  [adminOrigin, '/api/v1/integration/submissions']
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

const { id: agencyId } = await admin.request('/v1/access/agencies', { method: 'POST', status: 201, body: {
  acronym: 'TA', name: { en: 'Test Agency', fr: 'Agence de test' }, source: 'extension'
} })
const agencyAccessPath = '/v1/access/agencies/' + agencyId
const agencyName = { en: 'Test Agency', fr: 'Agence de test' }
await admin.request(agencyAccessPath, { method: 'PUT', status: 400, body: { acronym: '   ', name: agencyName } })
const editedAgency = await admin.request(agencyAccessPath, { method: 'PUT', body: { acronym: 'TSTA', name: agencyName } })
assert.equal(editedAgency.acronym, 'TSTA')
const adminProfile = await admin.request('/v1/access/me')
assert.equal(adminProfile.agencies.find((agency: { id: string }) => agency.id === agencyId).acronym, 'TSTA')
const connectionId = 'connection-' + fixture
const contextId = '301'
const linkId = 'link-' + fixture
const formId = 'form-' + fixture
const publicationId = 'publication-' + fixture
const proponentId = '101'
const operations = ['context:write', 'submissions:read', 'submissions:ack']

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
  acronym: 'ATA', name: { en: 'Another Test Agency', fr: 'Autre agence de test' }, source: 'extension',
} })
await setStaffRole('viewer')
await staff.request(agencyPath)
await staff.request('/v1/business/agencies/' + otherAgencyId, { status: 403 })
const missingAgencyPath = '/v1/business/agencies/missing-' + fixture
await staff.request(missingAgencyPath, { status: 403 })
await admin.request(missingAgencyPath, { status: 404 })
const localRecord = await admin.request(agencyPath + '/record-ids', { method: 'POST', body: {} })
assert.match(localRecord.id, /^[0-9]+$/)
const subjectPath = '/v1/business/organizations/' + organization.id + '/agreements/' + contextId + '/subjects/agreement'
const key = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId, operations
} })
assert.equal(typeof key.token, 'string')
const extension = new RuntimeClient(adminOrigin, key.token)
await admin.request(integrationPath + '/connection', { status: 401 })
assert.deepEqual(await extension.request(integrationPath + '/connection'), {
  agencyId, connectionId, agencyName: { en: 'Test Agency', fr: 'Agence de test' }
})
const agreement = {
  kind: 'agreement', title: { en: 'Test Agreement', fr: 'Entente de test' },
  streamId: '201', opensAt: '2026-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z', proponentIds: [proponentId],
  financial: [budgetYear]
}
const contextBatch = {
  batchId: 'batch-' + fixture, sourceRevision: 1, contexts: [{ id: contextId, context: agreement }]
}
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: contextBatch })
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: contextBatch })
await admin.request(agencyPath + '/links/' + linkId, { method: 'PUT', body: {
  expectedRevision: 0, contextId, organizationId: organization.id, proponentId, connectionId, active: true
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
  assert.deepEqual(await extension.request(integrationPath + '/submissions'), { entries: [], nextCursor: '0' })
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

const feed = await extension.request(integrationPath + '/submissions')
assert.equal(feed.entries.length, 1)
const entry = feed.entries[0]
assert.equal(entry.submissionId, submitted.submissionId)
assert.equal(entry.payload.items[0].delivery.kind, 'evidence')
assert.deepEqual(entry.payload.items[0].definition.title, formTitle)
assert.equal(entry.payload.items[0].answers.update, 'A fictional delivery update.')
const exportsPath = integrationPath + '/submissions'
const detailPath = exportsPath + '/' + entry.submissionId + '?sequence=' + entry.sequence
assert.deepEqual(await extension.request(exportsPath), feed)
assert.deepEqual(await extension.request(detailPath), entry)
const otherConnectionKey = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId: connectionId + '-other', operations
} })
const otherConnection = new RuntimeClient(adminOrigin, otherConnectionKey.token)
assert.deepEqual(await otherConnection.request(exportsPath), { entries: [], nextCursor: '0' })
await otherConnection.request(detailPath, { status: 404 })
const readKey = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId, operations: ['submissions:read']
} })
const readOnlyExtension = new RuntimeClient(adminOrigin, readKey.token)
assert.deepEqual(await readOnlyExtension.request(detailPath), entry)
await admin.request(agencyPath + '/forms/' + formId, { method: 'PUT', body: {
  expectedRevision: 1, definition: { ...definition, title: { en: 'Changed', fr: 'Modifié' } }
} })
const history = await applicant.request(subjectPath + '/submissions/' + submitted.submissionId)
assert.deepEqual(history.items[0].definition.title, formTitle)

const receipt = {
  sequence: entry.sequence, revision: entry.revision, linkId, linkRevision: 1,
  itemId: entry.payload.items[0].itemId, outcome: { status: 'staged', reason: 'General agreement form evidence' }
}
const receiptPath = exportsPath + '/' + entry.submissionId + '/receipts'
await readOnlyExtension.request(receiptPath, { method: 'POST', status: 403, body: receipt })
await otherConnection.request(receiptPath, { method: 'POST', status: 404, body: receipt })
assert.deepEqual(await extension.request(receiptPath, { method: 'POST', body: receipt }), receipt)
await extension.request(receiptPath, { method: 'POST', status: 409, body: {
  ...receipt, outcome: { ...receipt.outcome, reason: 'Changed delivery evidence' }
} })
assert.deepEqual(await extension.request(receiptPath, { method: 'POST', body: receipt }), receipt)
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
assert.deepEqual(await admin.request(agencyPath + '/publications/' + publicationId, { method: 'POST' }), published)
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
const supportingDetailTitle = { en: 'Supporting detail', fr: 'Détail justificatif' }
const supportingDetailNative = {
  id: '91', assignmentId: '92', egcs_tp_section: null, egcs_tp_required: true, egcs_tp_active: true, egcs_tp_displayorder: 0,
  egcs_ay_name_en: supportingDetailTitle.en, egcs_ay_name_fr: supportingDetailTitle.fr, egcs_ay_kind: 'text',
  egcs_ay_multiple: false, egcs_ay_discriminator: false, egcs_ay_presentation: 'single_line', options: [],
}
const supportingDetail = {
  target: 'claim', title: supportingDetailTitle, nativeDefinition: supportingDetailNative,
  definition: { fieldId: '91', kind: 'text', required: true, order: 0, multiple: false, presentation: 'single_line',
    discriminator: false, minimum: null, maximum: null, decimalPlaces: null, section: null, structure: null, options: [] },
}
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: {
  batchId: contextBatch.batchId + '-balance', sourceRevision: 2, contexts: [{ id: contextId, context: {
    ...agreement, financialFields: [supportingDetail], financial: [{ ...budgetYear, balance: { ...budget, alreadyClaimed: '15.00' } }]
  } }]
} })
let contextRefreshed = false
for (let poll = 0; poll < 40; poll += 1) {
  const current = await applicant.request(forecastPath + '/publication')
  if (current.contextRevision === 2) {
    contextRefreshed = true
    assert.equal(current.bundles[0].forms[0].revision, 1)
    break
  }
  await Bun.sleep(500)
}
assert.ok(contextRefreshed, 'Connected source updates should refresh the already published context')
await applicant.request(submissionPath(forecast.id, { subject: 'forecast' }), { method: 'POST', status: 409, body: {
  expectedRevision: forecast.revision, reviewToken: initialFinancialReview.reviewToken
} })
const updatedFinancialReview = await applicant.request(forecastDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: forecast.revision
} })
const financialReceipt = await applicant.request(submissionPath(forecast.id, { subject: 'forecast' }), { method: 'POST', body: {
  expectedRevision: forecast.revision, reviewToken: updatedFinancialReview.reviewToken
} })
const monthly = financialReceipt.items[0].delivery
assert.equal(monthly.kind, 'forecast')
assert.deepEqual(monthly.payload.lineItems.map((line: { amount: { amount: string } }) => line.amount.amount),
  ['0', '0', '1234', '0', '0', '0', '0', '0', '125', '0', '0', '456'])
const financialFeed = await extension.request(integrationPath + '/submissions?after=' + entry.sequence)
assert.equal(financialFeed.entries.length, 1)
const financialEntry = financialFeed.entries[0]
const nativeId = '601'
const nativeSubmissionId = '602'
const forecastSubmissionPath = forecastPath + '/submissions/' + financialReceipt.submissionId
const integrationSubmissionPath = integrationPath + '/submissions/' + financialReceipt.submissionId
await extension.request(integrationSubmissionPath + '/receipts', { method: 'POST', body: {
  sequence: financialEntry.sequence, revision: 1, linkId, linkRevision: 1, itemId: forecastForm,
  outcome: { status: 'imported', kind: 'forecast', nativeId }
} })
const fence = (sequence: number) => ({
  revision: 1, sequence, linkId, linkRevision: 1, nativeId, nativeSubmissionId, commandId: 'test-' + nanoid()
})
const hostFollowUp = integrationSubmissionPath + '/follow-ups'
const applicantFollowUp = forecastSubmissionPath + '/follow-ups'
await extension.request(hostFollowUp, { method: 'POST', body: { ...fence(0), action: 'record-linked' } })
const requestId = 'request-' + fixture
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(1), action: 'information-requested', requestId, message: 'What is the anticipated delivery date?', reviewerName: ' Morgan Lee '
} })
const notificationsPath = '/v1/business/organizations/' + organization.id + '/notifications'
const projectionFence = await extension.request(hostFollowUp)
assert.equal(projectionFence.sequence, 2)
assert.equal(projectionFence.revision, 1)
assert.equal(projectionFence.nativeId, nativeId)
assert.equal(projectionFence.nativeSubmissionId, nativeSubmissionId)
assert.equal(projectionFence.commandIds.length, 2)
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
const reply = { ...fence(2), action: 'information-reply', requestId, message: 'The plan assumes a spring delivery.' }
await owner.request(applicantFollowUp, { method: 'POST', status: 403, body: reply })
const acceptedReply = await applicant.request(applicantFollowUp, { method: 'POST', body: reply })
await applicant.request(applicantFollowUp, { method: 'POST', status: 409, body: { ...reply, message: 'Changed reply' } })
assert.deepEqual(await applicant.request(applicantFollowUp, { method: 'POST', body: reply }), acceptedReply)
assert.equal((await applicant.request(forecastSubmissionPath)).requestsPending, false)
assert.deepEqual(await applicant.request(notificationsPath), [])
const afterReplyFence = await extension.request(hostFollowUp)
assert.equal(afterReplyFence.sequence, 3)
assert.deepEqual(afterReplyFence.commandIds, projectionFence.commandIds)
assert.equal((await applicant.request(agreementFollowUpsPath))[0]?.status, 'resolved')
const returnId = 'return-' + fixture
const withdrawnReturnId = returnId + '-withdrawn'
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(3), action: 'return-offered', returnId: withdrawnReturnId, nativeRevision: 1, message: 'Review the second quarter.'
} })
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-offered')
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(4), action: 'return-withdrawn', returnId: withdrawnReturnId, nativeRevision: 2
} })
assert.deepEqual(await applicant.request(notificationsPath), [])
await applicant.request(applicantFollowUp, { method: 'POST', status: 409, body: {
  ...fence(5), action: 'return-pickup', returnId: withdrawnReturnId
} })
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(5), action: 'return-offered', returnId, nativeRevision: 3, message: 'Review the first quarter.', reviewerName: 'Samira Roy'
} })
assert.equal((await applicant.request(applicantFollowUp)).entries.find(
  (entry: { payload: { returnId?: string; action: string } }) => entry.payload.action === 'return-offered' && entry.payload.returnId === returnId,
)?.payload.reviewerName, 'Samira Roy')
const openReturns = (await applicant.request(agreementFollowUpsPath)).filter((row: { kind: string }) => row.kind === 'revisions')
assert.deepEqual(openReturns.map((row: { followUpId: string; status: string }) => [row.followUpId, row.status]), [[returnId, 'offered']])
const pickup = { ...fence(6), action: 'return-pickup', returnId }
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-offered')
await applicant.request(applicantFollowUp, { method: 'POST', body: pickup })
assert.deepEqual(await applicant.request(notificationsPath), [])
const forecastDrafts = forecastDraftPath.slice(0, forecastDraftPath.lastIndexOf('/'))
const correctionDraft = {
  expectedRevision: 0, publicationId: financialReceipt.publicationId,
  forms: [{ formId: forecastForm, answers: { amounts: JSON.stringify({
    version: 1, rows: [{ categoryId: 'delivery', subsectionId: 'staff', amounts: ['13.34', '0', '1.25', '4.56'] }]
  }) } }],
  correction: { submissionId: financialReceipt.submissionId, sequence: 7, linkId, linkRevision: 1, revision: 1 }
}
await applicant.request(forecastDrafts, { method: 'POST', status: 409, body: { correction: correctionDraft.correction } })
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(7), action: 'return-confirmed', returnId, nativeRevision: 4
} })
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-confirmed')
correctionDraft.correction.sequence = 8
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
const following = await extension.request(integrationPath + '/submissions?after=' + financialEntry.sequence)
assert.deepEqual(following.entries.map((item: { kind: string }) => item.kind), ['information-reply', 'return-pickup', 'submission'])
const followUps = await applicant.request(applicantFollowUp)
assert.equal(followUps.revision, 2)
assert.equal(followUps.entries.length, 8)

const hostStatus = { label: { en: 'Under review', fr: 'En cours d’examen' }, colour: 'blue', terminal: false }
const hostStatusCommand = { ...fence(followUps.sequence), revision: 2, action: 'status-changed', status: hostStatus }
const projected = await extension.request(hostFollowUp, { method: 'POST', body: hostStatusCommand })
assert.deepEqual(await extension.request(hostFollowUp, { method: 'POST', body: hostStatusCommand }), projected)
assert.deepEqual((await applicant.request(forecastSubmissionPath)).status, hostStatus)

const correctedExport = following.entries.at(-1)
const correctedExportPath = integrationSubmissionPath + '?sequence=' + correctedExport.sequence
assert.equal((await extension.request(correctedExportPath)).linkCurrent, true)
await owner.request(forecastSubmissionPath + '/withdraw', { method: 'POST', body: { expectedRevision: 2 }, status: 403 })
const withdrawnForecast = await applicant.request(forecastSubmissionPath + '/withdraw', { method: 'POST', body: { expectedRevision: 2 } })
assert.equal(withdrawnForecast.submissionState, 'withdrawn')
assert.deepEqual(withdrawnForecast.status, hostStatus)
assert.deepEqual(await extension.request(correctedExportPath), { ...correctedExport, linkCurrent: false })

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
  }) } }, { formId: 'gcs-section-additional', answers: { 'gcs-field-91': 'Supplies for three workshops.' } },
    { formId, answers: { update: 'Expenses supported three community workshops.' } }]
} })
const claimReview = await applicant.request(claimDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: claim.revision
} })
const claimReceipt = await applicant.request(submissionPath(claim.id, { subject: 'claim' }), { method: 'POST', body: {
  expectedRevision: claim.revision, reviewToken: claimReview.reviewToken
} })
assert.equal(claimReceipt.subject, 'claim')
assert.equal(claimReceipt.items[2].answers.update, 'Expenses supported three community workshops.')
const claimDelivery = claimReceipt.items[0].delivery
assert.equal(claimDelivery.kind, 'claim')
assert.deepEqual(claimDelivery.payload.customFields, { '91': 'Supplies for three workshops.' })
assert.deepEqual(claimDelivery.payload.customFieldDefinitions, [supportingDetailNative])
assert.deepEqual(claimDelivery.payload.lineItems.map((line: {
  sourceLineId: string, budgetLineItemId: string, amount: { amount: string }
}) => [line.sourceLineId, line.budgetLineItemId, line.amount.amount]), [
  ['r_first', '501', '1025'], ['r_second', '501', '205']
])
const claimFeed = await extension.request(integrationPath + '/submissions?after=' + following.nextCursor)
assert.equal(claimFeed.entries.length, 1)
assert.equal(claimFeed.entries[0].submissionId, claimReceipt.submissionId)
assert.deepEqual(claimFeed.entries[0].payload.items[0].delivery, claimDelivery)

const opportunityId = '701'
const opportunityLinkId = linkId + '-opportunity'
const intakeStatus = { label: { en: 'Agency review', fr: 'Examen de l’organisme' }, colour: 'blue', terminal: false }
const sharedIntake = { id: '704', proponentId, sharedAt: '2026-12-03T12:00:00Z', status: intakeStatus }
const otherIntake = { ...sharedIntake, id: '705', proponentId: '102', status: null }
const { proponentId: _sharedProponent, ...expectedIntake } = sharedIntake
const opportunity = {
  kind: 'opportunity', title: { en: 'Test opportunity', fr: 'Occasion de test' },
  streamId: '201', opensAt: agreement.opensAt, closesAt: agreement.closesAt, proponentIds: [],
  nativeApplications: [sharedIntake, otherIntake],
  information: {
    summary: { en: 'Funding for workshops', fr: 'Financement des ateliers' },
    applicants: [{ id: 'nonprofit', title: { en: 'Non-profits', fr: 'Organismes sans but lucratif' } }],
    regions: [{ id: 'national', title: { en: 'Canada-wide', fr: 'À l’échelle du Canada' } }],
    funder: { id: 'office', title: { en: 'Learning Office', fr: 'Bureau de l’apprentissage' } },
    maximumCents: 5000001,
    objectives: [{ en: 'Improve access', fr: 'Améliorer l’accès' }],
    support: { en: 'Include a schedule', fr: 'Joignez un calendrier' },
  },
}
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: {
  batchId: contextBatch.batchId + '-opportunity', sourceRevision: 3, contexts: [
    { id: contextId, context: agreement },
    { id: opportunityId, context: opportunity }
  ]
} })
await admin.request(agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: {
  expectedRevision: 0, contextId: opportunityId, organizationId: organization.id, proponentId, connectionId, active: true
} })
const applicationPublicationId = publicationId + '-application'
const supplementalForm = formId + '-supplemental'
await admin.request(agencyPath + '/forms/' + supplementalForm, { method: 'PUT', body: { expectedRevision: 0, definition } })
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  publicationId: applicationPublicationId, linkId: opportunityLinkId, linkRevision: 1, contextRevision: 3,
  bundles: [{ subject: 'application', forms: [{ formId, revision: 1 }, { formId: supplementalForm, revision: 1 }] }]
} })
const opportunityPath = '/v1/business/organizations/' + organization.id + '/opportunities/' + opportunityId
await applicant.request(opportunityPath + '/publication', { status: 403 })
await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'opportunity', subject: 'application', role: 'manager'
} })
await owner.request(opportunityPath + '/publication', { status: 403 })
const opportunitySnapshot = await applicant.request(opportunityPath + '/publication')
assert.deepEqual(opportunitySnapshot.nativeApplications, [expectedIntake])
const opportunityCatalogue = await applicant.request('/v1/business/organizations/' + organization.id + '/opportunities')
assert.deepEqual(opportunityCatalogue.find((entry: { link: { contextId: string } }) => entry.link.contextId === opportunityId)?.context.information,
  opportunity.information)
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
const applicationFeed = await extension.request(integrationPath + '/submissions?after=' + claimFeed.nextCursor)
assert.equal(applicationFeed.entries.length, 1)
assert.equal(applicationFeed.entries[0].submissionId, applicationReceipt.submissionId)
assert.equal(applicationFeed.entries[0].payload.subject, 'application')
assert.equal('nativeApplications' in applicationFeed.entries[0].payload.context, false)
assert.deepEqual(applicationFeed.entries[0].payload.items.map((item: { itemId: string }) => item.itemId), [formId, supplementalForm])
assert.equal(applicationFeed.entries[0].payload.items[0].delivery.kind, 'evidence')

const applicationEntry = applicationFeed.entries[0]
const applicantApplication = opportunityPath + '/submissions/' + applicationReceipt.submissionId
const integrationApplication = exportsPath + '/' + applicationReceipt.submissionId
const intakeId = '703'
const badgePath = integrationApplication + '/status-badge'
const badgeIdentity = { revision: 1, linkId: opportunityLinkId, linkRevision: 1, nativeId: intakeId, nativeSubmissionId: intakeId }
const badge = (status = 200, client = extension) => client.request(badgePath, { status })
const putBadge = (body: unknown, status = 200, client = extension) => client.request(badgePath, { method: 'PUT', body, status })
await badge(409)
const stagedApplication = {
  sequence: applicationEntry.sequence, revision: 1, linkId: opportunityLinkId, linkRevision: 1,
  itemId: 'application', outcome: { status: 'staged', reason: 'Application staged' },
}
const importedApplication = { ...stagedApplication, outcome: { status: 'imported', kind: 'intake', nativeId: intakeId } }
const ackApplication = (body: unknown, status = 200, client = extension) =>
  client.request(integrationApplication + '/receipts', { method: 'POST', body, status })
assert.equal((await applicant.request(applicantApplication)).nativeId, null)
await owner.request(applicantApplication, { status: 403 })
await ackApplication(importedApplication, 403, readOnlyExtension)
await ackApplication(importedApplication, 404, otherConnection)
await admin.request('/v1/access/keys', { method: 'POST', status: 409, body: {
  agencyId: otherAgencyId, connectionId, operations,
} })
const otherAgencyKey = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId: otherAgencyId, connectionId: connectionId + '-other-agency', operations,
} })
await ackApplication(importedApplication, 404, new RuntimeClient(adminOrigin, otherAgencyKey.token))
await ackApplication({ ...importedApplication, itemId: formId }, 409)
await ackApplication({ ...importedApplication, revision: 2 }, 409)
await ackApplication({ ...importedApplication, linkId }, 409)
await ackApplication({ ...importedApplication, linkRevision: 2 }, 409)
await ackApplication({ ...importedApplication, sequence: financialEntry.sequence }, 404)
for (const invalidId of ['0', '01', '-1', '1.5', '9223372036854775808', 703]) {
  await ackApplication({ ...importedApplication, outcome: { ...importedApplication.outcome, nativeId: invalidId } }, 400)
}
assert.deepEqual(await ackApplication(stagedApplication), stagedApplication)
const stagedForm = { ...stagedApplication, itemId: formId }
assert.deepEqual(await ackApplication(stagedForm), stagedForm)
const blockedApplication = { ...stagedApplication, outcome: { status: 'blocked', reason: 'Group assignment unavailable' } }
assert.deepEqual(await ackApplication(blockedApplication), blockedApplication)
assert.equal((await applicant.request(applicantApplication)).nativeId, null)
assert.deepEqual(await Promise.all([ackApplication(importedApplication), ackApplication(importedApplication)]),
  [importedApplication, importedApplication])
assert.deepEqual(await ackApplication(stagedApplication), stagedApplication)
await ackApplication({ ...importedApplication, outcome: { ...importedApplication.outcome, nativeId: '704' } }, 409)
assert.deepEqual(await applicant.request(applicantApplication), { ...applicationReceipt, nativeId: intakeId })
assert.equal((await applicant.request(opportunityPath + '/submissions'))[0].nativeId, intakeId)
const terminalBadge = {
  ...intakeStatus, terminal: true,
  label: { en: '✓' + 'a'.repeat(254), fr: 'é'.repeat(254) + '𐐷' },
}
const badgeCommand = { ...badgeIdentity, expectedBadgeRevision: 0, status: terminalBadge }
await badge(403, readOnlyExtension)
await badge(404, otherConnection)
await putBadge(badgeCommand, 403, readOnlyExtension)
await putBadge(badgeCommand, 404, otherConnection)
await putBadge(badgeCommand, 404, new RuntimeClient(adminOrigin, otherAgencyKey.token))
const badgeOnlyKey = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId, operations: ['submissions:ack'],
} })
const badgeOnly = new RuntimeClient(adminOrigin, badgeOnlyKey.token)
assert.deepEqual(await badge(200, badgeOnly), { ...badgeIdentity, badgeRevision: 0, status: null })
await admin.request('/v1/access/keys/' + badgeOnlyKey.id, { method: 'DELETE' })
await badge(401, badgeOnly)
await putBadge(badgeCommand, 401, badgeOnly)
await putBadge({ ...badgeCommand, sequence: 0 }, 400)
await putBadge({ ...badgeCommand, expectedBadgeRevision: -1 }, 400)
await putBadge({ ...badgeCommand, status: { ...terminalBadge, colour: 'purple' } }, 400)
await putBadge({ ...badgeCommand, status: { ...terminalBadge, label: { ...terminalBadge.label, fr: terminalBadge.label.fr + 'é' } } }, 400)
assert.deepEqual(await badge(), { ...badgeIdentity, badgeRevision: 0, status: null })
const sharedBadge = { ...badgeIdentity, badgeRevision: 1, status: terminalBadge }
assert.deepEqual(await Promise.all([putBadge(badgeCommand), putBadge(badgeCommand)]), [sharedBadge, sharedBadge])
assert.deepEqual(await badge(), sharedBadge)
for (const mismatch of [{ revision: 2 }, { linkId }, { linkRevision: 2 }, { nativeId: '704' }, { nativeSubmissionId: '704' }])
  await putBadge({ ...badgeCommand, ...mismatch }, 409)
await putBadge({ ...badgeCommand, status: null }, 409)
const withBadge = await applicant.request(applicantApplication)
assert.deepEqual(withBadge, { ...applicationReceipt, nativeId: intakeId, statusBadge: terminalBadge })
assert.equal(withBadge.terminal, false)
assert.equal(withBadge.status, null)
assert.deepEqual((await applicant.request(opportunityPath + '/submissions'))[0].statusBadge, terminalBadge)
await owner.request(applicantApplication, { status: 403 })
const clearBadge = { ...badgeCommand, expectedBadgeRevision: 1, status: null }
const clearedBadge = { ...badgeIdentity, badgeRevision: 2, status: null }
assert.deepEqual(await putBadge(clearBadge), clearedBadge)
assert.deepEqual(await putBadge(clearBadge), clearedBadge)
assert.deepEqual(await applicant.request(applicantApplication), { ...applicationReceipt, nativeId: intakeId })
await putBadge({ ...badgeCommand, expectedBadgeRevision: 2 })
const intakeFence = (sequence: number) => ({
  revision: 1, sequence, linkId: opportunityLinkId, linkRevision: 1, nativeId: intakeId, nativeSubmissionId: intakeId, commandId: 'test-' + nanoid(),
})
const intakeReturnId = 'intake-return-' + fixture
const intakeFollowUp = integrationApplication + '/follow-ups'
await extension.request(intakeFollowUp, { method: 'POST', body: {
  ...intakeFence(0), action: 'return-offered', returnId: intakeReturnId, nativeRevision: 1, message: 'Please update the application.'
} })
const deploymentDatabase = process.env.PORTAL_MIGRATION_DATABASE_URL
assert.ok(deploymentDatabase, 'Use the disposable PostgreSQL test runner')
const intakeFixture = new Pool({ connectionString: deploymentDatabase })
try {
  const { rows } = await intakeFixture.query(
    'SELECT native_id,native_submission_id FROM business.submissions WHERE id=$1', [applicationReceipt.submissionId],
  )
  assert.deepEqual(rows, [{ native_id: intakeId, native_submission_id: intakeId }])
  await intakeFixture.query(
    `WITH picked_up AS (UPDATE business.submissions SET sequence=2 WHERE id=$1 AND sequence=1 RETURNING id)
     INSERT INTO business.follow_ups (submission_id,sequence,revision,actor_id,payload)
     SELECT id,2,1,$2,$3 FROM picked_up`,
    [applicationReceipt.submissionId, applicantSession.user.id, JSON.stringify({ action: 'return-pickup', returnId: intakeReturnId })],
  )
} finally {
  await intakeFixture.end()
}
await extension.request(intakeFollowUp, { method: 'POST', body: {
  ...intakeFence(2), action: 'return-confirmed', returnId: intakeReturnId, nativeRevision: 2
} })
const revisedApplicationPath = applicationPath + '-revised'
const revisedApplication = await applicant.request(revisedApplicationPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: applicationPublicationId,
  forms: [
    { formId, answers: { update: 'A fictional revised funding application.' } },
    { formId: supplementalForm, answers: { update: 'A revised supplemental application form.' } },
  ],
  correction: { submissionId: applicationReceipt.submissionId, sequence: 3, linkId: opportunityLinkId, linkRevision: 1, revision: 1 },
} })
const revisedApplicationReview = await applicant.request(revisedApplicationPath + '/review', { method: 'POST', body: {
  expectedRevision: revisedApplication.revision,
} })
const revisedApplicationReceipt = await applicant.request(submissionPath(revisedApplication.id, { subject: 'application', contextId: opportunityId }), { method: 'POST', body: {
  expectedRevision: revisedApplication.revision, reviewToken: revisedApplicationReview.reviewToken,
} })
assert.equal(revisedApplicationReceipt.submissionId, applicationReceipt.submissionId)
assert.equal(revisedApplicationReceipt.revision, 2)
const revisedFeed = await extension.request(exportsPath + '?after=' + applicationEntry.sequence)
const revisedEntry = revisedFeed.entries.find((item: { kind: string, revision: number }) => item.kind === 'submission' && item.revision === 2)
assert.ok(revisedEntry)
const revisedImport = { ...importedApplication, sequence: revisedEntry.sequence, revision: 2 }
await ackApplication({ ...revisedImport, outcome: { ...revisedImport.outcome, nativeId: '704' } }, 409)
assert.deepEqual(await ackApplication(revisedImport), revisedImport)
assert.deepEqual(await ackApplication(importedApplication), importedApplication)
assert.deepEqual(await applicant.request(applicantApplication + '?revision=1'), { ...applicationReceipt, nativeId: intakeId })
assert.deepEqual(await applicant.request(applicantApplication), { ...revisedApplicationReceipt, nativeId: intakeId })
const revisedBadgeIdentity = { ...badgeIdentity, revision: 2 }
assert.deepEqual(await badge(), { ...revisedBadgeIdentity, badgeRevision: 3, status: null })
await putBadge({ ...badgeCommand, expectedBadgeRevision: 3 }, 409)
const revisedBadge = { ...revisedBadgeIdentity, expectedBadgeRevision: 3, status: terminalBadge }
assert.deepEqual(await putBadge(revisedBadge), { ...revisedBadgeIdentity, badgeRevision: 4, status: terminalBadge })
const pendingApplicationPath = applicationPath + '-pending'
const pendingApplication = await applicant.request(pendingApplicationPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: applicationPublicationId,
  forms: [
    { formId, answers: { update: 'An application awaiting import.' } },
    { formId: supplementalForm, answers: { update: 'Supplemental evidence awaiting import.' } },
  ],
} })
const pendingReview = await applicant.request(pendingApplicationPath + '/review', { method: 'POST', body: {
  expectedRevision: pendingApplication.revision,
} })
const pendingReceipt = await applicant.request(submissionPath(pendingApplication.id, { subject: 'application', contextId: opportunityId }), { method: 'POST', body: {
  expectedRevision: pendingApplication.revision, reviewToken: pendingReview.reviewToken,
} })
const pendingFeed = await extension.request(exportsPath + '?after=' + revisedFeed.nextCursor)
const pendingEntry = pendingFeed.entries[0]
assert.equal(pendingEntry.submissionId, pendingReceipt.submissionId)

let failedPublicationRequestId: string | null = null
const maintenance = new Pool({ connectionString: deploymentDatabase })
const recoveryPublicationId = applicationPublicationId + '-recover'
const recoveryPublication = {
  publicationId: recoveryPublicationId, linkId: opportunityLinkId, linkRevision: 1, contextRevision: 3,
  bundles: [{ subject: 'application', forms: [{ formId, revision: 2 }] }]
}
try {
  await maintenance.query('REVOKE INSERT ON business.publications FROM portal_publisher')
  await admin.request(agencyPath + '/publications', { method: 'POST', status: 503, body: recoveryPublication })
  failedPublicationRequestId = admin.requestId
  const lastGood = await applicant.request(opportunityPath + '/publication')
  assert.equal(lastGood.publicationId, applicationPublicationId)
  assert.deepEqual(lastGood.nativeApplications, [expectedIntake])
} finally {
  await maintenance.query('GRANT INSERT ON business.publications TO portal_publisher')
  await maintenance.end()
}
let recovered = false
for (let poll = 0; poll < 40; poll += 1) {
  const current = await applicant.request(opportunityPath + '/publication')
  if (current.publicationId === recoveryPublicationId) {
    assert.equal(current.bundles[0].forms[0].revision, 2)
    assert.deepEqual(current.bundles[0].forms[0].definition.title, { en: 'Changed', fr: 'Modifié' })
    recovered = true
    break
  }
  await Bun.sleep(500)
}
assert.ok(recovered, 'The worker should deliver the committed job after the publisher recovers')

await admin.request(agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: {
  expectedRevision: 1, contextId: opportunityId, organizationId: organization.id, proponentId, connectionId, active: false
} })
await badge(409)
await putBadge(revisedBadge, 409)
assert.equal((await applicant.request(applicantApplication)).statusBadge, undefined)
const opportunitiesPath = '/v1/business/organizations/' + organization.id + '/opportunities'
let retired = false
for (let poll = 0; poll < 30; poll += 1) {
  const catalogue = await applicant.request(opportunitiesPath)
  if (!catalogue.some((publication: { link: { contextId: string } }) => publication.link.contextId === opportunityId)) {
    retired = true
    break
  }
  await Bun.sleep(500)
}
assert.ok(retired, 'Unlinking should retire the live publication')
await applicant.request(opportunityPath + '/publication', { status: 404 })
const archivedApplication = await applicant.request(applicantApplication + '?revision=1')
assert.deepEqual(archivedApplication, { ...applicationReceipt, nativeId: intakeId })
assert.deepEqual(await ackApplication(importedApplication), importedApplication)
await extension.request(exportsPath + '/' + pendingReceipt.submissionId + '/receipts', {
  method: 'POST', status: 409, body: { ...importedApplication, sequence: pendingEntry.sequence },
})
assert.equal((await applicant.request(opportunityPath + '/submissions/' + pendingReceipt.submissionId)).nativeId, null)
assert.equal(archivedApplication.items[0].formRevision, 1)

const otherFormsPath = agencyPath + '/other-forms'
const category = { id: 'quarterly', title: { en: 'Quarterly Submissions', fr: 'Soumissions trimestrielles' } }
await staff.request(otherFormsPath, { status: 403 })
await staff.request(otherFormsPath + '/categories', { method: 'POST', body: category, status: 403 })
assert.deepEqual(await admin.request(otherFormsPath + '/categories', { method: 'POST', body: category }), category)
assert.deepEqual(await admin.request(otherFormsPath + '/categories', { method: 'POST', body: category }), category)

const program = { id: 'program-1', title: { en: 'Reporting program', fr: 'Programme de rapports' } }
const otherAgreementNumbers = ['CA-001', 'CA-002', 'CA-003']
const otherAgreements = ['301', '302', '303'].map((id, index) => ({
  id, context: { ...agreement, agreementNumber: otherAgreementNumbers[index],
    streamId: index === 1 ? '202' : '201', ...(index < 2 ? { program } : {}) },
}))
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: {
  batchId: contextBatch.batchId + '-other-forms', sourceRevision: 4, contexts: otherAgreements,
} })
for (const entry of otherAgreements.slice(1)) {
  await admin.request(agencyPath + '/links/' + linkId + '-' + entry.id, { method: 'PUT', body: {
    expectedRevision: 0, contextId: entry.id, organizationId: organization.id, proponentId, connectionId, active: true,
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
assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm }), { queued: 3 })
assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm }), { queued: 3 })
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 409, body: { ...publishOtherForm, maxRuns: null } })
for (const [target, targetForm, queued] of [
  [{ kind: 'program', id: program.id }, 'program-form', 2],
  [{ kind: 'stream', id: '201' }, 'stream-form', 2],
  [{ kind: 'agreements', numbers: ['CA-001', 'CA-002'] }, unlimitedForm, 2],
] as const) {
  assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: {
    commandId: 'publish-' + targetForm, form: { formId: targetForm, revision: 1 }, maxRuns: null, audience: target,
  } }), { queued })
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
  '303': [limitedForm, 'stream-form'],
}
for (let poll = 0; poll < 30; poll += 1) {
  if (JSON.stringify(await listOtherFormIds()) === JSON.stringify(expectedAudience)) break
  await Bun.sleep(500)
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

const pushOpportunity = (sourceRevision: number, contexts: unknown[], status = 200) =>
  extension.request(integrationPath + '/context-batches', { method: 'POST', status, body: {
    batchId: contextBatch.batchId + '-shared-' + sourceRevision, sourceRevision, contexts: [...otherAgreements, ...contexts],
  } })
const { id: manualIntakeAgencyId } = await admin.request('/v1/access/agencies', { method: 'POST', status: 201, body: {
  acronym: 'MTA', name: { en: 'Manual Test Agency', fr: 'Agence de test manuelle' }, source: 'manual',
} })
await admin.request('/v1/business/agencies/' + manualIntakeAgencyId + '/contexts/' + opportunityId, {
  method: 'PUT', status: 400, body: { expectedRevision: 0, context: opportunity },
})
const opportunitySource = { id: opportunityId, context: opportunity }
await pushOpportunity(5, [{ ...opportunitySource, context: { ...opportunity, nativeApplications: [sharedIntake, sharedIntake] } }], 400)
await pushOpportunity(5, [opportunitySource])

const updateApplicationLink = (expectedRevision: number, proponentId: string) => admin.request(
  agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: {
    expectedRevision, contextId: opportunityId, organizationId: organization.id, proponentId, connectionId, active: true,
  } },
)
const publishSharedOnly = (linkRevision: number, contextRevision: number, suffix: string) => admin.request(
  agencyPath + '/publications', { method: 'POST', body: {
    publicationId: applicationPublicationId + suffix, linkId: opportunityLinkId, linkRevision, contextRevision, bundles: [],
  } },
)
await updateApplicationLink(2, sharedIntake.proponentId)
await publishSharedOnly(3, 5, '-shared-only')
assert.deepEqual((await applicant.request(opportunityPath + '/publication')).nativeApplications, [expectedIntake])
await applicant.request(opportunityPath + '/drafts', { status: 404 })
await applicant.request(opportunityPath + '/drafts/test-' + nanoid(), { method: 'PUT', status: 404, body: {
  expectedRevision: 0, publicationId: applicationPublicationId + '-shared-only', forms: [{ formId, answers: {} }],
} })
await updateApplicationLink(3, otherIntake.proponentId)
await publishSharedOnly(4, 5, '-remapped')
const { proponentId: _otherProponent, ...expectedOtherIntake } = otherIntake
assert.deepEqual((await applicant.request(opportunityPath + '/publication')).nativeApplications, [expectedOtherIntake])

const waitForSharedCatalogue = async (expected: boolean, transition: string) => {
  for (let poll = 0; poll < 50; poll += 1) {
    const entries = await applicant.request(opportunitiesPath)
    if (entries.some((item: { link: { contextId: string } }) => item.link.contextId === opportunityId) === expected) return
    await Bun.sleep(500)
  }
  assert.fail('Shared opportunity catalogue did not converge after ' + transition)
}
await pushOpportunity(6, [{ ...opportunitySource, context: { ...opportunity, nativeApplications: [sharedIntake] } }])
await waitForSharedCatalogue(false, 'share withdrawal')
await applicant.request(opportunityPath + '/publication', { status: 404 })
await pushOpportunity(7, [opportunitySource])
await waitForSharedCatalogue(true, 'sharing again')
assert.deepEqual((await applicant.request(opportunityPath + '/publication')).nativeApplications, [expectedOtherIntake])
await pushOpportunity(8, [])
await waitForSharedCatalogue(false, 'opportunity retirement')
await applicant.request(opportunityPath + '/publication', { status: 404 })
assert.deepEqual(await applicant.request(applicantApplication + '?revision=1'), archivedApplication)

const snapshotDatabase = new Pool({ connectionString: process.env.ADMIN_MIGRATION_DATABASE_URL })
try {
  const activeRevision = async () => (await snapshotDatabase.query(
    'SELECT max(revision) AS revision FROM business.context_batches WHERE agency_id=$1 AND connection_id=$2',
    [agencyId, connectionId]
  )).rows[0].revision
  const priorRevision = await activeRevision()
  const sourceRevision = priorRevision + 1
  const batchId = 'staged-' + fixture
  const pageCount = 2
  const stage = (request: Record<string, unknown>, status = 200) =>
    extension.request(integrationPath + '/context-snapshots', {
      method: 'POST', status, body: { batchId, sourceRevision, pageCount, ...request }
    })
  const pageOne = { kind: 'page', pageIndex: 0, contexts: Array.from({ length: 100 }, (_, index) => ({
    id: String(8000 + index), context: agreement
  })) }
  const pageTwo = { kind: 'page', pageIndex: 1, contexts: [{ id: contextId, context: agreement }] }
  await stage(pageOne)
  await stage(pageOne)
  await stage({ ...pageOne, contexts: pageOne.contexts.slice(1) }, 409)
  await stage({ kind: 'finalize' }, 409)
  assert.equal(await activeRevision(), priorRevision)
  await stage(pageTwo)
  assert.equal(await activeRevision(), priorRevision)
  assert.deepEqual(await stage({ kind: 'finalize' }), { batchId, sourceRevision })
  assert.equal(await activeRevision(), sourceRevision)
  assert.equal((await snapshotDatabase.query(
    'SELECT count(*)::integer AS count FROM business.contexts WHERE agency_id=$1 AND source_id=$2 AND revision=$3',
    [agencyId, 'gcs:' + connectionId, sourceRevision]
  )).rows[0].count, 101)
  await stage(pageOne)
  assert.deepEqual(await stage({ kind: 'finalize' }), { batchId, sourceRevision })
} finally {
  await snapshotDatabase.end()
}
await admin.request('/v1/access/keys/' + key.id, { method: 'DELETE' })
await extension.request(integrationPath + '/submissions', { status: 401 })
await extension.request(integrationPath + '/connection', { status: 401 })
process.stdout.write('Scoped publication, source refresh, recovery after failure, applicant submission, immutable history, exact Claim and quarterly amounts, balance re-review, return pickup, information replies, linked opportunity delivery and retirement, export, receipt replay and revocation passed.\n')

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

  const badgeChanges = (await auditPortal.query(
    `SELECT before_values, after_values FROM audit.change_event
     WHERE relation='business.submissions' AND operation='UPDATE'
       AND after_scope=$1 AND after_key->>'id'=$2 AND after_values ? 'integration_badge'
     ORDER BY occurred_at, id`,
    [organization.id, applicationReceipt.submissionId],
  )).rows
  assert.deepEqual(badgeChanges.map(row => row.after_values.integration_badge),
    [terminalBadge, null, terminalBadge, null])
  assert.deepEqual(badgeChanges.at(-1)?.before_values.integration_badge, terminalBadge)

  const adminPublication = (await auditAdmin.query(
    `SELECT actor_id, request_id, after_values
     FROM audit.change_event WHERE relation = 'business.publications' AND operation = 'INSERT'
       AND after_scope = $1 AND after_key->>'publication_id' = $2`,
    [agencyId, publicationId],
  )).rows[0]
  const portalPublication = (await auditPortal.query(
    `SELECT actor_id, request_id, database_actor, after_values
     FROM audit.change_event WHERE relation = 'business.publications' AND operation = 'INSERT'
       AND after_scope = $1 AND after_key->>'id' = $2`,
    [organization.id, publicationId],
  )).rows[0]
  assert.ok(adminPublication?.actor_id)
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
  const failedHistory = await admin.request('/v1/audit/access?source=admin&outcome=failed&requestId=' + failedPublicationRequestId)
  assert.ok(failedHistory.items.some((item: { target: string; operation: string; transaction_outcome: string }) =>
    item.target === 'portal' && item.operation === 'INSERT' && item.transaction_outcome === 'rolled_back'))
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
