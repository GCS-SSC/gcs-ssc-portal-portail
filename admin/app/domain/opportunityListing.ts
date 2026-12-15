import { z } from 'zod'
import { opportunityOption, opportunityOptionKey, opportunityWindow, parseFundingAmount } from './agencyFunding'
import { listingInformationWrite } from './opportunitySummary'
import { productionId, sharedOpportunityWrite } from './production'
import type { sharedOpportunity } from './production'
import type { ListingTaskKey } from '../../../shared/opportunitySetup'

export type ListingOpportunity = z.infer<typeof sharedOpportunity>
export type ListingField = Exclude<ListingTaskKey, 'destination'>
export const languages = ['en', 'fr'] as const
export const dates = ['opensAt', 'closesAt'] as const
export const blankText = () => ({ en: '', fr: '' })
export function listingDraft({ context }: ListingOpportunity, key: ListingField, locale: 'en' | 'fr') {
  const info = context.information ?? {}
  const value = key === 'opensAt' || key === 'closesAt' || key === 'funder' ? undefined : info[key]
  const rows = Array.isArray(value) ? value.map(item => 'title' in item ? item.title : item)
    : value && typeof value === 'object' ? [value] : []
  return {
    funderId: info.funder?.id ?? '',
    supportSkipped: key === 'support' && Boolean(info.supportSkipped),
    amount: typeof value === 'number' ? (value / 100).toFixed(2).replace('.', locale === 'fr' ? ',' : '.') : '',
    opensAt: context.opensAt ?? '', closesAt: context.closesAt ?? '',
    rows: rows.length ? rows.map(row => ({ ...row })) : [blankText()],
    links: info.links?.map(link => ({ label: { ...link.label }, url: link.url })) ?? [],
  }
}
export type ListingDraft = ReturnType<typeof listingDraft>
export function listingErrors(key: ListingField, draft: ListingDraft, opportunity: ListingOpportunity) {
  const errors = new Map<string, 'window' | 'amount' | 'text' | 'duplicate' | 'url' | 'agencyRequired'>()
  if (key === 'funder') {
    if (!productionId.safeParse(draft.funderId).success) errors.set('funder', 'agencyRequired')
  } else if (key === 'opensAt' || key === 'closesAt') {
    const window = { opensAt: draft.opensAt.trim(), closesAt: draft.closesAt.trim() }
    if (!opportunityWindow.safeParse(window).success) {
      errors.set(opportunityWindow.shape.opensAt.safeParse(window.opensAt).success ? 'closesAt' : 'opensAt', 'window')
    }
  } else if (key === 'minimumCents' || key === 'maximumCents' || key === 'totalCents') {
    const cents = parseFundingAmount(draft.amount)
    const info = { ...listingInformationWrite(opportunity.context.information ?? {}), [key]: cents }
    if (cents === null || !sharedOpportunityWrite.shape.information.safeParse(info).success) errors.set('amount', 'amount')
  } else {
    const seen = new Set<string>()
    const option = key === 'regions' || key === 'applicants'
    const limit = option ? 120 : key === 'summary' || key === 'objectives' ? 255 : 5000
    draft.rows.forEach((row, index) => {
      for (const lang of languages) {
        if (!row[lang].trim() || row[lang].trim().length > limit) errors.set('row-' + index + lang, 'text')
      }
      const name = opportunityOptionKey(row)
      if (option && seen.has(name)) errors.set('row-' + index + 'en', 'duplicate')
      seen.add(name)
    })
    if (key === 'instructions') draft.links.forEach(({ label, url }, index) => {
      for (const lang of languages) {
        if (!label[lang].trim() || label[lang].trim().length > 255) errors.set('link-' + index + lang, 'text')
      }
      if (!z.string().trim().max(2048).pipe(z.httpUrl()).safeParse(url).success) errors.set('url-' + index, 'url')
    })
  }
  return errors
}

