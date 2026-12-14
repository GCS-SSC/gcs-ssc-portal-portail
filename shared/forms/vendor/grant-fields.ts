import type { ActivityConfig, ActivityRow, BudgetConfig, BudgetRow, GrantOption } from '@gcs-ssc-portal-portail/forms'

export interface GrantInput {
  path: string
  label: string
  value: string
  type: 'text' | 'textarea' | 'money' | 'date' | 'percentage' | 'select'
  required: boolean
  readonly?: boolean
  maxLength?: number
  options?: { value: string; label: string }[]
}
const choices = (options: GrantOption[], locale: 'en' | 'fr') => options.map(option => ({ value: option.id, label: option.label[locale] }))
type BudgetOption = GrantOption & { categoryId?: string }

function localizedLabels(options: BudgetOption[], locale: 'en' | 'fr') {
  const other = locale === 'en' ? 'fr' : 'en'
  const key = (option: BudgetOption) => JSON.stringify([
    option.categoryId, option.label[locale].trim().normalize().toLowerCase().replace(/\s+/g, ' '),
  ])
  const seen = new Set<string>()
  const collisions = new Set<string>()
  for (const option of options) {
    const name = key(option)
    if (seen.has(name)) collisions.add(name)
    seen.add(name)
  }
  return new Map(options.map(option => {
    const label = option.label[locale]
    return [option.id, collisions.has(key(option)) ? `${label} (${option.label[other]})` : label]
  }))
}

export function budgetCostLabels(config: BudgetConfig, locale: 'en' | 'fr') {
  return {
    categories: localizedLabels(config.categories, locale),
    items: localizedLabels(config.costItems, locale),
  }
}

export const budgetFields = (config: BudgetConfig, row: BudgetRow, locale: 'en' | 'fr'): GrantInput[] => {
  const item = config.costItems.find(option => option.id === row.costItemId)
  const labels = budgetCostLabels(config, locale)
  const calculated = Boolean(item && item.calculation.mode !== 'manual')
  const fields: GrantInput[] = [
    { path: 'fiscalYearId', label: 'grantFiscalYear', value: row.fiscalYearId, type: 'select', required: true, options: choices(config.fiscalYears, locale) },
    { path: 'costItemId', label: 'grantCostItem', value: row.costItemId, type: 'select', required: true, options: config.costItems.map(option => ({
      value: option.id, label: `${labels.categories.get(option.categoryId) ?? ''} / ${labels.items.get(option.id)}`,
    })) },
    { path: 'subsection', label: 'grantSubsection', value: row.subsection, type: 'text', required: true, maxLength: 255 },
    { path: 'description', label: 'grantDescription', value: row.description, type: 'textarea', required: true, maxLength: 5000 },
    { path: 'currency', label: 'grantCurrency', value: row.currency, type: 'select', required: true, options: config.currencies.map(value => ({ value, label: value })) },
    { path: 'totalCost', label: 'grantTotalCost', value: row.totalCost, type: 'money', required: true },
    { path: 'programFunding', label: calculated ? 'grantCalculatedFunding' : 'grantProgramFunding', value: row.programFunding, type: 'money', required: !calculated, readonly: calculated }
  ]
  if (calculated) fields.push({ path: 'percentage', label: 'grantPercentage',
    value: row.percentage || String(item!.calculation.percentage), type: 'percentage', required: false, readonly: !item!.calculation.allowOverride })
  return fields
}
export const fundingFields = (config: BudgetConfig, source: BudgetRow['otherFunding'][number], locale: 'en' | 'fr'): GrantInput[] => [
  { path: 'subtypeId', label: 'grantFundingSubtype', value: source.subtypeId, type: 'select', required: true,
    options: config.fundingSubtypes.map(option => ({ value: option.id, label: `${config.fundingTypes.find(type => type.id === option.typeId)?.label[locale] ?? ''} / ${option.label[locale]}` })) },
  { path: 'amount', label: 'grantAmount', value: source.amount, type: 'money', required: true },
  ...(['en', 'fr'] as const).map(language => ({ path: `description.${language}`, label: language === 'en' ? 'grantSourceDescriptionEn' : 'grantSourceDescriptionFr',
    value: source.description[language], type: 'textarea' as const, required: false, maxLength: 255 }))
]
function activityLanguages(config: ActivityConfig, value: ActivityRow['name'], locale: 'en' | 'fr') {
  if (config.bilingual) return ['en', 'fr'] as const
  const other = locale === 'en' ? 'fr' : 'en'
  return [!value[locale].trim() && value[other].trim() ? other : locale] as const
}

export const activityFields = (config: ActivityConfig, row: ActivityRow, locale: 'en' | 'fr'): GrantInput[] => [
  ...(['name', 'description', 'expectedResults'] as const).flatMap(field =>
    activityLanguages(config, row[field], locale).map(language => ({ path: `${field}.${language}`,
      label: `grantActivity${field === 'name' ? 'Name' : field === 'description' ? 'Description' : 'Results'}${config.bilingual ? language === 'en' ? 'En' : 'Fr' : ''}`,
      value: row[field][language], type: field === 'name' ? 'text' as const : 'textarea' as const,
      required: config.bilingual || (!row[field].en.trim() && !row[field].fr.trim()) || Boolean(row[field][language].trim()), maxLength: field === 'name' ? 255 : 5000 }))),
  { path: 'startDate', label: 'grantStartDate', value: row.startDate, type: 'date', required: true },
  { path: 'endDate', label: 'grantEndDate', value: row.endDate, type: 'date', required: true }
]
