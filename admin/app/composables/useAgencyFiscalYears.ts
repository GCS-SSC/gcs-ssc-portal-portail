import { agencyFiscalYears } from '~/domain/agencyFiscalYears'
import type { AgencyFiscalYear } from '~/domain/agencyFiscalYears'
import { agencyBusinessPath } from '~/domain/production'

export function useAgencyFiscalYears(agencyId: string) {
  const path = agencyBusinessPath(agencyId) + '/fiscal-years'
  const years = shallowRef<AgencyFiscalYear[]>()
  const { failure, run } = useAdminAction()

  async function load() {
    years.value = await run(() => adminRequest(path, agencyFiscalYears))
  }

  onMounted(load)
  return { path, years, failure, load }
}
