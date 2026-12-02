import { z } from 'zod'
import { archivedApplicationExamples, fundingApplicationDefinition, fundingForm, fundingOpportunities } from '~/fixtures/funding'
import { designedAgreementForm, designedApplicationExamples, designedFormDemoDate } from '~/fixtures/designed-forms'
import { designedAvailability } from '~/domain/designed-funding'
import { answersSchema, attachmentMetadataSchema, resolveSurvey, surveySchema, validateAnswers } from '~/survey'

const storageKey = 'portal-funding-applications-v1'
const recordSchema = z.object({
  personId: z.string(),
  opportunityId: z.string(),
  definition: surveySchema,
  answers: answersSchema,
  attachments: z.array(attachmentMetadataSchema),
  submittedAt: z.iso.datetime().nullable(),
  pageId: z.string().optional()
})
type Application = z.infer<typeof recordSchema>
type Responses = Pick<Application, 'answers' | 'attachments' | 'pageId'>

const initialRecords = (): Application[] => [...designedApplicationExamples, {
  personId: 'person-alex', opportunityId: 'community-innovation', definition: fundingForm('community-innovation'),
  answers: { projectName: 'Neighbourhood learning circles', projectSummary: 'Fictional workshops bringing neighbours together.', requestedAmount: '15000' },
  attachments: [], submittedAt: '2026-09-21T16:00:00.000Z'
}, {
  personId: 'person-alex', opportunityId: 'digital-access', definition: fundingForm('digital-access'),
  answers: { projectName: 'Community digital skills workshops', projectSummary: 'Fictional drop-in workshops and equipment lending.' },
  attachments: [], submittedAt: null
}, ...archivedApplicationExamples.map((example, index): Application => ({
  personId: 'person-alex', opportunityId: example.id, definition: fundingForm(example.id),
  answers: { projectName: example.project, projectSummary: example.description.en, requestedAmount: '15000' },
  attachments: [], submittedAt: `2026-08-${20 + index}T16:00:00.000Z`
}))]

export function useFundingApplications() {
  const { person } = usePortalDemo()
  const records = useState<Application[]>('portal-funding-records', initialRecords)
  const loaded = useState('portal-funding-loaded', () => false)
  const storageProblem = useState<'recovered' | 'unavailable' | null>('portal-funding-storage-problem', () => null)

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(records.value))
      return true
    } catch {
      storageProblem.value = 'unavailable'
      return false
    }
  }

  function load() {
    if (loaded.value) return
    loaded.value = true
    try {
      const stored = localStorage.getItem(storageKey)
      if (stored === null) return
      const result = z.array(recordSchema).safeParse(JSON.parse(stored))
      if (result.success) {
        const missingExamples = initialRecords().filter(example => !result.data.some(record =>
          record.personId === example.personId && record.opportunityId === example.opportunityId
        ))
        records.value = [...result.data, ...missingExamples]
        return
      }
    } catch {
      // Fall back to the fictional records for blocked storage or malformed JSON.
    }
    storageProblem.value = 'recovered'
    persist()
  }

  onMounted(load)

  const applications = computed(() => records.value.filter(record => record.personId === person.value.id))

  function save(opportunityId: string, responses: Responses, submit = false) {
    load()
    const opportunity = fundingOpportunities.find(item => item.id === opportunityId)
    const existing = applications.value.find(item => item.opportunityId === opportunityId)
    const agreementForm = designedAgreementForm(opportunityId)
    if ((!opportunity && !agreementForm) || opportunity?.closed || existing?.submittedAt) return false
    const definition = existing ? fundingApplicationDefinition(existing.definition) : agreementForm ?? fundingForm(opportunityId)
    if (designedAvailability(definition, person.value.id) !== 'available' || (!submit && definition.designer?.saveAndResume === false)) return false
    const route = resolveSurvey(definition, responses.answers)
    if (submit && route.ending) return false
    const submittedAt = definition.designer ? `${designedFormDemoDate}T16:00:00.000Z` : new Date().toISOString()
    const record = recordSchema.safeParse({
      ...responses, opportunityId, personId: person.value.id, definition,
      answers: submit && definition.designer ? route.answers : responses.answers,
      pageId: !submit && route.pages.some(page => page.id === responses.pageId) ? responses.pageId : undefined,
      submittedAt: submit ? submittedAt : null
    })
    if (!record.success || (submit && Object.keys(validateAnswers(record.data.definition, record.data.answers)).length)) return false
    records.value = [...records.value.filter(item => item !== existing), record.data]
    persist()
    return true
  }

  function resetApplications() {
    records.value = initialRecords()
    storageProblem.value = null
    loaded.value = true
    try {
      localStorage.removeItem(storageKey)
    } catch {
      storageProblem.value = 'unavailable'
    }
  }

  return { applications, save, loaded, storageProblem, resetApplications }
}
