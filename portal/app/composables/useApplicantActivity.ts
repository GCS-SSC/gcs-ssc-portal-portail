import { displayRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { activityPath, activitySchema, submissionRecordKind, submissionStateLabels } from '~/domain/applicant-business'
import type { ApplicantActivity } from '~/domain/applicant-business'

export function useApplicantActivity(organizationId: string, subject?: 'application') {
  const { locale, t, portalPath } = usePortalLocale()
  const endpoint = '/v1/business/organizations/' + encodeURIComponent(organizationId) + '/activity'
  const resource = useApplicantResource(subject ? endpoint + '?subject=' + subject : endpoint, activitySchema)
  const items = computed(() => resource.data.value?.flatMap(item => {
    const path = activityPath(item)
    if (!path) return []
    const id = displayRecordId(item.state === 'draft' ? 'draft' : submissionRecordKind(item.subject), item.id)
    return [{
      ...item, reference: id,
      titleText: (item.formTitle ?? item.title)[locale.value],
      contextText: item.title[locale.value],
      statusText: submissionStateLabels[item.state][locale.value],
      date: item.submittedAt ? new Date(item.submittedAt).toLocaleDateString(locale.value, { dateStyle: 'long', timeZone: 'UTC' }) : '',
      to: destination(path, item),
    }]
  }) ?? [])
  function destination(path: string, item: ApplicantActivity) {
    return portalPath(path, {
      organization: organizationId, agency: item.agencyId,
      [item.state === 'draft' ? 'draft' : 'submission']: item.id,
    })
  }
  const submittedLabel = computed(() => t('Submitted on', 'Soumis le'))
  return { ...resource, items, submittedLabel }
}
