import { expect, test } from 'bun:test'
import { listingTasks } from '../../shared/opportunitySetup'
import { listingCommand, listingDraft, listingErrors, listingValue, mergeListing } from '../app/domain/opportunityListing'
import { sharedOpportunity, sharedOpportunityWrite } from '../app/domain/production'
import { opportunityOption } from '../app/domain/agencyFunding'

const title = { en: 'Community gardens', fr: 'Jardins communautaires' }
const opportunity = sharedOpportunity.parse({
  id: '12', revision: 4, context: {
    kind: 'opportunity', title, businessReference: 'G-12', supportEmail: 'gardens@example.test',
    streams: [{ id: '3', title }, { id: '8', title }], opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-03-01T00:00:00Z',
    information: { totalCents: 50000, maximumCents: 25000, description: title, support: title, links: [{ label: title, url: 'https://example.test' }] },
  },
})

test('saving a localized zero preserves the revision, streams, identity, schedule and unrelated answers', async () => {
  const key = 'minimumCents'
  const draft = listingDraft(opportunity, key, 'fr')
  expect(draft.amount).toBe('')
  for (const amount of ['', '1.001', '-1', '250,01', '500.01']) {
    draft.amount = amount
    expect(listingErrors(key, draft, opportunity).get('amount')).toBe('amount')
  }
  draft.amount = '0,00'
  expect(listingErrors(key, draft, opportunity).size).toBe(0)
  const command = await listingCommand({ opportunity, key, draft })
  expect(command).toEqual({
    id: '12', expectedRevision: 4, title, businessReference: 'G-12', supportEmail: 'gardens@example.test', streamIds: ['3', '8'],
    window: { opensAt: opportunity.context.opensAt, closesAt: opportunity.context.closesAt },
    information: { ...opportunity.context.information, minimumCents: 0 },
  })
  const saved = { ...opportunity, context: { ...opportunity.context, information: command.information } }
  expect(listingDraft(saved, key, 'fr').amount).toBe('0,00')
  expect(listingValue(saved, key, 'en')).toContain('0.00')
})

test('either schedule task saves the UTC pair and rejects an invalid instant or an empty window', async () => {
  for (const key of ['opensAt', 'closesAt'] as const) {
    const draft = listingDraft(opportunity, key, 'en')
    draft.opensAt = '2027-02-30T00:00:00Z'
    expect(listingErrors(key, draft, opportunity).has('opensAt')).toBe(true)
    draft.opensAt = draft.closesAt
    expect(listingErrors(key, draft, opportunity).has('closesAt')).toBe(true)
    draft.closesAt = '2027-03-01T00:00:01Z'
    expect((await listingCommand({ opportunity, key, draft })).window?.closesAt).toBe(draft.closesAt)
  }
})

test('filter names require both languages, reject normalized duplicates and reuse catalogue identifiers', async () => {
  const key = 'regions'
  const draft = listingDraft(opportunity, key, 'en')
  draft.rows = [{ en: 'North', fr: '' }]
  expect(listingErrors(key, draft, opportunity).has('row-0fr')).toBe(true)
  draft.rows = [{ en: 'North', fr: 'Nord' }, { en: ' NORTH ', fr: 'Nord' }]
  expect(listingErrors(key, draft, opportunity).has('row-1en')).toBe(true)
  draft.rows.pop()
  const command = await listingCommand({ opportunity, key, draft })
  expect(command.information?.regions).toEqual([await opportunityOption({ en: 'North', fr: 'Nord' })])
})

test('support can be explicitly skipped, then supplied again without mutating the previous revision', async () => {
  const key = 'support'
  const draft = listingDraft(opportunity, key, 'fr')
  const skipped = await listingCommand({ opportunity, key, draft, skip: true })
  expect(skipped.information?.support).toBeUndefined()
  expect(listingTasks({ information: skipped.information }, false).find(task => task.key === key)?.status).toBe('complete')
  const prior = { ...opportunity, context: { ...opportunity.context, information: skipped.information } }
  const added = await listingCommand({ opportunity: prior, key, draft })
  expect(added.information?.supportSkipped).toBe(false)
  expect(added.information?.support).toEqual(title)
  expect(skipped.information?.supportSkipped).toBe(true)
})

test('guidance validates link labels and protocols and saves deliberate removals', async () => {
  const key = 'instructions'
  const draft = listingDraft(opportunity, key, 'en')
  draft.rows = [title]
  draft.links = [{ label: { en: 'Map', fr: '' }, url: 'file:///tmp' }]
  expect([...listingErrors(key, draft, opportunity).keys()]).toEqual(['link-0fr', 'url-0'])
  draft.links = []
  expect((await listingCommand({ opportunity, key, draft })).information?.links).toEqual([])
  expect(opportunity.context.information?.links).toHaveLength(1)
})

