import { z } from 'zod'

export const opportunityIdentity = {
  businessReference: z.string().trim().min(1).max(128),
  supportEmail: z.string().trim().max(254).pipe(z.email()),
}

function bilingual(limit: number) {
  const text = z.string().trim().min(1).max(limit)
  return z.strictObject({ en: text, fr: text })
}

export function opportunityOptionKey(value: { en: string; fr: string }) {
  return JSON.stringify([value.en, value.fr].map(label => label.trim().normalize().toLowerCase().replace(/\s+/g, ' ')))
}

const option = z.strictObject({ id: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/), title: bilingual(120) })
const options = z.array(option).min(1).max(50).refine(items =>
  new Set(items.map(item => item.id)).size === items.length
  && new Set(items.map(item => opportunityOptionKey(item.title))).size === items.length)
const cents = z.number().int().min(0).max(999_999_999)
const guidance = bilingual(5000)
const amountKeys = ['minimumCents', 'maximumCents', 'totalCents'] as const

export const opportunityDetailsSchema = z.strictObject({
  summary: bilingual(255).optional(),
  applicants: options.optional(),
  regions: options.optional(),
  totalCents: cents.optional(),
  minimumCents: cents.optional(),
  maximumCents: cents.optional(),
  eligibility: guidance.optional(),
  description: guidance.optional(),
  relevantDates: guidance.optional(),
  objectives: z.array(bilingual(255)).min(1).max(50).optional(),
  instructions: guidance.optional(),
  support: guidance.optional(),
  supportSkipped: z.boolean().optional(),
  links: z.array(z.strictObject({ label: bilingual(255), url: z.string().trim().max(2048).pipe(z.httpUrl()) })).max(50).optional(),
}).superRefine((value, ctx) => {
  if (value.support && value.supportSkipped) ctx.addIssue({ code: 'custom', path: ['support'], message: 'Skipped support must be blank' })
  for (const [index, key] of amountKeys.entries()) {
    const amount = value[key]
    if (amount === undefined) continue
    for (const higher of amountKeys.slice(index + 1)) {
      const limit = value[higher]
      if (limit === undefined || amount <= limit) continue
      for (const field of [key, higher]) ctx.addIssue({ code: 'custom', path: [field], message: 'Invalid award range' })
    }
  }
})

export const opportunityInformationSchema = opportunityDetailsSchema.safeExtend({
  funder: z.strictObject({ id: option.shape.id, title: bilingual(255) }).optional(),
})

export type OpportunityInformation = z.infer<typeof opportunityInformationSchema>
type ListingContext = { information?: OpportunityInformation; opensAt?: string; closesAt?: string }
const groups = [
  ['summary', 'regions', 'funder', 'applicants'],
  ['totalCents', 'minimumCents', 'maximumCents'],
  ['opensAt', 'closesAt'],
  ['destination'],
  ['eligibility', 'description', 'relevantDates', 'objectives', 'instructions', 'support'],
] as const
export type ListingTaskKey = typeof groups[number][number]
export type ListingTask = { key: ListingTaskKey; group: number; status: 'empty' | 'partial' | 'complete' }

export function listingTasks(context: ListingContext, hasApplication: boolean): ListingTask[] {
  const { information = {}, opensAt, closesAt } = context
  const parsed = opportunityInformationSchema.safeParse(information)
  const errors = new Set(parsed.error?.issues.map(issue => issue.path[0]))
  const validWindow = z.iso.datetime().safeParse(opensAt).success && z.iso.datetime().safeParse(closesAt).success
    && Date.parse(opensAt ?? '') < Date.parse(closesAt ?? '')

  function status(key: ListingTaskKey): ListingTask['status'] {
    if (key === 'destination') return hasApplication ? 'complete' : 'empty'
    if (key === 'opensAt' || key === 'closesAt') return validWindow ? 'complete' : context[key] ? 'partial' : 'empty'
    if (errors.has(key) || (key === 'instructions' && errors.has('links'))
      || (key === 'support' && errors.has('supportSkipped'))) return 'partial'
    if (key === 'support' && information.supportSkipped) return 'complete'
    if (information[key] !== undefined) return 'complete'
    return key === 'instructions' && information.links?.length ? 'partial' : 'empty'
  }

  return groups.flatMap((keys, index) => keys.map(key => ({ key, group: index + 1, status: status(key) })))
}

export function listingComplete(context: ListingContext, hasApplication: boolean) {
  return listingTasks(context, hasApplication).every(task => task.status === 'complete')
}
