import type { FundingRecord } from './agencyFunding'
import { budgetStreamOptions } from './budgetStreams'
import { nanoid } from 'nanoid'
import { activityConfigSchema, budgetConfigSchema, defaultGrantConfig, grantConfigurationReady } from '@gcs-ssc-portal-portail/forms'
import type { ActivityConfig, BudgetConfig, GrantOption } from '@gcs-ssc-portal-portail/forms'

type Activities = { type: 'activities'; config: ActivityConfig }
type Costs = Pick<BudgetConfig, 'categories' | 'costItems' | 'sourceStreamIds'>
type Budget = { type: 'budget'; config: BudgetConfig; inactiveCosts?: Costs }
export type GrantSettings = Activities | Budget

export function createGrantSettings(type: 'activities'): Activities
export function createGrantSettings(type: 'budget'): Budget
export function createGrantSettings(type: GrantSettings['type']): GrantSettings
export function createGrantSettings(type: GrantSettings['type']): GrantSettings {
  if (type === 'activities') return { type, config: defaultGrantConfig(type) }
  return { type, config: { ...defaultGrantConfig(type), sourceStreamIds: [], categories: [], costItems: [] } }
}

export function switchBudgetSource(grant: Budget, source: string) {
  const config = grant.config
  const streams = source === 'streams'
  if (streams === (config.sourceStreamIds !== undefined)) return
  const next = grant.inactiveCosts ?? (streams ? { sourceStreamIds: [], categories: [], costItems: [] } : defaultGrantConfig('budget'))
  grant.inactiveCosts = { categories: config.categories, costItems: config.costItems, sourceStreamIds: config.sourceStreamIds }
  config.categories = next.categories
  config.costItems = next.costItems
  if (streams) config.sourceStreamIds = next.sourceStreamIds ?? []
  else delete config.sourceStreamIds
}

type CostItem = BudgetConfig['costItems'][number]
const streamSettings = new WeakMap<BudgetConfig, Map<string, CostItem>>()

export function missingCalculationSource(config: BudgetConfig) {
  return config.costItems.some(({ calculation }) => calculation.mode === 'category'
    && !config.categories.some(category => category.id === calculation.sourceCategoryId))
}

export function selectBudgetStreams(config: BudgetConfig, records: FundingRecord[], ids: string[]) {
  const options = budgetStreamOptions(records, ids)
  const previous = streamSettings.get(config) ?? new Map<string, CostItem>()
  for (const item of config.costItems) previous.set(item.id, item)
  streamSettings.set(config, previous)
  config.sourceStreamIds = [...ids]
  config.categories = options?.categories ?? []
  config.costItems = options?.costItems.map(item => {
    const saved = previous.get(item.id)
    return saved ? { ...saved, label: item.label, categoryId: item.categoryId } : item
  }) ?? []
}

export function grantOption(): GrantOption {
  return { id: 'option_' + nanoid(), label: { en: '', fr: '' } }
}

export function rowLimit(value: string) {
  return /^\d{1,3}$/.test(value) ? Number(value) : Number.NaN
}

export function validGrantSettings(grant: GrantSettings | null | undefined): boolean {
  if (!grant) return false
  const schema = grant.type === 'activities' ? activityConfigSchema : budgetConfigSchema
  return schema.safeParse(grant.config).success && grantConfigurationReady({ ...grant, required: true })
}
