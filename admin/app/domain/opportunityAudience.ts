import { routeRecordId } from 'portal-portail-record-ids'
import type { z } from 'zod'
import { listingComplete } from '../../../shared/opportunitySetup'
import type { ApplicationSetup } from './applicationSetup'
import type { OpportunityPublicationCommand, PublicationEntry, sharedOpportunity } from './production'

type Opportunity = z.infer<typeof sharedOpportunity>

export function audienceStatus(entry: PublicationEntry, now: number): 'paused' | 'scheduled' | 'closed' | 'accepting' {
  const { context, intakePaused } = entry.payload
  if (intakePaused) return 'paused'
  if (now < Date.parse(context.opensAt)) return 'scheduled'
  return now >= Date.parse(context.closesAt) ? 'closed' : 'accepting'
}

export function currentPublication(entry: PublicationEntry | undefined, opportunity: Pick<Opportunity, 'revision'>,
  setup: Pick<ApplicationSetup, 'revision' | 'published'>) {
  return setup.published && !entry?.payload.intakePaused && entry?.payload.contextRevision === opportunity.revision
    && entry.payload.applicationRevision === setup.revision
}

export function applicationReady(opportunity: Opportunity, setup: ApplicationSetup) {
  const criteria = opportunity.context.information?.eligibility
  return setup.published && setup.acknowledged && setup.forms.length > 0 && !!criteria
    && criteria.en === setup.eligibility?.en && criteria.fr === setup.eligibility?.fr
}

export function pausedRelease(head: Pick<PublicationEntry['payload'], 'intakePaused' | 'applicationRevision'> | undefined,
  revision: number) {
  return head?.intakePaused && head.applicationRevision === revision
}

export function reviewedPublication(opportunity: Opportunity, setup: ApplicationSetup, organizationId: string,
  head: PublicationEntry | undefined) {
  if (!organizationId || pausedRelease(head?.payload, setup.revision) || !applicationReady(opportunity, setup)
    || !listingComplete(opportunity.context, true)) return
  return {
    organizationId, contextId: opportunity.id, contextRevision: opportunity.revision,
    applicationRevision: setup.revision,
    bundles: [{ subject: 'application', forms: setup.forms.map(({ formId, revision }) => ({ formId, revision })) }],
  } satisfies Omit<OpportunityPublicationCommand, 'publicationId'>
}

export function applicationDestination(agency: string, opportunity: string, organization: string, locale: 'en' | 'fr') {
  const id = routeRecordId('opportunity', opportunity)
  const path = locale === 'fr' ? '/fr/financement/' + id + '/presenter-une-demande' : '/en/funding/' + id + '/apply'
  return path + '?' + new URLSearchParams({
    organization: routeRecordId('organization', organization), agency: routeRecordId('agency', agency),
  })
}
