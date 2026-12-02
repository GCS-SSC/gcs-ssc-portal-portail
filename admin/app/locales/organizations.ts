import type { Locale } from '~/domain/organizations'

const en = {
    organizations: 'Portal organizations',
    noAgencyRecords: 'No Portal organization or GCS link records are available for this agency in the demo.', intro: 'Link a Portal organization to its internal GCS organization.', localOnly: 'Links are saved in this local demo. They do not update the separate Portal demo.',
    search: 'Find a Portal organization', searchHint: 'Search by name or full organization ID.', statusFilter: 'GCS link status', all: 'All organizations', linked: 'Linked', unlinked: 'Not linked',
    result: 'organization', results: 'organizations', noResults: 'No organizations match your search.', clearFilters: 'Clear filters', portalId: 'Portal organization ID', portalReference: 'Portal reference', location: 'Location',
    gcsLink: 'GCS organization link', currentGcs: 'Linked GCS organization', noLink: 'This Portal organization is not linked to a GCS organization.', gcsId: 'GCS organization ID', gcsReference: 'GCS reference', linkedOn: 'Linked locally',
    selectGcs: 'GCS organization', chooseGcs: 'Choose a GCS organization', linkOrganization: 'Link organization', changeLink: 'Change link', cancelChanges: 'Cancel changes', unlink: 'Unlink organization', dirty: 'Unsaved link selection',
    selectionHint: 'Choose the internal GCS record that represents this Portal organization.', selectedHint: 'Selected: {name} — {id}. This selection is not saved yet.', committedHint: 'Current link: {name} — {id}.',
    cardinality: 'Demo rule: one GCS organization per Portal organization. Several Portal organizations may share a GCS organization. Production matching rules are unconfirmed.',
    linkedContext: 'Linked GCS records', sourceReadOnly: 'Fictional GCS source records are read-only. The saved link determines which records appear here.', notLinkedContext: 'Link this organization to see its matching GCS records.', noContext: 'This GCS organization has no agreements, claims or forecasts in the demo.',
    agreements: 'Agreements', claims: 'Claims', forecasts: 'Forecasts', agreement: 'Agreement', amount: 'Amount', sourceId: 'Source record ID', noRecords: 'No records in this demo.',
    errorHeading: 'There is a problem', chooseError: 'Choose a GCS organization before saving the link.', staleError: 'The saved link changed. Review the current link and select a GCS organization again.', invalidError: 'This organization is unavailable. Choose another GCS organization.',
    missingHeading: 'Organization not found', missingText: 'This Portal organization is not part of the fictional demo.', back: 'Back to Portal organizations',
    cancel: 'Cancel', confirmLink: 'Link organization', confirmChange: 'Change link', confirmUnlink: 'Unlink organization', linkTitle: 'Link {portal}?', changeTitle: 'Change the link for {portal}?', unlinkTitle: 'Unlink {portal}?',
    linkDescription: 'Link {portal} ({portalId}) to {next} ({nextId}) in this local demo. Its matching GCS records will appear here.',
    changeDescription: 'Replace the link from {previous} ({previousId}) with {next} ({nextId}) for {portal} ({portalId}). The read-only GCS context will change.',
    unlinkDescription: 'Remove the local link from {portal} ({portalId}) to {previous} ({previousId}). Matching GCS records will no longer appear for this Portal organization.',
    sourceSafe: 'The Portal and GCS source organizations, agreements, claims and forecasts remain unchanged.',
    savedTitle: 'Link saved locally', changedTitle: 'Link changed locally', unlinkedTitle: 'Organization unlinked locally', unchangedTitle: 'Link is already current',
    savedMessage: '{portal} is linked to {gcs}.', unlinkedMessage: 'The local GCS link for {portal} was removed.', unchangedMessage: 'No link change was needed.',
    temporaryTitle: 'Changes are temporary', temporaryMessage: 'Browser storage is unavailable. Link decisions are kept for this visit and will be lost when the page is reloaded.',
    recoveryTitle: 'Stored link data needs recovery', recoveryMessage: 'The stored data could not be read and has been kept. You can use fictional defaults and link changes temporarily. Choose Reset demo to replace only the Admin demo data.',
}

