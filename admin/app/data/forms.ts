import type { FinancialConfig, SurveyDefinition } from '../survey'

const text = (en: string, fr: string) => ({ en, fr })
const financialSourceId = 'gcs-agreement-2026-001'

function freezeFixture<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freezeFixture)
    Object.freeze(value)
  }
  return value
}

export const financialSource = freezeFixture({
  id: financialSourceId,
  gcsOrganizationId: 'gcs-org-1001',
  reference: 'DEMO-GC-2026-001',
  title: text('Community connections', 'Liens communautaires'),
  currency: 'CAD', agreementValue: '125000.00', alreadyClaimed: '25000.00',
  asOf: '2026-11-01T00:00:00.000Z', periodStart: '2026-04',
  categories: [{ id: 'delivery', label: text('Service delivery', 'Prestation de services'), subsections: [
    { id: 'staff', label: text('Staff costs', 'Coûts du personnel'), allocatedAmount: '75000.00', alreadyClaimed: '15000.00' },
    { id: 'supplies', label: text('Materials and supplies', 'Matériel et fournitures'), allocatedAmount: '50000.00', alreadyClaimed: '10000.00' },
  ] }],
} satisfies FinancialConfig & { id: string; gcsOrganizationId: string; reference: string; title: { en: string; fr: string } })

const activity: SurveyDefinition = {
  schemaVersion: 6,
  title: text('Activity update', 'Mise à jour des activités'),
  attachments: { enabled: true },
  questions: [
    { id: 'q_1', type: 'text', label: text('Project name', 'Nom du projet'), required: true, maxLength: 200 },
    { id: 'q_2', type: 'textarea', label: text('Describe your progress', 'Décrivez vos progrès'), required: true, maxLength: 2000 },
    { id: 'q_3', type: 'select', label: text('Are partners involved?', 'Des partenaires participent-ils?'), required: true,
      options: [{ value: 'yes', label: text('Yes', 'Oui') }, { value: 'no', label: text('No', 'Non') }] },
    { id: 'q_4', type: 'textarea', label: text('Describe the partnership', 'Décrivez le partenariat'), required: true, maxLength: 2000,
      visibleWhen: { match: 'all', conditions: [{ questionId: 'q_3', operator: 'equals', value: 'yes' }] } },
    { id: 'q_5', type: 'repeat', label: text('Project contacts', 'Personnes-ressources du projet'), required: false, maxItems: 3 },
    { id: 'q_6', type: 'text', label: text('Contact name', 'Nom de la personne-ressource'), required: true, maxLength: 200 },
  ],
  pages: [{ id: 'details', title: text('Activity update', 'Mise à jour des activités'),
    questionIds: ['q_1', 'q_2', 'q_3', 'q_4', 'q_5'],
    groups: [{ id: 'group_q_5', title: text('Contact {{item}}', 'Personne-ressource {{item}}'), repeatFor: 'q_5', questionIds: ['q_6'], groups: [] }],
    branches: [] }],
}

function sourceConfig(cadence: 'monthly' | 'quarterly'): FinancialConfig {
  return {
    currency: financialSource.currency, agreementValue: financialSource.agreementValue,
    alreadyClaimed: financialSource.alreadyClaimed, asOf: financialSource.asOf,
    periodStart: financialSource.periodStart, cadence, balanceEnforcement: 'mandatory',
    categories: structuredClone(financialSource.categories),
  }
}

const financial: SurveyDefinition = {
  schemaVersion: 6,
  title: text('Progress and financial outlook', 'Progrès et perspectives financières'),
  attachments: { enabled: true },
  questions: [
    { id: 'q_1', type: 'textarea', label: text('Describe this reporting period', 'Décrivez cette période de rapport'), required: true, maxLength: 2000 },
    { id: 'q_2', type: 'claim', label: text('Eligible expenditures', 'Dépenses admissibles'), required: false, config: sourceConfig('monthly') },
    { id: 'q_3', type: 'forecast', label: text('Expected expenditures', 'Dépenses prévues'), required: false, config: sourceConfig('quarterly') },
  ],
  pages: [{ id: 'details', title: text('Progress and financial outlook', 'Progrès et perspectives financières'),
    questionIds: ['q_1', 'q_2', 'q_3'], groups: [], branches: [] }],
}

export const seedSavedAt = '2026-11-11T12:00:00.000Z'
export const rawFormSeeds = freezeFixture([
  { id: 'form-activity-update', nextQuestionSequence: 7, definition: activity },
  { id: 'form-financial-outlook', nextQuestionSequence: 4, definition: financial },
])
