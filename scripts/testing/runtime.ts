import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'

const adminOrigin = process.env.TEST_ADMIN_ORIGIN
const portalOrigin = process.env.TEST_PORTAL_ORIGIN
const rootEmail = process.env.TEST_ADMIN_ROOT_EMAIL
const rootPassword = process.env.TEST_ADMIN_ROOT_PASSWORD
if (!adminOrigin || !portalOrigin || !rootEmail || !rootPassword) {
  throw new Error('Use disposable databases and set TEST_ADMIN_ORIGIN, TEST_PORTAL_ORIGIN, TEST_ADMIN_ROOT_EMAIL, and TEST_ADMIN_ROOT_PASSWORD.')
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
const fixture = randomUUID()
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

await admin.request('/v1/access', { status: 401 })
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

const agencyId = 'agency-' + fixture
const connectionId = 'connection-' + fixture
const contextId = '301'
const linkId = 'link-' + fixture
const formId = 'form-' + fixture
const publicationId = 'publication-' + fixture
const draftId = 'draft-' + fixture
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
const subjectPath = '/v1/business/organizations/' + organization.id + '/agreements/' + contextId + '/subjects/agreement'
await admin.request('/v1/access/agencies', { method: 'POST', status: 201, body: {
  id: agencyId, name: { en: 'Test Agency', fr: 'Agence de test' }, source: 'extension'
} })
const key = await admin.request('/v1/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId, operations
} })
assert.equal(typeof key.token, 'string')
const extension = new RuntimeClient(adminOrigin, key.token)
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
await admin.request(agencyPath + '/forms/' + formId, { method: 'PUT', body: { expectedRevision: 0, definition } })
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
const applicantSession = await applicant.request('/v1/auth/get-session')
await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'agreement', recordId: contextId, subject: 'agreement', role: 'manager'
} })
const received = await applicant.request(subjectPath + '/publication')
assert.equal(received.publicationId, publicationId)

