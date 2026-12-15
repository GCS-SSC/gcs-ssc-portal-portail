import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { opportunityOptionKey } from '../../shared/opportunitySetup'
import type { ApplicationChecks } from '../../shared/applicationChecks'
import { displayRecordId } from 'portal-portail-record-ids'
import { addFormField, designerSurveySchema, newActivityRow, newBudgetRow } from '@gcs-ssc-portal-portail/forms'
import { nanoid } from 'nanoid'
import { Pool } from 'pg'
import { withRejectedPauseCommit } from './pause-commit'
import { withRejectedPublicationCommit } from './publication-commit'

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
    const result = await database.query<{ pid: number }>(
      'SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid)) AND wait_event = $2',
      [blocker, waitEvent],
    )
    if (result.rows[0]) return result.rows[0].pid
    await Bun.sleep(50)
  }
  assert.fail(message)
}

class RuntimeClient {
  requestId: string | null = null
  private cookies = new Map<string, string>()

  constructor(private origin: string, private token?: string) {}

  async request(path: string, { method = 'GET', body, status = 200, csv }: {
    method?: string, body?: unknown, status?: number | number[], csv?: 'answers' | 'checks'
  } = {}) {
    const headers = new Headers({ origin: this.origin, accept: csv ? 'text/csv' : 'application/json' })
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
    if (csv) {
      assert.equal(result.status, status, method + ' ' + path)
      assert.match(result.headers.get('content-type') ?? '', /^text\/csv\b/i)
      assert.equal(result.headers.get('content-disposition'), 'attachment; filename="applications-' + csv + '.csv"')
      return result.text()
    }
    assert.match(result.headers.get('content-type') ?? '', /^application\/json\b/i, method + ' ' + path)
    const response = await result.json()
    if (Array.isArray(status)) assert.ok(status.includes(result.status), method + ' ' + path + ' returned ' + result.status)
    else assert.equal(result.status, status, method + ' ' + path + (typeof response?.message === 'string' ? ': ' + response.message : ''))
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
const provisionedRoot = await admin.request('/v1/auth/get-session')
const provisionHistory = await admin.request('/v1/audit?source=admin&relation=public.admin_access_audit')
assert.deepEqual(provisionHistory.items[0].after_values, {
  action: 'root.provision', actor_id: provisionedRoot.user.id, target_id: provisionedRoot.user.id,
})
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
const agencyCorrection = { acronym: 'TSTA', name: agencyName, expected: agencyInput }
await staff.request(agencyAccessPath, { method: 'PUT', status: 403, body: agencyCorrection })
for (const body of [agencyInput, { ...agencyCorrection, acronym: '   ' }, { ...agencyCorrection, source: 'manual' }]) {
  await admin.request(agencyAccessPath, { method: 'PUT', status: 400, body })
}
const editedAgency = await admin.request(agencyAccessPath, { method: 'PUT', body: agencyCorrection })
await admin.request(agencyAccessPath, { method: 'PUT', status: 409, body: { ...agencyCorrection, acronym: 'OLD' } })
await admin.request('/v1/access/agencies/missing', { method: 'PUT', status: 404, body: agencyCorrection })
assert.equal(editedAgency.acronym, 'TSTA')
const connectionId = 'connection-' + fixture
const contextId = '301'
const formId = 'form-' + fixture
const publicationId = 'publication-' + fixture
const operations = ['connection:read']

const budget = {
  currency: 'CAD', agreementValue: '1000.00', alreadyClaimed: '0.00', asOf: '2026-01-01T00:00:00Z',
  periodStart: '2026-04', cadence: 'quarterly', balanceEnforcement: 'advisory',
  categories: [{ id: 'category-403', label: { en: 'Delivery', fr: 'Prestation' }, subsections: [{
    id: 'section-501', label: { en: 'Staff', fr: 'Personnel' }, allocatedAmount: '1000.00', alreadyClaimed: '0.00'
  }] }]
}
const budgetYear = { fiscalYearId: '401', balance: budget, lines: [{
  categoryId: 'category-403', subsectionId: 'section-501', budgetLineItemId: '501'
}] }

const integrationPath = '/v1/integration'
const agencyPath = '/v1/business/agencies/' + agencyId
const staffSession = await staff.request('/v1/auth/get-session')
const setStaffRole = (role: 'viewer' | 'editor' | null) => admin.request('/v1/access/grants', {
  method: 'PUT', body: { userId: staffSession.user.id, agencyId, role }
})
const otherAgency = { acronym: 'ATA', name: { en: 'Another Test Agency', fr: 'Autre agence de test' } }
const { id: otherAgencyId } = await admin.request('/v1/access/agencies', { method: 'POST', status: 201, body: {
  ...otherAgency, source: 'manual',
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
  streamId: '201', opensAt: '2026-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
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
const costCategory = { ...record('402', 'streamCategory', '201'), title: budget.categories[0]!.label }
const allocation = { ...record('403', 'category', budgetRecord.id), streamCategoryId: costCategory.id, title: costCategory.title }
const budgetLine = { ...record('501', 'lineItem', allocation.id), amountCents: 100000, title: budget.categories[0]!.subsections[0]!.label }
const records = [...sharedRecords, budgetRecord, costCategory, allocation, budgetLine]
const opportunityCollection = agencyPath + '/opportunities'
function listingOption(en: string, fr: string) {
  const title = { en, fr }
  return { title, id: createHash('sha256').update(opportunityOptionKey(title)).digest('hex').slice(0, 32) }
}
const information = {
  summary: { en: 'Community projects', fr: 'Projets communautaires' },
  funderId: agencyId,
  applicants: [listingOption('Associations', 'Associations')], regions: [listingOption('Ontario', 'Ontario')],
  totalCents: 500000, minimumCents: 10000, maximumCents: 100000,
  eligibility: { en: 'Based in Ontario', fr: 'Établi en Ontario' },
  description: { en: 'Local workshops', fr: 'Ateliers locaux' },
  relevantDates: { en: 'January', fr: 'Janvier' },
  objectives: [{ en: 'Train volunteers', fr: 'Former des bénévoles' }],
  instructions: { en: 'Apply online', fr: 'Postulez en ligne' }, supportSkipped: true,
}
const opportunityCommand = (expectedRevision: number, streamIds: string[]) => ({
  businessReference: 'TEST-OP', supportEmail: 'help@example.test', information,
  id: opportunityId, expectedRevision, streamIds, title: record(opportunityId, 'opportunity', null).title,
  window: { opensAt: agreement.opensAt, closesAt: agreement.closesAt },
})
const fiscalPath = agencyPath + '/fiscal-years'
const assignedYear = { year: 2026, label: '2026-27', periodStart: budget.periodStart }
await admin.request(fiscalPath, { method: 'POST', body: assignedYear })
const assignedYearRequest = admin.requestId
await admin.request('/v1/business/agencies/' + otherAgencyId + '/catalogue', { method: 'PUT', body: {
  expectedRevision: 0, records: [program, record('299', 'stream', program.id)],
} })
const initialCatalogue = { expectedRevision: 0, records: sharedRecords }
await staff.request(cataloguePath, { method: 'PUT', status: 403, body: initialCatalogue })
await admin.request(cataloguePath, { method: 'PUT', status: 400, body: { expectedRevision: 0, records, expectedFiscalYears: [assignedYear] } })
assert.deepEqual(await admin.request(cataloguePath), { revision: 0, records: [] })
assert.equal((await admin.request(cataloguePath, { method: 'PUT', body: initialCatalogue })).revision, 1)
await admin.request(cataloguePath, { method: 'PUT', status: 400, body: { expectedRevision: 1, records } })
const assignBudget = { expectedRevision: 1, records, expectedFiscalYears: [assignedYear] }
for (const stale of [{ ...assignedYear, label: 'Previous label' }, { ...assignedYear, periodStart: '2026-07' }]) {
  await admin.request(cataloguePath, { method: 'PUT', status: 409, body: { ...assignBudget, expectedFiscalYears: [stale] } })
}
assert.deepEqual(await admin.request(cataloguePath), { revision: 1, records: sharedRecords })
assert.equal((await admin.request(cataloguePath, { method: 'PUT', body: assignBudget })).revision, 2)
assert.equal((await admin.request(cataloguePath, { method: 'PUT', body: assignBudget })).revision, 2)
assert.deepEqual(await staff.request(cataloguePath), { revision: 2, records })

const fiscalHistory = '/v1/audit?source=admin&relation=business.agency_fiscal_years'
await staff.request(fiscalHistory, { status: 403 })
await admin.request(fiscalPath, { method: 'DELETE', body: assignedYear, status: 409 })
const unusedYear = { year: 2028, label: 'Private label', periodStart: '2028-04' }
await staff.request(fiscalPath, { method: 'POST', body: unusedYear, status: 403 })
await admin.request(fiscalPath, { method: 'POST', body: unusedYear })
const addedYearRequest = admin.requestId
await admin.request(fiscalPath, { method: 'POST', body: unusedYear })
await admin.request(fiscalPath, { method: 'POST', status: 409, body: {
  year: 2029, label: 'Overlap', periodStart: '2029-03',
} })
await staff.request(fiscalPath, { method: 'DELETE', body: unusedYear, status: 403 })
await admin.request(fiscalPath, { method: 'DELETE', body: { ...unusedYear, label: 'Stale' }, status: 409 })
assert.deepEqual(await admin.request(fiscalPath, { method: 'DELETE', body: unusedYear }), [assignedYear])
const removedYearRequest = admin.requestId
await admin.request(cataloguePath, { method: 'PUT', status: 409, body: {
  expectedRevision: 2, expectedFiscalYears: [unusedYear],
  records: [...records, { ...budgetRecord, id: '404', fiscalYear: unusedYear.year }],
} })
assert.deepEqual(await admin.request(cataloguePath), { revision: 2, records })
const rootSession = await admin.request('/v1/auth/get-session')
const yearChanges = await admin.request(fiscalHistory)
assert.equal(yearChanges.items.length, 3)
for (const [requestId, operation, year] of [
  [assignedYearRequest, 'INSERT', assignedYear.year],
  [addedYearRequest, 'INSERT', unusedYear.year],
  [removedYearRequest, 'DELETE', unusedYear.year],
] as const) {
  assert.ok(requestId)
  const change = yearChanges.items.find((item: { request_id: string }) => item.request_id === requestId)
  assert.ok(change, 'Missing fiscal year change for request ' + requestId)
  assert.equal(change.operation, operation)
  assert.equal(change.actor_id, rootSession.user.id)
  assert.equal(change.database_actor, 'admin_runtime')
  const key = { agency_id: agencyId, year: String(year) }
  assert.deepEqual(change.before_key, operation === 'DELETE' ? key : null)
  assert.deepEqual(change.after_key, operation === 'INSERT' ? key : null)
  assert.deepEqual(change.before_values, operation === 'DELETE' ? {} : null)
  assert.deepEqual(change.after_values, operation === 'INSERT' ? {} : null)
}

for (const selection of [[], ['301'], ['201', '299'], ['201', '201'], ['missing']]) {
  await admin.request(opportunityCollection, { method: 'PUT', status: 400, body: opportunityCommand(0, selection) })
}
const initialOpportunity = opportunityCommand(0, ['201', '203'])
initialOpportunity.window.opensAt = '2026-01-01T00:00:00.000Z'
await admin.request(opportunityCollection, { method: 'PUT', status: 404, body: {
  ...initialOpportunity, information: { ...information, funderId: 'missing' },
} })
await staff.request(opportunityCollection, { method: 'PUT', status: 403, body: initialOpportunity })
await staff.request('/v1/business/agencies/' + otherAgencyId + '/opportunities', { status: 403 })
for (const invalid of [
  { title: { en: '', fr: '' } }, { supportEmail: 'invalid' }, { businessReference: ' ' },
  { window: { opensAt: agreement.closesAt, closesAt: agreement.opensAt } },
  { information: { ...information, minimumCents: information.maximumCents + 1 } },
  { information: { summary: { en: 'English only' } } },
  { information: { funder: listingOption(agencyName.en, agencyName.fr) } },
]) {
  await admin.request(opportunityCollection, { method: 'PUT', status: 400, body: { ...initialOpportunity, ...invalid } })
}
async function verifyOpportunityList(client: RuntimeClient, saved: unknown) {
  const listed = await client.request(opportunityCollection)
  assert.equal(listed.length, 1)
  const { updatedAt, updatedBy, ...opportunity } = listed[0]
  assert.ok(updatedAt && updatedBy)
  assert.deepEqual(opportunity, saved)
}
const createdOpportunity = await admin.request(opportunityCollection, { method: 'PUT', body: initialOpportunity })
assert.deepEqual(createdOpportunity.context.information.funder, { id: agencyId, title: agencyName })
assert.equal(createdOpportunity.revision, 1)
assert.equal(createdOpportunity.id, opportunityId)
await verifyOpportunityList(staff, createdOpportunity)
assert.deepEqual(await admin.request(opportunityCollection, { method: 'PUT', body: initialOpportunity }), createdOpportunity)
const duplicateId = (await admin.request(agencyPath + '/record-ids', { method: 'POST', body: {} })).id
await admin.request(opportunityCollection, { method: 'PUT', status: 409, body: {
  ...initialOpportunity, id: duplicateId, businessReference: ' test-op ',
} })
assert.deepEqual(await admin.request('/v1/business/agencies/' + otherAgencyId + '/opportunities'), [])
const streamSearch = '?kind=opportunity&q=203'
const streamMatches = await admin.request(agencyPath + streamSearch)
assert.equal(streamMatches.contexts.length, 1)
assert.equal(streamMatches.contexts[0].contextId, opportunityId)
assert.deepEqual((await admin.request('/v1/business/agencies/' + otherAgencyId + streamSearch)).contexts, [])
await admin.request(opportunityCollection, { method: 'PUT', status: 409, body: opportunityCommand(0, ['202']) })
const contextPath = agencyPath + '/contexts/' + contextId
await staff.request(contextPath, { method: 'PUT', status: 403, body: { expectedRevision: 0, context: agreement } })
await staff.request('/v1/business/agencies/' + otherAgencyId + '/contexts/' + contextId, {
  method: 'PUT', status: 403, body: { expectedRevision: 0, context: agreement },
})
await admin.request(contextPath, { method: 'PUT', status: 409, body: {
  expectedRevision: 0, context: { ...agreement, financial: [{
    ...budgetYear, balance: { ...budgetYear.balance, currency: 'USD' },
  }] },
} })
for (const lines of [[], [{ ...budgetYear.lines[0], budgetLineItemId: '999' }]]) {
  await admin.request(contextPath, { method: 'PUT', status: 409, body: {
    expectedRevision: 0, context: { ...agreement, financial: [{ ...budgetYear, lines }] },
  } })
}
for (const item of otherAgreements) {
  await admin.request(agencyPath + '/contexts/' + item.id, { method: 'PUT', body: { expectedRevision: 0, context: item.context } })
}
const otherOpportunities = '/v1/business/agencies/' + otherAgencyId + '/opportunities'
const partialInformation = { summary: information.summary, regions: information.regions }
const partialOpportunity = await admin.request(otherOpportunities, { method: 'PUT', body: {
  ...opportunityCommand(0, ['299']), window: undefined, information: partialInformation,
} })
assert.equal(partialOpportunity.context.opensAt, undefined)
assert.deepEqual((await admin.request(otherOpportunities))[0].context.information, partialInformation)
const formTitle = { en: 'Reporting form', fr: 'Formulaire de rapport' }
const definition = {
  schemaVersion: 6,
  title: formTitle,
  attachments: { enabled: false },
  questions: [{ id: 'update', type: 'text', label: { en: 'Update', fr: 'Mise à jour' }, required: true, wordLimit: 300 }],
  pages: [{ id: 'report', title: formTitle, questionIds: ['update'], groups: [], branches: [] }]
}
await admin.request('/v1/business/agencies/' + otherAgencyId + '/forms/' + formId, { method: 'PUT', body: { expectedRevision: 0, definition } })
await admin.request(otherOpportunities + '/' + opportunityId + '/application', { method: 'PUT', status: 422, body: {
  action: 'publish', expectedRevision: 0, contextRevision: 1, forms: [{ formId, revision: 1 }], acknowledged: true,
} })
const invalidForm = await admin.request(agencyPath + '/forms/' + formId, {
  method: 'PUT', status: 400, body: { expectedRevision: -1, definition },
})
assert.equal(invalidForm.data.code, 'VALIDATION_FAILED')
assert.equal(invalidForm.data.details[0]?.path, 'expectedRevision')
const staffFormPath = agencyPath + '/forms/' + formId
await staff.request(staffFormPath, { method: 'PUT', body: { expectedRevision: 0, definition }, status: 403 })
await setStaffRole('editor')
await staff.request(opportunityCollection, { method: 'PUT', status: 403, body: {
  ...opportunityCommand(1, ['201']), information: { ...information, funderId: otherAgencyId },
} })
await verifyOpportunityList(staff, createdOpportunity)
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
  expectedHead: null,
  publicationId, organizationId: organization.id, contextId, contextRevision: 1,
  bundles: [{ subject: 'agreement', forms: [{ formId, revision: 1 }] }]
}
await admin.request(agencyPath + '/publications', { method: 'POST', status: 400, body: {
  ...publicationCommand, expectedHead: undefined,
} })
await admin.request(agencyPath + '/publications', { method: 'POST', status: 400, body: {
  ...publicationCommand, bundles: [],
} })
const directory = await admin.request(agencyPath + '?context=' + contextId)
assert.ok(directory.organizations.some((row: { id: string; name: string }) => row.id === organization.id && row.name === organization.name))
assert.equal(directory.links, undefined)
await admin.request(agencyPath + '/publications', { method: 'POST', status: 404, body: {
  ...publicationCommand, organizationId: 'missing-organization',
} })
await admin.request(agencyPath + '/publications', { method: 'POST', status: 400, body: {
  ...publicationCommand, linkId: 'removed', linkRevision: 1,
} })
await staff.request(agencyPath + '/publications', { method: 'POST', status: 403, body: publicationCommand })
const published = await admin.request(agencyPath + '/publications', { method: 'POST', body: publicationCommand })
const publicationRequestId = admin.requestId
assert.ok(publicationRequestId)
assert.equal(published.status, 'published')
const retry = await admin.request(agencyPath + '/publications', { method: 'POST', body: publicationCommand })
assert.equal(retry.sequence, published.sequence)
await admin.request(agencyPath + '/publications', { method: 'POST', status: 409, body: {
  ...publicationCommand, publicationId: publicationId + '-competing-first',
} })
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
  ...publicationCommand, publicationId: forecastPublicationId, expectedHead: publicationId,
  financialWorkflows: [forecastWorkflow]
}
await admin.request(agencyPath + '/publications', { method: 'POST', status: 422, body: {
  ...forecastPublication, publicationId: forecastPublicationId + '-invalid',
  financialWorkflows: [{ ...forecastWorkflow, fiscalYearId: '999' }]
} })
await admin.request(agencyPath + '/publications', { method: 'POST', status: 400, body: {
  ...forecastPublication, expectedHead: undefined, bundles: [],
} })
const forecastPublished = await verifyPublicationRecovery(forecastPublication)
assert.equal(forecastPublished.status, 'published')
await admin.request(agencyPath + '/publications', { method: 'POST', status: 409, body: {
  ...forecastPublication, publicationId: forecastPublicationId + '-stale',
} })
assert.deepEqual(await admin.request(agencyPath + '/publications', { method: 'POST', body: publicationCommand }), published)
await admin.request(agencyPath + '/publications', { method: 'POST', status: 409, body: {
  ...publicationCommand, expectedHead: forecastPublicationId,
} })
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
    version: 1, rows: [{ categoryId: 'category-403', subsectionId: 'section-501', amounts: ['12.34', '0.00', '1.25', '4.56'] }]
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
  ...forecastPublication, publicationId: refreshedId, expectedHead: forecastPublicationId, contextRevision: 2,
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
  revision: 1, sequence, publicationId: refreshedId, commandId: 'test-' + nanoid()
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
const submissionStatusPath = agencyPath + '/submissions/status'
const reviewPath = (submissionId: string, revision: number) => agencyPath + '/submissions/' + submissionId + '?revision=' + revision
const pendingReview = await admin.request(reviewPath(financialReceipt.submissionId, 1))
assert.equal(pendingReview.requestsPending, true)
assert.deepEqual(pendingThreads.map((row: { kind: string; status: string }) => [row.kind, row.status]), [['communications', 'pending']])
await owner.request(agreementFollowUpsPath, { status: 403 })
const reply = { ...fence(1), action: 'information-reply', requestId, message: 'The plan assumes a spring delivery.' }
await owner.request(applicantFollowUp, { method: 'POST', status: 403, body: reply })
const acceptedReply = await applicant.request(applicantFollowUp, { method: 'POST', body: reply })
await admin.request(submissionStatusPath, { method: 'POST', status: 409, body: {
  submissionId: pendingReview.id, revision: pendingReview.revision,
  expectedSequence: pendingReview.sequence, expectedStatus: pendingReview.status,
  status: { label: { en: 'Closed', fr: 'Fermé' }, colour: 'green', terminal: true },
} })
const afterReply = await admin.request(reviewPath(financialReceipt.submissionId, 1))
assert.equal(afterReply.sequence, acceptedReply.sequence)
assert.equal(afterReply.requestsPending, false)
assert.equal(afterReply.status, null)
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
    version: 1, rows: [{ categoryId: 'category-403', subsectionId: 'section-501', amounts: ['13.34', '0', '1.25', '4.56'] }]
  }) } }],
  correction: { submissionId: financialReceipt.submissionId, sequence: 6, publicationId: refreshedId, revision: 1 }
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

