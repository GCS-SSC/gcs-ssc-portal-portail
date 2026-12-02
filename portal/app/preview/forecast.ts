import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import type { PreviewOption } from './options'

type ForecastView = 'amounts' | 'project' | 'review' | 'receipt' | 'submitted' | 'messages' | 'withdraw' | 'record' | 'questions' | 'compare'
type Scenario = PreviewOption & { view: ForecastView; contributor?: boolean }
export const forecastPreview: Scenario[] = []

function add(view: ForecastView, entries: [string, string, string, boolean?][]) {
  for (const [id, en, fr, contributor] of entries) {
    forecastPreview.push({ id, label: { en, fr }, view, contributor, person: id.startsWith('viewer-') ? 'Jules Martin' : contributor ? 'Sam Chen' : 'Alex Morgan' })
  }
}

add('amounts', [
  ['forecast', 'Prepare · Forecast', 'Préparer · Prévisions'],
  ['contributor-forecast', 'Prepare · Forecast · Contributor', 'Préparer · Prévisions · Contributeur', true],
  ['resume-draft', 'Resume draft · Contributor', 'Reprendre le brouillon · Contributeur', true],
  ['amount-corrections', 'Amount corrections', 'Correction des montants', true],
  ['revise', 'Revise returned forecast', 'Réviser les prévisions retournées'],
  ['edit-travel', 'Revision · Edit travel · Quarter 3', 'Révision · Modifier les déplacements · Trimestre 3'],
  ['travel-saved', 'Revision · Travel saved', 'Révision · Déplacements enregistrés']
])
add('project', [
  ['project-details', 'Project details', 'Détails du projet'],
  ['before-review', 'Project plans before review', 'Plans du projet avant vérification', true]
])
add('review', [
  ['review', 'Review and submit', 'Vérifier et soumettre'],
  ['review-revision', 'Review corrected revision', 'Vérifier la révision corrigée']
])
add('receipt', [
  ['receipt', 'Submitted receipt', 'Reçu de soumission'],
  ['withdrawn', 'Withdrawn', 'Retirées']
])
add('submitted', [
  ['submitted-snapshot', 'Submitted forecast · Contributor', 'Prévisions soumises · Contributeur', true],
  ['viewer-snapshot', 'Submitted forecast · Viewer', 'Prévisions soumises · Lecture seule'],
  ['viewer-project', 'Submitted project plans · Viewer', 'Plans du projet soumis · Lecture seule'],
  ['submitted-project', 'Submitted project plans · Contributor', 'Plans du projet soumis · Contributeur', true],
  ['resubmitted-planning', 'Resubmitted · Volunteer planning', 'Soumises de nouveau · Planification du bénévolat'],
  ['resubmitted-breakdown', 'Resubmitted · Forecast breakdown', 'Soumises de nouveau · Ventilation des prévisions'],
  ['resubmitted-questions', 'Resubmitted · Additional questions', 'Soumises de nouveau · Questions supplémentaires']
])
add('messages', [
  ['respond', 'Forecast messages · Prepare response', 'Messages sur les prévisions · Préparer une réponse'],
  ['viewer-messages', 'Forecast messages · Read-only history', 'Messages sur les prévisions · Historique en lecture seule'],
  ['contributor-response', 'Forecast messages · Contributor response', 'Messages sur les prévisions · Réponse du contributeur', true],
  ['contributor-saved', 'Forecast messages · Contributor draft saved', 'Messages sur les prévisions · Brouillon du contributeur enregistré', true],
  ['response-correction', 'Forecast messages · Correct response', 'Messages sur les prévisions · Corriger la réponse', true],
  ['response-saved', 'Forecast messages · Draft saved', 'Messages sur les prévisions · Brouillon enregistré'],
  ['response-sent', 'Forecast messages · Response sent', 'Messages sur les prévisions · Réponse envoyée']
])
add('withdraw', [['withdraw-confirmation', 'Withdraw confirmation', 'Confirmation du retrait']])
add('record', [
  ['reviewing', 'Under review', 'En cours d’examen'],
  ['returned', 'Returned for changes', 'Retournées pour modification'],
  ['accepted', 'Accepted', 'Acceptées']
])
add('questions', [
  ['volunteer-planning', 'Volunteer planning', 'Planification du bénévolat'],
  ['delivery-questions', 'Delivery questions', 'Questions sur la livraison']
])
add('compare', [['compare', 'Compare versions', 'Comparer les versions']])

export const forecastTitle = { en: 'Forecast', fr: 'Prévisions' }
export const forecastRecords = {
  draft: { id: '301', fiscalYear: '2026-2027', version: 1 },
  submitted: { id: '302', fiscalYear: '2026-2027', version: 1 }
}

export function formatForecastTitle(record: { id: string; fiscalYear: string; version: number }) {
  return `${displayRecordId('forecast', record.id)}: ${record.fiscalYear} (Version ${record.version})`
}
export const forecastLines = [
  { id: 'staff', category: { en: 'Staff costs', fr: 'Coûts de personnel' }, label: { en: 'Project staff CAD', fr: 'Personnel du projet CAD' }, monthly: 4000, budget: 75000 },
  { id: 'materials', category: { en: 'Materials and supplies', fr: 'Matériel et fournitures' }, label: { en: 'Workshop materials', fr: 'Matériel d’atelier' }, monthly: 500, budget: 35000 },
  { id: 'travel', category: { en: 'Travel', fr: 'Déplacements' }, label: { en: 'Travel', fr: 'Déplacements' }, monthly: 250, budget: 15000 }
]
