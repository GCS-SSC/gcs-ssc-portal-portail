import type { SurveyDefinition, SurveyQuestion } from '../survey/vendor/model'
import { surveySchema } from '../survey/vendor/model'
import { designedFundingForm, designedOpportunities } from './designed-forms'

const t = (en: string, fr: string) => ({ en, fr })

export const applicantTypes = {
  nonprofit: t('Non-profit organizations', 'Organismes sans but lucratif'),
  municipality: t('Municipal governments', 'Administrations municipales'),
  indigenous: t('Indigenous organizations', 'Organisations autochtones')
}
export const regions = {
  canada: t('Canada-wide', 'À l’échelle du Canada'),
  atlantic: t('Atlantic Canada', 'Canada atlantique'),
  north: t('Northern Canada', 'Nord du Canada')
}

export type Opportunity = {
  id: string
  title: ReturnType<typeof t>
  description: ReturnType<typeof t>
  objectives: ReturnType<typeof t>[]
  applicants: (keyof typeof applicantTypes)[]
  regions: (keyof typeof regions)[]
  funder: keyof typeof funders
  minimum: number
  maximum: number
  opens: string
  closes: string
  closed: boolean
}

export const funders = {
  community: t('Community Programs Secretariat', 'Secrétariat des programmes communautaires'),
  digital: t('Digital Inclusion Office', 'Bureau de l’inclusion numérique')
}

export const amountBands = [
  { id: 'up-to-50k', ceiling: 50000, label: t('$50,000 or less', '50 000 $ ou moins') },
  { id: '50k-to-100k', ceiling: 100000, label: t('Over $50,000 to $100,000', 'Plus de 50 000 $ jusqu’à 100 000 $') },
  { id: 'over-100k', ceiling: Infinity, label: t('Over $100,000', 'Plus de 100 000 $') }
]

export const opportunities: Opportunity[] = [
  {
    id: 'inclusive-communities',
    title: t('Inclusive Communities Fund', 'Fonds pour des communautés inclusives'),
    description: t('Funding for local projects that make community spaces, services and programs more accessible to people with disabilities.', 'Financement de projets locaux qui rendent les espaces, les services et les programmes communautaires plus accessibles aux personnes handicapées.'),
    objectives: [
      t('Remove barriers to participating in community programs.', 'Éliminer les obstacles à la participation aux programmes communautaires.'),
      t('Involve people with disabilities in project planning.', 'Faire participer les personnes handicapées à la planification des projets.')
    ],
    applicants: ['nonprofit', 'municipality', 'indigenous'], regions: ['canada'],
    minimum: 10000, maximum: 150000, funder: 'community', opens: '2026-11-02', closes: '2027-03-31', closed: false
  },
  {
    id: 'digital-access',
    title: t('Digital Access Partnerships', 'Partenariats pour l’accès numérique'),
    description: t('Funding for community partnerships that provide hands-on digital learning, shared equipment and help accessing online services.', 'Financement de partenariats communautaires qui offrent une formation numérique pratique, de l’équipement partagé et de l’aide pour accéder aux services en ligne.'),
    objectives: [t('Expand access to digital services and training.', 'Élargir l’accès aux services et à la formation numériques.')],
    applicants: ['nonprofit', 'indigenous'], regions: ['atlantic', 'north'],
    minimum: 5000, maximum: 100000, funder: 'digital', opens: '2026-11-16', closes: '2027-06-30', closed: false
  },
  {
    id: 'community-innovation',
    title: t('Community Innovation Pilot', 'Projet pilote d’innovation communautaire'),
    description: t('A pilot intake for projects testing new ways to deliver local community services.', 'Un appel de projets pilote pour mettre à l’essai de nouvelles façons d’offrir des services communautaires locaux.'),
    objectives: [t('Test a new approach to delivering local services.', 'Mettre à l’essai une nouvelle approche de prestation de services locaux.')],
    applicants: ['municipality', 'nonprofit'], regions: ['atlantic'],
    minimum: 5000, maximum: 50000, funder: 'community', opens: '2026-08-01', closes: '2026-09-30', closed: true
  }
]

