import type { Opportunity } from './funding'
import { surveySchema } from '../survey/vendor/model'
import type { SurveyDefinition } from '../survey/vendor/model'
import type { AttachmentMetadata, SurveyAnswers } from '../survey'

const text = (en: string, fr: string) => ({ en, fr })

// Stable simulated date so the open, upcoming, and closed examples stay testable.
export const designedFormDemoDate = '2026-12-01'
export const designedOrganizationTypes = {
  nonprofit: text('Non-profit organization', 'Organisme sans but lucratif'),
  municipality: text('Municipal government', 'Administration municipale'),
  indigenous: text('Indigenous organization', 'Organisation autochtone'),
  government: text('Government organization', 'Organisme gouvernemental')
}

const maple = { id: 'org-maple', type: 'nonprofit' as const, name: text('Maple Community Collective', 'Collectif communautaire Maple'), programs: ['program-community'], streams: ['stream-access'] }
const harbour = { id: 'org-harbour', type: 'municipality' as const, name: text('Harbour Township', 'Municipalité de Harbour'), programs: ['program-community'], streams: ['stream-access'] }
const cedar = { id: 'org-cedar', type: 'indigenous' as const, name: text('Cedar Learning Council', 'Conseil d’apprentissage Cedar'), programs: ['program-digital'], streams: ['stream-equipment'] }

type DemoApplicantOrganization = typeof maple | typeof harbour | typeof cedar
const organizations: Record<string, DemoApplicantOrganization> = {
  'person-alex': maple,
  'person-taylor': maple,
  'person-sam': harbour,
  'person-jules': cedar,
  'person-river': cedar
}
export function designedFormOrganization(personId: string) {
  return organizations[personId] ?? maple
}

export const designedFormAgreements = [
  { recipientId: maple.id, programId: 'program-community', streamId: 'stream-access', counterpartId: 'org-community-secretariat', counterpartType: 'government', status: 'active' },
  { recipientId: harbour.id, programId: 'program-community', streamId: 'stream-access', counterpartId: 'org-community-secretariat', counterpartType: 'government', status: 'inactive' },
  { recipientId: cedar.id, programId: 'program-digital', streamId: 'stream-equipment', counterpartId: 'org-digital-office', counterpartType: 'government', status: 'active' }
] as const

const options = (records: [string, string, string][]) => records.map(([value, en, fr]) => ({ value, label: text(en, fr) }))
const question = (id: string, en: string, fr: string, required = false) => ({ id, label: text(en, fr), required })

