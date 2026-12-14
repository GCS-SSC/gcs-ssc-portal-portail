import { expect, test, vi as mocks } from 'bun:test'
import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { createEvent } from 'h3'

const title = { en: 'Project', fr: 'Projet' }
const definition = {
  schemaVersion: 6, title, attachments: { enabled: true },
  questions: [
    { id: 'project', type: 'text', label: title, required: true, maxLength: 180, wordLimit: 30 },
    { id: 'sites', type: 'repeat', label: title, required: true },
    { id: 'proof', type: 'upload', label: title, required: true, accept: ['.pdf'] },
    { id: 'skipped', type: 'text', label: title, required: true, wordLimit: 30 },
  ],
  pages: [{ id: 'page', title, questionIds: ['project'], groups: [], branches: [{
    when: { match: 'all', conditions: [{ match: 'any', conditions: [
      { questionId: 'project', operator: 'equals', value: 'Stop' },
      { questionId: 'project', operator: 'equals', value: 'Arrêt' },
    ] }] },
    destination: { kind: 'end', message: { en: 'Stop here.', fr: 'Arrêtez ici.' } },
  }, {
    when: { match: 'all', conditions: [{ questionId: 'project', operator: 'equals', value: 'Sample' }] },
    destination: { kind: 'end' },
  }] }, {
    id: 'details', title, questionIds: ['sites'], branches: [], next: { kind: 'end' },
    groups: [{ id: 'entries', title, repeatFor: 'sites', questionIds: ['proof'], groups: [] }],
  }, { id: 'unused', title, questionIds: ['skipped'], groups: [], branches: [] }],
}
const original = {
  formatVersion: 1, agencyId: '1', publicationId: 'original', contextRevision: 1, applicationRevision: 1,
  contextId: '3', organizationId: '4',
  context: {
    kind: 'opportunity', title, businessReference: 'Example', supportEmail: 'test@example.org',
    opensAt: '2020-01-01T00:00:00Z', closesAt: '2099-01-01T00:00:00Z',
    streams: [{ id: '6', title }],
    information: { minimumCents: 0, maximumCents: 100, eligibility: title },
  },
  bundles: [{ subject: 'application', forms: [{ formId: '7', revision: 1, definition }] }],
}
const current = {
  ...original, publicationId: 'reopened', applicationRevision: 3, contextRevision: 2,
  context: { ...original.context, businessReference: 'Reopened' },
}
const draft = {
  id: '8', revision: 1, publication_id: 'original', answers: [{ formId: '7', answers: { project: 'Sample' } }],
  application_checks: {
    eligible: true, legalName: 'Sample', organizationType: 'Cooperative', registeredAddress: 'Example Street',
    confirmed: true, amountCents: 0, spendingLocation: 'Ottawa',
  },
}
let role = 'manager'
let paused = false
let publicationLock: unknown
let pin = original
let token: unknown
let receipt: unknown
const db = {
  release() {},
  async query(sql: string, params: string[]) {
    if (sql.includes('pg_advisory_xact_lock')) publicationLock = params[0]
    if (sql.startsWith('SELECT DISTINCT')) return { rows: [{ payload: { ...current, intakePaused: paused } }] }
    if (sql.startsWith('SELECT payload FROM')) return { rows: [{ payload: pin }] }
    if (sql.startsWith('SELECT * FROM business.drafts')) return { rows: [{ ...draft, review_token: token }] }
    if (sql.startsWith('UPDATE business.drafts SET review_token')) token = params[1]
    if (sql.startsWith('INSERT INTO business.submissions')) return { rows: [{ id: '9', revision: 1 }] }
    if (sql.startsWith('INSERT INTO business.submission_evidence')) receipt = JSON.parse(params[2] ?? '')
    if (sql.includes('FROM business.submission_evidence')) return { rows: [{ payload: receipt }] }
    return { rows: [] }
  },
}
mocks.mock('../server/auth/runtime', () => ({ getAuthDb: () => ({ connect: async () => db }) }))
mocks.mock('../server/auth/request', () => ({ requireSameOrigin() {} }))
mocks.mock('../server/auth/access', () => ({
  requirePortalAccess(_event: unknown, target: { action: string }) {
    if (role === 'viewer' && target.action !== 'view') throw Object.assign(new Error(), { statusCode: 403 })
    return { userId: '10', subjectRole: role }
  },
}))
const { cancelDraft, getPublication, readDraft, reviewDraft, submitDraft } = await import('../server/domain/applicant')

