import type { FundingKind, FundingRecord } from '~/domain/agencyFunding'

const fixtureParents: Record<FundingKind, FundingKind | null> = {
  program: null, stream: 'program', opportunity: 'stream', agreement: 'stream',
  budget: 'agreement', category: 'budget', subsection: 'category', lineItem: 'subsection',
  streamCategory: 'stream', streamLineItem: 'streamCategory', outcome: 'stream', activity: 'agreement',
}

function seed(firstId: number, entries: [FundingKind, string, string][]): FundingRecord[] {
  const ids = new Map(entries.map(([kind], index) => [kind, String(firstId + index)]))
  return entries.map(([kind, en, fr], index) => {
    const parent = fixtureParents[kind]
    return {
      id: String(firstId + index),
      kind,
      parentId: parent ? ids.get(parent) ?? null : null,
      title: { en, fr },
      description: kind === 'program' ? {
        en: 'Supports local projects that respond to community needs.',
        fr: 'Soutient les projets locaux qui répondent aux besoins des collectivités.',
      } : undefined,
      outcomeId: kind === 'activity' ? ids.get('outcome') : undefined,
      amountCents: kind === 'lineItem' ? 1_850_000 : null,
    }
  })
}

export const manualFundingRecords = seed(1101, [
  ['program', 'Community Facilities', 'Installations communautaires'],
  ['stream', 'Accessible Spaces', 'Espaces accessibles'],
  ['opportunity', '2027 Accessibility Improvements', 'Améliorations de l’accessibilité 2027'],
  ['agreement', 'Maple Crossing Community Hub', 'Carrefour communautaire de Maple Crossing'],
  ['budget', '2027–28 Project Budget', 'Budget du projet 2027–2028'],
  ['category', 'Capital Costs', 'Coûts en capital'],
  ['subsection', 'Building Access', 'Accès au bâtiment'],
  ['lineItem', 'Automatic Door Installation', 'Installation de portes automatiques'],
  ['streamCategory', 'Capital improvements', 'Améliorations des immobilisations'],
  ['streamLineItem', 'Accessible entrances', 'Entrées accessibles'],
  ['outcome', 'Improved access to community spaces', 'Meilleur accès aux espaces communautaires'],
  ['activity', 'Retrofit the main entrance', 'Réaménager l’entrée principale'],
])

export const extensionFundingRecords = seed(1201, [
  ['program', 'Regional Resilience', 'Résilience régionale'],
  ['stream', 'Flood Preparedness', 'Préparation aux inondations'],
  ['opportunity', '2027 Shoreline Safety', 'Sécurité riveraine 2027'],
  ['agreement', 'Silver Brook Flood Readiness', 'Préparation aux inondations à Silver Brook'],
  ['budget', '2027–28 Approved Budget', 'Budget approuvé 2027–2028'],
  ['category', 'Equipment', 'Équipement'],
  ['subsection', 'Water Monitoring', 'Surveillance de l’eau'],
  ['lineItem', 'Portable Water Level Sensors', 'Capteurs portatifs de niveau d’eau'],
  ['streamCategory', 'Monitoring equipment', 'Équipement de surveillance'],
  ['streamLineItem', 'Water sensors', 'Capteurs d’eau'],
  ['outcome', 'Earlier flood detection', 'Détection plus rapide des inondations'],
  ['activity', 'Install river monitoring sensors', 'Installer des capteurs de surveillance du cours d’eau'],
])