const queue = await admin.request(agencyPath + '/other-forms')
assert.equal(queue.submissions[0].answers, undefined, 'The receipt queue must not preload answers')
assert.equal(queue.submissions[0].definition, undefined)
assert.equal(queue.submissions[0].items, undefined)
assert.equal(queue.submissions[0].organizationName, organization.name)
assert.equal(queue.submissions[0].subject, 'forecast')
assert.equal(queue.submissions[0].revision, 2)
const forecastReview = reviewPath(corrected.submissionId, 2)
await admin.request(reviewPath(corrected.submissionId, 1), { status: 404 })
await admin.request(reviewPath(corrected.submissionId, 0), { status: 400 })
await admin.request(forecastReview + '&revision=2', { status: 400 })
await admin.request(forecastReview.replace('revision=2', 'revision=2.0'), { status: 400 })
await admin.request(forecastReview.split('?')[0], { status: 400 })
await admin.request(forecastReview.replace(agencyPath, '/v1/business/agencies/' + otherAgencyId), { status: 404 })
const reviewedForecast = await admin.request(forecastReview)
assert.deepEqual(reviewedForecast.items, corrected.items)
const reviewStatus = { label: { en: 'Under review', fr: 'En cours d’examen' }, colour: 'blue', terminal: false }
await admin.request(submissionStatusPath, { method: 'POST', body: {
  submissionId: financialReceipt.submissionId, revision: 2, expectedSequence: reviewedForecast.sequence,
  expectedStatus: null, status: reviewStatus,
} })
assert.deepEqual((await applicant.request(forecastSubmissionPath)).status, reviewStatus)
await owner.request(forecastSubmissionPath + '/withdraw', { method: 'POST', body: { expectedRevision: 2 }, status: 403 })
const withdrawnForecast = await applicant.request(forecastSubmissionPath + '/withdraw', { method: 'POST', body: { expectedRevision: 2 } })
assert.equal(withdrawnForecast.submissionState, 'withdrawn')
assert.deepEqual(withdrawnForecast.status, reviewStatus)

