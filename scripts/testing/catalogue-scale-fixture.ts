import { nanoid } from 'nanoid'
import { Pool } from 'pg'

const themes = [
  ['Community infrastructure', 'Infrastructure communautaire'],
  ['Youth employment', 'Emploi des jeunes'],
  ['Climate resilience', 'Résilience climatique'],
  ['Rural accessibility', 'Accessibilité rurale'],
  ['Arts and heritage', 'Arts et patrimoine'],
  ['Digital inclusion', 'Inclusion numérique'],
]
const streams = [
  ['Planning and design', 'Planification et conception'],
  ['Capital projects', 'Projets d’immobilisations'],
  ['Community delivery', 'Prestation communautaire'],
  ['Capacity building', 'Renforcement des capacités'],
]

export async function seedLargeCatalogue(adminUrl: string | undefined, portalUrl: string | undefined) {
  if (!adminUrl || !portalUrl || new URL(adminUrl).pathname !== '/gcs_admin_demo'
    || new URL(portalUrl).pathname !== '/gcs_portal_demo') throw new Error('Use disposable browser databases')
  const fixture = 'fixture-' + nanoid()
  const agency = 'scale-' + fixture
  const importedAgency = 'imported-' + fixture
  const admin = new Pool({ connectionString: adminUrl })
  const portal = new Pool({ connectionString: portalUrl })
  type Label = { en: string; fr: string }
  const records: { id: string; kind: string; parentId: string | null; amountCents: null; title: Label; description?: Label }[] = []
  for (let i = 1; i <= 120; i++) {
    const [en, fr] = themes[(i - 1) % themes.length] ?? ['Funding', 'Financement']
    const program = 'program-' + i
    const code = String(i).padStart(3, '0')
    records.push({ id: program, kind: 'program', parentId: null, amountCents: null,
      title: { en: `${en} · Region ${code}`, fr: `${fr} · Région ${code}` },
      description: { en: `Regional funding for ${en.toLowerCase()}.`, fr: `Financement régional · ${fr}.` } })
    streams.forEach(([streamEn, streamFr], index) => {
      const stream = `${program}-stream-${index + 1}`
      records.push({ id: stream, kind: 'stream', parentId: program, amountCents: null,
        title: { en: streamEn, fr: streamFr } })
      const busyStream = i === 119 && index === 1
      for (let j = 1; j <= (busyStream ? 160 : 8); j++) {
        records.push({ id: `${stream}-agreement-${j}`, kind: 'agreement', parentId: stream, amountCents: null,
          title: { en: `${streamEn} agreement · Project ${j}`, fr: `Entente – ${streamFr} · Projet ${j}` } })
      }
      for (let j = 1; j <= (busyStream ? 80 : 4); j++) {
        records.push({ id: `${stream}-opportunity-${j}`, kind: 'opportunity', parentId: stream, amountCents: null,
          title: { en: `${streamEn} call · Intake ${j}`, fr: `Appel – ${streamFr} · Cycle ${j}` } })
      }
    })
  }
  try {
    await admin.query("INSERT INTO admin_agency (id,name_en,name_fr,source,acronym) VALUES ($1,'Regional Funding Portfolio','Portefeuille de financement régional','manual','RFP')", [agency])
    await admin.query('INSERT INTO business.manual_funding (agency_id,revision,records) VALUES ($1,1,$2)',
      [agency, JSON.stringify(records)])
    await admin.query(`INSERT INTO business.contexts (agency_id,source_id,revision,context_id,context)
      SELECT $1, 'manual', 1, item->>'id', jsonb_build_object('kind', item->>'kind', 'title', item->'title',
        'streamId', item->>'parentId', 'opensAt', '2020-01-01T00:00:00Z', 'closesAt', '2100-01-01T00:00:00Z',
        'proponentIds', CASE WHEN item->>'kind'='agreement' THEN jsonb_build_array('test-proponent') ELSE '[]'::jsonb END)
      FROM jsonb_array_elements($2::jsonb) item WHERE item->>'kind' IN ('agreement','opportunity')`, [agency, JSON.stringify(records)])
    await portal.query(`INSERT INTO portal_organization (id,name)
      SELECT $1 || '-' || i, (ARRAY['Community Society','Training Cooperative','Public Library','Regional Arts Council'])[1 + (i - 1) % 4]
        || ' · District ' || lpad(i::text, 3, '0') FROM generate_series(1, 520) AS i`, [fixture])
    await admin.query(`INSERT INTO business.links
      (agency_id,link_id,revision,context_id,organization_id,proponent_id,active)
      SELECT $1, 'link-' || i, 1, 'program-119-stream-2-agreement-7', $2 || '-' || i, 'test-proponent', true
      FROM generate_series(1, 30) AS i`, [agency, fixture])
    await admin.query("INSERT INTO admin_agency (id,name_en,name_fr,source,acronym) VALUES ($1,'Community Renewal Secretariat','Secrétariat du renouvellement communautaire','extension','CRS')", [importedAgency])
    await admin.query('INSERT INTO agency_integration_connection (id, agency_id) VALUES ($1,$2)', [fixture, importedAgency])
    await admin.query("INSERT INTO business.context_batches VALUES ($1,$2,'initial',1,'{}')", [importedAgency, fixture])
    const context = {
      kind: 'opportunity', streamId: 'renovations', opensAt: '2026-01-01T00:00:00Z',
      closesAt: '2027-01-01T00:00:00Z', proponentIds: [],
    }
    await admin.query(`INSERT INTO business.contexts VALUES ($1,$2,1,'renewal-intake',$3), ($1,$2,1,'historic-intake',$4)`,
      [importedAgency, 'gcs:' + fixture, JSON.stringify({
        ...context, title: { en: 'Library renovation intake', fr: 'Appel pour la rénovation de bibliothèques' },
        program: { id: 'infrastructure', title: { en: 'Community infrastructure', fr: 'Infrastructure communautaire' } },
        streamTitle: { en: 'Public building renovations', fr: 'Rénovation de bâtiments publics' },
      }), JSON.stringify({ ...context, title: { en: 'Historic renovation intake', fr: 'Appel historique de rénovation' } })])
    return { agency, organizationFixture: fixture, importedAgency }
  } finally {
    await Promise.all([admin.end(), portal.end()])
  }
}