const draftPath = subjectPath + '/drafts/' + draftId
const draft = await applicant.request(draftPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId, forms: [{ formId, answers: { update: 'A fictional delivery update.' } }]
} })
assert.deepEqual(await applicant.request(subjectPath + '/drafts'), [{ id: draftId, revision: draft.revision }])
await applicant.request(draftPath + '/submit', { method: 'POST', status: 409, body: {
  expectedRevision: draft.revision, reviewToken: '0'.repeat(64)
} })
const review = await applicant.request(draftPath + '/review', { method: 'POST', body: { expectedRevision: draft.revision } })
assert.equal(typeof review.reviewToken, 'string')
const submitCommand = { expectedRevision: draft.revision, reviewToken: review.reviewToken }
const submitted = await applicant.request(draftPath + '/submit', { method: 'POST', body: submitCommand })
const submittedAgain = await applicant.request(draftPath + '/submit', { method: 'POST', body: submitCommand })
assert.equal(submittedAgain.submissionId, submitted.submissionId)
assert.deepEqual(await applicant.request(subjectPath + '/drafts'), [])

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
const forecastForm = 'forecast-' + fixture
const forecastPath = subjectPath.replace(/agreement$/, 'forecast')
const forecastTitle = { en: 'Quarterly forecast', fr: 'Prévisions trimestrielles' }
await admin.request(agencyPath + '/forms/' + forecastForm, { method: 'PUT', body: {
  expectedRevision: 0,
  definition: {
    schemaVersion: 6,
    title: forecastTitle,
    attachments: { enabled: false },
    questions: [{ id: 'amounts', type: 'forecast', label: forecastTitle, required: true, config: budget }],
    pages: [{ id: 'forecast', title: forecastTitle, questionIds: ['amounts'], groups: [], branches: [] }]
  }
} })
const forecastPublicationId = publicationId + '-forecast'
const forecastBundle = { subject: 'forecast', forms: [{ formId: forecastForm, revision: 1 }] }
const forecastPublication = {
  ...publicationCommand, publicationId: forecastPublicationId,
  bundles: [...publicationCommand.bundles, forecastBundle]
}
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
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: {
  batchId: contextBatch.batchId + '-balance', sourceRevision: 2, contexts: [{ id: contextId, context: {
    ...agreement, financial: [{ ...budgetYear, balance: { ...budget, alreadyClaimed: '15.00' } }]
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
await applicant.request(forecastDraftPath + '/submit', { method: 'POST', status: 409, body: {
  expectedRevision: forecast.revision, reviewToken: initialFinancialReview.reviewToken
} })
const updatedFinancialReview = await applicant.request(forecastDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: forecast.revision
} })
const financialReceipt = await applicant.request(forecastDraftPath + '/submit', { method: 'POST', body: {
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
  revision: 1, sequence, linkId, linkRevision: 1, nativeId, nativeSubmissionId, commandId: randomUUID()
})
const hostFollowUp = integrationSubmissionPath + '/follow-ups'
const applicantFollowUp = forecastSubmissionPath + '/follow-ups'
await extension.request(hostFollowUp, { method: 'POST', body: { ...fence(0), action: 'record-linked' } })
const requestId = 'request-' + fixture
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(1), action: 'information-requested', requestId, message: 'What is the anticipated delivery date?'
} })
const notificationsPath = '/v1/business/organizations/' + organization.id + '/notifications'
const pendingQuestion = await applicant.request(notificationsPath)
assert.equal((await applicant.request(forecastSubmissionPath)).requestsPending, true)
assert.equal(pendingQuestion[0]?.action, 'information-requested')
assert.equal(pendingQuestion[0]?.submissionId, financialReceipt.submissionId)
assert.deepEqual(await owner.request(notificationsPath), [])
const reply = { ...fence(2), action: 'information-reply', requestId, message: 'The plan assumes a spring delivery.' }
await owner.request(applicantFollowUp, { method: 'POST', status: 403, body: reply })
const acceptedReply = await applicant.request(applicantFollowUp, { method: 'POST', body: reply })
await applicant.request(applicantFollowUp, { method: 'POST', status: 409, body: { ...reply, message: 'Changed reply' } })
assert.deepEqual(await applicant.request(applicantFollowUp, { method: 'POST', body: reply }), acceptedReply)
assert.equal((await applicant.request(forecastSubmissionPath)).requestsPending, false)
assert.deepEqual(await applicant.request(notificationsPath), [])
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
  ...fence(5), action: 'return-offered', returnId, nativeRevision: 3, message: 'Review the first quarter.'
} })
const pickup = { ...fence(6), action: 'return-pickup', returnId }
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-offered')
await applicant.request(applicantFollowUp, { method: 'POST', body: pickup })
assert.deepEqual(await applicant.request(notificationsPath), [])
const correctionPath = forecastDraftPath + '-correction'
const correctionDraft = {
  expectedRevision: 0, publicationId: financialReceipt.publicationId,
  forms: [{ formId: forecastForm, answers: { amounts: JSON.stringify({
    version: 1, rows: [{ categoryId: 'delivery', subsectionId: 'staff', amounts: ['13.34', '0', '1.25', '4.56'] }]
  }) } }],
  correction: { submissionId: financialReceipt.submissionId, sequence: 7, linkId, linkRevision: 1, revision: 1 }
}
await applicant.request(correctionPath, { method: 'PUT', status: 409, body: correctionDraft })
await extension.request(hostFollowUp, { method: 'POST', body: {
  ...fence(7), action: 'return-confirmed', returnId, nativeRevision: 4
} })
assert.equal((await applicant.request(notificationsPath))[0]?.action, 'return-confirmed')
correctionDraft.correction.sequence = 8
const correction = await applicant.request(correctionPath, { method: 'PUT', body: correctionDraft })
const correctionReview = await applicant.request(correctionPath + '/review', { method: 'POST', body: {
  expectedRevision: correction.revision
} })
const correctionSubmit = { expectedRevision: correction.revision, reviewToken: correctionReview.reviewToken }
const corrected = await applicant.request(correctionPath + '/submit', { method: 'POST', body: correctionSubmit })
assert.equal(corrected.submissionId, financialReceipt.submissionId)
assert.equal(corrected.revision, 2)
assert.deepEqual(await applicant.request(correctionPath + '/submit', { method: 'POST', body: correctionSubmit }), corrected)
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