const fr = {
    organizations: 'Organismes du Portail',
    noAgencyRecords: 'La démo ne contient aucun organisme du Portail ni aucun lien au SSC pour cet organisme.', intro: 'Liez un organisme du Portail à son organisme interne du SSC.', localOnly: 'Les liens sont enregistrés dans cette démo locale. Ils ne modifient pas la démo distincte du Portail.',
    search: 'Trouver un organisme du Portail', searchHint: 'Recherchez par nom ou identifiant complet.', statusFilter: 'État du lien au SSC', all: 'Tous les organismes', linked: 'Lié', unlinked: 'Non lié',
    result: 'organisme', results: 'organismes', noResults: 'Aucun organisme ne correspond à votre recherche.', clearFilters: 'Effacer les filtres', portalId: 'Identifiant de l’organisme du Portail', portalReference: 'Référence du Portail', location: 'Lieu',
    gcsLink: 'Lien à l’organisme du SSC', currentGcs: 'Organisme du SSC lié', noLink: 'Cet organisme du Portail n’est lié à aucun organisme du SSC.', gcsId: 'Identifiant de l’organisme du SSC', gcsReference: 'Référence du SSC', linkedOn: 'Lien enregistré localement',
    selectGcs: 'Organisme du SSC', chooseGcs: 'Choisir un organisme du SSC', linkOrganization: 'Lier l’organisme', changeLink: 'Modifier le lien', cancelChanges: 'Annuler les modifications', unlink: 'Délier l’organisme', dirty: 'Sélection de lien non enregistrée',
    selectionHint: 'Choisissez le dossier interne du SSC qui représente cet organisme du Portail.', selectedHint: 'Sélection : {name} — {id}. Cette sélection n’est pas encore enregistrée.', committedHint: 'Lien actuel : {name} — {id}.',
    cardinality: 'Règle de la démo : un organisme du SSC par organisme du Portail. Plusieurs organismes du Portail peuvent partager un organisme du SSC. Les règles de production restent à confirmer.',
    linkedContext: 'Dossiers du SSC liés', sourceReadOnly: 'Les dossiers fictifs du SSC sont en lecture seule. Le lien enregistré détermine les dossiers affichés ici.', notLinkedContext: 'Liez cet organisme pour voir les dossiers du SSC correspondants.', noContext: 'Cet organisme du SSC n’a aucune entente, demande de remboursement ou prévision dans la démo.',
    agreements: 'Ententes', claims: 'Demandes de remboursement', forecasts: 'Prévisions', agreement: 'Entente', amount: 'Montant', sourceId: 'Identifiant du dossier source', noRecords: 'Aucun dossier dans cette démo.',
    errorHeading: 'Il y a un problème', chooseError: 'Choisissez un organisme du SSC avant d’enregistrer le lien.', staleError: 'Le lien enregistré a changé. Vérifiez le lien actuel et choisissez de nouveau un organisme du SSC.', invalidError: 'Cet organisme n’est pas disponible. Choisissez un autre organisme du SSC.',
    missingHeading: 'Organisme introuvable', missingText: 'Cet organisme du Portail ne fait pas partie de la démo fictive.', back: 'Retour aux organismes du Portail',
    cancel: 'Annuler', confirmLink: 'Lier l’organisme', confirmChange: 'Modifier le lien', confirmUnlink: 'Délier l’organisme', linkTitle: 'Lier {portal} ?', changeTitle: 'Modifier le lien de {portal} ?', unlinkTitle: 'Délier {portal} ?',
    linkDescription: 'Liez {portal} ({portalId}) à {next} ({nextId}) dans cette démo locale. Les dossiers du SSC correspondants s’afficheront ici.',
    changeDescription: 'Remplacez le lien à {previous} ({previousId}) par un lien à {next} ({nextId}) pour {portal} ({portalId}). Le contexte du SSC en lecture seule changera.',
    unlinkDescription: 'Supprimez le lien local de {portal} ({portalId}) à {previous} ({previousId}). Les dossiers du SSC correspondants ne s’afficheront plus pour cet organisme du Portail.',
    sourceSafe: 'Les organismes sources du Portail et du SSC, les ententes, les demandes de remboursement et les prévisions restent inchangés.',
    savedTitle: 'Lien enregistré localement', changedTitle: 'Lien modifié localement', unlinkedTitle: 'Organisme délié localement', unchangedTitle: 'Le lien est déjà à jour',
    savedMessage: '{portal} est lié à {gcs}.', unlinkedMessage: 'Le lien local au SSC de {portal} a été supprimé.', unchangedMessage: 'Aucune modification du lien n’était nécessaire.',
    temporaryTitle: 'Les modifications sont temporaires', temporaryMessage: 'Le stockage du navigateur n’est pas disponible. Les liens sont conservés pendant cette visite et seront perdus au rechargement de la page.',
    recoveryTitle: 'Les liens enregistrés doivent être récupérés', recoveryMessage: 'Les données enregistrées sont illisibles et ont été conservées. Vous pouvez utiliser temporairement les données fictives et modifier les liens. Choisissez Réinitialiser la démo pour remplacer uniquement les données de la démo Administration.',
} satisfies Record<keyof typeof en, string>

export const organizationMessages = { en, fr }

export function formatOrganizationText(value: string, variables: Record<string, string> = {}): string {
  return value.replace(/\{(\w+)\}/g, (_, key: string) => variables[key] ?? '')
}

export function organizationCopy(locale: Locale) {
  return organizationMessages[locale]
}
