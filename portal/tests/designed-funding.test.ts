import { describe, expect, test } from 'bun:test'
import { designedAvailability } from '../app/domain/designed-funding'
import { designedFundingForms, designedApplicationExamples } from '../app/fixtures/designed-forms'
import { resolveSurvey, surveySchema, validateAnswers } from '../app/survey'

const main = designedFundingForms['designed-community-access']
const renewal = designedFundingForms['designed-harbour-renewal']
const upcoming = designedFundingForms['designed-learning-upcoming']
const closed = designedFundingForms['designed-outreach-closed']

describe('designed funding forms', () => {
  test('enforces recipient type, program, stream and active agreement on the inclusive date window', () => {
    expect(designedAvailability(main, 'person-alex', '2026-11-15')).toBe('upcoming')
    expect(designedAvailability(main, 'person-alex', '2026-11-16')).toBe('available')
    expect(designedAvailability(main, 'person-alex', '2027-03-31')).toBe('available')
    expect(designedAvailability(main, 'person-alex', '2027-04-01')).toBe('closed')
    expect(designedAvailability(main, 'person-sam')).toBe('ineligible')
    expect(designedAvailability(main, 'person-jules')).toBe('ineligible')
    expect(designedAvailability(upcoming, 'person-jules')).toBe('upcoming')
    expect(designedAvailability(closed, 'person-alex')).toBe('closed')
  })

  test('distinguishes an inactive matching agreement from no matching agreement', () => {
    expect(designedAvailability(renewal, 'person-sam')).toBe('available')
    expect(designedAvailability(renewal, 'person-alex')).toBe('ineligible')
    const standalone = surveySchema.parse({
      ...renewal,
      designer: { ...renewal.designer, audience: { agreementStatus: 'none', agreementOrganizationIds: ['org-community-secretariat'] } }
    })
    expect(designedAvailability(standalone, 'person-sam')).toBe('ineligible')
    expect(designedAvailability(standalone, 'person-jules')).toBe('available')
  })

  test('takes the correct branch, validates compound visibility, and keeps an early exit distinct from review', () => {
    const onsite = { eligible: 'yes', deliveryMode: 'onsite', services: '["training"]' }
    const remote = { ...onsite, deliveryMode: 'remote', site: 'previous answer' }
    expect(resolveSurvey(main, onsite).pages.map(page => page.id)).toEqual(['screening', 'onsite', 'documents', 'declaration'])
    expect(validateAnswers(main, onsite)).toMatchObject({ trainingDetails: 'required', attestation: 'required' })
    const route = resolveSurvey(main, remote)
    expect(route.pages.map(page => page.id)).toEqual(['screening', 'documents', 'declaration'])
    expect(route.answers.site).toBeUndefined()
    expect(validateAnswers(main, remote).trainingDetails).toBeUndefined()
    const exited = resolveSurvey(main, { ...remote, eligible: 'no' })
    expect(exited.pages.map(page => page.id)).toEqual(['screening'])
    expect(exited.ending?.en).toContain('Canada')
  })

  test('seeded drafts keep the published definition and a reachable resume page', () => {
    for (const draft of designedApplicationExamples) {
      expect(surveySchema.safeParse(JSON.parse(JSON.stringify(draft.definition))).success).toBe(true)
      if (draft.pageId) expect(resolveSurvey(draft.definition, draft.answers).pages.some(page => page.id === draft.pageId)).toBe(true)
    }
  })
})
