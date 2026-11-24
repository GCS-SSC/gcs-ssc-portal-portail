import type { PreviewOption } from './options'

export const agreementPreview = [
  { id: 'list', label: { en: 'Agreements', fr: 'Ententes' } },
  { id: 'no-results', label: { en: 'No search results', fr: 'Aucun résultat de recherche' } },
  {
    id: 'none-assigned',
    label: { en: 'None assigned', fr: 'Aucune entente assignée' },
    organization: { en: 'Northern Learning Association', fr: 'Association d’apprentissage du Nord' },
    person: 'Alex Morgan'
  },
  {
    id: 'subject-access-required',
    label: { en: 'Subject access required', fr: 'Accès à un sujet requis' },
    person: 'Taylor Singh'
  }
] satisfies PreviewOption[]
