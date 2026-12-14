import assert from 'node:assert/strict'

async function signIn(origin: string, email: string, password: string) {
  const response = await fetch(new URL('/v1/auth/sign-in/email', origin), {
    method: 'POST', headers: { origin, 'content-type': 'application/json' },
    body: JSON.stringify({ email, password })
  })
  assert.equal(response.status, 200, await response.text())
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  return async (path: string, options?: RequestInit) => {
    const result = await fetch(new URL(path, origin), {
      ...options, headers: { origin, cookie, 'content-type': 'application/json' }
    })
    assert.ok(result.ok, await result.clone().text())
    return result.json()
  }
}

const { TEST_ADMIN_ORIGIN: adminOrigin, TEST_PORTAL_ORIGIN: portalOrigin, DEMO_PASSWORD: password } = process.env
assert.ok(adminOrigin && portalOrigin && password)
const admin = await signIn(adminOrigin, 'demo-admin@example.test', password)
const identity = await admin('/v1/access/me')
assert.ok(identity.isRoot)
const fundingAgency = identity.agencies.find((entry: { id: string }) => entry.id === '1301')
assert.equal(fundingAgency?.source, 'manual')
const portal = await signIn(portalOrigin, 'demo-applicant@example.test', password)
const organizations = await portal('/v1/organizations')
assert.ok(organizations.some((organization: { id: string }) => organization.id === '1305'))
assert.ok(organizations.some((organization: { id: string }) => organization.id === 'layout-organization'))
const subject = '/v1/business/organizations/1305/agreements/1304/subjects/agreement'
const publication = await portal(subject + '/publication')
assert.equal(publication.publicationId, '1302')
const agency = '/v1/business/agencies/1301'
type CostRecord = { id: string; kind: string; parentId: string | null; title: { en: string; fr: string } }
const { records }: { records: CostRecord[] } = await admin(agency + '/catalogue')
const categories = records.filter(item => item.kind === 'streamCategory')
assert.ok(!categories.some(item => item.parentId === '1307'))
for (const [stream, unique] of [
  ['1708', { en: 'Vehicle rental', fr: 'Location de véhicule' }],
  ['1709', { en: 'Room rental', fr: 'Location de salle' }],
] as const) {
  const category = categories.find(item => item.parentId === stream)
  assert.ok(category, 'Missing cost category for stream ' + stream)
  assert.deepEqual(category.title, { en: 'Outreach events', fr: 'Activités de sensibilisation' })
  const lines = records.filter(item => item.kind === 'streamLineItem' && item.parentId === category.id)
  assert.deepEqual(new Set(lines.map(item => item.title)), new Set([
    { en: 'Printing', fr: 'Impression' }, unique,
  ]))
}
const opportunities = await admin(agency + '/opportunities')
const application = await portal('/v1/business/organizations/1305/opportunities/1312/publication')
assert.equal(application.publicationId, '1313')
assert.deepEqual(application.context.information.funder, { id: '1301', title: fundingAgency.name })
assert.equal(application.context.businessReference, 'CAA-1312')
assert.equal(application.context.supportEmail, 'funding@example.test')
assert.equal(application.context.information.links[0].url, 'https://example.test/workshops')
const setup = await admin(agency + '/opportunities/1312/application')
assert.equal(setup.published, true)
assert.equal(setup.acknowledged, true)
assert.equal(setup.revision, application.applicationRevision)
assert.equal(application.intakePaused, false)
assert.deepEqual(setup.eligibility, application.context.information.eligibility)
assert.deepEqual(setup.forms, [{ formId: '1308', revision: 1 }])
const reports = agency + '/opportunities/1312/reports'
assert.deepEqual(await admin(reports), { activations: 2, starts: 2, inProgress: 0, submitted: 2, withdrawn: 0, cancelled: 0 })
const submission = await admin(reports + '/submissions/1314')
assert.equal(submission.applicationChecks.amountCents, 250000)
assert.equal(submission.applicationChecks.legalName, 'Community Access Society')
assert.deepEqual(opportunities, [{ id: '1312', revision: application.contextRevision, context: application.context }])
assert.deepEqual(application.context.streams, [{ id: '1307', title: { en: 'Community access', fr: 'Accès communautaire' } }])
assert.equal(application.bundles[0].subject, 'application')
assert.deepEqual(application.bundles[0].forms[0].definition, publication.bundles[0].forms[0].definition)
assert.equal((await admin(agency + '/publications/1313')).status, 'published')
if (process.env.DEMO_VERIFY_ONLY === '1') {
  const draftPath = subject + '/drafts/1309'
  const draft = await portal(draftPath, { method: 'PUT', body: JSON.stringify({
    expectedRevision: 0, publicationId: '1302',
    forms: [{ formId: '1308', answers: { update: 'The community event took place.' } }]
  }) })
  const review = await portal(draftPath + '/review', { method: 'POST', body: JSON.stringify({ expectedRevision: draft.revision }) })
  const receipt = await portal('/v1/business/organizations/1305/submissions/1309?contextId=1304&subject=agreement', { method: 'POST', body: JSON.stringify({
    expectedRevision: draft.revision, reviewToken: review.reviewToken
  }) })
  assert.ok(receipt.submissionId)
  const stored = await portal(subject + '/submissions/' + receipt.submissionId)
  assert.equal(stored.submissionId, receipt.submissionId)
}
process.stdout.write('Seeded Admin sign-in and Portal publication verified.\n')
