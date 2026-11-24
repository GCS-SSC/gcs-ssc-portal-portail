import type { PreviewOption } from './options'

export const agreementDetailPreview = [
  { id: 'work', label: { en: 'Work', fr: 'Travail' } },
  { id: 'profile', label: { en: 'Profile', fr: 'Profil' } },
  { id: 'viewer', label: { en: 'Viewer read only', fr: 'Lecture seule' } },
  { id: 'contributor', label: { en: 'Contributor limited actions', fr: 'Actions limitées du contributeur' } },
  { id: 'partial', label: { en: 'Partial subject access', fr: 'Accès partiel aux sujets' } },
  { id: 'no-attention', label: { en: 'No items need your attention', fr: 'Aucun élément à traiter' } },
  { id: 'no-claims', label: { en: 'No claims yet', fr: 'Aucune demande de remboursement' } },
  { id: 'inaccessible', label: { en: 'Inaccessible agreement', fr: 'Entente inaccessible' }, person: 'Taylor Singh' }
] satisfies PreviewOption[]
