import { describe, expect, test } from 'bun:test'
import { canonicalCurrencyInput, displayCurrencyInput, invalidCurrencyInput } from '@gcs-ssc-portal-portail/forms/money'
import { resolveSurvey, surveySchema, validateAnswers } from '@gcs-ssc-portal-portail/forms'

const text = (en: string, fr: string) => ({ en, fr })
const options = (records: [string, string, string][]) => records.map(([value, en, fr]) => ({ value, label: text(en, fr) }))
const question = (id: string, en: string, fr: string, required = false) => ({ id, label: text(en, fr), required })

const definition = surveySchema.parse({
  schemaVersion: 6,
  title: text('Application', 'Demande'),
  questions: [
    { ...question('projectName', 'Project name', 'Nom du projet', true), type: 'text', maxLength: 150 },
    { ...question('eligible', 'Will the project take place in Canada?', 'Le projet aura-t-il lieu au Canada?', true), type: 'select', presentation: 'radio', options: options([['yes', 'Yes', 'Oui'], ['no', 'No', 'Non']]) },
    { ...question('deliveryMode', 'Delivery mode', 'Mode de prestation', true), type: 'select', presentation: 'dropdown', options: options([['onsite', 'In person', 'En personne'], ['remote', 'Online only', 'En ligne seulement']]) },
    { ...question('services', 'Proposed services', 'Services proposés', true), type: 'checkboxes', options: options([['training', 'Training', 'Formation'], ['coaching', 'Coaching', 'Accompagnement']]), rules: [{ kind: 'count', min: 1 }] },
    { ...question('site', 'Site', 'Lieu', true), type: 'text' },
    { ...question('requestedAmount', 'Funding requested', 'Financement demandé', true), type: 'currency', currency: 'CAD' },
    { ...question('trainingDetails', 'Describe the in-person training', 'Décrivez la formation en personne', true), type: 'textarea', maxLength: 800,
      visibleWhen: { match: 'all', conditions: [{ questionId: 'deliveryMode', operator: 'equals', value: 'onsite' }, { match: 'any', conditions: [
        { questionId: 'services', operator: 'contains', value: 'training' }, { questionId: 'services', operator: 'contains', value: 'coaching' },
      ] }] } },
    { ...question('attestation', 'I confirm that this information is accurate.', 'Je confirme que ces renseignements sont exacts.', true), type: 'attestation' }
  ],
  pages: [
    { id: 'screening', title: text('Project and eligibility', 'Projet et admissibilité'), questionIds: ['projectName', 'eligible', 'deliveryMode', 'services'], groups: [],
      branches: [
        { when: { match: 'all', conditions: [{ questionId: 'eligible', operator: 'equals', value: 'no' }] }, destination: { kind: 'end', message: text('This opportunity is for projects delivered in Canada.', 'Cette occasion vise les projets réalisés au Canada.') } },
        { when: { match: 'all', conditions: [{ questionId: 'deliveryMode', operator: 'equals', value: 'remote' }] }, destination: { kind: 'page', pageId: 'documents' } }
      ] },
    { id: 'onsite', title: text('Site', 'Lieu'), questionIds: ['site'], branches: [], groups: [] },
    { id: 'documents', title: text('Details', 'Détails'), questionIds: ['trainingDetails', 'requestedAmount'], branches: [], groups: [] },
    { id: 'declaration', title: text('Declaration', 'Déclaration'), questionIds: ['attestation'], groups: [], branches: [] }
  ]
})

describe('funding form definitions', () => {
  test('validates a saved application after restoring the published definition', () => {
    const restored = surveySchema.parse(JSON.parse(JSON.stringify(definition)))
    const answers = { eligible: 'yes', deliveryMode: 'remote', services: '["training"]', attestation: 'yes' }
    expect(validateAnswers(restored, answers)).toMatchObject({ projectName: 'required', requestedAmount: 'required' })
    expect(validateAnswers(restored, { ...answers, projectName: 'Learning workshops', requestedAmount: '12000' })).toEqual({})
  })

  test('takes the correct branch, validates compound visibility, and keeps an early exit distinct from review', () => {
    const onsite = { eligible: 'yes', deliveryMode: 'onsite', services: '["training"]' }
    const remote = { ...onsite, deliveryMode: 'remote', site: 'previous answer' }
    expect(resolveSurvey(definition, onsite).pages.map(page => page.id)).toEqual(['screening', 'onsite', 'documents', 'declaration'])
    expect(validateAnswers(definition, onsite)).toMatchObject({ trainingDetails: 'required', attestation: 'required' })
    const route = resolveSurvey(definition, remote)
    expect(route.pages.map(page => page.id)).toEqual(['screening', 'documents', 'declaration'])
    expect(route.answers.site).toBeUndefined()
    expect(validateAnswers(definition, remote).trainingDetails).toBeUndefined()
    const exited = resolveSurvey(definition, { ...remote, eligible: 'no' })
    expect(exited.pages.map(page => page.id)).toEqual(['screening'])
    expect(exited.ending?.en).toContain('Canada')
  })

  test('the requested amount interprets separators using the selected language', () => {
    expect(canonicalCurrencyInput('25,25256', 'en')).toBe('2525256')
    expect(canonicalCurrencyInput('25,25256', 'fr')).toBe('25.25')
    expect(canonicalCurrencyInput('34,553.43', 'en')).toBe('34553.43')
    expect(canonicalCurrencyInput('34\u202f553,43 $', 'fr')).toBe('34553.43')
    expect(canonicalCurrencyInput('1,999', 'fr')).toBe('2')
    expect(displayCurrencyInput('2525256', 'en')).toBe('$2,525,256')
    expect(displayCurrencyInput('25.25', 'fr')).toBe('25,25\u00a0$')
    for (const input of ['25.25256', '25.25', '23,586,55.33']) {
      const stored = canonicalCurrencyInput(input, 'fr')
      expect(invalidCurrencyInput(stored)).toBe(true)
      expect(displayCurrencyInput(stored, 'fr')).toBe(input)
      expect(validateAnswers(definition, { requestedAmount: stored })).toMatchObject({ requestedAmount: 'number' })
    }
    expect(invalidCurrencyInput(canonicalCurrencyInput('23,586,55.33', 'en'))).toBe(true)
  })
})
