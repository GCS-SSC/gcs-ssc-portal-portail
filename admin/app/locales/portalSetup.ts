import type { Locale } from './common'

const en = {
  title: 'Portal setup',
  root: 'Switch to a simulated agency administrator to open that agency’s Portal setup. Only administrators of manual agencies can edit the profile.',
  noAgency: 'Select a simulated agency administrator to view Portal setup.',
  manual: 'Set what applicants see when they visit this agency’s Portal. Use fictional details for this demo.',
  extension: 'The fictional extension provides this read-only Portal profile.',
  noProfile: 'A fictional extension profile is unavailable for this agency.',
  displayEn: 'Portal display name (English)',
  displayFr: 'Portal display name (French)',
  welcomeEn: 'Welcome text (English)',
  welcomeFr: 'Welcome text (French)',
  email: 'Agency contact email',
  save: 'Save locally',
  cancel: 'Cancel',
  saved: 'Portal settings saved in this browser for this agency.',
  cancelled: 'Changes discarded.',
  provided: 'Provided Portal profile',
  invalid: 'Correct the highlighted fields.',
  required: 'Enter a value.',
  tooLong: 'Shorten this text to the character limit.',
  invalidEmail: 'Enter a valid email address.',
  recovery: 'Saved Portal settings could not be read. Starting settings are shown. Use Reset demo to clear the saved data and resume editing.',
  temporary: 'Browser storage is unavailable. Saved changes for this agency are available in this session.'
}

const fr: Record<keyof typeof en, string> = {
  title: 'Configuration du portail',
  root: 'Passez à un compte d’administration d’organisme simulé pour ouvrir la configuration de son portail. Seuls les comptes d’administration des organismes en mode manuel peuvent modifier le profil.',
  noAgency: 'Sélectionnez un compte d’administration d’organisme simulé pour consulter la configuration du portail.',
  manual: 'Définissez ce que les demandeurs voient dans le portail de cet organisme. Utilisez des renseignements fictifs pour cette démo.',
  extension: 'L’extension fictive fournit ce profil de portail en lecture seule.',
  noProfile: 'Aucun profil fictif provenant de l’extension n’est disponible pour cet organisme.',
  displayEn: 'Nom affiché du portail (anglais)',
  displayFr: 'Nom affiché du portail (français)',
  welcomeEn: 'Texte d’accueil (anglais)',
  welcomeFr: 'Texte d’accueil (français)',
  email: 'Adresse courriel de l’organisme',
  save: 'Enregistrer localement',
  cancel: 'Annuler',
  saved: 'Paramètres du portail de cet organisme enregistrés dans ce navigateur.',
  cancelled: 'Modifications abandonnées.',
  provided: 'Profil de portail fourni',
  invalid: 'Corrigez les champs signalés.',
  required: 'Saisissez une valeur.',
  tooLong: 'Raccourcissez ce texte pour respecter la limite de caractères.',
  invalidEmail: 'Saisissez une adresse courriel valide.',
  recovery: 'Impossible de lire les paramètres enregistrés. Les paramètres de départ sont affichés. Utilisez « Réinitialiser la démo » pour effacer les données enregistrées et reprendre la modification.',
  temporary: 'Le stockage du navigateur est inaccessible. Les modifications enregistrées pour cet organisme sont disponibles pendant cette session.'
}

export const portalSetupCopy = (locale: Locale) => locale === 'fr' ? fr : en
