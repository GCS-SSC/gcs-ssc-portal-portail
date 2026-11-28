import type { PreviewOption } from './options'

type Phrase = PreviewOption['label']
export type ClaimView = 'progress' | 'expenses' | 'review' | 'receipt' | 'answers' | 'request' | 'withdraw' | 'returned' | 'questions' | 'compare'
type ClaimScenario = PreviewOption & {
  view: ClaimView
  role: 'manager' | 'contributor' | 'viewer'
  variant: string
}

const scenarios: ClaimScenario[] = []
function add(view: ClaimView, entries: [id: string, en: string, fr: string, role?: ClaimScenario['role'], variant?: string][]) {
  for (const [id, en, fr, role = 'manager', variant = id] of entries) {
    scenarios.push({ id, label: { en, fr }, view, role, variant, person: { manager: 'Alex Morgan', contributor: 'Sam Chen', viewer: 'Jules Martin' }[role] })
  }
}

add('progress', [
  ['new-progress', 'New draft · Progress', 'Nouveau brouillon · Progrès', 'manager', 'blank'],
  ['progress', 'Prepare · Progress', 'Préparer · Progrès'],
  ['contributor-new', 'New draft · Contributor', 'Nouveau brouillon · Contributeur', 'contributor', 'blank'],
  ['contributor-progress', 'Prepare · Progress · Contributor', 'Préparer · Progrès · Contributeur', 'contributor'],
  ['final-delivery', 'Final project delivery', 'Livraison finale du projet', 'contributor'],
  ['before-corrections', 'Progress before corrections', 'Progrès avant corrections', 'contributor']
])
add('expenses', [
  ['new-expenses', 'New draft · Claim', 'Nouveau brouillon · Demande', 'manager', 'blank'],
  ['contributor-new-expenses', 'New draft · Claim · Contributor', 'Nouveau brouillon · Demande · Contributeur', 'contributor', 'blank'],
  ['expenses', 'Prepare · Claim', 'Préparer · Demande'],
  ['grouped-budgets', 'Grouped budgets · Contributor', 'Budgets groupés · Contributeur', 'contributor'],
  ['final-register', 'Final expenditure register', 'Registre final des dépenses', 'contributor'],
  ['expense-corrections', 'Expense corrections', 'Corrections des dépenses', 'contributor'],
  ['expense-three', 'Expense 3 correction · Contributor', 'Correction de la dépense 3 · Contributeur', 'contributor'],
  ['revise-claim', 'Revise returned document', 'Réviser le document retourné'],
  ['edit-expense-one', 'Revision · Edit expense 1', 'Révision · Modifier la dépense 1'],
  ['edit-expense-two', 'Revision · Edit expense 2', 'Révision · Modifier la dépense 2'],
  ['expense-two-saved', 'Revision · Expense 2 saved', 'Révision · Dépense 2 enregistrée']
])
add('review', [
  ['review', 'Review and submit', 'Vérifier et soumettre'],
  ['contributor-review', 'Review · Contributor', 'Vérification · Contributeur', 'contributor'],
  ['review-revision', 'Review corrected revision', 'Vérifier la version corrigée']
])
add('receipt', [
  ['receipt', 'Submitted receipt', 'Reçu de soumission'],
  ['submission-received', 'Submission received', 'Soumission reçue']
])
add('answers', [
  ['viewer-progress', 'Submitted progress · Viewer', 'Progrès soumis · Lecture seule', 'viewer'],
  ['viewer-expenses', 'Submitted expenses · Viewer', 'Dépenses soumises · Lecture seule', 'viewer'],
  ['submitted-thread', 'Submitted record with message thread', 'Dossier soumis avec conversation'],
  ['reviewing', 'Reviewing', 'En cours d’examen'],
  ['resubmitted', 'Resubmitted · Progress', 'Soumis de nouveau · Progrès'],
  ['resubmitted-items', 'Resubmitted · Claim items', 'Soumis de nouveau · Dépenses'],
  ['resubmitted-questions', 'Resubmitted · Additional questions', 'Soumis de nouveau · Questions supplémentaires'],
  ['accepted', 'Accepted', 'Acceptée'],
  ['withdrawn', 'Withdrawn', 'Retirée']
])
add('request', [
  ['respond', 'Information request · Prepare response', 'Demande de renseignements · Préparer une réponse'],
  ['manager-saved', 'Information request · Draft saved · Manager', 'Demande de renseignements · Brouillon enregistré · Gestionnaire'],
  ['contributor-response', 'Information request · Contributor response', 'Demande de renseignements · Réponse du contributeur', 'contributor'],
  ['contributor-saved', 'Information request · Draft saved · Contributor', 'Demande de renseignements · Brouillon enregistré · Contributeur', 'contributor'],
  ['response-correction', 'Information request · Response correction', 'Demande de renseignements · Correction de la réponse', 'contributor'],
  ['response-sent', 'Information request · Response sent', 'Demande de renseignements · Réponse envoyée'],
  ['request-history', 'Information request · Read-only history', 'Demande de renseignements · Historique en lecture seule', 'viewer'],
  ['consecutive-requests', 'Information request · Consecutive requests and replies', 'Demande de renseignements · Demandes et réponses successives']
])
add('withdraw', [
  ['withdraw-confirmation', 'Withdraw confirmation', 'Confirmation du retrait'],
  ['withdraw-confirmation-received', 'Withdraw confirmation · Submission received', 'Confirmation du retrait · Soumission reçue']
])
add('returned', [['returned', 'Returned for changes', 'Retournée pour modification']])
add('questions', [
  ['supporting-information', 'Supporting information', 'Renseignements à l’appui'],
  ['delivery-questions', 'Delivery questions', 'Questions sur la livraison']
])
add('compare', [['compare', 'Compare versions', 'Comparer les versions']])