assert.equal((await admin.request(forecastReview)).submissionState, 'withdrawn')
await admin.request(submissionStatusPath, { method: 'POST', status: 409, body: {
  submissionId: corrected.submissionId, revision: 2, expectedSequence: reviewedForecast.sequence,
  expectedStatus: reviewStatus, status: { ...reviewStatus, terminal: true },
} })
assert.deepEqual((await applicant.request(forecastSubmissionPath + '?revision=1')).items, financialReceipt.items)

const claimForm = 'agreement-claim'
const claimPublicationId = publicationId + '-claim'
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  ...forecastPublication, publicationId: claimPublicationId, expectedHead: refreshedId, contextRevision: 2,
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
      { id: 'r_first', categoryId: 'category-403', subsectionId: 'section-501', description: 'First expense', claimDate: '2026-04-19', amount: '10.25' },
      { id: 'r_second', categoryId: 'category-403', subsectionId: 'section-501', description: 'Second expense', amount: '2.05' }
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
const claimReviewPath = reviewPath(claimReceipt.submissionId, 1)
const claimDetail = await admin.request(claimReviewPath)
assert.equal(claimDetail.subject, 'claim')
assert.equal(claimDetail.organizationId, organization.id)
assert.equal(claimDetail.submittedAt, claimReceipt.submittedAt)
assert.deepEqual(claimDetail.items, claimReceipt.items)
assert.deepEqual(JSON.parse(claimDetail.items[0].answers.expenses).rows.map((row: { claimDate?: string }) => row.claimDate),
  ['2026-04-19', undefined])
const reviewQueue = (await admin.request(agencyPath + '/other-forms')).submissions
assert.deepEqual(reviewQueue.map((entry: { id: string }) => entry.id),
  [claimReceipt.submissionId, corrected.submissionId, submitted.submissionId])
assert.equal(reviewQueue[0].itemCount, 2)
await setStaffRole('viewer')
await staff.request(claimReviewPath, { status: 403 })
await setStaffRole('editor')
async function verifyReviewRevocation() {
  const database = new Pool({ connectionString: adminFixtureDatabase })
  const blocker = await database.connect()
  try {
    await blocker.query('BEGIN')
    const { rows: [{ pid }] } = await blocker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [JSON.stringify(['agency', agencyId])])
    const reading = staff.request(claimReviewPath, { status: 403 }).then(() => null, (error: unknown) => error)
    await waitForBlockedQuery(database, pid, 'advisory', 'Receipt detail must reacquire the agency grant before reading evidence')
    await setStaffRole('viewer')
    await blocker.query('COMMIT')
    const error = await reading
    if (error) throw error
    await setStaffRole('editor')
  } finally {
    await blocker.query('ROLLBACK').finally(() => blocker.release())
    await database.end()
  }
}
await verifyReviewRevocation()
const prior = await staff.request(claimReviewPath)
const edit = {
  submissionId: prior.id, revision: prior.revision, expectedSequence: prior.sequence,
  expectedStatus: prior.status, status: reviewStatus,
}
assert.equal(prior.status, null)
await admin.request(submissionStatusPath, { method: 'POST', body: { ...edit, expectedStatus: undefined }, status: 400 })
await admin.request('/v1/business/agencies/' + otherAgencyId + '/submissions/status', { method: 'POST', body: edit, status: 409 })
const competing = { ...reviewStatus, colour: 'amber' }
const results = await Promise.all([admin, staff].map((writer, index) => writer.request(submissionStatusPath, {
  method: 'POST', body: { ...edit, status: index ? competing : reviewStatus }, status: [200, 409],
})))
assert.equal(results.filter(result => result.submissionId === prior.id).length, 1)
const winner = (await admin.request(claimReviewPath)).status
assert.deepEqual(winner, results.find(result => result.submissionId === prior.id).status)
await admin.request(submissionStatusPath, { method: 'POST', status: 409, body: {
  ...edit, expectedStatus: { ...winner, terminal: true },
} })
await setStaffRole(null)
await staff.request(submissionStatusPath, { method: 'POST', status: 403, body: { ...edit, expectedStatus: winner } })
await admin.request(submissionStatusPath, { method: 'POST', body: { ...edit, expectedStatus: winner } })
assert.deepEqual(await applicant.request(subjectPath.replace(/agreement$/, 'claim') + '/submissions/' + prior.id),
  { ...claimReceipt, status: reviewStatus })
const applicationPublicationId = publicationId + '-application'
const supplementalForm = formId + '-supplemental'
let supplementalDefinition = designerSurveySchema.parse(definition)
for (const type of ['email', 'number', 'table', 'activities', 'budget', 'computed', 'upload'] as const)
  supplementalDefinition = addFormField({ definition: supplementalDefinition, type, nextQuestionSequence: 1 }).definition
const uploadQuestion = supplementalDefinition.questions.find(question => question.type === 'upload')
assert.ok(uploadQuestion)
uploadQuestion.accept = ['.pdf']
const summaryQuestion = supplementalDefinition.questions.find(question => question.type === 'computed')
assert.ok(summaryQuestion)
assert.deepEqual(summaryQuestion.sourceIds, ['q_2'])
summaryQuestion.template = { en: 'Attendance: {{q_2}}', fr: 'Participation : {{q_2}}' }
const budgetQuestion = supplementalDefinition.questions.find(question => question.type === 'budget')
assert.ok(budgetQuestion)
const streamRecords = [
  ...records, record('601', 'streamCategory', '201'), record('602', 'streamLineItem', '601'),
  { ...record('603', 'streamCategory', '203'), title: { en: 'RECORD 601', fr: 'DOSSIER 601' } },
  record('604', 'streamLineItem', '603'),
]
const streamCatalogue = await admin.request(cataloguePath, { method: 'PUT', body: {
  expectedRevision: 2, records: streamRecords,
} })
const streamCategoryId = 'category_1x0wqstl3rnkl'
const streamCosts = {
  categories: [{ id: streamCategoryId, label: { en: 'Record 601', fr: 'Dossier 601' } }],
  costItems: ['item_2sq808dke95jd', 'item_2cz0mksoxh0n1'].map((id, index) => ({
    id, categoryId: streamCategoryId, label: index === 0
      ? { en: 'Record 602', fr: 'Dossier 602' } : { en: 'Record 604', fr: 'Dossier 604' },
    calculation: { mode: 'manual' as const, sourceCategoryId: null, percentage: null, allowOverride: false },
  })),
}
budgetQuestion.config = { ...budgetQuestion.config, ...streamCosts, sourceStreamIds: ['203', '201'] }
const applicationSetupPath = opportunityCollection + '/' + opportunityId + '/application'
const supplementalPath = agencyPath + '/forms/' + supplementalForm
const streamDraft = { action: 'save', expectedRevision: 0, contextRevision: 1, forms: [], acknowledged: false }
for (const changes of [
  { sourceStreamIds: ['201', '203', '299'] },
  { categories: streamCosts.categories.map(category => ({ ...category, label: agencyName })) },
  { costItems: streamCosts.costItems.slice(1) },
]) {
  const altered = structuredClone(supplementalDefinition)
  const question = altered.questions.find(item => item.type === 'budget')
  assert.ok(question)
  Object.assign(question.config, changes)
  const rejectedForm = await admin.request(supplementalPath, { method: 'PUT', status: 422, body: { expectedRevision: 0, definition: altered } })
  const rejectedSetup = await admin.request(applicationSetupPath, { method: 'PUT', status: 422, body: {
    ...streamDraft, workingDefinition: { formId: supplementalForm, definition: altered },
  } })
  for (const rejection of [rejectedForm, rejectedSetup]) {
    assert.equal(rejection.data.code, 'VALIDATION_FAILED')
    assert.equal(rejection.data.details?.[0]?.code, 'BUDGET_STREAMS_CHANGED')
    assert.equal(rejection.data.details[0].path, `questions.${altered.questions.indexOf(question)}.config.sourceStreamIds`)
  }
}
const incompleteGrant = { ...supplementalDefinition, questions: supplementalDefinition.questions.map(question =>
  question.type === 'budget' ? { ...question, config: { ...question.config, costItems: [] } } : question) }
