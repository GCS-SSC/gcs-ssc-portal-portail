import { claimTitle, homeClaimRecords, linkedClaims } from '~/preview/claim'
import { forecastTitle } from '~/preview/forecast'

type Phrase = Record<'en' | 'fr', string>
interface Notification {
  id: string
  title: Phrase
  subject: Phrase
  message: Phrase
  date: string
  destination?: { path: string; query: Record<string, string> }
}

export const notificationAgreement = 'community-connections'
const agreementPath = `/agreements/${notificationAgreement}`

export const notifications: Notification[] = [
  {
    id: linkedClaims.october.id,
    title: linkedClaims.october.title,
    subject: { en: 'Claims', fr: 'Demandes de remboursement' },
    message: { en: 'Back office requested a missing receipt.', fr: 'L’équipe de traitement a demandé un reçu manquant.' },
    date: '2026-11-18',
    destination: { path: `${agreementPath}/claims`, query: { claim: linkedClaims.october.id, preview: 'respond' } }
  },
  {
    id: 'progress',
    title: { en: 'Progress report', fr: 'Rapport d’étape' },
    subject: { en: 'Other Forms', fr: 'Autres formulaires' },
    message: { en: 'Back office requested the updated participant count.', fr: 'L’équipe de traitement a demandé le nombre à jour de participants.' },
    date: '2026-11-15'
  },
  {
    id: 'budget',
    title: { en: 'Project budget', fr: 'Budget du projet' },
    subject: { en: 'Budget Submissions', fr: 'Soumissions budgétaires' },
    message: { en: 'A revised estimate is requested.', fr: 'Une estimation révisée est demandée.' },
    date: '2026-11-12'
  },
  {
    id: 'forecast',
    title: forecastTitle,
    subject: { en: 'Forecasts', fr: 'Prévisions' },
    message: { en: 'Confirm expected spending for next month.', fr: 'Confirmez les dépenses prévues pour le mois prochain.' },
    date: '2026-11-09',
    destination: { path: `${agreementPath}/forecasts`, query: { preview: 'respond' } }
  },
  {
    id: homeClaimRecords.request.id,
    title: claimTitle,
    subject: { en: 'Claims', fr: 'Demandes de remboursement' },
    message: { en: 'Please clarify how workshop facilitator costs were calculated.', fr: 'Veuillez préciser comment les coûts d’animation des ateliers ont été calculés.' },
    date: homeClaimRecords.request.date,
    destination: { path: `${agreementPath}/claims`, query: { claim: homeClaimRecords.request.id, preview: homeClaimRecords.request.preview } }
  }
]