const claimForm = 'claim-' + fixture
const claimTitle = { en: 'Claim', fr: 'Demande de remboursement' }
await admin.request(agencyPath + '/forms/' + claimForm, { method: 'PUT', body: {
  expectedRevision: 0,
  definition: {
    schemaVersion: 6,
    title: claimTitle,
    attachments: { enabled: false },
    questions: [{ id: 'expenses', type: 'claim', label: claimTitle, required: true, config: { ...budget, cadence: 'monthly' } }],
    pages: [{ id: 'claim', title: claimTitle, questionIds: ['expenses'], groups: [], branches: [] }]
  }
} })
const claimPublicationId = publicationId + '-claim'
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  ...forecastPublication, publicationId: claimPublicationId, contextRevision: 2,
  bundles: [...forecastPublication.bundles, { subject: 'claim', forms: [{ formId: claimForm, revision: 1 }] }]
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
  }) } }]
} })
const claimReview = await applicant.request(claimDraftPath + '/review', { method: 'POST', body: {
  expectedRevision: claim.revision
} })
const claimReceipt = await applicant.request(claimDraftPath + '/submit', { method: 'POST', body: {
  expectedRevision: claim.revision, reviewToken: claimReview.reviewToken
} })
const claimDelivery = claimReceipt.items[0].delivery
assert.equal(claimDelivery.kind, 'claim')
assert.deepEqual(claimDelivery.payload.lineItems.map((line: {
  sourceLineId: string, budgetLineItemId: string, amount: { amount: string }
}) => [line.sourceLineId, line.budgetLineItemId, line.amount.amount]), [
  ['r_first', '501', '1025'], ['r_second', '501', '205']
])
const claimFeed = await extension.request(integrationPath + '/submissions?after=' + following.nextCursor)
assert.equal(claimFeed.entries.length, 1)
assert.equal(claimFeed.entries[0].submissionId, claimReceipt.submissionId)

const opportunityId = '701'
const opportunityLinkId = linkId + '-opportunity'
await extension.request(integrationPath + '/context-batches', { method: 'POST', body: {
  batchId: contextBatch.batchId + '-opportunity', sourceRevision: 3, contexts: [
    { id: contextId, context: agreement },
    { id: opportunityId, context: {
      kind: 'opportunity', title: { en: 'Test opportunity', fr: 'Occasion de test' },
      streamId: '201', opensAt: agreement.opensAt, closesAt: agreement.closesAt, proponentIds: []
    } }
  ]
} })
await admin.request(agencyPath + '/links/' + opportunityLinkId, { method: 'PUT', body: {
  expectedRevision: 0, contextId: opportunityId, organizationId: organization.id, proponentId, connectionId, active: true
} })
const applicationPublicationId = publicationId + '-application'
await admin.request(agencyPath + '/publications', { method: 'POST', body: {
  publicationId: applicationPublicationId, linkId: opportunityLinkId, linkRevision: 1, contextRevision: 3,
  bundles: [{ subject: 'application', forms: [{ formId, revision: 1 }] }]
} })
const opportunityPath = '/v1/business/organizations/' + organization.id + '/opportunities/' + opportunityId
await applicant.request(opportunityPath + '/publication', { status: 403 })
await owner.request(organizationPath + '/grants', { method: 'PUT', body: {
  userId: applicantSession.user.id, agencyId, kind: 'opportunity', subject: 'application', role: 'manager'
} })
const applicationPath = opportunityPath + '/drafts/' + draftId + '-application'
const applicationDraft = await applicant.request(applicationPath, { method: 'PUT', body: {
  expectedRevision: 0, publicationId: applicationPublicationId,
  forms: [{ formId, answers: { update: 'A fictional funding application.' } }]
} })
const applicationReview = await applicant.request(applicationPath + '/review', { method: 'POST', body: {
  expectedRevision: applicationDraft.revision
} })
const applicationReceipt = await applicant.request(applicationPath + '/submit', { method: 'POST', body: {
  expectedRevision: applicationDraft.revision, reviewToken: applicationReview.reviewToken
} })
const applicationFeed = await extension.request(integrationPath + '/submissions?after=' + claimFeed.nextCursor)
assert.equal(applicationFeed.entries.length, 1)
assert.equal(applicationFeed.entries[0].submissionId, applicationReceipt.submissionId)
assert.equal(applicationFeed.entries[0].payload.subject, 'application')
assert.equal(applicationFeed.entries[0].payload.items[0].delivery.kind, 'evidence')