export async function listingCommand({ opportunity, key, draft, skip }: {
  opportunity: ListingOpportunity; key: ListingField; draft: ListingDraft; skip?: boolean
}) {
  const { context, revision, id } = opportunity
  const information = listingInformationWrite(context.information ?? {})
  let window = context.opensAt ? { opensAt: context.opensAt, closesAt: context.closesAt } : undefined
  const [first] = draft.rows
  if (!first) throw new Error('Missing listing row')
  switch (key) {
    case 'opensAt': case 'closesAt':
      window = { opensAt: draft.opensAt.trim(), closesAt: draft.closesAt.trim() }
      break
    case 'minimumCents': case 'maximumCents': case 'totalCents': {
      const amount = parseFundingAmount(draft.amount)
      if (amount === null) throw new Error('Invalid amount')
      information[key] = amount
      break
    }
    case 'applicants': case 'regions':
      information[key] = await Promise.all(draft.rows.map(opportunityOption))
      break
    case 'funder': information.funderId = draft.funderId; break
    case 'objectives': information.objectives = draft.rows; break
    case 'support':
      information.support = skip ? undefined : first
      information.supportSkipped = Boolean(skip)
      break
    case 'instructions':
      information.instructions = first
      information.links = draft.links
      break
    default: information[key] = first
  }
  return sharedOpportunityWrite.parse({
    id, expectedRevision: revision, title: context.title, businessReference: context.businessReference,
    supportEmail: context.supportEmail, streamIds: context.streams.map(stream => stream.id), window, information,
  })
}

export function listingValue({ context }: ListingOpportunity, key: ListingField, locale: 'en' | 'fr') {
  const regional = locale === 'fr' ? 'fr-CA' : 'en-CA'
  if (key === 'opensAt' || key === 'closesAt') {
    const stamp = context[key]
    return stamp && new Intl.DateTimeFormat(regional, {
      dateStyle: 'long', timeStyle: 'long', timeZone: 'UTC',
    }).format(new Date(stamp))
  }
  const value = context.information?.[key]
  if (typeof value === 'number') return new Intl.NumberFormat(regional, { style: 'currency', currency: 'CAD' }).format(value / 100)
  if (Array.isArray(value)) return value.map(item => ('title' in item ? item.title : item)[locale]).join('\n')
  return value && ('title' in value ? value.title : value)[locale]
}

export type ListingPart = Exclude<keyof ListingDraft, 'supportSkipped'> | 'support' | 'en' | 'fr'
export type ListingChoices = Partial<Record<ListingPart, 'mine' | 'latest'>>

export function mergeListing({ key, original, local, latest, choices = {} }: {
  key: ListingField; original: ListingDraft; local: ListingDraft; latest: ListingDraft; choices?: ListingChoices
}) {
  const conflicts: ListingPart[] = []
  const draft = { ...latest }
  function source(part: ListingPart, read: (values: ListingDraft) => unknown) {
    const before = JSON.stringify(read(original))
    const mine = JSON.stringify(read(local))
    const saved = JSON.stringify(read(latest))
    if (mine === before || mine === saved) return latest
    if (saved === before || choices[part] === 'mine') return local
    if (!choices[part]) conflicts.push(part)
    return latest
  }
  const pair = (row: ReturnType<typeof blankText>) => [row.en.trim(), row.fr.trim()]
  if (key === 'opensAt' || key === 'closesAt') {
    for (const date of dates) {
      draft[date] = source(date, values => {
        const raw = values[date].trim()
        return opportunityWindow.shape[date].safeParse(raw).data ?? raw
      })[date]
    }
  } else if (key === 'funder') {
    draft.funderId = source('funderId', values => values.funderId).funderId
  } else if (key === 'minimumCents' || key === 'maximumCents' || key === 'totalCents') {
    draft.amount = source('amount', values => parseFundingAmount(values.amount) ?? values.amount.trim()).amount
  } else if (key === 'regions' || key === 'applicants' || key === 'objectives') {
    draft.rows = source('rows', values => values.rows.map(pair)).rows
  } else if (key === 'support' && (local.supportSkipped || latest.supportSkipped)) {
    const support = source('support', values => values.supportSkipped ? null : values.rows.map(pair))
    draft.supportSkipped = support.supportSkipped
    draft.rows = support.supportSkipped ? [blankText()] : support.rows
  } else {
    const row = blankText()
    for (const lang of languages) {
      const selected = source(lang, values => values.rows[0]?.[lang].trim())
      row[lang] = selected.rows[0]?.[lang] ?? ''
    }
    draft.rows = [row]
    if (key === 'instructions') {
      draft.links = source('links', values => values.links.map(link => [pair(link.label), link.url.trim()])).links
    }
  }
  return { draft, conflicts }
}
