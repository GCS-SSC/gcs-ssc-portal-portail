import { createOrganizationLinkStateSchema, organizationSourcesSchema } from '../domain/organizations'

export const organizationSources = organizationSourcesSchema.parse({
  portalOrganizations: [
    { id: '901', name: { en: 'Maple Community Association', fr: 'Association communautaire de l’Érable' }, reference: 'PORTAL-ORG-001', city: { en: 'Ottawa, Ontario', fr: 'Ottawa (Ontario)' } },
    { id: '902', name: { en: 'Northern Learning Society', fr: 'Société d’apprentissage du Nord' }, reference: 'PORTAL-ORG-002', city: { en: 'Whitehorse, Yukon', fr: 'Whitehorse (Yukon)' } },
    { id: '903', name: { en: 'Harbour Youth Collective', fr: 'Collectif jeunesse du Havre' }, reference: 'PORTAL-ORG-003', city: { en: 'Halifax, Nova Scotia', fr: 'Halifax (Nouvelle-Écosse)' } },
  ],
  gcsOrganizations: [
    { id: '1401', name: { en: 'Maple Community Services', fr: 'Services communautaires de l’Érable' }, reference: 'GCS-ORG-1001', city: { en: 'Ottawa, Ontario', fr: 'Ottawa (Ontario)' } },
    { id: '1402', name: { en: 'Northern Learning Network', fr: 'Réseau d’apprentissage du Nord' }, reference: 'GCS-ORG-1002', city: { en: 'Whitehorse, Yukon', fr: 'Whitehorse (Yukon)' } },
    { id: '1403', name: { en: 'Harbour Youth Services', fr: 'Services jeunesse du Havre' }, reference: 'GCS-ORG-1003', city: { en: 'Halifax, Nova Scotia', fr: 'Halifax (Nouvelle-Écosse)' } },
    { id: '1404', name: { en: 'Prairie Access Foundation', fr: 'Fondation Accès aux Prairies' }, reference: 'GCS-ORG-1004', city: { en: 'Regina, Saskatchewan', fr: 'Regina (Saskatchewan)' } },
  ],
  agreements: [
    { id: '1501', gcsOrganizationId: '1401', reference: 'DEMO-GC-2026-001', title: { en: 'Community connections', fr: 'Liens communautaires' }, amountMinor: 12500000, currency: 'CAD', status: { en: 'Active', fr: 'En vigueur' } },
    { id: '1502', gcsOrganizationId: '1401', reference: 'DEMO-GC-2026-002', title: { en: 'Digital skills for everyone', fr: 'Compétences numériques pour tous' }, amountMinor: 8000000, currency: 'CAD', status: { en: 'Active', fr: 'En vigueur' } },
    { id: '1503', gcsOrganizationId: '1402', reference: 'DEMO-GC-2026-003', title: { en: 'Northern learning network', fr: 'Réseau d’apprentissage du Nord' }, amountMinor: 12500000, currency: 'CAD', status: { en: 'Active', fr: 'En vigueur' } },
  ],
  claims: [
    { id: '911', agreementId: '1501', reference: 'DEMO-CLM-2026-001', title: { en: 'October 2026 claim', fr: 'Demande de remboursement d’octobre 2026' }, amountMinor: 1250000, currency: 'CAD', status: { en: 'Received', fr: 'Reçue' } },
    { id: '912', agreementId: '1503', reference: 'DEMO-CLM-2026-002', title: { en: 'September 2026 claim', fr: 'Demande de remboursement de septembre 2026' }, amountMinor: 875000, currency: 'CAD', status: { en: 'Received', fr: 'Reçue' } },
  ],
  forecasts: [
    { id: '913', agreementId: '1501', reference: 'DEMO-FCT-2026-001', title: { en: 'January–March 2027 forecast', fr: 'Prévision de janvier à mars 2027' }, amountMinor: 2200000, currency: 'CAD', status: { en: 'Current', fr: 'Courante' } },
    { id: '914', agreementId: '1503', reference: 'DEMO-FCT-2026-002', title: { en: 'January–March 2027 forecast', fr: 'Prévision de janvier à mars 2027' }, amountMinor: 1500000, currency: 'CAD', status: { en: 'Current', fr: 'Courante' } },
  ],
})

export const initialOrganizationLinks = createOrganizationLinkStateSchema(organizationSources).parse({
  version: 1,
  links: [
    { portalOrganizationId: '901', gcsOrganizationId: '1401', linkedAt: '2026-11-03T14:00:00.000Z' },
    { portalOrganizationId: '903', gcsOrganizationId: '1403', linkedAt: '2026-11-03T14:00:00.000Z' },
  ],
})