const deploymentDatabase = process.env.PORTAL_MIGRATION_DATABASE_URL
assert.ok(deploymentDatabase, 'Use the disposable PostgreSQL test runner')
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
  assert.equal((await applicant.request(opportunityPath + '/publication')).publicationId, applicationPublicationId)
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
const archivedApplication = await applicant.request(opportunityPath + '/submissions/' + applicationReceipt.submissionId)
assert.deepEqual(archivedApplication, applicationReceipt)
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
  const url = subjectPath + '/drafts/' + randomUUID()
  const input = { expectedRevision: 0, publicationId: publication.publicationId, forms: [{ formId, answers: { update: 'Quarter complete.' } }] }
  await applicant.request(url, { method: 'PUT', body: input, status: 400 })
  const saved = await applicant.request(url + query, { method: 'PUT', body: input })
  const review = await applicant.request(url + '/review' + query, { method: 'POST', body: { expectedRevision: saved.revision } })
  const body = { expectedRevision: saved.revision, reviewToken: review.reviewToken }
  const receipt = await applicant.request(url + '/submit' + query, { method: 'POST', body })
  assert.deepEqual(await applicant.request(url + '/submit' + query, { method: 'POST', body }), receipt)
  return { receipt, input, query }
}
const limited = await submitOtherForm(limitedForm)
await submitOtherForm(unlimitedForm)
const openLimitedDraft = subjectPath + '/drafts/' + randomUUID()
const openDraft = await applicant.request(openLimitedDraft + limited.query, { method: 'PUT', body: limited.input })
assert.equal(openDraft.submissionState, 'draft')
assert.equal((await applicant.request(subjectPath + '/publication' + limited.query)).atCapacity, true)
const newDraft = subjectPath + '/drafts/' + randomUUID()
await applicant.request(newDraft + limited.query, { method: 'PUT', body: limited.input, status: 409 })
const openReview = await applicant.request(openLimitedDraft + '/review' + limited.query, {
  method: 'POST', body: { expectedRevision: openDraft.revision },
})
const secondRun = await applicant.request(openLimitedDraft + '/submit' + limited.query, {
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
await extension.request(integrationPath + '/submissions', { status: 401 })
process.stdout.write('Scoped publication, source refresh, recovery after failure, applicant submission, immutable history, exact Claim and quarterly amounts, balance re-review, return pickup, information replies, linked opportunity delivery and retirement, export, receipt replay and revocation passed.\n')

const auditAdmin = new Pool({ connectionString: process.env.ADMIN_MIGRATION_DATABASE_URL })
const auditPortal = new Pool({ connectionString: process.env.PORTAL_MIGRATION_DATABASE_URL })
try {
  const membership = (await auditPortal.query(
    `SELECT actor_id, request_id, after_key, after_values
     FROM audit.change_event WHERE relation = 'public.portal_membership' AND after_scope = $1
       AND after_values = '{"role":"owner"}'::jsonb`,
    [organization.id],
  )).rows[0]
  assert.ok(membership?.request_id)
  assert.equal(membership.actor_id, membership.after_key.user_id)
  assert.deepEqual(membership.after_values, { role: 'owner' })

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
  assert.ok(adminPublication.request_id)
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

  const client = await auditPortal.connect()
  try {
    await client.query('BEGIN')
    const predicate = "relation = 'public.portal_organization' AND operation = 'DELETE' AND before_scope = $1"
    const scratchId = randomUUID()
    await client.query("INSERT INTO public.portal_organization (id, name) VALUES ($1, 'Rollback fixture')", [scratchId])
    await client.query('DELETE FROM public.portal_organization WHERE id = $1', [scratchId])
    assert.equal((await client.query('SELECT id FROM audit.change_event WHERE ' + predicate, [scratchId])).rowCount, 1)
    await client.query('ROLLBACK')
    assert.equal((await client.query('SELECT id FROM audit.change_event WHERE ' + predicate, [scratchId])).rowCount, 0)
  } finally {
    client.release()
  }
} finally {
  await Promise.all([auditAdmin.end(), auditPortal.end()])
}
process.stdout.write('Audit membership attribution, cross-database publication correlation, allowed fields and rollback passed.\n')
