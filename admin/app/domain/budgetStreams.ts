import type { BudgetConfig } from '@gcs-ssc-portal-portail/forms'
import { opportunityOptionKey, type FundingRecord } from './agencyFunding'

type StreamOptions = Pick<BudgetConfig, 'categories' | 'costItems'>
type Category = { label: FundingRecord['title']; items: Map<string, FundingRecord['title']> }

function optionId(prefix: string, key: string) {
  let hash = 0xcbf29ce484222325n
  for (const byte of new TextEncoder().encode(key))
    hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n)
  return prefix + hash.toString(36)
}

export function budgetStreamOptions(records: FundingRecord[], streamIds: string[]): StreamOptions | undefined {
  const selected = new Set(streamIds)
  if (!selected.size || selected.size !== streamIds.length) return
  const streams = records.filter(record => record.kind === 'stream' && selected.has(record.id))
  if (streams.length !== selected.size) return

  const groups = new Map<string, Category>()
  const parents = new Map<string, Category>()
  const ordered = records.filter(record => record.kind === 'streamCategory' || record.kind === 'streamLineItem')
    .sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0)
  for (const record of ordered) {
    if (record.kind !== 'streamCategory' || !record.parentId || !selected.has(record.parentId)) continue
    const key = opportunityOptionKey(record.title)
    const group = groups.get(key) ?? { label: { ...record.title }, items: new Map() }
    groups.set(key, group)
    parents.set(record.id, group)
  }
  for (const record of ordered) {
    if (record.kind !== 'streamLineItem' || !record.parentId) continue
    const group = parents.get(record.parentId)
    if (!group) continue
    const key = opportunityOptionKey(record.title)
    if (!group.items.has(key)) group.items.set(key, { ...record.title })
  }

  const categories: StreamOptions['categories'] = []
  const costItems: StreamOptions['costItems'] = []
  for (const key of [...groups.keys()].sort()) {
    const group = groups.get(key)!
    if (!group.items.size) continue
    const categoryId = optionId('category_', key)
    categories.push({ id: categoryId, label: group.label })
    for (const item of [...group.items.keys()].sort()) {
      costItems.push({
        id: optionId('item_', JSON.stringify([key, item])), categoryId, label: group.items.get(item)!,
        calculation: { mode: 'manual', sourceCategoryId: null, percentage: null, allowOverride: false },
      })
      if (costItems.length > 200) return
    }
  }
  if (costItems.length) return { categories, costItems }
}
