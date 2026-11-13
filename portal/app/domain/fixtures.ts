import { createDemoForms } from '../survey/index'
import type { Bundle, DemoState, FormDefinition, Status } from './models'

const t = (en: string, fr: string) => ({ en, fr })
const seededAt = '2026-11-01T10:00:00.000Z'
export function createSeedState(): DemoState {
  const forms = createDemoForms().map(form => ({ ...form, title: form.definition.title }))
  const form = (id: string): FormDefinition => {
    const found = forms.find(item => item.id === id)
    if (!found) throw new Error(`Missing demo form ${id}`)
    return structuredClone(found)
  }
  const state: DemoState = {
    version: 2, activeOrganizationId: null, activePersonId: null, locale: 'en', nextId: 100,
    organizations: [
      { id: 'org-maple', name: t('Maple Community Collective', 'Collectif communautaire Érable'), registrationNumber: 'DEMO-1001', address: '120 Fictional Lane, Ottawa, ON' },
      { id: 'org-north', name: t('Northern Learning Association', 'Association d’apprentissage du Nord'), registrationNumber: 'DEMO-1002', address: '45 Example Road, Whitehorse, YT' },
    ],
    people: [
      { id: 'person-alex', name: 'Alex Morgan' },
      { id: 'person-sam', name: 'Sam Chen' },
      { id: 'person-jules', name: 'Jules Martin' },
      { id: 'person-taylor', name: 'Taylor Singh' },
      { id: 'person-river', name: 'River Campbell' },
    ],
    memberships: [
      { id: 'membership-alex-maple', organizationId: 'org-maple', personId: 'person-alex', role: 'owner' },
      { id: 'membership-alex-north', organizationId: 'org-north', personId: 'person-alex', role: 'owner' },
      { id: 'membership-sam', organizationId: 'org-maple', personId: 'person-sam', role: 'member' },
      { id: 'membership-jules', organizationId: 'org-maple', personId: 'person-jules', role: 'member' },
      { id: 'membership-taylor', organizationId: 'org-maple', personId: 'person-taylor', role: 'admin' },
    ],
    grants: [], invitations: [{ id: 'invite-river', organizationId: 'org-maple', name: 'River Campbell', role: 'member', status: 'pending', personId: 'person-river' }],
    subjects: [
      { id: 'delivery', label: t('Project delivery', 'Réalisation du projet') },
      { id: 'planning', label: t('Planning and outlook', 'Planification et perspectives') },
      { id: 'application', label: t('Funding applications', 'Demandes de financement') },
    ],
    agreements: [
      { id: 'agreement-community', organizationId: 'org-maple', title: t('Community connections', 'Liens communautaires'), reference: 'DEMO-GC-2026-001', description: t('Accessible community programming and local partnerships.', 'Programmation communautaire accessible et partenariats locaux.'), value: '125000.00', paid: '25000.00', subjectIds: ['delivery', 'planning'], templateIds: ['template-progress', 'template-monthly'] },
      { id: 'agreement-skills', organizationId: 'org-maple', title: t('Digital skills for everyone', 'Compétences numériques pour tous'), reference: 'DEMO-GC-2026-002', description: t('Hands-on digital learning for underserved communities.', 'Apprentissage numérique pratique pour les communautés mal desservies.'), value: '80000.00', paid: '0.00', subjectIds: ['delivery', 'planning'], templateIds: ['template-progress', 'template-quarterly'] },
      { id: 'agreement-north', organizationId: 'org-north', title: t('Northern learning network', 'Réseau d’apprentissage du Nord'), reference: 'DEMO-GC-2026-003', description: t('Learning opportunities across northern communities.', 'Possibilités d’apprentissage dans les collectivités du Nord.'), value: '125000.00', paid: '25000.00', subjectIds: ['delivery'], templateIds: ['template-progress'] },
    ],
    opportunities: [
      { id: 'opportunity-inclusive', title: t('Inclusive communities fund', 'Fonds pour des communautés inclusives'), description: t('Support projects that improve access to community services.', 'Soutenez des projets qui améliorent l’accès aux services communautaires.'), requirements: [t('A Canadian not-for-profit organization.', 'Un organisme canadien à but non lucratif.'), t('A project summary and named project contact.', 'Un résumé du projet et une personne-ressource nommée.')], deadline: '2027-03-31', closed: false, subjectId: 'application', templateId: 'template-application', amount: '150000.00' },
      { id: 'opportunity-digital', title: t('Digital access partnerships', 'Partenariats pour l’accès numérique'), description: t('Build local partnerships that strengthen digital inclusion.', 'Créez des partenariats locaux qui renforcent l’inclusion numérique.'), requirements: [t('Describe the community benefit and delivery partners.', 'Décrivez les avantages communautaires et les partenaires de prestation.')], deadline: '2027-06-30', closed: false, subjectId: 'application', templateId: 'template-application', amount: '100000.00' },
      { id: 'opportunity-closed', title: t('Community innovation pilot', 'Projet pilote d’innovation communautaire'), description: t('The pilot intake has closed. Existing applications remain available.', 'La période de réception est terminée. Les demandes existantes restent accessibles.'), requirements: [t('Intake closed.', 'Période de réception terminée.')], deadline: '2026-09-30', closed: true, subjectId: 'application', templateId: 'template-application', amount: '50000.00' },
    ],
    templates: [
      { id: 'template-application', title: t('Funding application', 'Demande de financement'), subjectId: 'application', forms: [form('project')] },
      { id: 'template-progress', title: t('Progress report', 'Rapport d’étape'), subjectId: 'delivery', forms: [form('progress')] },
      { id: 'template-monthly', title: t('Monthly planning update', 'Mise à jour de la planification mensuelle'), subjectId: 'planning', forms: [form('project'), form('outlook-monthly')] },
      { id: 'template-quarterly', title: t('Quarterly planning update', 'Mise à jour de la planification trimestrielle'), subjectId: 'planning', forms: [form('outlook-quarterly')] },
    ], bundles: [],
  }
  for (const agreement of state.agreements) for (const subjectId of agreement.subjectIds) {
    state.grants.push({ id: `grant-alex-${agreement.id}-${subjectId}`, personId: 'person-alex', organizationId: agreement.organizationId, subjectId, level: 'manager', scope: { kind: 'agreement', agreementId: agreement.id } })
  }
  for (const organization of state.organizations) state.grants.push({ id: `grant-alex-${organization.id}-application`, personId: 'person-alex', organizationId: organization.id, subjectId: 'application', level: 'manager', scope: { kind: 'application' } })
  for (const [personId, level] of [['person-sam', 'contributor'], ['person-jules', 'viewer']] satisfies [string, 'contributor' | 'viewer'][]) {
    state.grants.push({ id: `grant-${personId}-delivery`, personId, organizationId: 'org-maple', subjectId: 'delivery', level, scope: { kind: 'agreement', agreementId: 'agreement-community' } }, { id: `grant-${personId}-application`, personId, organizationId: 'org-maple', subjectId: 'application', level, scope: { kind: 'application' } })
  }
  const seedBundle = (id: string, status: Status, application = false): Bundle => {
    const template = state.templates.find(item => item.id === (application ? 'template-application' : 'template-progress'))
    if (!template) throw new Error('Seed template missing')
    const answers: Bundle['answers'] = application ? { project: { projectName: 'Neighbourhood learning circles', summary: 'Fictional workshops bringing neighbours together.', partners: 'no', contacts: '[{"id":"r_alex","value":"Alex Morgan"}]', 'contactName@r_alex': 'Alex Morgan', 'contactEmail@r_alex': 'alex@example.test' } } : { progress: { progress: 'Eight fictional workshops delivered this quarter.', expenditures: JSON.stringify({ version: 1, periodStart: 0, periodEnd: 2, isFinal: false, rows: [{ id: 'r_seed', categoryId: 'delivery', subsectionId: 'staff', description: 'Workshop facilitators', amount: '1250.00' }] }) } }
    const bundle: Bundle = { id, organizationId: 'org-maple', subjectId: template.subjectId, context: application ? { kind: 'application', opportunityId: 'opportunity-inclusive' } : { kind: 'agreement', agreementId: 'agreement-community' }, title: structuredClone(template.title), status, forms: structuredClone(template.forms), answers, attachments: [], history: [{ id: `${id}-created`, at: seededAt, status: 'draft', actorId: 'person-alex', note: t('Draft created', 'Brouillon créé') }], requests: [], outcome: null, submitted: null, createdAt: seededAt, updatedAt: seededAt }
    if (status !== 'draft') {
      bundle.submitted = structuredClone({ forms: bundle.forms, answers: bundle.answers, attachments: bundle.attachments, at: seededAt })
      bundle.history.push({ id: `${id}-submitted`, at: '2026-11-02T10:00:00.000Z', status: 'submitted', actorId: 'person-alex', note: t('Submission received (seeded)', 'Soumission reçue (exemple)') })
      if (['under-review', 'information-requested', 'completed'].includes(status)) bundle.history.push({ id: `${id}-review`, at: '2026-11-03T10:00:00.000Z', status: 'under-review', actorId: 'review-team', note: t('Review started (seeded)', 'Examen commencé (exemple)') })
      if (status !== 'submitted' && status !== 'under-review') bundle.history.push({ id: `${id}-current`, at: '2026-11-04T10:00:00.000Z', status, actorId: status === 'withdrawn' ? 'person-alex' : 'review-team', note: t('Seeded review state', 'État d’examen prédéfini') })
      bundle.updatedAt = bundle.history.at(-1)?.at ?? seededAt
    }
    if (status === 'information-requested') bundle.requests.push({ id: `${id}-request`, message: t('Please clarify how workshop facilitator costs were calculated.', 'Veuillez préciser le calcul des coûts des animateurs d’atelier.'), requestedAt: '2026-11-04T10:00:00.000Z', responseDraft: '', responses: [] })
    if (status === 'completed') bundle.outcome = { label: t('Accepted', 'Accepté'), classification: 'successful' }
    return bundle
  }
  state.bundles = [seedBundle('submission-draft', 'draft'), seedBundle('submission-submitted', 'submitted'), seedBundle('submission-review', 'under-review', true), seedBundle('submission-follow-up', 'information-requested'), seedBundle('submission-completed', 'completed', true), seedBundle('submission-withdrawn', 'withdrawn', true), seedBundle('application-draft', 'draft', true)]
  const closed = seedBundle('submission-closed', 'completed', true)
  closed.context = { kind: 'application', opportunityId: 'opportunity-closed' }
  closed.outcome = { label: t('Not selected', 'Non retenu'), classification: 'unsuccessful' }
  state.bundles.push(closed)
  return state
}
