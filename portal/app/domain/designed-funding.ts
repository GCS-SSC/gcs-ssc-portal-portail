import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { designedFormAgreements, designedFormDemoDate, designedFormOrganization } from '../fixtures/designed-forms'

export type DesignedAvailability = 'available' | 'upcoming' | 'closed' | 'ineligible'

export function designedAvailability(definition: SurveyDefinition, personId: string, on = designedFormDemoDate): DesignedAvailability {
  const config = definition.designer
  if (!config) return 'available'
  if (config.opensOn && on < config.opensOn) return 'upcoming'
  if (config.closesOn && on > config.closesOn) return 'closed'
  const audience = config.audience
  if (!audience) return 'available'
  const organization = designedFormOrganization(personId)
  const includes = (selected: readonly string[] | undefined, value: string) => !selected?.length || selected.includes(value)
  const overlaps = (selected: readonly string[] | undefined, values: readonly string[]) => !selected?.length || selected.some(value => values.includes(value))
  if (!includes(audience.organizationIds, organization.id) || !includes(audience.organizationTypeIds, organization.type)) return 'ineligible'
  if (!overlaps(audience.programIds, organization.programs) || !overlaps(audience.streamIds, organization.streams)) return 'ineligible'
  if (!audience.agreementStatus && !audience.agreementOrganizationIds?.length && !audience.agreementOrganizationTypeIds?.length) return 'available'
  const agreements = designedFormAgreements.filter(agreement =>
    agreement.recipientId === organization.id
    && includes(audience.programIds, agreement.programId)
    && includes(audience.streamIds, agreement.streamId)
    && includes(audience.agreementOrganizationIds, agreement.counterpartId)
    && includes(audience.agreementOrganizationTypeIds, agreement.counterpartType)
  )
  if (audience.agreementStatus === 'none') return agreements.length ? 'ineligible' : 'available'
  return agreements.some(agreement => !audience.agreementStatus || agreement.status === audience.agreementStatus) ? 'available' : 'ineligible'
}

