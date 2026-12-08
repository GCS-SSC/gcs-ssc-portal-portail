import { readRouteId } from '@gcs-ssc-portal-portail/record-ids'

export function useFundingAgency() {
  const route = useRoute()
  const { profile } = useAdminProduction()

  return computed(() => {
    const scope = route.query.agency
    if (typeof scope === 'string') return profile.value?.agencies.find(item => item.id === readRouteId('agency', scope))
    return undefined
  })
}
