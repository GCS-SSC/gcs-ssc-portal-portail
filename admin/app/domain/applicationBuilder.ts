import { applicationQuestionSchema, designerSurveySchema, validateDefinition, workingApplicationQuestionSchema } from '@gcs-ssc-portal-portail/forms'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { z } from 'zod'
import type { AgencyRecords, FormRevision } from './production'
import { audienceStatus } from './opportunityAudience'
import { pageIds } from './applicationSections'
import { currentPublications, productionId } from './production'
import type { ApplicationSetup } from './applicationSetup'

export const workingQuestionnaire = z.strictObject({
  formId: productionId,
  definition: designerSurveySchema.safeExtend({
    questions: z.array(workingApplicationQuestionSchema).max(200),
    pages: z.array(designerSurveySchema.shape.pages.element).max(30),
  }),
})

export function questionnaireReady(definition: SurveyDefinition) {
  return definition.pages.length > 0 && definition.pages.every(page => pageIds(page).length > 0)
    && definition.questions.every(question => applicationQuestionSchema.safeParse(question).success)
    && validateDefinition(definition).kind === 'valid'
}

export function resolveQuestionnaires(pins: ApplicationSetup['forms'], records: Pick<AgencyRecords, 'forms' | 'pinnedForms' | 'publications'>) {
  const versions = [...records.forms, ...(records.pinnedForms ?? []), ...records.publications.flatMap(entry =>
    entry.payload.bundles.flatMap(bundle => bundle.subject === 'application' ? bundle.forms : []))]
  return pins.map(pin => versions.find(form => form.formId === pin.formId && form.revision === pin.revision))
}

export function selectQuestionnaire(pins: ApplicationSetup['forms'], pin: Pick<FormRevision, 'formId' | 'revision'>) {
  return pins.some(item => item.formId === pin.formId)
    ? pins.map(item => item.formId === pin.formId ? pin : item)
    : [...pins, pin]
}

export function previewAvailable(setup: Pick<ApplicationSetup, 'forms' | 'workingDefinition'>, forms: (FormRevision | undefined)[]) {
  return !setup.workingDefinition && setup.forms.length > 0 && forms.length === setup.forms.length
    && forms.every(form => form && questionnaireReady(form.definition))
}

export type PauseTarget = { organizationId: string; publicationId: string; retry: boolean }

export function applicationIntake(records: Pick<AgencyRecords, 'publications'>, opportunityId: string, revision: number, now: number) {
  const releases = currentPublications(records.publications, opportunityId)
    .filter(entry => entry.payload.applicationRevision === revision)
  const pauseTargets = releases.flatMap<PauseTarget>(entry => {
    const { organizationId, intakePaused } = entry.payload
    const publicationId = intakePaused ? entry.pausedPublicationId : entry.publicationId
    return publicationId ? [{ organizationId, publicationId, retry: !!intakePaused }] : []
  })
  const states = new Set(releases.map(entry => audienceStatus(entry, now)))
  const priority = ['accepting', 'scheduled', 'paused', 'closed'] as const
  const status = priority.find(state => states.has(state)) ?? 'unpublished'
  return { pauseTargets, status, unavailablePause: pauseTargets.length !== releases.length } as const
}

export function questionnaireSuccessor(formId: string, pins: ApplicationSetup['forms']) {
  const current = pins.find(pin => pin.formId === formId)?.revision ?? 0
  return { formId, revision: current + 1 }
}

export function committedQuestionnaire(draft: NonNullable<ApplicationSetup['workingDefinition']>, pins: ApplicationSetup['forms'], saved: FormRevision | undefined) {
  const expected = questionnaireSuccessor(draft.formId, pins)
  if (saved?.formId !== expected.formId || saved.revision !== expected.revision || !questionnaireReady(draft.definition)) return
  if (JSON.stringify(designerSurveySchema.parse(saved.definition)) === JSON.stringify(designerSurveySchema.parse(draft.definition)))
    return expected
}

export function applicationDirty(state: { selected: string; creating: boolean; title: { en: string; fr: string }; newForm: boolean; sections: boolean; checksChanged: boolean }) {
  return Boolean(state.selected || state.creating && (state.title.en || state.title.fr)
    || state.newForm || state.sections || state.checksChanged)
}