await admin.request(agencyPath + '/forms/' + supplementalForm, { method: 'PUT', status: 422, body: {
  expectedRevision: 0, definition: incompleteGrant,
} })
await admin.request(agencyPath + '/forms/' + supplementalForm, { method: 'PUT', body: {
  expectedRevision: 0, definition: supplementalDefinition,
} })
const opportunityPath = '/v1/business/organizations/' + organization.id + '/opportunities/' + opportunityId
const applicationForms = [{ formId, revision: 1 }, { formId: supplementalForm, revision: 1 }]
const setupCommand = { action: 'publish', expectedRevision: 0, contextRevision: 1, forms: applicationForms, acknowledged: true }
await staff.request(applicationSetupPath, { method: 'PUT', status: 403, body: setupCommand })
await admin.request(applicationSetupPath, { method: 'PUT', status: 400, body: {
  ...setupCommand, action: 'save', workingDefinition: { formId: supplementalForm, definition: incompleteGrant },
} })
const missingBranch = {
  when: { match: 'all', conditions: [{ questionId: 'missing', operator: 'answered' }] },
  destination: { kind: 'end' },
}
for (const questionIds of [['update'], ['update', 'missing']]) {
  const malformed = { ...definition, pages: [{ ...definition.pages[0], questionIds, branches: [missingBranch] }] }
  await admin.request(applicationSetupPath, { method: 'PUT', status: 400, body: {
    ...setupCommand, action: 'save', workingDefinition: { formId, definition: malformed },
  } })
  await admin.request(agencyPath + '/forms/' + supplementalForm, { method: 'PUT', status: 400, body: {
    expectedRevision: 1, definition: malformed,
  } })
}
assert.equal((await admin.request(applicationSetupPath)).revision, 0)
const characterLimitedForm = formId + '-characters'
await admin.request(agencyPath + '/forms/' + characterLimitedForm, { method: 'PUT', body: {
  expectedRevision: 0, definition: {
    ...definition,
    questions: [{ id: 'update', type: 'text', label: { en: 'Update', fr: 'Mise à jour' }, required: true, maxLength: 180 }],
  },
} })
await admin.request(applicationSetupPath, { method: 'PUT', status: 422, body: {
  ...setupCommand, forms: [{ formId: characterLimitedForm, revision: 1 }],
} })
for (const changes of [{ acknowledged: false }, { forms: [] }]) {
  await admin.request(applicationSetupPath, { method: 'PUT', status: 422, body: { ...setupCommand, ...changes } })
}
await admin.request(applicationSetupPath, { method: 'PUT', status: 404, body: {
  ...setupCommand, forms: [{ formId, revision: 999 }],
} })
const streamWorking = { formId: supplementalForm, definition: supplementalDefinition }
const savedStreamSetup = await admin.request(applicationSetupPath, { method: 'PUT', body: {
  ...streamDraft, workingDefinition: streamWorking,
} })
assert.deepEqual(savedStreamSetup.workingDefinition, streamWorking)
const updatedRecords = streamRecords.filter(item => item.id !== '604')
await admin.request(cataloguePath, { method: 'PUT', body: {
  expectedRevision: streamCatalogue.revision, records: updatedRecords,
} })
await admin.request(supplementalPath, { method: 'PUT', status: 422, body: {
  expectedRevision: 1, definition: supplementalDefinition,
} })
await admin.request(applicationSetupPath, { method: 'PUT', status: 422, body: {
  ...streamDraft, expectedRevision: savedStreamSetup.revision, workingDefinition: streamWorking,
} })
const unfinished = { formId, definition: { ...definition, questions: [], pages: [{ ...definition.pages[0], questionIds: [] }] } }
const workingSetup = await admin.request(applicationSetupPath, { method: 'PUT', body: {
  workingDefinition: unfinished,
  ...setupCommand, expectedRevision: savedStreamSetup.revision, action: 'save', acknowledged: false,
} })
assert.deepEqual(workingSetup.workingDefinition, unfinished)
assert.deepEqual(await admin.request(applicationSetupPath), workingSetup)
await admin.request(applicationSetupPath, { method: 'PUT', status: 409, body: setupCommand })
const releaseCommand = { ...setupCommand, expectedRevision: workingSetup.revision }
const release = await admin.request(applicationSetupPath, { method: 'PUT', body: releaseCommand })
assert.deepEqual(await admin.request(applicationSetupPath, { method: 'PUT', body: releaseCommand }), release)
assert.deepEqual(release.eligibility, information.eligibility)
assert.equal(release.published, true)
const selectedAgency = await admin.request(agencyPath + '?context=' + opportunityId)
const matchesLibraryForm = (entry: { formId: string }) => entry.formId === formId
const libraryHead = selectedAgency.forms.find(matchesLibraryForm)
assert.equal(libraryHead.revision, 2)
assert.deepEqual(libraryHead.definition.title, { en: 'Changed', fr: 'Modifié' })
const pinnedForm = selectedAgency.pinnedForms.find(matchesLibraryForm)
assert.equal(pinnedForm.revision, 1)
assert.deepEqual(pinnedForm.definition, history.items[0].definition)
await applicant.request(opportunityPath + '/publication', { status: 404 })
const listingCommand = {
  publicationId: applicationPublicationId, organizationId: organization.id, contextId: opportunityId, contextRevision: 1,
  applicationRevision: release.revision, bundles: [{ subject: 'application', forms: applicationForms }],
}
const publicationsPath = agencyPath + '/publications'
for (const changes of [
  { applicationRevision: workingSetup.revision }, { applicationRevision: undefined }, { contextId: 'missing-opportunity' },
  { bundles: [{ subject: 'application', forms: [...applicationForms].reverse() }] },
]) {
  await admin.request(publicationsPath, { method: 'POST', status: 409, body: { ...listingCommand, ...changes } })
}
await admin.request(publicationsPath, { method: 'POST', status: 400, body: { ...listingCommand, expectedHead: null } })
const listing = await verifyPublicationRecovery(listingCommand)
assert.deepEqual(await admin.request(publicationsPath, { method: 'POST', body: listingCommand }), listing)
await applicant.request(opportunityPath + '/publication', { status: 403 })
const setApplicationRole = (role: 'viewer' | 'contributor' | 'manager') =>
  owner.request(organizationPath + '/grants', { method: 'PUT', body: {
    userId: applicantSession.user.id, agencyId, kind: 'opportunity', subject: 'application', role,
  } })
await setApplicationRole('viewer')
await owner.request(opportunityPath + '/publication', { status: 403 })
const opportunitySnapshot = await applicant.request(opportunityPath + '/publication')
assert.deepEqual(opportunitySnapshot.bundles[0].forms[1].definition, supplementalDefinition)
const selectedStreams = [streams[0]!, streams[2]!].map(({ id, title }) => ({ id, title }))
const adminOpportunities = await admin.request(agencyPath + '?kind=opportunity')
assert.equal(adminOpportunities.contexts.length, 1)
assert.equal(adminOpportunities.contexts[0].contextId, opportunityId)
assert.equal(adminOpportunities.contexts[0].revision, 1)
assert.deepEqual(adminOpportunities.contexts[0].context.streams, selectedStreams)
assert.deepEqual(opportunitySnapshot.context.streams, selectedStreams)
const opportunityCatalogue = await applicant.request('/v1/business/organizations/' + organization.id + '/opportunities')
assert.deepEqual(opportunityCatalogue.find((entry: { contextId: string }) => entry.contextId === opportunityId)?.context.streams,
  selectedStreams)
const outsideOrganization = await applicant.request('/v1/organizations', {
  method: 'POST', status: 201, body: { name: 'Other recipient organization ' + fixture },
})
await applicant.request('/v1/business/organizations/' + outsideOrganization.id + '/opportunities/' + opportunityId + '/publication', { status: 404 })
const reportsPath = opportunityCollection + '/' + opportunityId + '/reports'
const reportList = reportsPath + '/submissions'
const exportPath = reportsPath + '/export'
const emptyActivity = { activations: 0, starts: 0, inProgress: 0, submitted: 0, withdrawn: 0, cancelled: 0 }
const emptyPage = { entries: [], more: false }
function downloadReport(kind: 'answers' | 'checks'): Promise<string> {
  return admin.request(exportPath, { method: 'POST', body: { kind }, csv: kind })
}
assert.deepEqual(await admin.request(reportsPath), emptyActivity)
assert.deepEqual(await admin.request(reportList), emptyPage)
for (const page of ['0', '1.5', '1e1', '2&page=2', '10000001']) {
  await admin.request(reportList + '?page=' + page, { status: 400 })
}
await admin.request(exportPath, { method: 'POST', body: { kind: 'answers' }, status: 404 })
await admin.request(exportPath, { method: 'POST', body: { kind: 'unknown' }, status: 400 })
const applicationDrafts = opportunityPath + '/drafts'
await applicant.request(applicationDrafts, { method: 'POST', body: {}, status: 403 })
await setApplicationRole('contributor')
const applicationId = (await applicant.request(applicationDrafts, { method: 'POST', body: {} })).id
const applicationPath = applicationDrafts + '/' + applicationId
const applicationSubmit = submissionPath(applicationId, { subject: 'application', contextId: opportunityId })
const workshop = { en: 'Workshop', fr: 'Atelier' }
const workshopFile = { id: 'attachment-1', name: 'Workshop.pdf', size: 321, type: 'application/pdf' }
const supplementalAnswers = {
  [uploadQuestion.id]: JSON.stringify([workshopFile]),
  update: 'A fictional supplemental application form.',
  q_1: 'workshop@example.org', q_2: '12',
  q_3: JSON.stringify([{ id: 'r_1', cells: { column_1: 'Room A' } }]),
  q_4: JSON.stringify({ version: 1, rows: [{ ...newActivityRow('r_1'), name: workshop, description: workshop,
    expectedResults: workshop, startDate: '2027-01-01', endDate: '2027-01-02' }] }),
  q_5: JSON.stringify({ version: 1, rows: [{ ...newBudgetRow('r_1', budgetQuestion.config), costItemId: streamCosts.costItems[0]!.id,
    subsection: 'Venue', description: 'Room rental', totalCost: '20.00', programFunding: '15.00' }] }),
}
const applicationAnswers = [
  { formId, answers: { update: 'A fictional funding application.' } },
  { formId: supplementalForm, answers: supplementalAnswers },
]
const checks: ApplicationChecks = {
  eligible: true, legalName: 'Example, "Community" Association', organizationType: 'Association',
  registeredAddress: '123 Fictional Street', confirmed: true, amountCents: 25000, spendingLocation: 'Ontario',
}
function saveApplication(expectedRevision: number, applicationChecks?: ApplicationChecks, status = 200, forms = applicationAnswers) {
  return applicant.request(applicationPath, { method: 'PUT', status, body: {
    expectedRevision, publicationId: applicationPublicationId, applicationChecks, forms,
  } })
}
function reviewApplication(expectedRevision: number, status = 200) {
  return applicant.request(applicationPath + '/review', { method: 'POST', status, body: { expectedRevision } })
}
await saveApplication(0, undefined, 422)
assert.deepEqual(await admin.request(reportsPath), { ...emptyActivity, activations: 1 })
await saveApplication(0, { eligible: false }, 422)
await saveApplication(0, checks, 400, [...applicationAnswers].reverse())
assert.deepEqual(await applicant.request(applicationDrafts), [])
const incomplete = await saveApplication(0, { eligible: true })
assert.deepEqual((await applicant.request(applicationPath)).applicationChecks, { eligible: true })
assert.deepEqual(await admin.request(reportsPath), { ...emptyActivity, activations: 1, starts: 1, inProgress: 1 })
assert.deepEqual(await admin.request(reportList), emptyPage)
const invalidChecks = await reviewApplication(incomplete.revision, 422)
assert.deepEqual(invalidChecks.data.details.map((detail: { path: string }) => detail.path).sort(),
  ['amountCents', 'confirmed', 'legalName', 'organizationType', 'registeredAddress', 'spendingLocation']
    .map(field => 'applicationChecks.' + field))
