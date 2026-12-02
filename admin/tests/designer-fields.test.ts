import { describe, expect, test } from 'bun:test'
import { designerSurveySchema, fieldRuleErrors, resolveSurvey, validateAnswers, validateSurveyAnswers } from '@gcs-ssc-portal-portail/forms'
import type { SurveyAnswers, SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { projectEntryLayout } from '@gcs-ssc-portal-portail/forms/entry-layout'

const bilingual = (value: string) => ({ en: value, fr: value })
const label = bilingual('Question')
const yes = { label: bilingual('Yes'), value: 'yes' }
const no = { label: bilingual('No'), value: 'no' }

const input: SurveyDefinition = {
  schemaVersion: 6, title: bilingual('Designed form'),
  designer: { saveAndResume: true, opensOn: '2026-01-01', closesOn: '2026-12-31' },
  questions: [
    { id: 'apply', label, type: 'select', required: true, options: [yes, no], presentation: 'radio' },
    { id: 'amount', label, type: 'currency', currency: 'CAD', required: true,
      rules: [{ kind: 'compare', operator: 'greaterThanOrEqual', target: { kind: 'value', value: '0' } }] },
    { id: 'address', label, type: 'address', required: true },
    { id: 'contact', label, type: 'contact', required: true },
    { id: 'uploadRows', label, type: 'repeat', required: true, maxItems: 3 },
    { id: 'upload', label, type: 'upload', required: true, accept: ['.pdf'], maxFiles: 1, maxBytes: 100 },
    { id: 'attestation', label, type: 'attestation', required: true },
  ],
  pages: [
    { id: 'start', title: bilingual('Start'), questionIds: ['apply', 'amount'], groups: [], branches: [
      { when: { match: 'all', conditions: [{ questionId: 'apply', operator: 'equals', value: 'no' }] },
        destination: { kind: 'end', message: bilingual('You are not eligible') } },
      { when: { match: 'all', conditions: [
        { questionId: 'apply', operator: 'equals', value: 'yes' },
        { questionId: 'amount', operator: 'equals', value: '0.00' },
      ] }, destination: { kind: 'page', pageId: 'confirm' } },
    ] },
    { id: 'details', title: bilingual('Details'), questionIds: ['uploadRows'], branches: [], groups: [
      { id: 'organization', title: bilingual('Organization'), questionIds: ['address'], groups: [
        { id: 'contacts', title: bilingual('Contacts'), questionIds: ['contact'], groups: [] },
      ] },
      { id: 'documents', title: bilingual('Document {{item}}'), repeatFor: 'uploadRows', questionIds: ['upload'], groups: [] },
    ] },
    { id: 'confirm', title: bilingual('Confirm'), questionIds: ['attestation'], groups: [], branches: [] },
  ],
}

const address = { country: 'CA', subdivision: 'ON', postalCode: 'K1A 0B1', street1: '10 Example Street',
  city: 'Ottawa', mainPhone: '613-555-0100', federalRidingId: '35078' }
const contact = { name: 'Morgan Sample', language: 'eng', email: 'morgan@example.test', jobTitleEn: 'Director',
  jobTitleFr: 'Direction', primaryAccount: 'no' }
const answer = (): SurveyAnswers => ({
  apply: 'yes', amount: '25.50', address: JSON.stringify(address), contact: JSON.stringify(contact),
  uploadRows: JSON.stringify([{ id: 'r_1', value: '' }, { id: 'r_2', value: '' }]),
  'upload@r_1': JSON.stringify([{ id: 'attachment-1', name: 'first.pdf', size: 30, type: 'application/pdf' }]),
  'upload@r_2': JSON.stringify([{ id: 'attachment-1', name: 'second.pdf', size: 70, type: 'application/pdf' }]),
  attestation: 'yes',
})

describe('designed survey fields', () => {
  test('parses the definition and validates each localized answer and per-entry attachment', () => {
    const definition = designerSurveySchema.parse(input)
    const submitted = validateSurveyAnswers(definition, answer())
    expect(Object.keys(submitted.errors)).toEqual([])
    expect(submitted.answers['upload@r_2']).toContain('second.pdf')
    const invalid = { ...answer(), amount: '-1', address: JSON.stringify({ ...address, subdivision: 'ZZ' }),
      contact: JSON.stringify({ ...contact, email: 'invalid' }), attestation: 'no',
      'upload@r_1': JSON.stringify([{ id: 'attachment-1', name: 'photo.png', size: 101, type: 'image/png' }]) }
    expect(validateAnswers(definition, invalid)).toEqual({
      amount: 'rule', address: 'choice', contact: 'email', attestation: 'choice', 'upload@r_1': 'choice',
    })
    expect(fieldRuleErrors(definition, invalid).amount).toBeTruthy()
  })

  test('allows partial structured drafts and requires completion before submission', () => {
    const definition = designerSurveySchema.parse(input)
    const partial = { ...answer(), contact: JSON.stringify({ name: contact.name }), 'upload@r_2': '' }
    expect(Object.keys(validateAnswers(definition, partial, 'draft'))).toEqual([])
    expect(validateAnswers(definition, partial)).toEqual({ contact: 'required', 'upload@r_2': 'required' })
  })

  test('resolves early endings and compound decimal branches while removing skipped answers', () => {
    const definition = designerSurveySchema.parse(input)
    const ended = resolveSurvey(definition, { ...answer(), apply: 'no' })
    expect(ended.pages.map(page => page.id)).toEqual(['start'])
    expect(ended.ending).toEqual(bilingual('You are not eligible'))
    const skipped = validateSurveyAnswers(definition, { ...answer(), amount: '0' })
    expect(Object.keys(skipped.errors)).toEqual([])
    expect(Object.keys(skipped.answers)).toEqual(['apply', 'amount', 'attestation'])
  })

  test('projects named sections and nested groups alongside repeat entry identities', () => {
    const definition = designerSurveySchema.parse(input)
    const details = projectEntryLayout({ definition, answers: answer() }).pages.find(page => page.page.id === 'details')
    expect(details?.nodes.map(node => node.kind)).toEqual(['repeat-source', 'section', 'entry', 'entry'])
    const section = details?.nodes.find(node => node.kind === 'section')
    expect(section?.children.map(child => child.kind)).toEqual(['field', 'section'])
  })
})