export const archivedApplicationExamples = [
  { id: 'library-outreach', title: t('Library Outreach Fund', 'Fonds de rayonnement des bibliothèques'), project: 'Pop-up library visits', description: t('Bring library services to underserved neighbourhoods.', 'Offrir des services de bibliothèque dans les quartiers mal desservis.') },
  { id: 'volunteer-training', title: t('Volunteer Training Fund', 'Fonds de formation des bénévoles'), project: 'Volunteer mentor training', description: t('Train volunteers to mentor new community members.', 'Former des bénévoles pour accompagner les nouveaux membres de la collectivité.') },
  { id: 'community-gardens', title: t('Community Gardens Fund', 'Fonds des jardins communautaires'), project: 'Accessible garden plots', description: t('Build accessible growing spaces for local residents.', 'Aménager des espaces de jardinage accessibles pour les résidents.') },
  { id: 'youth-arts', title: t('Youth Arts Fund', 'Fonds des arts pour les jeunes'), project: 'After-school arts studio', description: t('Offer free arts workshops to young people.', 'Offrir des ateliers d’art gratuits aux jeunes.') },
  { id: 'public-spaces', title: t('Public Spaces Fund', 'Fonds des espaces publics'), project: 'Neighbourhood gathering space', description: t('Improve shared outdoor gathering spaces.', 'Améliorer les espaces de rencontre extérieurs partagés.') },
  { id: 'language-support', title: t('Community Language Fund', 'Fonds linguistique communautaire'), project: 'Community conversation groups', description: t('Create welcoming spaces to practise a new language.', 'Créer des espaces accueillants pour pratiquer une nouvelle langue.') },
  { id: 'skills-exchange', title: t('Local Skills Exchange Fund', 'Fonds d’échange de compétences locales'), project: 'Community repair workshops', description: t('Share practical repair skills through local workshops.', 'Partager des compétences pratiques en réparation lors d’ateliers locaux.') },
  { id: 'northern-learning', title: t('Northern Learning Fund', 'Fonds d’apprentissage du Nord'), project: 'Northern mobile learning hub', description: t('Bring mobile learning resources to northern communities.', 'Offrir des ressources d’apprentissage mobiles aux collectivités du Nord.') }
]

export const fundingOpportunities: Opportunity[] = [
  ...opportunities,
  ...designedOpportunities,
  ...archivedApplicationExamples.map(({ id, title, description }): Opportunity => ({
    id, title, description, objectives: [description], applicants: ['nonprofit'], regions: ['canada'],
    minimum: 5000, maximum: 50000, funder: 'community', opens: '2026-06-01', closes: '2026-08-31', closed: true
  }))
]

const title = t('Project proposal', 'Proposition de projet')
export const fundingAmountQuestionId = 'requestedAmount'
const fundingAmountRules = [
  { kind: 'precision', decimalPlaces: 2 },
  { kind: 'compare', operator: 'greaterThanOrEqual', target: { kind: 'value', value: '0' } }
] satisfies NonNullable<Extract<SurveyQuestion, { type: 'number' }>['rules']>

export function fundingApplicationDefinition(definition: SurveyDefinition): SurveyDefinition {
  return {
    ...definition,
    questions: definition.questions.filter(question => question.id !== 'fundingSummary').map(question =>
      question.id === fundingAmountQuestionId && question.type === 'number' && !question.rules
        ? { ...question, rules: fundingAmountRules }
        : question
    ),
    pages: definition.pages.map(page => ({ ...page, questionIds: page.questionIds.filter(id => id !== 'fundingSummary') }))
  }
}