const excessive = await saveApplication(incomplete.revision, { ...checks, amountCents: information.maximumCents + 1 })
assert.equal((await reviewApplication(excessive.revision, 422)).data.details[0].path, 'applicationChecks.amountCents')
const ineligible = await saveApplication(excessive.revision, { eligible: false }, 200, [...applicationAnswers].reverse())
assert.deepEqual((await applicant.request(applicationPath)).forms, applicationAnswers)
assert.equal((await reviewApplication(ineligible.revision, 422)).data.details[0].path, 'applicationChecks.eligible')
const firstAnswers = await saveApplication(ineligible.revision, checks, 200, [
  { formId, answers: { update: 'Before correction' } }, applicationAnswers[1]!,
])
const firstReview = await reviewApplication(firstAnswers.revision)
const savedApplication = await applicant.request(applicationPath)
await setApplicationRole('viewer')
assert.equal((await applicant.request(opportunityPath + '/publication')).subjectRole, 'viewer')
await applicant.request(applicationPath, { status: 403 })
await applicant.request(applicationDrafts, { status: 403 })
await setApplicationRole('contributor')
assert.equal((await applicant.request(opportunityPath + '/publication')).subjectRole, 'contributor')
assert.deepEqual(await applicant.request(applicationPath), savedApplication)
assert.deepEqual(await applicant.request(applicationDrafts), [{ id: applicationId, revision: firstAnswers.revision }])
const oldSubmit = { expectedRevision: firstAnswers.revision, reviewToken: firstReview.reviewToken }
await applicant.request(applicationSubmit, { method: 'POST', body: oldSubmit, status: 403 })
await setApplicationRole('manager')
const applicationDraft = await saveApplication(firstAnswers.revision, checks)
await applicant.request(applicationSubmit, { method: 'POST', body: oldSubmit, status: 409 })
const reviewed = await reviewApplication(applicationDraft.revision)
const pendingSubmit = { expectedRevision: applicationDraft.revision, reviewToken: reviewed.reviewToken }
await admin.request(publicationsPath, { method: 'POST', body: {
  ...listingCommand, organizationId: outsideOrganization.id, publicationId: applicationPublicationId + '-alternate',
} })
const pauseCommand = {
  ...setupCommand, action: 'unpublish', expectedRevision: release.revision, organizationId: organization.id, publicationId: applicationPublicationId,
}
await admin.request(applicationSetupPath, { method: 'PUT', status: 409, body: { ...pauseCommand, publicationId: 'wrong-publication' } })
assert.equal((await applicant.request(opportunityPath + '/publication')).intakePaused, false)
async function pauseDuringSubmission() {
  const database = new Pool({ connectionString: portalFixtureDatabase })
  const blocker = await database.connect()
  try {
    await blocker.query('BEGIN')
    const { rows: [{ pid }] } = await blocker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    await blocker.query('LOCK TABLE business.publications IN SHARE MODE')
    const pause = admin.request(applicationSetupPath, { method: 'PUT', body: pauseCommand })
    const pausePid = await waitForBlockedQuery(database, pid, 'relation', 'Pause must reach the publication insert')
    const submit = applicant.request(applicationSubmit, { method: 'POST', body: pendingSubmit, status: 409 })
    await waitForBlockedQuery(database, pausePid, 'advisory', 'Submission must wait for the pending pause')
    await blocker.query('COMMIT')
    const [result] = await Promise.all([pause, submit])
    return result
  } finally {
    await blocker.query('ROLLBACK').finally(() => blocker.release())
    await database.end()
  }
}
const paused = await pauseDuringSubmission()
assert.deepEqual(await admin.request(applicationSetupPath, { method: 'PUT', body: pauseCommand }), paused)
assert.equal((await applicant.request(opportunityPath + '/publication')).intakePaused, true)
await applicant.request(applicationSubmit, { method: 'POST', body: pendingSubmit, status: 409 })
await applicant.request(applicationDrafts, { method: 'POST', body: {}, status: 409 })
await saveApplication(applicationDraft.revision, checks, 409)
assert.deepEqual(await applicant.request(opportunityPath + '/submissions'), [])
const reopened = await admin.request(applicationSetupPath, { method: 'PUT', body: {
  ...setupCommand, expectedRevision: paused.revision,
} })
const reopenedListing = { ...listingCommand, publicationId: applicationPublicationId + '-resume', applicationRevision: reopened.revision }
await admin.request(publicationsPath, { method: 'POST', status: 409, body: {
  ...reopenedListing, applicationRevision: release.revision,
} })
const resumed = await admin.request(publicationsPath, { method: 'POST', body: reopenedListing })
await admin.request(applicationSetupPath, { method: 'PUT', status: 409, body: {
  ...pauseCommand, expectedRevision: reopened.revision, organizationId: outsideOrganization.id, publicationId: applicationPublicationId + '-alternate',
} })
assert.deepEqual(await admin.request(applicationSetupPath), reopened)
assert.equal((await applicant.request(opportunityPath + '/publication')).intakePaused, false)
assert.deepEqual((await applicant.request(applicationPath)).forms, applicationAnswers)
await applicant.request(applicationSubmit, { method: 'POST', body: pendingSubmit, status: 409 })
const applicationReview = await reviewApplication(applicationDraft.revision)
const submitApplication = { expectedRevision: applicationDraft.revision, reviewToken: applicationReview.reviewToken }
const applicationReceipt = await applicant.request(applicationSubmit, { method: 'POST', body: submitApplication })
assert.deepEqual(await applicant.request(applicationSubmit, { method: 'POST', body: submitApplication }), applicationReceipt)
assert.deepEqual(applicationReceipt.applicationChecks, checks)
assert.deepEqual(applicationReceipt.eligibility, information.eligibility)
assert.equal(applicationReceipt.applicationRevision, reopened.revision)
assert.equal(applicationReceipt.publicationId, reopenedListing.publicationId)
assert.equal(applicationReceipt.originatingPublicationId, applicationPublicationId)
const applicantApplication = opportunityPath + '/submissions/' + applicationReceipt.submissionId

await owner.request(applicantApplication, { status: 403 })
assert.deepEqual(await applicant.request(opportunityPath + '/submissions'), [applicationReceipt])
assert.deepEqual(applicationReceipt.items.map((item: { answers: { update: string } }) => item.answers.update),
  ['A fictional funding application.', 'A fictional supplemental application form.'])
assert.deepEqual(applicationReceipt.context.streams, selectedStreams)
assert.deepEqual(applicationReceipt.items[1].definition, supplementalDefinition)
assert.deepEqual(applicationReceipt.items[1].answers, supplementalAnswers)
const applicationDetail = await admin.request(reviewPath(applicationReceipt.submissionId, 1))
assert.deepEqual(applicationDetail.applicationChecks, checks)
assert.deepEqual(applicationDetail.eligibility, information.eligibility)
assert.deepEqual(applicationDetail.items, applicationReceipt.items)
const submittedActivity = { ...emptyActivity, activations: 1, starts: 1, submitted: 1 }
assert.deepEqual(await admin.request(reportsPath), submittedActivity)
const reportRecord = reportList + '/' + applicationReceipt.submissionId
const reportDetail = await admin.request(reportRecord)
assert.equal(reportDetail.applicationRevision, applicationReceipt.applicationRevision)
assert.deepEqual(reportDetail.applicationChecks, checks)
assert.deepEqual(reportDetail.items[1].attachments, [{ ...workshopFile, answerId: uploadQuestion.id }])
assert.deepEqual(reportDetail.items.map((item: { definition: unknown }) => item.definition),
  applicationReceipt.items.map((item: { definition: unknown }) => item.definition))