const main = surveySchema.parse({
  schemaVersion: 6,
  title: text('Community access project', 'Projet d’accès communautaire'),
  submissionTitleQuestionId: 'projectName',
  designer: {
    intro: text('Tell us about your project, who it serves, and where the activities will take place.', 'Décrivez votre projet, les personnes qu’il vise et les lieux où se dérouleront les activités.'),
    privacy: text('This demonstration uses information only in this browser. Use fictional names, addresses, and documents.', 'Cette démonstration utilise les renseignements uniquement dans ce navigateur. Utilisez des noms, des adresses et des documents fictifs.'),
    confirmation: text('Thank you. Your community access project has been received in this simulation.', 'Merci. Votre projet d’accès communautaire a été reçu dans cette simulation.'),
    saveAndResume: true,
    opensOn: '2026-11-16', closesOn: '2027-03-31',
    audience: { organizationTypeIds: ['nonprofit'], programIds: ['program-community'], streamIds: ['stream-access'], agreementStatus: 'active', agreementOrganizationIds: ['org-community-secretariat'] }
  },
  questions: [
    { ...question('projectName', 'Project name', 'Nom du projet', true), type: 'text', maxLength: 150 },
    { ...question('eligible', 'Will the project take place in Canada?', 'Le projet aura-t-il lieu au Canada?', true), type: 'select', presentation: 'radio', options: options([['yes', 'Yes', 'Oui'], ['no', 'No', 'Non']]) },
    { ...question('deliveryMode', 'Delivery mode', 'Mode de prestation', true), type: 'select', presentation: 'dropdown', options: options([['onsite', 'In person', 'En personne'], ['remote', 'Online only', 'En ligne seulement']]) },
    { ...question('services', 'Proposed services', 'Services proposés', true), type: 'checkboxes', options: options([['training', 'Training', 'Formation'], ['equipment', 'Equipment loans', 'Prêts d’équipement']]), rules: [{ kind: 'count', min: 1 }] },
    { ...question('regions', 'Regions served', 'Régions desservies'), type: 'multiselect', options: options([['atlantic', 'Atlantic Canada', 'Canada atlantique'], ['north', 'Northern Canada', 'Nord du Canada'], ['central', 'Central Canada', 'Centre du Canada']]) },
    { ...question('requested', 'Funding requested (CAD)', 'Financement demandé (CAD)', true), type: 'currency', currency: 'CAD' },
    { ...question('startDate', 'Proposed start date', 'Date de début proposée', true), type: 'date', rules: [{ kind: 'compare', operator: 'greaterThanOrEqual', target: { kind: 'value', value: '2027-01-01' },
        message: text('Choose a start date on or after January 1, 2027 for this intake.', 'Pour cet appel, choisissez une date de début le 1er janvier 2027 ou après.') }] },
    { ...question('site', 'Project site address', 'Adresse du lieu du projet', true), type: 'address' },
    { ...question('contact', 'Lead contact', 'Personne-ressource principale'), type: 'contact' },
    { ...question('partners', 'Supporting partners', 'Partenaires d’appui'), type: 'repeat', maxItems: 3 },
    { ...question('partnerName', 'Partner name', 'Nom du partenaire', true), type: 'text', maxLength: 150 },
    { ...question('partnerLetter', 'Partner letter', 'Lettre du partenaire'), type: 'upload', accept: ['.pdf'], maxFiles: 1 },
    { ...question('projectPlan', 'Project plan', 'Plan du projet'), type: 'upload', accept: ['.pdf'], maxFiles: 1 },
    { ...question('trainingDetails', 'Describe the in-person training', 'Décrivez la formation en personne', true), type: 'textarea', maxLength: 800,
      visibleWhen: { match: 'all', conditions: [{ questionId: 'deliveryMode', operator: 'equals', value: 'onsite' }, { match: 'any', conditions: [
        { questionId: 'services', operator: 'contains', value: 'training' }, { questionId: 'regions', operator: 'contains', value: 'north' },
      ] }] } },
    { ...question('attestation', 'I confirm that this information is accurate.', 'Je confirme que ces renseignements sont exacts.', true), type: 'attestation' }
  ],
  pages: [
    { id: 'screening', title: text('Project and eligibility', 'Projet et admissibilité'), questionIds: ['projectName', 'eligible', 'deliveryMode', 'services', 'regions'], groups: [],
      branches: [
        { when: { match: 'all', conditions: [{ questionId: 'eligible', operator: 'equals', value: 'no' }] }, destination: { kind: 'end', message: text('This opportunity is for projects delivered in Canada.', 'Cette occasion vise les projets réalisés au Canada.') } },
        { when: { match: 'all', conditions: [{ questionId: 'deliveryMode', operator: 'equals', value: 'remote' }] }, destination: { kind: 'page', pageId: 'documents' } }
      ] },
    { id: 'onsite', title: text('In-person delivery', 'Prestation en personne'), questionIds: [], branches: [], groups: [
      { id: 'siteSection', title: text('Delivery site', 'Lieu de prestation'), questionIds: ['site'], groups: [
        { id: 'contactSubsection', title: text('Contact at the site', 'Personne-ressource sur place'), questionIds: ['contact', 'trainingDetails'], groups: [] }
      ] }
    ] },
    { id: 'documents', title: text('Budget and documents', 'Budget et documents'), questionIds: ['requested', 'startDate', 'projectPlan', 'partners'], branches: [], groups: [
      { id: 'partnerGroup', title: text('Partner {{item}}', 'Partenaire {{item}}'), repeatFor: 'partners', questionIds: ['partnerName', 'partnerLetter'], groups: [] }
    ] },
    { id: 'declaration', title: text('Declaration', 'Déclaration'), questionIds: ['attestation'], groups: [], branches: [] }
  ]
})

function example(en: string, fr: string, designer: NonNullable<typeof main.designer>) {
  return surveySchema.parse({
    schemaVersion: 6, title: text(en, fr), designer: { ...main.designer, ...designer, audience: designer.audience },
    submissionTitleQuestionId: 'summary',
    questions: [{ ...question('summary', 'Short project description', 'Brève description du projet', true), type: 'textarea', maxLength: 800 }],
    pages: [{ id: 'proposal', title: text('Project details', 'Détails du projet'), questionIds: ['summary'], branches: [], groups: [] }]
  })
}

