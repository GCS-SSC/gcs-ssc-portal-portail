import { expect, test } from 'bun:test'
import { agreementCategoryPath, agreementFormPath, applicantEndpoint, applicantStatus, answersByForm, bundlePath, followUpsSchema, publicationSchema } from '../app/domain/applicant-business'
import { organizationApi, organizationsSchema } from '../app/domain/applicant-organization'
import { demoLoginAlias } from '../app/domain/identity'
import { createFormDefinition } from '@gcs-ssc-portal-portail/forms'

test('keeps agency scope and encodes organization, agreement and opportunity routes', () => {
  const target = { organizationId: 'org/other', contextId: 'item?part', agencyId: 'agency a' }
  expect(applicantEndpoint({ ...target, subject: 'forecast' }, 'drafts', { after: '1' }))
    .toBe('/api/business/organizations/org%2Fother/agreements/item%3Fpart/subjects/forecast/drafts?after=1&agencyId=agency+a')
  expect(applicantEndpoint({ ...target, agencyId: undefined, subject: 'application' }, 'publication'))
    .toBe('/api/business/organizations/org%2Fother/opportunities/item%3Fpart/publication')
  expect(organizationApi('org/other')).toBe('/api/organizations/org%2Fother')
  expect(organizationsSchema.safeParse([{ id: 'org', name: 'Organization', role: 'administrator' }]).success).toBe(false)
})

test('links each valid published subject to its entry and rejects an unpinned bundle', () => {
  const pin = { formId: 'form/one', revision: 1, definition: createFormDefinition() }
  const context = {
    kind: 'agreement', title: { en: 'Agreement', fr: 'Entente' },
    opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z'
  }
  const base = { publicationId: 'publication', agencyId: 'agency', link: { contextId: 'record', organizationId: 'org' }, context }
  const agreement = publicationSchema.parse({
    ...base, bundles: ['agreement', 'claim', 'forecast'].map(subject => ({ subject, forms: [pin] }))
  })
  const opportunity = publicationSchema.parse({
    ...base, context: { ...context, kind: 'opportunity' }, bundles: [{ subject: 'application', forms: [pin] }]
  })
  expect(agreement.bundles.map(bundle => bundlePath(agreement, bundle)))
    .toEqual(['/agreements/record', '/agreements/record/claims', '/agreements/record/forecasts'])
  expect(agreementFormPath(agreement, pin.formId)).toBe('/agreements/record/forms/form%2Fone')
  expect(agreementCategoryPath(agreement, 'quarterly')).toBe('/agreements/record/form-categories/quarterly')
  expect(applicantEndpoint({ organizationId: 'org', contextId: 'record', subject: 'agreement', formId: pin.formId }, 'publication'))
    .toBe('/api/business/organizations/org/agreements/record/subjects/agreement/publication?formId=form%2Fone')
  expect(publicationSchema.parse({ ...base, bundles: [{ subject: 'agreement', forms: [] }] }).bundles[0]?.forms).toEqual([])
  expect(opportunity.bundles.map(bundle => bundlePath(opportunity, bundle))).toEqual(['/funding/record/apply'])
  expect(publicationSchema.safeParse({ ...base, bundles: [{ subject: 'claim', forms: [] }] }).success).toBe(false)
})

test('preserves exact answers and accepts only complete follow-up events', () => {
  expect(answersByForm([{ formId: 'a', answers: { amount: '0.00', eligible: false, detail: '' } }]))
    .toEqual({ a: { amount: '0.00', eligible: false, detail: '' } })
  const entry = { revision: 1, sequence: 1, createdAt: '2026-01-01T00:00:00Z' }
  const state = { revision: 1, sequence: 1, linkId: 'link', linkRevision: 1, nativeId: null, nativeSubmissionId: null }
  const reply = { action: 'information-reply', threadId: 'thread', requestId: 'question', message: 'A reply' }
  expect(followUpsSchema.safeParse({ ...state, entries: [{ ...entry, payload: reply }] }).success).toBe(true)
  expect(followUpsSchema.safeParse({ ...state, entries: [{ ...entry, payload: { ...reply, requestId: undefined } }] }).success).toBe(false)
  expect(applicantStatus(Object.assign(new Error('Conflict'), { statusCode: 409 }))).toBe(409)
  expect(applicantStatus(new Error('Unknown'))).toBeUndefined()
  expect(applicantStatus(null)).toBeUndefined()
})

test('derives fictional aliases for numeric and named references', () => {
  expect(demoLoginAlias('123')).toBe('demo-123@example.test')
  expect(demoLoginAlias('member')).toBe('member@example.test')
})
