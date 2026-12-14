import type { OpportunityInformation } from '../../../shared/opportunitySetup'

export function listingAmounts(information: OpportunityInformation | undefined, locale: 'en' | 'fr') {
  const currency = new Intl.NumberFormat(locale + '-CA', { style: 'currency', currency: 'CAD' })
  const format = (cents?: number) => cents === undefined ? undefined : currency.format(cents / 100)
  return {
    total: format(information?.totalCents),
    minimum: format(information?.minimumCents),
    maximum: format(information?.maximumCents),
  }
}
