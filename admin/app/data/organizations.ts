import { createOrganizationLinkStateSchema, organizationSourcesSchema } from '../domain/organizations'

export const organizationSources = organizationSourcesSchema.parse({
  portalOrganizations: [
    { id: 'portal-org-maple', name: { en: 'Maple Community Association', fr: 'Association communautaire de l’Érable' }, reference: 'PORTAL-ORG-001', city: { en: 'Ottawa, Ontario', fr: 'Ottawa (Ontario)' } },
    { id: 'portal-org-north', name: { en: 'Northern Learning Society', fr: 'Société d’apprentissage du Nord' }, reference: 'PORTAL-ORG-002', city: { en: 'Whitehorse, Yukon', fr: 'Whitehorse (Yukon)' } },
    { id: 'portal-org-harbour', name: { en: 'Harbour Youth Collective', fr: 'Collectif jeunesse du Havre' }, reference: 'PORTAL-ORG-003', city: { en: 'Halifax, Nova Scotia', fr: 'Halifax (Nouvelle-Écosse)' } },
  ],
  gcsOrganizations: [
    { id: 'gcs-org-1001', name: { en: 'Maple Community Services', fr: 'Services communautaires de l’Érable' }, reference: 'GCS-ORG-1001', city: { en: 'Ottawa, Ontario', fr: 'Ottawa (Ontario)' } },
    { id: 'gcs-org-1002', name: { en: 'Northern Learning Network', fr: 'Réseau d’apprentissage du Nord' }, reference: 'GCS-ORG-1002', city: { en: 'Whitehorse, Yukon', fr: 'Whitehorse (Yukon)' } },
    { id: 'gcs-org-1003', name: { en: 'Harbour Youth Services', fr: 'Services jeunesse du Havre' }, reference: 'GCS-ORG-1003', city: { en: 'Halifax, Nova Scotia', fr: 'Halifax (Nouvelle-Écosse)' } },
    { id: 'gcs-org-1004', name: { en: 'Prairie Access Foundation', fr: 'Fondation Accès aux Prairies' }, reference: 'GCS-ORG-1004', city: { en: 'Regina, Saskatchewan', fr: 'Regina (Saskatchewan)' } },
  ],
  agreements: [
    { id: 'gcs-agreement-2026-001', gcsOrganizationId: 'gcs-org-1001', reference: 'DEMO-GC-2026-001', title: { en: 'Community connections', fr: 'Liens communautaires' }, amountMinor: 12500000, currency: 'CAD', status: { en: 'Active', fr: 'En vigueur' } },
    { id: 'gcs-agreement-2026-002', gcsOrganizationId: 'gcs-org-1001', reference: 'DEMO-GC-2026-002', title: { en: 'Digital skills for everyone', fr: 'Compétences numériques pour tous' }, amountMinor: 8000000, currency: 'CAD', status: { en: 'Active', fr: 'En vigueur' } },
    { id: 'gcs-agreement-2026-003', gcsOrganizationId: 'gcs-org-1002', reference: 'DEMO-GC-2026-003', title: { en: 'Northern learning network', fr: 'Réseau d’apprentissage du Nord' }, amountMinor: 12500000, currency: 'CAD', status: { en: 'Active', fr: 'En vigueur' } },
  ],
  claims: [
    { id: 'gcs-claim-2026-001', agreementId: 'gcs-agreement-2026-001', reference: 'DEMO-CLM-2026-001', title: { en: 'October 2026 claim', fr: 'Demande de remboursement d’octobre 2026' }, amountMinor: 1250000, currency: 'CAD', status: { en: 'Received', fr: 'Reçue' } },
    { id: 'gcs-claim-2026-002', agreementId: 'gcs-agreement-2026-003', reference: 'DEMO-CLM-2026-002', title: { en: 'September 2026 claim', fr: 'Demande de remboursement de septembre 2026' }, amountMinor: 875000, currency: 'CAD', status: { en: 'Received', fr: 'Reçue' } },
  ],
  forecasts: [
    { id: 'gcs-forecast-2026-001', agreementId: 'gcs-agreement-2026-001', reference: 'DEMO-FCT-2026-001', title: { en: 'January–March 2027 forecast', fr: 'Prévision de janvier à mars 2027' }, amountMinor: 2200000, currency: 'CAD', status: { en: 'Current', fr: 'Courante' } },
    { id: 'gcs-forecast-2026-002', agreementId: 'gcs-agreement-2026-003', reference: 'DEMO-FCT-2026-002', title: { en: 'January–March 2027 forecast', fr: 'Prévision de janvier à mars 2027' }, amountMinor: 1500000, currency: 'CAD', status: { en: 'Current', fr: 'Courante' } },
  ],
})

export const initialOrganizationLinks = createOrganizationLinkStateSchema(organizationSources).parse({
  version: 1,
  links: [
    { portalOrganizationId: 'portal-org-maple', gcsOrganizationId: 'gcs-org-1001', linkedAt: '2026-11-03T14:00:00.000Z' },
    { portalOrganizationId: 'portal-org-harbour', gcsOrganizationId: 'gcs-org-1003', linkedAt: '2026-11-03T14:00:00.000Z' },
  ],
})
