import { canonicalPagePath, localizedPagePath } from '../../../shared/page-locales'
import { encodeRecordPath, routeRecordId, recordQueryKind } from 'portal-portail-record-ids'

export type Locale = 'en' | 'fr'

const en = {
  administration: 'GCS–SSC Administration', forms: 'Forms', organizations: 'Organizations', navigation: 'Administration',
  configuration: 'Configuration', agency: 'Agency', opportunities: 'Opportunities',
  home: 'Home', access: 'Access', audit: 'Audit', accessLog: 'Access Log', funding: 'Funding', portalSetup: 'Portal setup',
  activePersona: 'Active persona', signOut: 'Sign out', signIn: 'Sign in',
  demo: 'Local demo', demoHint: 'Fictional records. Saves, publications and organization links stay in this browser.',
  reset: 'Reset demo', cancel: 'Cancel', discardTitle: 'Discard unsaved changes?',
  discardDescription: 'Changes to this record will be discarded. Saved work will remain.', discardConfirm: 'Discard changes',
  resetTitle: 'Reset Administration demo?',
  resetDescription: 'Clear locally saved Administration changes and restore the fictional starting records. Only this Administration demo is affected.',
  resetCompleteTitle: 'Demo reset', resetComplete: 'The fictional starting records have been restored. Your locally saved Administration changes were cleared.',
  resetTemporaryTitle: 'Demo reset for this session',
  resetTemporary: 'The starting records have been restored while this page is open. This browser prevented clearing saved data, so changes may return after reload.'
}
const fr: typeof en = {
  administration: 'Administration GCS–SSC', forms: 'Formulaires', organizations: 'Organisations', navigation: 'Administration',
  configuration: 'Configuration', agency: 'Organisme', opportunities: 'Appels de propositions',
  home: 'Accueil', access: 'Accès', audit: 'Journal d’audit', accessLog: 'Journal des accès', funding: 'Financement', portalSetup: 'Configuration du portail',
  activePersona: 'Identité active', signOut: 'Se déconnecter', signIn: 'Se connecter',
  demo: 'Démo locale', demoHint: 'Dossiers fictifs. Les enregistrements, publications et liens d’organisation restent dans ce navigateur.',
  reset: 'Réinitialiser la démo', cancel: 'Annuler', discardTitle: 'Abandonner les modifications non enregistrées?',
  discardDescription: 'Les modifications à ce dossier seront abandonnées. Le travail enregistré sera conservé.', discardConfirm: 'Abandonner les modifications',
  resetTitle: 'Réinitialiser la démo Administration?',
  resetDescription: 'Effacez les modifications enregistrées localement dans Administration et rétablissez les dossiers fictifs de départ. Seule cette démo Administration est touchée.',
  resetCompleteTitle: 'Démo réinitialisée', resetComplete: 'Les dossiers fictifs de départ ont été rétablis. Vos modifications locales dans Administration ont été effacées.',
  resetTemporaryTitle: 'Démo réinitialisée pour cette session',
  resetTemporary: 'Les dossiers de départ ont été rétablis tant que cette page est ouverte. Ce navigateur a empêché l’effacement des données enregistrées; les modifications pourraient revenir après un rechargement.'
}
export const common = { en, fr }
export type CommonKey = keyof typeof en

export function localePathFor(path: string, locale: Locale): string {
  const base = new URL('https://admin.example.invalid')
  const url = new URL(path, base)
  if (url.origin !== base.origin) throw new Error('Expected an internal Administration destination.')
  url.searchParams.delete('lang')
  const canonical = canonicalPagePath(url.pathname)
  for (const key of new Set(url.searchParams.keys())) {
    const value = url.searchParams.get(key)
    const kind = recordQueryKind(key, canonical)
    if (value && kind && url.searchParams.getAll(key).length === 1) url.searchParams.set(key, routeRecordId(kind, value))
  }
  return `${localizedPagePath(encodeRecordPath(canonical), locale)}${url.search}${url.hash}`
}

export const agencyAccessCopy = {
  en: { heading: 'Agency access required', guidance: 'Open Workspace and select an agency administrator to continue.', workspace: 'Go to Workspace' },
  fr: { heading: 'Accès à un organisme requis', guidance: 'Ouvrez l’espace de travail et sélectionnez un administrateur d’organisme pour continuer.', workspace: 'Aller à l’espace de travail' },
}