export const claimPreview = scenarios
export const claimProgress: Phrase = {
  en: 'Eight fictional workshops were delivered, with accessible materials and participant follow-up.',
  fr: 'Huit ateliers fictifs ont été offerts, avec du matériel accessible et un suivi auprès des participants.'
}
export const claimResponse: Phrase = {
  en: '5 sessions × 5 facilitator hours × $50.00 = $1,250.00. The original submitted facilitator cost remains $1,250.00.',
  fr: '5 séances × 5 heures d’animation × 50,00 $ = 1 250,00 $. Le coût d’animation soumis demeure de 1 250,00 $.'
}

export const claimTitle = { en: 'Claim', fr: 'Demande de remboursement' }

export const homeClaimRecords = {
  request: { id: 'submission-followup', date: '2026-11-04', preview: 'respond' },
  draft: { id: 'claim-table-source-v2', preview: 'progress' },
  submitted: { id: 'submission-submitted', date: '2026-11-02', preview: 'submission-received' }
}

export const linkedClaims = {
  ...homeClaimRecords,
  october: { id: 'CLM-1029', title: { en: 'October expense claim', fr: 'Demande de remboursement d’octobre' } },
  september: { id: '1-H58TU3', legacyIds: ['CLM-1027', 'auWtNvLS'], fiscalYear: '2026-2027', period: { start: '2026-09-01', end: '2026-09-30' } },
  august: { id: '1-T5H6LG', legacyIds: ['CLM-1013', 'ChgSrJgp'], fiscalYear: '2026-2027', period: { start: '2026-08-01', end: '2026-08-31' } }
}

export function formatClaimTitle(
  claim: { id: string; fiscalYear: string; period: { start: string; end: string } },
  locale: 'en' | 'fr'
) {
  const months = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', { month: 'short', timeZone: 'UTC' })
  const start = months.format(new Date(claim.period.start)).replace(/\.$/, '').toLocaleUpperCase(locale)
  const end = months.format(new Date(claim.period.end)).replace(/\.$/, '').toLocaleUpperCase(locale)
  return `${claim.id}: ${start}-${end} (${claim.fiscalYear})`
}

export interface ClaimExpenseDraft {
  rows: { id: number; subcategory: number; description: string; amount: string }[]
  attachment: string
  start: string
  end: string
  finalClaim: string
}

export const claimExpenses = [
  { id: 1, subcategory: { en: 'Staff costs', fr: 'Coûts de personnel' }, description: { en: 'Workshop facilitators', fr: 'Animation des ateliers' }, amount: '1250.00' },
  { id: 2, subcategory: { en: 'Materials and supplies', fr: 'Matériel et fournitures' }, description: { en: 'Accessible handouts', fr: 'Documents accessibles' }, amount: '350.00' },
  { id: 3, subcategory: { en: 'Staff costs', fr: 'Coûts de personnel' }, description: { en: 'Workshop preparation', fr: 'Préparation des ateliers' }, amount: '80.00' },
  { id: 4, subcategory: { en: 'Materials and supplies', fr: 'Matériel et fournitures' }, description: { en: 'Workshop supplies', fr: 'Fournitures pour les ateliers' }, amount: '42.00' }
]