test('funding organization saves the selected agency ID and never accepts authored names', async () => {
  const key = 'funder'
  const draft = listingDraft(opportunity, key, 'en')
  expect(draft.funderId).toBe('')
  expect(listingErrors(key, draft, opportunity).has('funder')).toBe(true)
  draft.funderId = '1301'
  expect(listingErrors(key, draft, opportunity).size).toBe(0)
  const command = await listingCommand({ opportunity, key, draft })
  expect(command.information).toEqual({ ...opportunity.context.information, funderId: '1301' })
  const funder = { id: '1301', title: { en: 'Community Access Agency', fr: 'Agence d’accès communautaire' } }
  for (const information of [{ funder }, { funderId: '' }, { funderId: funder.id, funder }]) {
    expect(sharedOpportunityWrite.safeParse({ ...command, information }).success).toBe(false)
  }
  const saved = sharedOpportunity.parse({ ...opportunity, context: { ...opportunity.context, information: { funder } } })
  expect(listingDraft(saved, key, 'fr').funderId).toBe(funder.id)
  expect(listingValue(saved, key, 'fr')).toBe(funder.title.fr)
  const amount = listingDraft(saved, 'totalCents', 'en')
  amount.amount = '5'
  expect(listingErrors('totalCents', amount, saved).size).toBe(0)
  expect((await listingCommand({ opportunity: saved, key: 'totalCents', draft: amount })).information)
    .toEqual({ funderId: funder.id, totalCents: 500 })
})

test('schedule commands use the same UTC precision on first save and retry', async () => {
  const draft = listingDraft(opportunity, 'opensAt', 'en')
  draft.opensAt = '2027-01-01T00:00:00.000Z'
  draft.closesAt = '2027-03-01T00:00:00.120000Z'
  const command = await listingCommand({ opportunity, key: 'opensAt', draft })
  expect(command.window).toEqual({ opensAt: '2027-01-01T00:00:00Z', closesAt: '2027-03-01T00:00:00.12Z' })
  draft.opensAt = '2027-01-01T00:00:00.1234567Z'
  expect(listingErrors('opensAt', draft, opportunity).get('opensAt')).toBe('window')
})

test('reloading a stale date pair keeps independent edits and checks the combined window', async () => {
  for (const key of ['opensAt', 'closesAt'] as const) {
    const original = listingDraft(opportunity, key, 'en')
    const local = { ...original, closesAt: '2027-01-25T00:00:00Z', opensAt: '2027-01-01T00:00:00.000Z' }
    const saved = { ...opportunity, revision: 5, context: { ...opportunity.context,
      opensAt: '2027-02-01T00:00:00Z', businessReference: 'G-13' } }
    const latest = listingDraft(saved, key, 'en')
    const { draft, conflicts } = mergeListing({ key, original, local, latest })
    expect(conflicts).toEqual([])
    expect(draft.opensAt).toBe(latest.opensAt)
    expect(draft.closesAt).toBe(local.closesAt)
    expect(listingErrors(key, draft, saved).get('closesAt')).toBe('window')
    draft.closesAt = '2027-03-25T00:00:00Z'
    expect(await listingCommand({ key, draft, opportunity: saved })).toMatchObject({
      expectedRevision: 5, businessReference: 'G-13', window: { opensAt: latest.opensAt, closesAt: draft.closesAt },
    })
    const again = mergeListing({ key, original: latest, local: draft, latest: { ...latest, closesAt: '2027-03-20T00:00:00Z' } })
    expect(again.conflicts).toEqual(['closesAt'])
  }
})

test('merge bilingual prose independently and require a decision for each divergent translation', () => {
  for (const key of ['summary', 'eligibility', 'description', 'relevantDates', 'support', 'instructions'] as const) {
    const original = listingDraft(opportunity, key, 'fr')
    const first = original.rows[0]!
    const local = { ...original, rows: [{ ...first, en: 'Workshop' }] }
    const latest = { ...original, rows: [{ ...first, fr: 'Atelier' }] }
    const merged = mergeListing({ key, original, local, latest })
    expect(merged.conflicts).toEqual([])
    expect(merged.draft.rows).toEqual([{ en: 'Workshop', fr: 'Atelier' }])
    const divergent = { key, original, local: merged.draft, latest: { ...original, rows: [{ en: 'Seminar', fr: 'Séminaire' }] } }
    expect(mergeListing(divergent).conflicts).toEqual(['en', 'fr'])
    const resolved = mergeListing({ ...divergent, choices: { en: 'latest', fr: 'mine' } })
    expect(resolved.conflicts).toEqual([])
    expect(resolved.draft.rows).toEqual([{ en: 'Seminar', fr: 'Atelier' }])
    expect(mergeListing({ key, original, local, latest: local }).conflicts).toEqual([])
    expect(local.rows[0]?.fr).toBe(first.fr)
  }
})

