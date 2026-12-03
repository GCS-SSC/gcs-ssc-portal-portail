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
    const headers = new Headers({ origin: this.origin })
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

await admin.request('/api/access', { status: 401 })
await admin.request('/api/audit', { status: 401 })
await admin.request('/api/audit/access', { status: 401 })
const staff = new RuntimeClient(adminOrigin)
await admin.request('/api/auth/sign-in/email', { method: 'POST', body: { email: rootEmail, password: rootPassword } })
await admin.request('/api/access')
await admin.request('/api/access/accounts', { method: 'POST', status: 201, body: { name: 'Fictional Staff', email: 'staff-' + fixture + '@example.test', password: applicantPassword } })

await staff.request('/api/auth/sign-in/email', { method: 'POST', body: { email: 'staff-' + fixture + '@example.test', password: applicantPassword } })
await staff.request('/api/audit?source=portal', { status: 403 })
await staff.request('/api/audit/access?source=portal', { status: 403 })

await owner.request('/api/auth/sign-up/email', { method: 'POST', body: { name: 'Fictional Owner', email: ownerEmail, password: applicantPassword } })
const organization = await owner.request('/api/organizations', { method: 'POST', status: 201, body: { name: 'Test Organization ' + fixture } })
assert.equal(organization.role, 'owner')
assert.equal(typeof organization.id, 'string')
const organizationPath = '/api/organizations/' + organization.id

await applicant.request('/api/auth/sign-up/email', { method: 'POST', body: { name: 'Fictional Member', email: applicantEmail, password: applicantPassword } })
await applicant.request(organizationPath, { status: 403 })
const invitation = await owner.request(organizationPath + '/invitations', { method: 'POST', status: 201, body: { email: applicantEmail } })
await owner.request('/api/organizations/invitations/accept', { method: 'POST', status: 404, body: { token: invitation.token } })
await applicant.request('/api/organizations/invitations/accept', { method: 'POST', body: { token: invitation.token } })
await applicant.request('/api/organizations/invitations/accept', { method: 'POST', status: 404, body: { token: invitation.token } })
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

const integrationPath = '/api/integration/v1'
const agencyPath = '/api/business/agencies/' + agencyId
const subjectPath = '/api/business/organizations/' + organization.id + '/agreements/' + contextId + '/subjects/agreement'
await admin.request('/api/access/agencies', { method: 'POST', status: 201, body: {
  id: agencyId, name: { en: 'Test Agency', fr: 'Agence de test' }, source: 'extension'
} })
const key = await admin.request('/api/access/keys', { method: 'POST', status: 201, body: {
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
const applicantSession = await applicant.request('/api/auth/get-session')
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
const otherConnectionKey = await admin.request('/api/access/keys', { method: 'POST', status: 201, body: {
  agencyId, connectionId: connectionId + '-other', operations
} })
const otherConnection = new RuntimeClient(adminOrigin, otherConnectionKey.token)
assert.deepEqual(await otherConnection.request(exportsPath), { entries: [], nextCursor: '0' })
await otherConnection.request(detailPath, { status: 404 })
const readKey = await admin.request('/api/access/keys', { method: 'POST', status: 201, body: {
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
const notificationsPath = '/api/business/organizations/' + organization.id + '/notifications'
const pendingQuestion = await applicant.request(notificationsPath)
assert.equal(pendingQuestion[0]?.action, 'information-requested')
assert.equal(pendingQuestion[0]?.submissionId, financialReceipt.submissionId)
assert.deepEqual(await owner.request(notificationsPath), [])
const reply = { ...fence(2), action: 'information-reply', requestId, message: 'The plan assumes a spring delivery.' }
await owner.request(applicantFollowUp, { method: 'POST', status: 403, body: reply })
const acceptedReply = await applicant.request(applicantFollowUp, { method: 'POST', body: reply })
await applicant.request(applicantFollowUp, { method: 'POST', status: 409, body: { ...reply, message: 'Changed reply' } })
assert.deepEqual(await applicant.request(applicantFollowUp, { method: 'POST', body: reply }), acceptedReply)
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
const opportunityPath = '/api/business/organizations/' + organization.id + '/opportunities/' + opportunityId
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
const opportunitiesPath = '/api/business/organizations/' + organization.id + '/opportunities'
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

await admin.request('/api/access/keys/' + key.id, { method: 'DELETE' })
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
  const portalAudit = await admin.request('/api/audit?source=portal&operation=INSERT&requestId=' + adminPublication.request_id)
  assert.ok(portalAudit.items.some((item: { after_key?: { id?: string } }) => item.after_key?.id === publicationId))
  const accessPath = '/api/audit/access?source=admin&requestId=' + adminPublication.request_id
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
  const failedHistory = await admin.request('/api/audit/access?source=admin&outcome=failed&requestId=' + failedPublicationRequestId)
  assert.ok(failedHistory.items.some((item: { target: string; operation: string; transaction_outcome: string }) =>
    item.target === 'portal' && item.operation === 'INSERT' && item.transaction_outcome === 'rolled_back'))
  const portalAccess = await admin.request('/api/audit/access?source=portal&requestId=' + membership.request_id)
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
