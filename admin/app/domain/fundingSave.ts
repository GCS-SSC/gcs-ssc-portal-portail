import type { FundingRecord, SaveFunding } from './agencyFunding'

type CatalogueSource = {
  expectedRevision: number
  loadRecords: () => Promise<FundingRecord[]>
  allocateId: () => Promise<string>
}

class FundingEditConflict extends Error {
  readonly status = 409
}

async function prepareRecord(input: SaveFunding, { expectedRevision, loadRecords, allocateId }: CatalogueSource) {
  const records = await loadRecords()
  if (input.id !== null && !records.some(item => item.id === input.id && item.kind === input.kind && item.parentId === input.parentId)) {
    throw new FundingEditConflict('Catalogue edit target changed')
  }
  const year = input.fiscalYear?.year
  if (year !== undefined && records.some(item => item.kind === 'budget' && item.parentId === input.parentId
    && item.id !== input.id && item.fiscalYear === year)) {
    throw new FundingEditConflict('The selected fiscal year is now assigned')
  }
  let parentId = input.parentId
  const additions: FundingRecord[] = []
  if (input.budgetCategory) {
    const { budgetId, streamCategoryId } = input.budgetCategory
    const source = records.find(item => item.id === streamCategoryId && item.kind === 'streamCategory')
    if (source) {
      const existing = records.find(item => item.kind === 'category' && item.parentId === budgetId && item.streamCategoryId === source.id)
      parentId = existing?.id ?? await allocateId()
      if (!existing) additions.push({ id: parentId, kind: 'category', parentId: budgetId, streamCategoryId, title: source.title, amountCents: null })
    }
  }
  const id = input.id ?? await allocateId()
  const record = { ...input.fields, id, kind: input.kind, parentId, fiscalYear: year }
  const updated = input.id === null ? [...records, ...additions, record] : records.map(item => item.id === id ? record : item)
  return { id, body: { expectedRevision, records: updated, ...(input.fiscalYear && { expectedFiscalYears: [input.fiscalYear] }) } }
}

export function fundingSave(input: SaveFunding) {
  const { title, description } = input.fields
  const fields = { ...input.fields, title: { ...title }, description: description && { ...description } }
  const fiscalYear = input.fiscalYear && { ...input.fiscalYear }
  let command: Awaited<ReturnType<typeof prepareRecord>> | undefined
  return {
    agencyId: input.agencyId,
    get recordId() { return command?.id },
    async prepare(source: CatalogueSource) {
      command ??= await prepareRecord({ ...input, fields, fiscalYear }, source)
      return command
    },
  }
}

export type FundingSaveAttempt = ReturnType<typeof fundingSave>
