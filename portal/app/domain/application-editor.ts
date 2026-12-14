import { parseMoney } from '@gcs-ssc-portal-portail/forms/money'
import type { ApplicationChecks } from '../../../shared/applicationChecks'

export function initialChecks(eligible: boolean | undefined, legalName: string | undefined) {
  return eligible ? { eligible, legalName } : undefined
}

export function applicationDetails(checks: ApplicationChecks, field: 'legalName' | 'organizationType' | 'registeredAddress' | 'spendingLocation', value: string) {
  return { ...checks, [field]: value, confirmed: field === 'spendingLocation' && checks.confirmed }
}

export function applicationAmount(input: string) {
  const amount = parseMoney(input)
  if (amount.kind === 'blank') return undefined
  if (amount.kind !== 'valid' || amount.cents < 0n || amount.cents > BigInt(Number.MAX_SAFE_INTEGER)) return null
  return Number(amount.cents)
}
