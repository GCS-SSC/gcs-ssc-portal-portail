import type { PreviewOption } from './options'

function option(id: string, en: string, fr: string): PreviewOption {
  return { id, label: { en, fr } }
}

export const opportunityListPreview = [
  option('catalogue', 'Funding opportunities', 'Occasions de financement'),
  option('no-results', 'No matching opportunities', 'Aucune occasion correspondante')
]

export const opportunityPreview = [
  option('details', 'Opportunity details', 'Détails de l’occasion'),
  option('unavailable', 'Opportunity unavailable', 'Occasion indisponible'),
  option('closed-no-application', 'Closed without an application', 'Occasion fermée sans demande'),
  option('access-required', 'Application permission required', 'Autorisation de présenter une demande requise')
]

export const applicationListPreview = [
  option('history', 'Your applications', 'Vos demandes'),
  option('empty', 'No applications yet', 'Aucune demande'),
  option('no-results', 'No matching applications', 'Aucune demande correspondante'),
  option('access-required', 'Application history permission required', 'Autorisation de consulter les demandes requise'),
  option('storage-recovered', 'Saved data recovered', 'Données enregistrées rétablies'),
  option('storage-unavailable', 'Browser storage unavailable', 'Stockage du navigateur inaccessible')
]

export const applicationPreview = [
  option('application', 'Current application', 'Demande actuelle'),
  option('start', 'Start a new application', 'Commencer une demande'),
  option('draft', 'Resume a saved draft', 'Reprendre un brouillon'),
  option('validation', 'Correct application errors', 'Corriger les erreurs de la demande'),
  option('review', 'Review and submit', 'Vérifier et soumettre'),
  option('receipt', 'Submission receipt', 'Accusé de réception'),
  option('readonly', 'Read-only application', 'Demande en lecture seule'),
  option('closed-draft', 'Closed opportunity with a read-only draft', 'Occasion fermée avec brouillon en lecture seule'),
  option('access-required', 'Application permission required', 'Autorisation d’accès à la demande requise'),
  option('unavailable', 'Application unavailable', 'Demande indisponible'),
  option('save-error', 'Draft save failed', 'Échec de l’enregistrement du brouillon'),
  option('submit-error', 'Submission failed', 'Échec de la soumission')
]

export const fundingPreviewAnswers = {
  projectName: 'Neighbourhood learning circles',
  projectSummary: 'Fictional workshops that bring neighbours together.',
  requestedAmount: '15000'
}