assert.deepEqual(reportDetail.items.map((item: { formRevision: number }) => item.formRevision), [1, 1])
assert.deepEqual(reportDetail.items.map(({ formId, answers }: typeof applicationAnswers[number]) => ({ formId, answers })), applicationAnswers)
await admin.request(otherOpportunities + '/' + opportunityId + '/reports/submissions/' + applicationReceipt.submissionId, { status: 404 })
const signedOut = new RuntimeClient(adminOrigin)
await signedOut.request(reportRecord, { status: 401 })
await admin.request(reportList + '/missing', { status: 404 })
await setStaffRole('editor')
assert.equal((await staff.request(reportList)).entries[0].id, applicationReceipt.submissionId)
assert.deepEqual(await staff.request(reportRecord), reportDetail)
await setStaffRole('viewer')
assert.deepEqual(await staff.request(reportsPath), submittedActivity)
await staff.request(reportList, { status: 403 })
await staff.request(reportRecord, { status: 403 })
for (const kind of ['answers', 'checks']) {
  await staff.request(exportPath, { method: 'POST', body: { kind }, status: 403 })
}
await setStaffRole(null)
await staff.request(reportsPath, { status: 403 })
const abandonedId = (await applicant.request(applicationDrafts, { method: 'POST', body: {} })).id
const abandonedPath = applicationDrafts + '/' + abandonedId
const abandoned = await applicant.request(abandonedPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: reopenedListing.publicationId,
  forms: applicationAnswers.map(item => ({ formId: item.formId, answers: { update: 'Unfinished' } })),
  applicationChecks: { eligible: true, legalName: 'Unfinished' },
} })
assert.deepEqual(await admin.request(reportsPath), { ...submittedActivity, activations: 2, starts: 2, inProgress: 1 })
const updatedOpportunity = await admin.request(opportunityCollection, { method: 'PUT', body: {
  ...opportunityCommand(1, ['202']), supportEmail: 'updated@example.test', information: { ...information, funderId: otherAgencyId },
} })
assert.equal(updatedOpportunity.revision, 2)
assert.deepEqual(updatedOpportunity.context.information.funder, {
  id: otherAgencyId, title: { en: 'Another Test Agency', fr: 'Autre agence de test' },
})
assert.deepEqual((await applicant.request(opportunityPath + '/publication')).context.information.funder, { id: agencyId, title: agencyName })
assert.equal(updatedOpportunity.context.supportEmail, 'updated@example.test')
assert.equal(updatedOpportunity.context.businessReference, initialOpportunity.businessReference)
await verifyOpportunityList(admin, updatedOpportunity)
assert.deepEqual((await admin.request(cataloguePath)).records, updatedRecords)
assert.deepEqual((await applicant.request(opportunityPath + '/publication')).context.streams, selectedStreams)
const editedOpportunity = (await admin.request(agencyPath + '?context=' + opportunityId)).selectedContext
assert.equal(editedOpportunity.revision, 2)
assert.deepEqual(editedOpportunity.context.streams, [{ id: '202', title: streams[1]!.title }])
let failedPublicationRequestId: string | null = null
const maintenance = new Pool({ connectionString: portalFixtureDatabase })
const adminStorage = new Pool({ connectionString: adminFixtureDatabase })
const secondPauseCommand = { ...pauseCommand, publicationId: reopenedListing.publicationId, expectedRevision: reopened.revision, contextRevision: 2 }
async function pausedPublications() {
  const result = await maintenance.query(
    `SELECT id FROM business.publications
     WHERE agency_id=$1 AND organization_id=$2 AND context_id=$4 AND payload->>'applicationRevision'=$3
       AND payload @> '{"intakePaused":true}'`,
    [agencyId, organization.id, String(reopened.revision), opportunityId],
  )
  return result.rows
}
try {
  const stored = await maintenance.query(
    'SELECT revision, context FROM business.resolved_opportunities WHERE agency_id=$1 AND id=$2 ORDER BY revision', [agencyId, opportunityId],
  )
  assert.deepEqual(stored.rows, [{ revision: 1, context: createdOpportunity.context }, { revision: 2, context: updatedOpportunity.context }])
  const funders = await maintenance.query(`
    SELECT o.funding_agency_id, a.name_en, a.name_fr, o.maximum_cents, o.summary_en
    FROM business.opportunities o JOIN business.funding_agency_revisions a
      ON (a.agency_id, a.revision) = (o.funding_agency_id, o.funding_agency_revision)
    WHERE o.agency_id=$1 AND o.id=$2 ORDER BY o.revision`, [agencyId, opportunityId])
  assert.deepEqual(funders.rows, [
    { funding_agency_id: agencyId, name_en: agencyName.en, name_fr: agencyName.fr, maximum_cents: information.maximumCents, summary_en: information.summary.en },
    { funding_agency_id: otherAgencyId, name_en: 'Another Test Agency', name_fr: 'Autre agence de test', maximum_cents: information.maximumCents, summary_en: information.summary.en },
  ])
  const streamPins = await maintenance.query(
    `SELECT revision, stream_id, stream_revision FROM business.opportunity_streams
     WHERE agency_id=$1 AND opportunity_id=$2 ORDER BY revision, position`,
    [agencyId, opportunityId],
  )
  assert.deepEqual(streamPins.rows, [
    { revision: 1, stream_id: '201', stream_revision: 1 },
    { revision: 1, stream_id: '203', stream_revision: 1 },
    { revision: 2, stream_id: '202', stream_revision: 1 },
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
  assert.deepEqual(setup.rows, [{ records: updatedRecords.slice(sharedRecords.length) }])
  const shared = await maintenance.query(
    'SELECT record FROM business.funding_records WHERE agency_id=$1 ORDER BY id', [agencyId],
  )
  assert.deepEqual(shared.rows.map(row => row.record), sharedRecords)
  for (const [id, kind, reference] of [
    [publicationId, 'agreement', contextId],
    [applicationPublicationId, 'opportunity', opportunityId],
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
    assert.equal(payload.link, undefined)
    assert.equal(resolved.organizationId, organization.id)
    assert.deepEqual(payload.bundles[0].forms[0], { formId, revision: 1 })
    assert.equal(resolved.contextId, reference)
    assert.equal(resolved.context.kind, kind)
    if (kind === 'agreement') {
      assert.deepEqual(resolved.context.title, record(reference, 'agreement', agreement.streamId).title)
      assert.deepEqual(resolved.context.streamTitle, streams[0]!.title)
      assert.deepEqual(resolved.context.program, { id: program.id, title: program.title })
    }
    assert.deepEqual(resolved.bundles[0].forms[0].definition.title, formTitle)
  }
  assert.deepEqual(await pausedPublications(), [])
  await withRejectedPauseCommit(adminStorage, async () => {
    await admin.request(applicationSetupPath, { method: 'PUT', body: secondPauseCommand, status: 500 })
  })
} finally {
  await adminStorage.end()
}
const recoveryPublicationId = applicationPublicationId + '-recover'
assert.deepEqual(await admin.request(applicationSetupPath), reopened)
const pausedListing = await applicant.request(opportunityPath + '/publication')
assert.equal(pausedListing.intakePaused, true)
const pauseHistory = [{ id: pausedListing.publicationId }]
assert.deepEqual(await pausedPublications(), pauseHistory)
await applicant.request(applicationDrafts, { method: 'POST', body: {}, status: 409 })
assert.deepEqual(await applicant.request(applicationSubmit, { method: 'POST', body: submitApplication }), applicationReceipt)
assert.deepEqual(await admin.request(publicationsPath, { method: 'POST', body: reopenedListing }), resumed)
const blocked = { ...reopenedListing, contextRevision: 2, publicationId: applicationPublicationId + '-blocked' }
await admin.request(publicationsPath, { method: 'POST', body: blocked, status: 409 })
await admin.request(publicationsPath + '/' + blocked.publicationId, { status: 404 })
await admin.request(applicationSetupPath, { method: 'PUT', status: 409, body: {
  ...secondPauseCommand, organizationId: undefined, publicationId: undefined,
} })
const otherListing = { ...reopenedListing, organizationId: outsideOrganization.id,
  publicationId: applicationPublicationId + '-other-resume', contextRevision: 2 }
await admin.request(publicationsPath, { method: 'POST', body: otherListing })
await applicant.request('/v1/organizations/' + outsideOrganization.id + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'opportunity', subject: 'application', role: 'manager',
} })
const otherListingPath = '/v1/business/organizations/' + outsideOrganization.id + '/opportunities/' + opportunityId + '/publication'
const otherSnapshot = await applicant.request(otherListingPath)
assert.equal(otherSnapshot.intakePaused, false)
assert.equal(otherSnapshot.applicationRevision, reopened.revision)
const afterFailure = await admin.request(agencyPath + '?context=' + opportunityId)
const interrupted = afterFailure.publications.find((entry: { publicationId: string }) => entry.publicationId === pausedListing.publicationId)
assert.equal(interrupted.pausedPublicationId, reopenedListing.publicationId)
const retryPause = { ...secondPauseCommand, publicationId: interrupted.pausedPublicationId }
await setStaffRole('viewer')
await staff.request(applicationSetupPath, { method: 'PUT', body: retryPause, status: 403 })
await setStaffRole(null)
for (const changes of [
  { expectedRevision: release.revision }, { contextRevision: 1 }, { publicationId: pausedListing.publicationId },
  { organizationId: outsideOrganization.id }, { publicationId: otherListing.publicationId },
]) {
  await admin.request(applicationSetupPath, { method: 'PUT', body: { ...retryPause, ...changes }, status: 409 })
}
assert.deepEqual(await admin.request(applicationSetupPath), reopened)
assert.deepEqual(await applicant.request(opportunityPath + '/publication'), pausedListing)
const secondPause = await admin.request(applicationSetupPath, { method: 'PUT', body: retryPause })
assert.deepEqual(await admin.request(applicationSetupPath, { method: 'PUT', body: retryPause }), secondPause)
assert.equal(secondPause.revision, reopened.revision + 1)
assert.equal(secondPause.published, false)
assert.deepEqual(await admin.request(applicationSetupPath), secondPause)
assert.deepEqual(await pausedPublications(), pauseHistory)
assert.deepEqual(await applicant.request(opportunityPath + '/publication'), pausedListing)
assert.deepEqual(await applicant.request(applicationSubmit, { method: 'POST', body: submitApplication }), applicationReceipt)
assert.deepEqual(await applicant.request(otherListingPath), otherSnapshot)
await admin.request(publicationsPath, { method: 'POST', body: blocked, status: 409 })
const revisedRelease = await admin.request(applicationSetupPath, { method: 'PUT', body: {
  ...setupCommand, expectedRevision: secondPause.revision, contextRevision: 2, forms: [{ formId, revision: 2 }],
} })
assert.deepEqual(await applicant.request(opportunityPath + '/publication'), pausedListing)
await applicant.request(applicationDrafts, { method: 'POST', body: {}, status: 409 })
await admin.request(applicationSetupPath, { method: 'PUT', body: retryPause, status: 409 })
const recoveryPublication = {
  applicationRevision: revisedRelease.revision,
  publicationId: recoveryPublicationId, organizationId: organization.id, contextId: opportunityId, contextRevision: 2,
  bundles: [{ subject: 'application', forms: [{ formId, revision: 2 }] }]
}
await admin.request(agencyPath + '/publications', { method: 'POST', status: 409, body: {
  ...recoveryPublication, contextRevision: 1,
} })
try {
  await maintenance.query('REVOKE INSERT ON business.publications FROM portal_publisher')
  await admin.request(agencyPath + '/publications', { method: 'POST', status: 503, body: recoveryPublication })
  failedPublicationRequestId = admin.requestId
  assert.equal((await maintenance.query(
    'SELECT id FROM business.publications WHERE agency_id=$1 AND id=$2', [agencyId, recoveryPublicationId],
  )).rowCount, 0)
  await admin.request(agencyPath + '/publications/' + recoveryPublicationId, { status: 404 })
  const lastGood = await applicant.request(opportunityPath + '/publication')
  assert.deepEqual(lastGood, pausedListing)
} finally {
  await maintenance.query('GRANT INSERT ON business.publications TO portal_publisher')
  await maintenance.end()
}
const recovered = await admin.request(agencyPath + '/publications', { method: 'POST', body: recoveryPublication })
assert.equal(recovered.status, 'published')
assert.deepEqual(await admin.request(agencyPath + '/publications/' + recoveryPublicationId), recovered)
const revisedOpportunity = await applicant.request(opportunityPath + '/publication')
assert.equal(revisedOpportunity.intakePaused, false)
assert.deepEqual(await applicant.request(otherListingPath), otherSnapshot)
assert.equal(revisedOpportunity.publicationId, recoveryPublicationId)
assert.equal(revisedOpportunity.bundles[0].forms[0].revision, 2)
assert.deepEqual(revisedOpportunity.bundles[0].forms[0].definition.title, { en: 'Changed', fr: 'Modifié' })
assert.equal(revisedOpportunity.contextRevision, 2)
await applicant.request(abandonedPath, { status: 409 })
const cancelApplication = { expectedRevision: abandoned.revision }
const discarded = await applicant.request(abandonedPath + '/cancel', { method: 'POST', body: cancelApplication })
assert.deepEqual(await applicant.request(abandonedPath + '/cancel', { method: 'POST', body: cancelApplication }), discarded)
assert.deepEqual(await admin.request(reportsPath), { ...submittedActivity, activations: 2, starts: 2, cancelled: 1 })
const laterIds: string[] = []
for (let index = 1; index <= 20; index++) {
  const { id } = await applicant.request(applicationDrafts, { method: 'POST', body: {} })
  const path = applicationDrafts + '/' + id
  const saved = await applicant.request(path, { method: 'PUT', body: {
    expectedRevision: 0, publicationId: recoveryPublicationId, applicationChecks: { ...checks, legalName: 'Association ' + index },
    forms: [{ formId, answers: { update: 'Later response ' + index } }],
  } })
  const body = { expectedRevision: saved.revision }
  const { reviewToken } = await applicant.request(path + '/review', { method: 'POST', body })
  const receipt = await applicant.request(submissionPath(id, { subject: 'application', contextId: opportunityId }), {
    method: 'POST', body: { ...body, reviewToken },
  })
  laterIds.unshift(receipt.submissionId)
}
const latestPath = opportunityPath + '/submissions/' + laterIds[0] + '/withdraw'
const withdrawLatest = { expectedRevision: 1 }
const withdrawnLatest = await applicant.request(latestPath, { method: 'POST', body: withdrawLatest })
assert.deepEqual(await applicant.request(latestPath, { method: 'POST', body: withdrawLatest }), withdrawnLatest)
assert.deepEqual(await admin.request(reportsPath), { activations: 22, starts: 22, cancelled: 1, inProgress: 0, submitted: 21, withdrawn: 1 })
const firstPage = await admin.request(reportList)
assert.equal(firstPage.more, true)
assert.deepEqual(firstPage.entries.map((entry: { id: string }) => entry.id), laterIds)
assert.equal(firstPage.entries[0].state, 'withdrawn')
assert.equal(firstPage.entries[0].applicationRevision, revisedRelease.revision)
const secondPage = await admin.request(reportList + '?page=2')
assert.ok(!('items' in secondPage.entries[0]) && !('applicationChecks' in secondPage.entries[0]))
assert.equal(secondPage.entries[0].applicationRevision, applicationReceipt.applicationRevision)
assert.equal(secondPage.more, false)
assert.deepEqual(await admin.request(reportList + '?page=3'), emptyPage)
assert.deepEqual(secondPage.entries.map((entry: { id: string }) => entry.id), [applicationReceipt.submissionId])
assert.deepEqual(await admin.request(reportRecord), reportDetail)
const answersCsv = await downloadReport('answers')
const checksCsv = await downloadReport('checks')
assert.ok(answersCsv.includes('"contextRevision","applicationRevision","submittedAt"'))
assert.ok(answersCsv.includes('"' + applicationReceipt.contextRevision + '","' + applicationReceipt.applicationRevision + '","' + applicationReceipt.submittedAt + '"'))
assert.ok(checksCsv.includes('"revision","applicationRevision","eligible"'))
assert.ok(checksCsv.includes('"' + displayRecordId('submission', applicationReceipt.submissionId) + '","1","' + applicationReceipt.applicationRevision + '"'))
assert.equal(answersCsv.trimEnd().split('\r\n').length, 22 + Object.keys(supplementalAnswers).length)
assert.equal(checksCsv.trimEnd().split('\r\n').length, 22)
for (const id of [...laterIds, applicationReceipt.submissionId]) {
  const key = '"' + displayRecordId('submission', id) + '","1",'
  assert.ok(answersCsv.includes(key) && checksCsv.includes(key))
}
for (const [pin, contextVersion, applicationVersion] of [
  [reopenedListing.publicationId, 1, reopened.revision], [recoveryPublicationId, 2, revisedRelease.revision],
] as const) {
  assert.ok(answersCsv.includes(`"${displayRecordId('publication', pin)}","${contextVersion}","${applicationVersion}"`))
}
for (const item of applicationAnswers) assert.ok(answersCsv.includes(item.answers.update))
assert.ok(answersCsv.includes('Later response 20') && answersCsv.includes('"withdrawn"'))
assert.ok(checksCsv.includes('"Example, ""Community"" Association","Association","123 Fictional Street","true","25000","Ontario"'))
assert.doesNotMatch(answersCsv, /Unfinished|Before correction|123 Fictional Street/)
assert.ok(answersCsv.includes('Workshop.pdf'))
assert.doesNotMatch(checksCsv, /Unfinished|Later response|fictional funding application|Workshop.pdf/)

assert.deepEqual(revisedOpportunity.context.streams, editedOpportunity.context.streams)
assert.deepEqual(await applicant.request(applicantApplication), applicationReceipt)
const archivedApplication = await applicant.request(applicantApplication + '?revision=1')
assert.deepEqual(archivedApplication, applicationReceipt)
assert.equal(archivedApplication.items[0].formRevision, 1)

const newName = { en: 'Renewed agency', fr: 'Agence renouvelée' }
await admin.request('/v1/access/agencies/' + otherAgencyId, { method: 'PUT', body: { acronym: 'ATA', name: newName, expected: otherAgency } })
await setStaffRole('editor')
const retainFunder = { ...opportunityCommand(2, ['202']), information: { ...information, funderId: otherAgencyId } }
const retained = await staff.request(opportunityCollection, { method: 'PUT', body: retainFunder })
assert.deepEqual(retained.context.information.funder, updatedOpportunity.context.information.funder)
await setStaffRole(null)
const refreshFunder = { ...retainFunder, expectedRevision: 3 }
const refreshed = await admin.request(opportunityCollection, { method: 'PUT', body: refreshFunder })
assert.deepEqual(refreshed.context.information.funder, { id: otherAgencyId, title: newName })
assert.deepEqual(await admin.request(opportunityCollection, { method: 'PUT', body: refreshFunder }), refreshed)
assert.deepEqual(await applicant.request(applicantApplication + '?revision=1'), applicationReceipt)

const otherFormsPath = agencyPath + '/other-forms'
const category = { id: 'quarterly', title: { en: 'Quarterly Submissions', fr: 'Soumissions trimestrielles' } }
await staff.request(otherFormsPath, { status: 403 })
await staff.request(otherFormsPath + '/categories', { method: 'POST', body: category, status: 403 })
assert.deepEqual(await admin.request(otherFormsPath + '/categories', { method: 'POST', body: category }), category)
assert.deepEqual(await admin.request(otherFormsPath + '/categories', { method: 'POST', body: category }), category)

for (const entry of otherAgreements.slice(1)) {
  await admin.request(agencyPath + '/publications', { method: 'POST', body: {
    ...publicationCommand, contextId: entry.id, publicationId: publicationId + '-' + entry.id,
  } })
  await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
    userId: applicantSession.user.id, agencyId, kind: 'agreement', recordId: entry.id, subject: 'agreement', role: 'manager',
  } })
}