function request(input?: object) {
  const req = new IncomingMessage(new Socket())
  req.url = '/?subject=application&contextId=3'
  req.method = input ? 'POST' : 'GET'
  if (input) req.push(Buffer.from(JSON.stringify(input)))
  req.push(null)
  const event = createEvent(req, new ServerResponse(req))
  event.context.params = { organizationId: '4', opportunityId: '3', draftId: '8' }
  return event
}

test('viewers cannot read unfinished applications by direct ID', async () => {
  role = 'viewer'
  await expect(readDraft(request())).rejects.toMatchObject({ statusCode: 403 })
})

test('application publication identifies the authorized role for submission controls', async () => {
  for (role of ['viewer', 'contributor', 'manager'])
    expect(await getPublication(request())).toMatchObject({ subjectRole: role })
})

test('contributors can read compatible paused work but cannot review it', async () => {
  role = 'contributor'
  paused = true
  publicationLock = undefined
  expect(await readDraft(request())).toMatchObject({ forms: draft.answers })
  expect(publicationLock).toBe(JSON.stringify(['publication', '1', '4', '3']))
  await expect(reviewDraft(request({ expectedRevision: 1 }))).rejects.toMatchObject({ statusCode: 409 })
})

test('incompatible paused work remains cancellable without exposing the old answers on resume', async () => {
  role = 'contributor'
  paused = true
  pin = { ...original, organizationId: 'other' }
  try {
    await expect(readDraft(request())).rejects.toMatchObject({ statusCode: 409 })
    expect(await cancelDraft(request({ expectedRevision: 1 }))).toMatchObject({ submissionState: 'cancelled' })
  } finally {
    pin = original
  }
})

test('fresh review after reopening records current terms and original questionnaire provenance', async () => {
  role = 'manager'
  paused = false
  const review = await reviewDraft(request({ expectedRevision: 1 }))
  expect(await submitDraft(request({ expectedRevision: 1, reviewToken: review.reviewToken }))).toMatchObject({
    publicationId: current.publicationId, originatingPublicationId: original.publicationId,
    applicationRevision: current.applicationRevision, contextRevision: current.contextRevision,
    context: current.context, eligibility: title, items: [{ formRevision: 1, answers: { project: 'Sample' } }],
  })
})

test('a nested exit blocks direct review and submission even with a previously issued token', async () => {
  role = 'manager'
  paused = false
  const review = await reviewDraft(request({ expectedRevision: 1 }))
  const previous = draft.answers
  const evidence = receipt
  try {
    draft.answers = [{ formId: '7', answers: { project: 'Arrêt' } }]
    await expect(reviewDraft(request({ expectedRevision: 1 }))).rejects.toMatchObject({ statusCode: 422 })
    await expect(submitDraft(request({ expectedRevision: 1, reviewToken: review.reviewToken }))).rejects.toMatchObject({ statusCode: 422 })
    expect(receipt).toBe(evidence)
  } finally {
    draft.answers = previous
  }
  expect(await reviewDraft(request({ expectedRevision: 1 }))).toMatchObject({ reviewToken: review.reviewToken })
})

test('review validates each repeated upload and submission retains only resolved rows and file metadata', async () => {
  role = 'manager'
  paused = false
  const previous = draft.answers
  const first = { id: 'file', name: 'first.pdf', size: 1, type: 'application/pdf' }
  const second = { ...first, name: 'second.pdf' }
  const answers = {
    project: 'Sites', sites: JSON.stringify([{ id: 'r_a', value: '' }, { id: 'r_b', value: '' }]),
    'proof@r_a': JSON.stringify([first]),
  }
  try {
    draft.answers = [{ formId: '7', answers }]
    await expect(reviewDraft(request({ expectedRevision: 1 }))).rejects.toMatchObject({ statusCode: 422 })
    const valid = { ...answers, 'proof@r_b': JSON.stringify([second]) }
    const raw = { ...valid, skipped: 'not submitted', 'proof@r_removed': JSON.stringify([first]) }
    draft.answers = [{ formId: '7', answers: raw }]
    const review = await reviewDraft(request({ expectedRevision: 1 }))
    const result = await submitDraft(request({ expectedRevision: 1, reviewToken: review.reviewToken }))
    expect(result).toMatchObject({ items: [{ attachments: [
      { ...first, answerId: 'proof@r_a' }, { ...second, answerId: 'proof@r_b' },
    ] }] })
    expect(result).toHaveProperty('items.0.answers', valid)
  } finally {
    draft.answers = previous
  }
})
