import { localizedPortalPath } from '~/utils/portal-routing'
import type { Bilingual, Locale } from '~/domain/models'

const en = {
  portal: 'GCS–SSC portal', signIn: 'Sign in', signOut: 'Sign out', home: 'Home',
  agreements: 'Agreements', funding: 'Funding', organizations: 'Organizations', account: 'Account',
  organization: 'Organization', resetDemo: 'Reset demo', demo: 'UX demo · Fictional data',
  demoHint: 'Account actions, saves and submissions are simulated. Changes stay in this browser.',
  signInIntro: 'Access your organization’s agreements, submissions and funding applications.',
  demoSignIn: 'Simulated sign-in', demoSignInHint: 'Choose a fictional person. No password or authentication service is used.',
  persona: 'Demo person', continue: 'Sign in', noAccount: 'New to the portal?', register: 'Create an account',
  localOnly: 'This demo stores changes locally in your browser. No email is sent.',
  resetTitle: 'Reset this demo?', resetDescription: 'This removes locally saved demo changes, draft answers, organizations and invitations, and restores the fictional examples.',
  cancel: 'Cancel', resetConfirm: 'Reset demo and restore examples', close: 'Close',
  storageCorrupt: 'Saved demo data could not be read.', storageUnavailable: 'Browser storage is unavailable.',
  storageRecovery: 'You can explore the demo in this tab. Reset the demo to restore its fictional examples; changes may not survive a reload.',
  identityMigrationUnavailable: 'Earlier saved identity data could not be updated. Old email addresses may remain in this browser until storage access is available and you reset or reload the demo.',
  currentPerson: 'Current person', changePerson: 'Change demo person', required: 'Required',
  profile: 'Profile, people and permissions', newOrganization: 'Create an organization',
  selectPerson: 'Choose a demo person to continue.', loaded: 'Demo examples restored.',
  signInResume: 'Sign in to continue', signInResumeHint: 'Choose a demo person to open this page. You will return to the same record after signing in.'
}
const fr: Record<keyof typeof en, string> = {
  portal: 'Portail GCS–SSC', signIn: 'Se connecter', signOut: 'Se déconnecter', home: 'Accueil',
  agreements: 'Ententes', funding: 'Financement', organizations: 'Organisations', account: 'Compte',
  organization: 'Organisation', resetDemo: 'Réinitialiser la démo', demo: 'Démo UX · Données fictives',
  demoHint: 'Les comptes, enregistrements et soumissions sont simulés. Les modifications restent dans ce navigateur.',
  signInIntro: 'Accédez aux ententes, aux soumissions et aux demandes de financement de votre organisation.',
  demoSignIn: 'Connexion simulée', demoSignInHint: 'Choisissez une personne fictive. Aucun mot de passe ni service d’authentification n’est utilisé.',
  persona: 'Personne fictive', continue: 'Se connecter', noAccount: 'Vous découvrez le portail?', register: 'Créer un compte',
  localOnly: 'Cette démo enregistre les modifications dans votre navigateur. Aucun courriel n’est envoyé.',
  resetTitle: 'Réinitialiser cette démo?', resetDescription: 'Cette action supprime les modifications locales, les brouillons, les organisations et les invitations, puis rétablit les exemples fictifs.',
  cancel: 'Annuler', resetConfirm: 'Réinitialiser et rétablir les exemples', close: 'Fermer',
  storageCorrupt: 'Les données enregistrées sont illisibles.', storageUnavailable: 'Le stockage du navigateur est indisponible.',
  storageRecovery: 'Vous pouvez explorer la démo dans cet onglet. Réinitialisez-la pour rétablir les exemples fictifs. Les modifications pourraient être perdues au rechargement.',
  identityMigrationUnavailable: 'Les anciennes données d’identité n’ont pas pu être mises à jour. Des adresses courriel pourraient rester dans ce navigateur jusqu’à ce que le stockage soit accessible et que vous réinitialisiez ou rechargiez la démo.',
  currentPerson: 'Personne actuelle', changePerson: 'Changer de personne fictive', required: 'Obligatoire',
  profile: 'Profil, personnes et autorisations', newOrganization: 'Créer une organisation',
  selectPerson: 'Choisissez une personne fictive pour continuer.', loaded: 'Les exemples ont été rétablis.',
  signInResume: 'Connectez-vous pour continuer', signInResumeHint: 'Choisissez une personne fictive pour ouvrir cette page. Vous reviendrez au même dossier après la connexion.'
}
export type TranslationKey = keyof typeof en

export function useLocale() {
  const locale = useState<Locale>('portal-locale', () => 'en')
  const route = useRoute()
  const portal = usePortal()
  watch(() => route.query.lang, value => {
    if (value === 'en' || value === 'fr') locale.value = value
  }, { immediate: true })
  useHead(() => ({ htmlAttrs: { lang: locale.value } }))
  const t = (key: TranslationKey): string => (locale.value === 'fr' ? fr : en)[key]
  const localize = (value: Bilingual): string => value[locale.value]
  const localePath = (path: string): string => localizedPortalPath(path, { locale: locale.value, organizationId: portal.organization.value?.id })
  const setLocale = async (value: Locale): Promise<void> => {
    locale.value = value
    portal.setLocale(value)
    await navigateTo({ path: route.path, query: { ...route.query, lang: value }, hash: route.hash }, { replace: true })
  }
  return { locale, t, localize, localePath, setLocale }
}
