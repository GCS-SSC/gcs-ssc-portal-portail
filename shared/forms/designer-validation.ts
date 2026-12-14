import { validateDefinition } from '@gcs-ssc-portal-portail/forms'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'

export function sectionIssues(definition: SurveyDefinition) {
  return draftIssues({ ...definition, title: { en: 'Form', fr: 'Formulaire' }, designer: undefined })
}

export function draftIssues(definition: SurveyDefinition) {
  const result = validateDefinition(definition)
  if (result.kind === 'valid') return []
  return result.issues.filter(({ path }) => !(path.length === 1 && (
    path[0] === 'questions' && !definition.questions.length || path[0] === 'pages' && !definition.pages.length
  )))
}
