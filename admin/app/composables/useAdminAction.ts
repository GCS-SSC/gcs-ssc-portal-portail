import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { staleBudgetLabel } from '~/domain/budgetStreamError'

export function useAdminAction() {
  const busy = ref(false)
  const failure = ref<ReturnType<typeof adminFailure>>()

  const staleBudget = shallowRef<ReturnType<typeof staleBudgetLabel>>()

  async function run<T>(operation: () => Promise<T>, definition?: SurveyDefinition) {
    if (busy.value) return
    busy.value = true
    staleBudget.value = undefined
    failure.value = undefined
    try {
      return await operation()
    } catch (error) {
      if (definition) staleBudget.value = staleBudgetLabel(error, definition)
      failure.value = adminFailure(error)
    } finally {
      busy.value = false
    }
  }

  return { busy, failure, staleBudget, run }
}
