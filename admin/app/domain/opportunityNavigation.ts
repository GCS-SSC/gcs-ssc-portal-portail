import type { LocationQuery } from 'vue-router'
import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'

const sections = z.enum(['overview', 'listing', 'application', 'submissions', 'preview', 'publish'])
export type OpportunitySection = z.infer<typeof sections>
const tabs = z.enum(['listing', 'application', 'audience', 'activity'])
export type OpportunityTab = z.infer<typeof tabs>
const returnTabs = {
  overview: 'listing', listing: 'listing', application: 'application', preview: 'application',
  publish: 'audience', submissions: 'activity',
} satisfies Record<OpportunitySection, OpportunityTab>

export function opportunitySelection(query: LocationQuery) {
  const id = query.opportunity === undefined ? undefined
    : typeof query.opportunity === 'string' ? readRouteId('opportunity', query.opportunity) : ''
  const section = sections.safeParse(query.section).data ?? 'overview'
  const task = section === 'listing' && typeof query.task === 'string' ? query.task : undefined
  const tab = section === 'overview' ? tabs.safeParse(query.tab).data ?? 'listing'
    : task === 'opensAt' && query.returnTo === 'audience' ? 'audience' : returnTabs[section]
  return { id, section, task, tab }
}

export function opportunityPath(query: LocationQuery, id?: string, section: OpportunitySection = 'overview', task?: string) {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (['opportunity', 'tab', 'section', 'task', 'returnTo', 'listingTab', 'reportPage', 'submission'].includes(key)) continue
    for (const item of Array.isArray(value) ? value : [value]) {
      params.append(key, item ?? '')
    }
  }
  if (id) {
    params.set('opportunity', routeRecordId('opportunity', id))
    if (section !== 'overview') params.set('section', section)
    else if (query.opportunity === params.get('opportunity')) {
      const { tab } = opportunitySelection(query)
      if (tab !== 'listing') params.set('tab', tab)
    }
    if (section === 'listing' && task) params.set('task', task)
    if (section === 'application' && query.section === 'listing' && query.task === 'destination') params.set('returnTo', 'destination')
    if (section === 'preview' && query.tab === 'application' && !query.section) params.set('returnTo', 'overview')
    if (section === 'preview' && query.section === 'listing' && query.task === 'preview') params.set('returnTo', 'listing')
    if (section === 'listing' && task === 'opensAt' && query.tab === 'audience') params.set('returnTo', 'audience')
    if (section === 'listing' && task === 'eligibility' && query.section === 'application') params.set('returnTo', 'application')
  }
  return '/opportunities?' + params
}