// A local copy of a published schema-v6 definition.
export const applicationForm = surveySchema.parse({
  schemaVersion: 6, title, submissionTitleQuestionId: 'projectName', attachments: { enabled: true },
  questions: [
    { id: 'projectName', type: 'text', label: t('Project name', 'Nom du projet'), required: true, maxLength: 200 },
    { id: 'projectSummary', type: 'textarea', label: t('What will your project achieve?', 'Quels sont les objectifs de votre projet?'), required: true, maxLength: 2000 },
    { id: 'projectStart', type: 'date', label: t('Planned start date', 'Date de début prévue'), required: false },
    { id: fundingAmountQuestionId, type: 'number', label: t('Funding requested (CAD)', 'Financement demandé (CAD)'), required: true, rules: fundingAmountRules },
    { id: 'contacts', type: 'repeat', label: t('Project contacts', 'Personnes-ressources du projet'), required: false, maxItems: 5 },
    { id: 'contactName', type: 'text', label: t('Full name', 'Nom complet'), required: true, maxLength: 200 },
    { id: 'contactEmail', type: 'email', label: t('Email address', 'Adresse courriel'), required: true }
  ],
  pages: [{
    id: 'project', title,
    questionIds: ['projectName', 'projectSummary', 'projectStart', fundingAmountQuestionId, 'contacts'],
    groups: [{ id: 'contactGroup', title: t('Contact {{item}}', 'Personne-ressource {{item}}'), repeatFor: 'contacts', questionIds: ['contactName', 'contactEmail'], groups: [] }],
    branches: []
  }]
})

const deliveryQuestions: SurveyQuestion[] = [
  { id: 'audience', type: 'select', label: t('Primary audience', 'Public principal'), required: false,
    options: [{ value: 'youth', label: t('Youth', 'Jeunes') }, { value: 'adults', label: t('Adults', 'Adultes') }] },
  { id: 'services', type: 'checkboxes', label: t('Services offered', 'Services offerts'), required: false,
    options: [{ value: 'training', label: t('Training', 'Formation') }, { value: 'equipment', label: t('Equipment loans', 'Prêts d’équipement') }] },
  { id: 'deliveryRegions', type: 'multiselect', label: t('Delivery regions', 'Régions desservies'), required: false,
    options: [{ value: 'atlantic', label: regions.atlantic }, { value: 'north', label: regions.north }] },
  { id: 'targets', type: 'table', label: t('Participation targets', 'Cibles de participation'), required: false, maxRows: 5, totals: 'columns',
    columns: [{ id: 'location', label: t('Location', 'Lieu'), type: 'text', required: true },
      { id: 'participants', label: t('Participants', 'Participants'), type: 'number', required: true }] },
  { id: 'activities', type: 'activities', label: t('Planned activities', 'Activités prévues'), required: false,
    config: { maxRows: 5, outcomes: [{ id: 'skills', label: t('Stronger digital skills', 'Meilleures compétences numériques') }],
      responsibleParties: [{ id: 'staff', label: t('Project staff', 'Personnel du projet') }],
      requireOutcomes: false, requireResponsibleParties: false, bilingual: false } },
  { id: 'budget', type: 'budget', label: t('Project budget', 'Budget du projet'), required: false,
    config: { maxRows: 5, currencies: ['CAD'], categories: [{ id: 'delivery', label: t('Delivery', 'Prestation') }],
      fiscalYears: [{ id: 'year2027', label: t('2027–28', '2027–2028') }],
      costItems: [{ id: 'materials', label: t('Learning materials', 'Matériel pédagogique'), categoryId: 'delivery',
        calculation: { mode: 'manual', sourceCategoryId: null, percentage: null, allowOverride: false } }],
      fundingTypes: [], fundingSubtypes: [] } }
]

const digitalForm = surveySchema.parse({
  ...applicationForm,
  questions: [...applicationForm.questions, ...deliveryQuestions],
  pages: [...applicationForm.pages, {
    id: 'delivery', title: t('Delivery plan and budget', 'Plan de prestation et budget'),
    questionIds: deliveryQuestions.map(question => question.id), groups: [], branches: []
  }]
})

export function fundingForm(opportunityId: string) {
  return designedFundingForm(opportunityId) ?? (opportunityId === 'digital-access' ? digitalForm : applicationForm)
}
