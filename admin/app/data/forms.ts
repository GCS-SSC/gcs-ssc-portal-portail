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

const communityAccess: SurveyDefinition = {
  schemaVersion: 6,
  title: text('Community access project', 'Projet d’accès communautaire'),
  designer: {
    intro: text('Describe your community access project and its planned costs.', 'Décrivez votre projet d’accès communautaire et ses coûts prévus.'),
    privacy: text('Use fictional contact details and documents in this demo.', 'Utilisez des coordonnées et des documents fictifs dans cette démonstration.'),
    confirmation: text('Your community project application has been received in the demo.', 'Votre demande de projet communautaire a été reçue dans la démonstration.'),
    opensOn: '2026-11-01', closesOn: '2027-01-31', saveAndResume: true,
    audience: {
      organizationTypeIds: ['nonprofit'], programIds: ['program-community'], streamIds: ['stream-access'],
      agreementStatus: 'active', agreementOrganizationIds: ['org-community-secretariat'],
    },
  },
  questions: [
    { id: 'q_1', type: 'select', presentation: 'radio', label: text('Will the project take place in Canada?', 'Le projet se déroulera-t-il au Canada?'), required: true,
      options: [{ value: 'yes', label: text('Yes', 'Oui') }, { value: 'no', label: text('No', 'Non') }] },
    { id: 'q_2', type: 'currency', currency: 'CAD', label: text('Requested funding', 'Financement demandé'), required: true,
      rules: [{ kind: 'compare', operator: 'greaterThan', target: { kind: 'value', value: '0' } }] },
    { id: 'q_3', type: 'date', label: text('Proposed start date', 'Date de début proposée'), required: true,
      rules: [{ kind: 'compare', operator: 'greaterThanOrEqual', target: { kind: 'value', value: '2027-01-01' },
        message: text('Choose a start date on or after January 1, 2027 for this intake.', 'Pour cet appel, choisissez une date de début le 1er janvier 2027 ou après.') }] },
    { id: 'q_4', type: 'checkboxes', label: text('Accessibility improvements', 'Améliorations de l’accessibilité'), required: true,
      options: [{ value: 'space', label: text('Physical space', 'Espace physique') }, { value: 'digital', label: text('Digital access', 'Accès numérique') }] },
    { id: 'q_5', type: 'address', label: text('Project site address', 'Adresse du site du projet'), required: false },
    { id: 'q_6', type: 'contact', label: text('Project contact', 'Personne-ressource du projet'), required: false },
    { id: 'q_7', type: 'upload', label: text('Detailed budget', 'Budget détaillé'), required: true, maxFiles: 1, accept: ['.pdf'],
      visibleWhen: { match: 'all', conditions: [{ questionId: 'q_2', operator: 'greaterThan', value: '5000' }, { match: 'any', conditions: [
        { questionId: 'q_4', operator: 'contains', value: 'space' }, { questionId: 'q_12', operator: 'contains', value: 'in_person' },
      ] }] } },
    { id: 'q_8', type: 'attestation', label: text('I attest that the information in this application is accurate.', 'J’atteste que les renseignements dans cette demande sont exacts.'), required: true },
    { id: 'q_9', type: 'repeat', maxItems: 3, label: text('Supporting documents', 'Pièces justificatives'), required: false },
    { id: 'q_10', type: 'upload', label: text('Supporting document', 'Pièce justificative'), required: true, maxFiles: 1 },
    { id: 'q_11', type: 'select', presentation: 'dropdown', label: text('Project region', 'Région du projet'), required: true,
      options: [{ value: 'north', label: text('North', 'Nord') }, { value: 'south', label: text('South', 'Sud') }] },
    { id: 'q_12', type: 'multiselect', label: text('Delivery formats', 'Formats de prestation'), required: false,
      options: [{ value: 'online', label: text('Online', 'En ligne') }, { value: 'in_person', label: text('In person', 'En personne') }] },
  ],
  pages: [
    { id: 'eligibility', title: text('Eligibility', 'Admissibilité'), questionIds: ['q_1'], groups: [], branches: [{
      when: { match: 'all', conditions: [{ questionId: 'q_1', operator: 'equals', value: 'no' }] },
      destination: { kind: 'end', message: text('This funding is for projects in Canada.', 'Ce financement vise les projets au Canada.') },
    }] },
    { id: 'project', title: text('Project details', 'Détails du projet'), questionIds: ['q_2', 'q_3', 'q_4', 'q_11', 'q_12'],
      groups: [{ id: 'project_location', title: text('Location and contacts', 'Lieu et coordonnées'), questionIds: ['q_5'],
        groups: [{ id: 'project_contact', title: text('Project contact', 'Personne-ressource'), questionIds: ['q_6'], groups: [] }] }], branches: [] },
    { id: 'documents', title: text('Documents and attestation', 'Documents et attestation'), questionIds: ['q_7', 'q_9', 'q_8'],
      groups: [{ id: 'extra_files', title: text('Document {{item}}', 'Document {{item}}'), repeatFor: 'q_9', questionIds: ['q_10'], groups: [] }], branches: [] },
  ],
}

export const seedSavedAt = '2026-11-11T12:00:00.000Z'
export const rawFormSeeds = freezeFixture([
  { id: 'form-activity-update', nextQuestionSequence: 7, definition: activity },
  { id: 'form-financial-outlook', nextQuestionSequence: 4, definition: financial },
  { id: 'form-community-access', nextQuestionSequence: 13, definition: communityAccess },
])

export function financialSourceFor(agencyId: string): FinancialConfig & { id: string; reference: string } {
  if (agencyId === 'agency-manual') return financialSource
  return {
    currency: 'CAD', asOf: financialSource.asOf, periodStart: financialSource.periodStart,
    id: `demo-agreement-${agencyId}`,
    reference: `DEMO-${agencyId}`,
    agreementValue: '20000.00', alreadyClaimed: '0.00',
    categories: [{ id: 'delivery', label: text('Service delivery', 'Prestation de services'), subsections: [
      { id: 'staff', label: text('Staff costs', 'Coûts du personnel'), allocatedAmount: '12000.00', alreadyClaimed: '0.00' },
      { id: 'supplies', label: text('Materials and supplies', 'Matériel et fournitures'), allocatedAmount: '8000.00', alreadyClaimed: '0.00' },
    ] }],
  }
}

export const extensionFormSeeds = [
  { id: 'form-extension-activity', nextQuestionSequence: 7, definition: activity },
  { id: 'form-extension-application', nextQuestionSequence: 7, definition: {
    ...activity, title: text('Project application', 'Demande de projet'),
  } },
]

export const manualFormSection = {
  id: 'section-agreement-reporting', streamId: 'manual-stream',
  name: text('Agreement reporting', 'Rapports d’entente'),
}
export const extensionFormSection = {
  id: 'section-extension-reporting', streamId: 'GCS-041-stream',
  name: text('Project reporting', 'Rapports de projet'),
}
export const extensionFormOpportunityId = 'GCS-041-opportunity'
