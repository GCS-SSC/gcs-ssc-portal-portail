import { expect, test } from 'bun:test'
import { applicationCheckErrors, applicationChecksComplete, applicationChecksSchema } from '../../shared/applicationChecks'
import { draftSchema, publicationSchema, receiptSchema } from '../app/domain/applicant-business'

const checks = {
  eligible: true, legalName: 'Sample', organizationType: 'Cooperative', registeredAddress: 'Example Street',
  confirmed: true, amountCents: 0, spendingLocation: 'Ottawa',
}
const range = { minimumCents: 0, maximumCents: 100 }
const eligibility = { en: 'Applicants must qualify.', fr: 'Les demandeurs doivent être admissibles.' }

test('incomplete checks can be saved but only confirmed eligible applications can finish', () => {
  expect(applicationChecksSchema.parse({ eligible: false })).toEqual({ eligible: false })
  expect(applicationChecksSchema.safeParse({}).success).toBe(false)
  expect(applicationChecksSchema.safeParse({ ...checks, taxId: '123' }).success).toBe(false)
  for (const field of Object.keys(checks)) {
    expect(applicationChecksComplete({ ...checks, [field]: undefined }, range)).toBe(false)
  }
  expect(applicationCheckErrors({ ...checks, eligible: false, confirmed: false, legalName: '   ' }, range))
    .toEqual({ eligible: 'required', confirmed: 'required', legalName: 'required' })
})

test('CAD bounds include zero and both endpoints, excluding unsafe and fractional cents', () => {
  for (const amountCents of [0, 100]) expect(applicationChecksComplete({ ...checks, amountCents }, range)).toBe(true)
  for (const amountCents of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1]) {
    expect(applicationChecksSchema.safeParse({ ...checks, amountCents }).success).toBe(false)
    expect(applicationChecksComplete({ ...checks, amountCents }, {})).toBe(false)
  }
  for (const amountCents of [0, 101])
    expect(applicationCheckErrors({ ...checks, amountCents }, { ...range, minimumCents: 1 })).toEqual({ amountCents: 'range' })
})

test('Portal retains published intake, saved checks and receipt evidence', () => {
  const context = {
    kind: 'opportunity', title: eligibility, opensAt: '2026-01-01T00:00:00Z', closesAt: '2027-01-01T00:00:00Z',
    businessReference: 'Example', supportEmail: 'test@example.org', information: { ...range, eligibility },
  }
  const publication = {
    publicationId: '1', agencyId: '2', contextId: '3', organizationId: '4', context,
    bundles: [], intakePaused: true, applicationRevision: 2,
  }
  expect(publicationSchema.parse(publication)).toEqual(publication)
  const common = { revision: 1, publicationId: '1', applicationChecks: checks, status: null, terminal: false, requestsPending: false }
  const draft = { ...common, id: '5', forms: [], reviewToken: null, submissionId: null, submissionState: 'draft' }
  expect(draftSchema.parse(draft)).toEqual(draft)
  const receipt = { ...common, publicationId: '7', originatingPublicationId: '1', contextRevision: 3, applicationRevision: 2, submissionId: '6', submissionState: 'submitted', context, eligibility, submittedAt: context.opensAt, items: [] }
  expect(receiptSchema.parse(receipt)).toEqual(receipt)
})