export const designedFundingForms = {
  'designed-community-access': main,
  'designed-harbour-renewal': example('Harbour service renewal', 'Renouvellement des services de Harbour', {
    opensOn: '2026-11-01', closesOn: '2027-02-01', saveAndResume: false,
    intro: text('Renew an inactive agreement with the Community Programs Secretariat.', 'Renouvelez une entente inactive avec le Secrétariat des programmes communautaires.'),
    confirmation: text('Your renewal request was recorded in the demo.', 'Votre demande de renouvellement a été enregistrée dans la démonstration.'),
    audience: { organizationIds: [harbour.id], agreementStatus: 'inactive', agreementOrganizationTypeIds: ['government'] }
  }),
  'designed-learning-upcoming': example('Cedar learning expansion', 'Expansion de l’apprentissage Cedar', {
    opensOn: '2027-01-10', closesOn: '2027-04-30',
    intro: text('Plan a future expansion of community learning services.', 'Planifiez l’expansion future des services d’apprentissage communautaires.'),
    audience: { organizationTypeIds: ['indigenous'], programIds: ['program-digital'] }
  }),
  'designed-outreach-closed': example('Community outreach intake', 'Appel de projets de mobilisation communautaire', {
    opensOn: '2026-08-01', closesOn: '2026-09-30',
    intro: text('Support an outreach project for your neighbourhood.', 'Soutenez un projet de mobilisation dans votre quartier.'),
    confirmation: text('Your outreach application was received in the demo.', 'Votre demande de mobilisation a été reçue dans la démonstration.')
  })
}
export const designedAgreementId = 'community-connections'
export const designedAgreementFormId = 'designed-agreement-checkin'
const agreementCheckIn = surveySchema.parse({
  schemaVersion: 6,
  title: text('Community connections progress check-in', 'Point d’avancement des liens communautaires'),
  submissionTitleQuestionId: 'activity',
  designer: {
    intro: text('Tell us how the current agreement activities are progressing.', 'Indiquez comment progressent les activités de l’entente en cours.'),
    privacy: main.designer?.privacy,
    confirmation: text('Your agreement check-in was received in this simulation.', 'Votre point d’avancement de l’entente a été reçu dans cette simulation.'),
    saveAndResume: true, opensOn: '2026-11-16', closesOn: '2027-03-31',
    audience: { organizationIds: [maple.id], programIds: ['program-community'], streamIds: ['stream-access'], agreementStatus: 'active', agreementOrganizationIds: ['org-community-secretariat'] }
  },
  questions: [
    { ...question('activity', 'Activity name', 'Nom de l’activité', true), type: 'text', maxLength: 150 },
    { ...question('progress', 'Describe the activity so far', 'Décrivez l’activité jusqu’à présent', true), type: 'textarea', maxLength: 800 },
    { ...question('nextMilestone', 'Next milestone date', 'Date de la prochaine étape'), type: 'date' }
  ],
  pages: [
    { id: 'activities', title: text('Activity progress', 'Avancement des activités'), questionIds: ['activity', 'progress'], branches: [], groups: [] },
    { id: 'nextSteps', title: text('Next steps', 'Prochaines étapes'), questionIds: ['nextMilestone'], branches: [], groups: [] }
  ]
})
export function designedAgreementForm(id: string) {
  return id === designedAgreementFormId ? agreementCheckIn : undefined
}

export function designedFundingForm(id: string) {
  return Object.entries(designedFundingForms).find(([key]) => key === id)?.[1]
}
export const designedOpportunities = Object.entries(designedFundingForms).map(([id, form]): Opportunity => ({
  id, title: form.title, description: form.designer?.intro ?? form.title,
  objectives: [form.title],
  applicants: id === 'designed-harbour-renewal' ? ['municipality'] : id === 'designed-learning-upcoming' ? ['indigenous'] : id === 'designed-community-access' ? ['nonprofit'] : ['nonprofit', 'municipality', 'indigenous'],
  regions: ['canada'], funder: 'community', minimum: 5000, maximum: 50000,
  opens: form.designer?.opensOn ?? designedFormDemoDate,
  closes: form.designer?.closesOn ?? designedFormDemoDate,
  closed: !!form.designer?.closesOn && form.designer.closesOn < designedFormDemoDate
}))

export const designedApplicationExamples: {
  personId: string
  opportunityId: string
  definition: SurveyDefinition
  pageId?: string
  answers: SurveyAnswers
  attachments: AttachmentMetadata[]
  submittedAt: string | null
}[] = [
  { personId: 'person-alex', opportunityId: 'designed-community-access', definition: main, pageId: 'documents',
    answers: { projectName: 'Maple lending library', eligible: 'yes', deliveryMode: 'remote', services: '["equipment"]', requested: '18000' },
    attachments: [], submittedAt: null },
  { personId: 'person-taylor', opportunityId: 'designed-community-access', definition: main, pageId: 'onsite',
    answers: {
      projectName: 'Maple training studio', eligible: 'yes', deliveryMode: 'onsite', services: '["training"]',
      site: JSON.stringify({ street1: '20 Example Avenue', city: 'Ottawa', country: 'ca', subdivision: 'ON', postalCode: 'K1A 0A1', mainPhone: '6135550100', federalRidingId: '35075' }),
      contact: JSON.stringify({ name: 'Avery Dubois', jobTitleEn: 'Coordinator', jobTitleFr: 'Coordonnateur', language: 'eng', email: 'avery@example.test', primaryAccount: 'yes' })
    },
    attachments: [], submittedAt: null },
  { personId: 'person-alex', opportunityId: designedAgreementFormId, definition: agreementCheckIn, pageId: 'nextSteps',
    answers: { activity: 'Neighbourhood drop-in sessions', progress: 'Two fictional sessions have taken place.' },
    attachments: [], submittedAt: null },
  { personId: 'person-alex', opportunityId: 'designed-outreach-closed', definition: designedFundingForms['designed-outreach-closed'],
    answers: { summary: 'Fictional outreach workshops for neighbourhood groups.' }, attachments: [], submittedAt: '2026-09-14T16:00:00.000Z' }
]
