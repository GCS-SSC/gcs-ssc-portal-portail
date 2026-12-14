import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { draftIssues, sectionIssues } from '../../../shared/forms/designer-validation'

export function builderIssues(definition: SurveyDefinition, scope?: 'section') {
  return scope === 'section' ? sectionIssues(definition) : draftIssues(definition)
}
