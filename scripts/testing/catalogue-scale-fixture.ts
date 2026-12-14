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
  const admin = new Pool({ connectionString: adminUrl })
  const portal = new Pool({ connectionString: portalUrl })
  type Label = { en: string; fr: string }
  const schedule = { opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z' }
  type RecordFields = { id: string; amountCents: null; title: Label }
  type CatalogueRecord = RecordFields & (
    | { kind: 'program'; parentId: null; description: Label }
    | { kind: 'stream'; parentId: string }
    | { kind: 'agreement'; parentId: string }
  )
  const records: CatalogueRecord[] = []
  const opportunities: { id: string; context: { kind: 'opportunity'; title: Label; streams: { id: string; revision: number }[]; proponentIds: string[] } & typeof schedule }[] = []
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
        opportunities.push({ id: `${stream}-opportunity-${j}`, context: {
          kind: 'opportunity', ...schedule, proponentIds: [], streams: [{ id: stream, revision: 1 }],
          title: { en: `${streamEn} call · Round ${j}`, fr: `Appel – ${streamFr} · Cycle ${j}` },
        } })
      }
    })
  }
  try {
    await admin.query("INSERT INTO admin_agency (id,name_en,name_fr,acronym) VALUES ($1,'Regional Funding Portfolio','Portefeuille de financement régional','RFP')", [agency])
    await admin.query("INSERT INTO business.manual_funding (agency_id,revision,records) VALUES ($1,1,'[]'::jsonb)", [agency])
    await portal.query(`INSERT INTO business.funding_records (agency_id,id,revision,record)
      SELECT $1, record->>'id', 1, record FROM jsonb_array_elements($2::jsonb) AS record`, [agency, JSON.stringify(records)])
    const contexts = records.filter(item => item.kind === 'agreement').map(item => ({
      id: item.id, context: { kind: item.kind, agreementRevision: 1, ...schedule, streamId: item.parentId, proponentIds: ['test-proponent'] },
    }))
    await portal.query(`INSERT INTO business.opportunities (agency_id,revision,id,context)
      SELECT $1, 1, id, context FROM jsonb_to_recordset($2::jsonb) AS items(id text, context jsonb)`, [agency, JSON.stringify(opportunities)])
    await portal.query(`INSERT INTO business.contexts (agency_id,revision,context_id,context)
      SELECT $1, 1, id, context FROM jsonb_to_recordset($2::jsonb) AS items(id text, context jsonb)`, [agency, JSON.stringify(contexts)])
    await portal.query(`INSERT INTO portal_organization (id,name)
      SELECT $1 || '-' || i, (ARRAY['Community Society','Training Cooperative','Public Library','Regional Arts Council'])[1 + (i - 1) % 4]
        || ' · District ' || lpad(i::text, 3, '0') FROM generate_series(1, 520) AS i`, [fixture])
    await portal.query(`INSERT INTO business.links
      (agency_id,link_id,revision,context_id,organization_id,proponent_id,active)
      SELECT $1, 'link-' || i, 1, 'program-119-stream-2-agreement-7', $2 || '-' || i, 'test-proponent', true
      FROM generate_series(1, 30) AS i`, [agency, fixture])
    return { agency, organizationFixture: fixture }
  } finally {
    await Promise.all([admin.end(), portal.end()])
  }
}
