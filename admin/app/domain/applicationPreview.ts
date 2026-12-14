import { computed, ref, watch } from 'vue'
import type { z } from 'zod'
import { resolveAdvancedSurvey, validateAnswers } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import { applicationCheckErrors } from '../../../shared/applicationChecks'
import { applicationPreviewCopy } from '../locales/applicationPreview'
import { parseFundingAmount } from './agencyFunding'
import type { FormRevision, sharedOpportunity } from './production'

type Language = keyof typeof applicationPreviewCopy
type Opportunity = z.infer<typeof sharedOpportunity>
export type ApplicationPreviewSource = { applicationRevision: number; opportunity: Opportunity; forms: FormRevision[] }
export const fields = ['legalName', 'organizationType', 'registeredAddress', 'amountCents', 'spendingLocation'] as const

export function awardHint(opportunity: Opportunity, language: Language) {
  const copy = applicationPreviewCopy[language]
  const info = opportunity.context.information
  const cad = new Intl.NumberFormat(language + '-CA', { currency: 'CAD', style: 'currency' })
  return (['minimum', 'maximum'] as const).flatMap(key => {
    const cents = info?.[`${key}Cents`]
    return cents === undefined ? [] : [copy[key] + ' ' + cad.format(cents / 100)]
  }).join(' · ')
}

export function previewRevisions({ applicationRevision, opportunity }: ApplicationPreviewSource, language: Language) {
  const copy = applicationPreviewCopy[language]
  return copy.applicationRevision + ' ' + applicationRevision + ' · ' + copy.listingRevision + ' ' + opportunity.revision
}

export function useApplicationRehearsal(source: ApplicationPreviewSource) {
  const initial = () => ({
    eligible: '', confirmed: '', legalName: '', registeredAddress: '', organizationType: '', amountCents: '', spendingLocation: '',
  })
  const checks = ref(initial())
  const answers = ref<SurveyAnswers[]>([])
  const index = ref(0)
  const attempted = ref(false)
  const denied = ref(false)
  const errors = computed(() => applicationCheckErrors({
    ...checks.value, eligible: checks.value.eligible === 'yes', confirmed: checks.value.confirmed === 'yes',
    amountCents: parseFundingAmount(checks.value.amountCents) ?? undefined,
  }, source.opportunity.context.information ?? {}))
  const routes = computed(() => {
    const resolved = []
    for (const [position, form] of source.forms.entries()) {
      const route = resolveAdvancedSurvey(form.definition, answers.value[position] ?? {})
      resolved.push({ form, position, route })
      if (route.ending) break
    }
    return resolved
  })
  const pages = computed(() => routes.value.flatMap(({ form, position, route }) =>
    route.pages.map((page, number) => ({ form, position, page, number }))))
  const current = computed(() => pages.value[index.value - 2])
  const ending = computed(() => index.value === pages.value.length + 2 ? routes.value.at(-1)?.route.ending : undefined)
  function restart() {
    index.value = 0
    checks.value = initial()
    answers.value = source.forms.map(() => ({}))
    attempted.value = denied.value = false
  }
  watch(() => JSON.stringify([source.applicationRevision, source.opportunity, source.forms]), restart, { immediate: true })
  function next() {
    if (denied.value || (index.value >= 2 && !current.value)) return false
    attempted.value = true
    if (!index.value && !checks.value.eligible) return false
    if (index.value === 1 && Object.keys(errors.value).length) return false
    const step = current.value
    if (step) {
      const invalid = validateAnswers(step.form.definition, answers.value[step.position] ?? {})
      if (step.page.activeQuestionIds.some(id => invalid[id])) return false
    }
    attempted.value = false
    if (!index.value && checks.value.eligible === 'no') denied.value = true
    else index.value++
    return true
  }
  function back() {
    denied.value = attempted.value = false
    index.value = Math.max(0, index.value - 1)
  }
  return { checks, answers, routes, index, current, ending, denied, errors, attempted, next, back, restart }
}
