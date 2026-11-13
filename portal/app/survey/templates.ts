import type { SurveyDefinition, SurveyQuestion } from './vendor/model'
import type { FinancialConfig } from './vendor/financial'

const t = (en: string, fr: string) => ({ en, fr })
export function demoFinancialConfig(cadence: 'monthly' | 'quarterly' = 'monthly'): FinancialConfig {
  return { cadence, currency: 'CAD', agreementValue: '125000.00', alreadyClaimed: '25000.00',
    asOf: '2026-11-01T00:00:00.000Z', periodStart: '2026-04', balanceEnforcement: 'mandatory',
    categories: [{ id: 'delivery', label: t('Program delivery', 'Prestation du programme'), subsections: [
      { id: 'staff', label: t('Staff costs', 'Coûts du personnel'), allocatedAmount: '75000.00', alreadyClaimed: '15000.00' },
      { id: 'supplies', label: t('Materials and supplies', 'Matériel et fournitures'), allocatedAmount: '50000.00', alreadyClaimed: '10000.00' }
    ] }]
  }
}
export function formDefinition(title: { en: string; fr: string }, questions: SurveyQuestion[]): SurveyDefinition {
  return { schemaVersion: 6, title, attachments: { enabled: true }, questions,
    pages: [{ id: 'details', title, questionIds: questions.map(question => question.id), groups: [], branches: [] }] }
}
export function createDemoForms(): { id: string; definition: SurveyDefinition }[] {
  const application: SurveyDefinition = {
    schemaVersion: 6, title: t('Project information', 'Renseignements sur le projet'), attachments: { enabled: true },
    questions: [
      { id: 'projectName', type: 'text', label: t('Project name', 'Nom du projet'), required: true, maxLength: 200 },
      { id: 'summary', type: 'textarea', label: t('What will your project achieve?', 'Quels sont les objectifs de votre projet?'), required: true, maxLength: 2000 },
      { id: 'partners', type: 'select', label: t('Will you work with partners?', 'Travaillerez-vous avec des partenaires?'), required: true,
        options: [{ value: 'yes', label: t('Yes', 'Oui') }, { value: 'no', label: t('No', 'Non') }] },
      { id: 'partnerDetails', type: 'textarea', label: t('Describe the partnership', 'Décrivez le partenariat'), required: true, maxLength: 2000,
        visibleWhen: { match: 'all', conditions: [{ questionId: 'partners', operator: 'equals', value: 'yes' }] } },
      { id: 'contacts', type: 'repeat', label: t('Project contacts', 'Personnes-ressources du projet'), required: true, maxItems: 5 },
      { id: 'contactName', type: 'text', label: t('Full name', 'Nom complet'), required: true, maxLength: 200 },
      { id: 'contactEmail', type: 'email', label: t('Email address', 'Adresse courriel'), required: true }
    ],
    pages: [{ id: 'details', title: t('Project details', 'Détails du projet'), questionIds: ['projectName', 'summary', 'partners', 'partnerDetails', 'contacts'],
      groups: [{ id: 'contactGroup', title: t('Contact {{item}}', 'Personne-ressource {{item}}'), repeatFor: 'contacts', questionIds: ['contactName', 'contactEmail'], groups: [] }], branches: [] }]
  }
  const claim = formDefinition(t('Progress and expenditures', 'Progrès et dépenses'), [
    { id: 'progress', type: 'textarea', label: t('Describe progress this period', 'Décrivez les progrès de cette période'), required: true, maxLength: 2000 },
    { id: 'expenditures', type: 'claim', label: t('Eligible expenditures', 'Dépenses admissibles'), required: true, config: demoFinancialConfig() }
  ])
  const forecast = (cadence: 'monthly' | 'quarterly') => formDefinition(t('Plans and financial outlook', 'Plans et perspectives financières'), [
    { id: 'plans', type: 'textarea', label: t('Describe your plans', 'Décrivez vos plans'), required: true, maxLength: 2000 },
    { id: 'outlook', type: 'forecast', label: t('Expected expenditures', 'Dépenses prévues'), required: true, config: demoFinancialConfig(cadence) }
  ])
  return [{ id: 'project', definition: application }, { id: 'progress', definition: claim },
    { id: 'outlook-monthly', definition: forecast('monthly') }, { id: 'outlook-quarterly', definition: forecast('quarterly') }]
}