test('ordered rows and guidance links require a whole list choice on divergent changes', () => {
  const other = { en: 'Second', fr: 'Deuxième' }
  for (const key of ['applicants', 'regions', 'objectives'] as const) {
    const original = { ...listingDraft(opportunity, key, 'en'), rows: [title, other] }
    const local = { ...original, rows: [other] }
    const latest = { ...original, rows: [other, title] }
    const input = { key, original, local, latest }
    expect(mergeListing(input).conflicts).toEqual(['rows'])
    expect(mergeListing({ ...input, choices: { rows: 'latest' } }).draft.rows).toEqual(latest.rows)
    expect(mergeListing({ ...input, choices: { rows: 'mine' } }).draft.rows).toEqual(local.rows)
    expect(mergeListing({ ...input, local: original }).draft.rows).toEqual(latest.rows)
  }
  const key = 'instructions'
  const original = { ...listingDraft(opportunity, key, 'en'), rows: [title] }
  const local = { ...original, links: [] }
  const latest = { ...original, rows: [other], links: [{ label: title, url: 'https://example.test/new' }] }
  expect(mergeListing({ key, original, local, latest }).conflicts).toEqual(['links'])
  const removed = mergeListing({ key, original, local, latest, choices: { links: 'mine' } })
  expect(removed.draft.links).toEqual([])
  expect(removed.draft.rows).toEqual([other])
  expect(mergeListing({ key, original, local: { ...original, rows: [other] }, latest }).draft.links).toEqual(latest.links)
})

test('support skip is an explicit alternative to a changed translation', async () => {
  const key = 'support'
  const original = listingDraft(opportunity, key, 'fr')
  const skipped = { ...original, supportSkipped: true }
  const changed = { ...original, rows: [{ ...title, fr: 'Jardins' }] }
  for (const [local, latest] of [[skipped, changed], [changed, skipped]] as const) {
    const input = { key, original, local, latest }
    expect(mergeListing(input).conflicts).toEqual(['support'])
    for (const support of ['mine', 'latest'] as const) {
      const { draft } = mergeListing({ ...input, choices: { support } })
      const skip = (support === 'mine' ? local : latest).supportSkipped
      expect(draft.supportSkipped).toBe(skip)
      const command = await listingCommand({ key, draft, opportunity, skip: draft.supportSkipped })
      expect(command.information?.support).toEqual(skip ? undefined : changed.rows[0])
    }
  }
  expect(mergeListing({ key, original, local: skipped, latest: skipped }).conflicts).toEqual([])
})

test('amounts compare by cents, validate against new limits and distinguish a blank from zero', () => {
  const key = 'maximumCents'
  const original = listingDraft(opportunity, key, 'fr')
  const local = { ...original, amount: '250' }
  const latest = { ...original, amount: '0,00' }
  expect(mergeListing({ key, original, local, latest }).draft.amount).toBe('0,00')
  expect(mergeListing({ key, original, local: { ...local, amount: '0.0' }, latest }).conflicts).toEqual([])
  expect(mergeListing({ key, original, local: { ...local, amount: '' }, latest }).conflicts).toEqual(['amount'])
  const newLimit = { ...opportunity, context: { ...opportunity.context, information: { maximumCents: 25000, totalCents: 30000 } } }
  const merged = mergeListing({ key, original, local: { ...local, amount: '400' }, latest: listingDraft(newLimit, key, 'en') })
  expect(merged.conflicts).toEqual([])
  expect(listingErrors(key, merged.draft, newLimit).has('amount')).toBe(true)
})

test('funding organization choices compare agency IDs', () => {
  const key = 'funder'
  const original = listingDraft(opportunity, key, 'fr')
  const local = { ...original, funderId: '1301' }
  const latest = { ...original, funderId: '1302' }
  expect(mergeListing({ key, original, local, latest }).conflicts).toEqual(['funderId'])
  expect(mergeListing({ key, original, local, latest, choices: { funderId: 'latest' } }).draft.funderId).toBe('1302')
  expect(mergeListing({ key, original, local, latest: local }).conflicts).toEqual([])
})