const programForm = '7301'
const limitedForm = '7302'
const unlimitedForm = '7303'
const streamForm = '7304'
for (const otherId of [limitedForm, unlimitedForm, programForm, streamForm]) {
  await admin.request(agencyPath + '/forms/' + otherId, { method: 'PUT', body: { expectedRevision: 0, definition } })
}
const otherSelection = {
  form: { formId: limitedForm, revision: 1 }, maxRuns: 2,
  categoryId: category.id, audience: { kind: 'all' },
}
const reviewOther = (selection: unknown) => admin.request(otherFormsPath + '/review', { method: 'POST', body: selection })
await staff.request(otherFormsPath + '/review', { method: 'POST', body: otherSelection, status: 403 })
await admin.request(otherFormsPath + '/review', { method: 'POST', status: 422, body: {
  ...otherSelection, audience: { kind: 'agreements', numbers: ['CA-001', 'unknown'] },
} })
await admin.request(otherFormsPath + '/review', { method: 'POST', status: 422, body: {
  ...otherSelection, audience: { kind: 'records', contextIds: ['301'] },
} })
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 400, body: { ...otherSelection, commandId: 'missing-review' } })
const reviewedAudience = await reviewOther(otherSelection)
assert.deepEqual(reviewedAudience.recipients.map((item: { number: string }) => item.number), ['CA-001', 'CA-002', 'CA-003'])
assert.deepEqual(await reviewOther(otherSelection), reviewedAudience)
const publishOtherForm = { ...otherSelection, commandId: 'publish-q1', reviewToken: reviewedAudience.reviewToken }
for (const invalid of [0, -1, 1.5, 2147483648, '2']) {
  await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 400, body: { ...publishOtherForm, maxRuns: invalid } })
}
await staff.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm, status: 403 })
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 409, body: { ...publishOtherForm, maxRuns: null } })
assert.deepEqual(await verifyPublicationRecovery(publishOtherForm), { published: 3 })
assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: publishOtherForm }), { published: 3 })
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 409, body: { ...publishOtherForm, maxRuns: null } })
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 409, body: { ...publishOtherForm, commandId: 'stale-heads' } })
for (const [target, targetForm, publishedCount] of [
  [{ kind: 'program', id: program.id }, programForm, 2],
  [{ kind: 'stream', id: '201' }, streamForm, 1],
  [{ kind: 'agreements', numbers: ['CA-001', 'CA-002'] }, unlimitedForm, 2],
] as const) {
  const selection = { form: { formId: targetForm, revision: 1 }, maxRuns: null, audience: target }
  const { reviewToken } = await reviewOther(selection)
  assert.deepEqual(await admin.request(otherFormsPath + '/publish', { method: 'POST', body: {
    ...selection, commandId: 'publish-' + targetForm, reviewToken,
  } }), { published: publishedCount })
}

const reviewedRecord = await admin.request(agencyPath + '?context=' + contextId)
const distributedHead = reviewedRecord.publications[0]
const reviewedAgreement = {
  ...forecastPublication, publicationId: publicationId + '-retained', expectedHead: distributedHead.publicationId,
  contextRevision: reviewedRecord.selectedContext.revision,
}
await admin.request(publicationsPath, { method: 'POST', status: 422, body: {
  ...reviewedAgreement, bundles: [{ subject: 'agreement', forms: [publishOtherForm.form] }],
} })
assert.equal((await admin.request(agencyPath + '?context=' + contextId)).publications[0].publicationId, distributedHead.publicationId)
await admin.request(publicationsPath, { method: 'POST', body: reviewedAgreement })
const retainedHead = (await admin.request(agencyPath + '?context=' + contextId)).publications[0]
assert.equal(retainedHead.publicationId, reviewedAgreement.publicationId)
const agreementPins = (entry: { payload: { bundles: { subject: string; forms: unknown[] }[] } }) =>
  entry.payload.bundles.find(bundle => bundle.subject === 'agreement')?.forms
assert.deepEqual(agreementPins(retainedHead), agreementPins(distributedHead))

const agreementCatalogue = '/v1/business/organizations/' + organization.id + '/agreements'
const listOtherFormIds = async () => {
  const rows: { contextId: string; bundles: { subject: string; forms: { formId: string; otherForm?: unknown }[] }[] }[]
    = await applicant.request(agreementCatalogue)
  return Object.fromEntries(rows.map(row => [row.contextId,
    row.bundles.find(bundle => bundle.subject === 'agreement')?.forms.filter(form => form.otherForm).map(form => form.formId).sort()]))
}
const expectedAudience = {
  '301': [programForm, limitedForm, unlimitedForm, streamForm],
  '302': [programForm, limitedForm, unlimitedForm],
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

const businessStatus = { label: { en: 'Reviewed', fr: 'Examiné' }, colour: 'green', terminal: true }
const statusBody = { submissionId: limited.receipt.submissionId, revision: limited.receipt.revision, expectedSequence: 0, expectedStatus: null, status: businessStatus }
await staff.request(submissionStatusPath, { method: 'POST', body: statusBody, status: 403 })
await admin.request(submissionStatusPath, { method: 'POST', body: { ...statusBody, revision: 999 }, status: 409 })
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
const recipientAgreement = subjectPath.replace('/' + organization.id + '/', '/' + otherOrganization.id + '/')
await admin.request(contextPath, { method: 'PUT', status: 409, body: {
  expectedRevision: 2, context: { ...otherAgreements[0]!.context, financial: [{
    ...budgetYear, balance: { ...budgetYear.balance, currency: 'EUR' },
  }] },
} })
const equivalentBudget = structuredClone(budgetYear)
equivalentBudget.balance.agreementValue = '1000'
equivalentBudget.balance.alreadyClaimed = '15.00'
equivalentBudget.balance.categories[0]!.subsections[0]!.allocatedAmount = '1000.0'
const termsForSecondRecipient = {
  ...otherAgreements[0]!.context, closesAt: '2098-01-01T00:00:00Z', financial: [equivalentBudget],
}
await admin.request(contextPath, { method: 'PUT', status: 409, body: {
  expectedRevision: 2, context: { ...termsForSecondRecipient, financial: [{
    ...equivalentBudget, balance: { ...equivalentBudget.balance, agreementValue: '1000.01' },
  }] },
} })
await admin.request(agencyPath + '/contexts/' + contextId, { method: 'PUT', body: {
  expectedRevision: 2, context: termsForSecondRecipient,
} })
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  ...publicationCommand, organizationId: otherOrganization.id, publicationId: '7305', contextRevision: 3,
  bundles: [{ subject: 'agreement', forms: [{ formId: programForm, revision: 1 }] }],
} })
await admin.request(agencyPath + '/contexts/' + contextId, { method: 'PUT', body: {
  expectedRevision: 3, context: { ...termsForSecondRecipient, closesAt: '2097-01-01T00:00:00Z' },
} })
const audienceBefore = await Promise.all([subjectPath, recipientAgreement].map(path => applicant.request(path + '/publication')))
const oneSelection = { ...otherSelection, audience: { kind: 'agreements', numbers: ['CA-001'] } }
const oneAgreement = { ...oneSelection, commandId: 'keep-terms', reviewToken: (await reviewOther(oneSelection)).reviewToken }
const distributeOnce = () => admin.request(otherFormsPath + '/publish', { method: 'POST', body: oneAgreement })
assert.deepEqual(await distributeOnce(), { published: 2 })
assert.deepEqual(await distributeOnce(), { published: 2 })
const afterDistribution = await Promise.all([subjectPath, recipientAgreement].map(path => applicant.request(path + '/publication')))
assert.deepEqual(afterDistribution.map(item => item.contextRevision), [2, 3])
for (const [index, path] of [subjectPath, recipientAgreement].entries()) {
  const distributed = await applicant.request(path + '/publication?formId=' + limitedForm)
  assert.notEqual(distributed.publicationId, audienceBefore[index].publicationId)
  assert.deepEqual(distributed.context, audienceBefore[index].context)
  assert.deepEqual(afterDistribution[index].bundles, audienceBefore[index].bundles)
}
assert.equal((await applicant.request(forecastPath + '/publication')).contextRevision, 2)
assert.deepEqual((await applicant.request(limitedReceiptPath + limited.query)).items, limited.receipt.items)
await admin.request(otherFormsPath + '/review', { method: 'POST', status: 422, body: {
  ...oneSelection, form: { formId: programForm, revision: 1 },
} })
assert.deepEqual(await Promise.all([subjectPath, recipientAgreement].map(path => applicant.request(path + '/publication'))), afterDistribution)
const updateNumber = (index: number, agreementNumber: string, expectedRevision: number, status = 200) => {
  const item = otherAgreements[index]!
  return admin.request(agencyPath + '/contexts/' + item.id, { method: 'PUT', status, body: {
    expectedRevision, context: { ...item.context, agreementNumber },
  } })
}
await updateNumber(1, 'North\nWest', 1, 400)
await updateNumber(1, 'North, West', 1)
const namedSelection = { ...otherSelection, audience: { kind: 'agreements', numbers: ['North, West'] } }
const firstTarget = await reviewOther(namedSelection)
assert.deepEqual(firstTarget.recipients.map((item: { recordId: string }) => item.recordId), ['302'])
await updateNumber(2, 'North, West', 1)
await admin.request(otherFormsPath + '/review', { method: 'POST', status: 422, body: namedSelection })
await updateNumber(1, 'Northern', 2)
const changedTarget = await reviewOther(namedSelection)
assert.deepEqual(changedTarget.recipients.map((item: { recordId: string }) => item.recordId), ['303'])
assert.notEqual(changedTarget.reviewToken, firstTarget.reviewToken)
await admin.request(otherFormsPath + '/publish', { method: 'POST', status: 409, body: {
  ...namedSelection, commandId: 'replaced-agreement', reviewToken: firstTarget.reviewToken,
} })
assert.deepEqual(await reviewOther(namedSelection), changedTarget)
process.stdout.write('Other forms audience, limit reservations, status, withdrawal, cancellation and immutable receipts passed.\n')
await admin.request('/v1/access/keys/' + key.id, { method: 'DELETE' })
await keyClient.request(integrationPath + '/connection', { status: 401 })

async function verifyAgreementBudgetConflict() {
  const readContext = async () => (await admin.request(agencyPath + '?context=' + contextId)).selectedContext
  const current = await readContext()
  const publication = await applicant.request(forecastPath + '/publication')
  const claimPath = subjectPath.replace(/agreement$/, 'claim') + '/submissions/' + claimReceipt.submissionId
  const catalogue = await admin.request(cataloguePath)
  const edited = updatedRecords.map(item => item.id === budgetLine.id ? { ...item, amountCents: 100001 } : item)
  const changed = structuredClone(budgetYear)
  changed.balance.alreadyClaimed = '15.00'
  changed.balance.categories[0]!.subsections[0]!.alreadyClaimed = '2.75'
  const save = (status: number) => admin.request(contextPath, { method: 'PUT', status, body: {
    expectedRevision: current.revision, context: { ...current.context, financial: [changed] },
  } })
  const database = new Pool({ connectionString: adminFixtureDatabase })
  const blocker = await database.connect()
  try {
    await blocker.query('BEGIN')
    const { rows: [{ pid }] } = await blocker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    await blocker.query('LOCK TABLE business.manual_funding IN SHARE MODE')
    const edit = admin.request(cataloguePath, { method: 'PUT', body: { expectedRevision: catalogue.revision, records: edited } })
    const editPid = await waitForBlockedQuery(database, pid, 'relation', 'The catalogue edit must hold the agency lock')
    const staleSave = save(409)
    await waitForBlockedQuery(database, editPid, 'advisory', 'The context save must wait for the catalogue edit')
    await blocker.query('COMMIT')
    await Promise.all([edit, staleSave])
  } finally {
    await blocker.query('ROLLBACK').finally(() => blocker.release())
    await database.end()
  }
  assert.deepEqual(await readContext(), current)
  changed.balance.agreementValue = '1000.01'
  await save(409)
  changed.balance.categories[0]!.subsections[0]!.allocatedAmount = '1000.01'
  const renamed = { en: 'Local delivery', fr: 'Prestation locale' }
  const renamedRecords = edited.map(item => item.id === costCategory.id ? { ...item, title: renamed } : item)
  const rename = await admin.request(cataloguePath, { method: 'PUT', body: {
    expectedRevision: catalogue.revision + 1, records: renamedRecords,
  } })
  await save(409)
  changed.balance.categories[0]!.label = renamed
  const saved = await save(200)
  assert.equal(saved.revision, current.revision + 1)
  assert.deepEqual((await readContext()).context.financial, [changed])
  const nextDefinition = { year: 2027, label: '2027-28', periodStart: '2027-04' }
  await admin.request(fiscalPath, { method: 'POST', body: nextDefinition })
  await admin.request(cataloguePath, { method: 'PUT', body: {
    expectedRevision: rename.revision, expectedFiscalYears: [nextDefinition], records: [
      ...renamedRecords.filter(item => item.id !== budgetLine.id),
      { ...budgetRecord, id: '404', fiscalYear: 2027 },
      { ...allocation, id: '405', parentId: '404', title: renamed },
      { ...budgetLine, id: '502', parentId: '405', amountCents: 0 },
    ],
  } })
  const nextYear = {
    fiscalYearId: '404', lines: [{ categoryId: 'category-405', subsectionId: 'section-502', budgetLineItemId: '502' }],
    balance: { ...budget, periodStart: '2027-04', agreementValue: '0.00', categories: [{
      id: 'category-405', label: renamed, subsections: [
        { id: 'section-502', label: budgetLine.title, allocatedAmount: '0.00', alreadyClaimed: '0.00' },
      ],
    }] },
  }
  const afterDelete = (financial: typeof budgetYear[], status: number) => admin.request(contextPath, {
    method: 'PUT', status, body: { expectedRevision: saved.revision, context: { ...saved.context, financial } },
  })
  await afterDelete([{ ...changed, balance: { ...changed.balance, alreadyClaimed: '16.00' } }], 409)
  await afterDelete([nextYear], 409)
  const retained = await afterDelete([changed, nextYear], 200)
  assert.deepEqual(retained.context.financial, [changed, nextYear])
  assert.deepEqual((await readContext()).context.financial, [changed, nextYear])
  assert.deepEqual(await applicant.request(forecastPath + '/publication'), publication)
  assert.deepEqual(await applicant.request(claimPath), { ...claimReceipt, status: reviewStatus })
}
await verifyAgreementBudgetConflict()
process.stdout.write('Agreement budget conflict, locked retry, balance inputs and issued snapshots passed.\n')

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

  const exports = await auditAdmin.query(
    `SELECT action FROM admin_access_audit WHERE agency_id=$1 AND target_id=$2 AND action LIKE 'application.export.%' ORDER BY action`,
    [agencyId, opportunityId],
  )
  assert.deepEqual(exports.rows, [{ action: 'application.export.answers' }, { action: 'application.export.checks' }])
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

const receiptFixtures = new Pool({ connectionString: portalFixtureDatabase })
try {
  const duplicate = (id: string, count: number) => receiptFixtures.query(`
    WITH copies AS (
      INSERT INTO business.submissions (agency_id, organization_id, context_id, subject, publication_id)
      SELECT agency_id, organization_id, context_id, subject, publication_id
      FROM business.submissions CROSS JOIN generate_series(1, $2::integer) WHERE id=$1 RETURNING id
    )
    INSERT INTO business.submission_evidence (submission_id, revision, payload)
    SELECT id, 1, jsonb_set(payload, '{submissionId}', to_jsonb(id))
    FROM copies CROSS JOIN business.submission_evidence WHERE submission_id=$1`, [id, count])
  await duplicate(claimReceipt.submissionId, 2)
  await duplicate(submitted.submissionId, 99)
  const first = await admin.request(otherFormsPath)
  const next = await admin.request(otherFormsPath + '?page=1')
  assert.equal(first.hasMoreSubmissions, true)
  assert.equal(first.submissions.length, 100)
  assert.ok(first.submissions.slice(0, 99).every((entry: { itemCount: number }) => entry.itemCount === 1))
  const boundary = first.submissions[99]
  assert.equal(boundary.itemCount, 2)
  assert.deepEqual((await admin.request(reviewPath(boundary.id, boundary.revision))).items, claimReceipt.items)
  assert.equal(next.submissions[0].itemCount, 2)
  const ids = [...first.submissions, ...next.submissions].map(item => item.id)
  assert.equal(new Set(ids).size, ids.length)
} finally {
  await receiptFixtures.end()
}
process.stdout.write('Receipt paging, immutable bundles, writer scope, withdrawal and competing status edits passed.\n')

async function verifyPublicationRecovery(input: {
  publicationId: string; contextRevision: number
} | {
  commandId: string; maxRuns: number
}) {
  const direct = 'publicationId' in input
  const targetId = direct ? input.publicationId : input.commandId
  const action = direct ? 'publication.record' : 'publication.distribute'
  const endpoint = agencyPath + (direct ? '/publications' : '/other-forms/publish')
  const adminDb = new Pool({ connectionString: adminFixtureDatabase })
  const portalDb = new Pool({ connectionString: portalFixtureDatabase })
  const actions = async () => (await adminDb.query(
    `SELECT actor_id, recovered_from_request, occurred_at::text AS occurred_at FROM admin_access_audit
     WHERE agency_id=$1 AND action=$2 AND target_id=$3`,
    [agencyId, action, targetId],
  )).rows
  const events = async () => (await adminDb.query(
    `SELECT actor_id, request_id, after_values->>'actor_id' AS publisher FROM audit.change_event
     WHERE relation='public.admin_access_audit' AND operation='INSERT' AND after_scope=$1
       AND after_values->>'action'=$2 AND after_values->>'target_id'=$3`,
    [agencyId, action, targetId],
  )).rows
  const publications = async () => (await portalDb.query(
    `SELECT p.id, p.sequence, e.actor_id, e.request_id, e.occurred_at::text AS occurred_at
     FROM business.publications p
     LEFT JOIN audit.change_event e ON e.relation='business.publications' AND e.operation='INSERT'
       AND e.after_key->>'agency_id'=p.agency_id AND e.after_key->>'id'=p.id
     WHERE p.agency_id=$1 AND p.request=$2::jsonb ORDER BY p.sequence`, [agencyId, input],
  )).rows
  const publish = { method: 'POST', body: input }
  try {
    await withRejectedPublicationCommit(adminDb, async () => {
      await admin.request(endpoint, { ...publish, status: 500 })
    })
    const requestId = admin.requestId
    assert.ok(requestId)
    const committed = await publications()
    assert.equal(committed.length, direct ? 1 : 3)
    for (const row of committed) {
      assert.equal(row.request_id, requestId)
      assert.equal(row.actor_id, provisionedRoot.user.id)
    }
    assert.deepEqual(await actions(), [])
    assert.deepEqual(await events(), [])
    await setStaffRole('viewer')
    await staff.request(endpoint, { ...publish, status: 403 })
    if (direct) {
      for (const client of [admin, staff]) await client.request(endpoint + '/' + targetId, { status: 503 })
    }
    await setStaffRole('editor')
    await staff.request(endpoint.replace(agencyPath, '/v1/business/agencies/' + otherAgencyId), { ...publish, status: 403 })
    const changed = direct ? { ...input, contextRevision: 2 } : { ...input, maxRuns: null }
    await staff.request(endpoint, { method: 'POST', body: changed, status: 409 })
    assert.deepEqual(await actions(), [])
    if (!direct) {
      await portalDb.query('REVOKE SELECT ON audit.change_event FROM admin_portal_audit_reader')
      try {
        await staff.request(endpoint, { ...publish, status: 503 })
        assert.deepEqual(await actions(), [])
        assert.deepEqual(await admin.request(agencyPath + '/publications', { method: 'POST', body: publicationCommand }), published)
      } finally {
        await portalDb.query('GRANT SELECT ON audit.change_event TO admin_portal_audit_reader')
      }
    }
    await withRejectedPublicationCommit(adminDb, async () => {
      await staff.request(endpoint, { ...publish, status: 500 })
    })
    assert.deepEqual(await actions(), [])
    assert.deepEqual(await events(), [])
    assert.deepEqual(await publications(), committed)
    const repairers = direct ? [staff] : [staff, admin]
    const [result, concurrent] = await Promise.all(repairers.map(writer => writer.request(endpoint, publish)))
    const repairersByRequest = new Map(repairers.map(writer => [writer.requestId, writer === staff ? staffSession.user.id : provisionedRoot.user.id]))
    if (!direct) assert.deepEqual(concurrent, result)
    assert.deepEqual(result, direct
      ? { publicationId: targetId, sequence: committed[0].sequence, status: 'published' }
      : { published: committed.length })
    assert.deepEqual(await Promise.all([admin.request(endpoint, publish), staff.request(endpoint, publish)]), [result, result])
    if (direct) {
      for (const client of [admin, staff]) assert.deepEqual(await client.request(endpoint + '/' + targetId), result)
    }
    assert.deepEqual(await publications(), committed)
    assert.deepEqual(await actions(), [{
      actor_id: provisionedRoot.user.id, recovered_from_request: requestId, occurred_at: committed[0].occurred_at,
    }], 'Restore exactly one ' + action + ' action for ' + targetId)
    const restored = await events()
    assert.equal(restored.length, 1)
    const repairRequestId = restored[0].request_id
    assert.ok(repairRequestId && repairersByRequest.has(repairRequestId))
    assert.deepEqual(restored, [{ actor_id: repairersByRequest.get(repairRequestId), request_id: repairRequestId, publisher: provisionedRoot.user.id }])
    process.stdout.write('Recovered one ' + action + ' action after failed Admin commits for ' + committed.length + ' Portal publication(s).\n')
    return result
  } finally {
    await setStaffRole(null)
    await Promise.all([adminDb.end(), portalDb.end()])
  }
}
