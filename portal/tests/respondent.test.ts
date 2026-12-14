import { expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { applicationQuestionSchema, newBudgetRow, surveyV6Schema, validateDefinition, yesNoOptions } from '@gcs-ssc-portal-portail/forms'

const title = { en: 'Sites', fr: 'Lieux' }
const north = { value: 'north', label: { en: 'North', fr: 'Nord' } }
const south = { value: 'south', label: { en: 'South', fr: 'Sud' } }
const city = { value: 'city', label: { en: 'City', fr: 'Ville' } }
const village = { value: 'village', label: { en: 'Village', fr: 'Village' } }
const message = { en: 'Identify the northern site.', fr: 'Précisez le lieu nordique.' }
const when = { match: 'all', conditions: [{ match: 'any', conditions: [{ questionId: 'region', operator: 'equals', value: 'north' }] }] }
const modelValue = {
  sites: JSON.stringify([{ id: 'r_a', value: '' }, { id: 'r_b', value: '' }]),
  'region@r_a': 'north', 'region@r_b': 'south', 'place@r_b': 'village',
}

function questionnaire(presentation: 'radio' | 'dropdown') {
  return surveyV6Schema.parse({
    schemaVersion: 6, title, questions: [
      { type: 'repeat', id: 'sites', required: true, label: title },
      { type: 'select', id: 'region', required: true, label: title, options: [north, south] },
      { type: 'select', id: 'place', required: false, label: title, presentation, options: [city, village],
        rules: [{ kind: 'required', when, message }] },
      { type: 'upload', id: 'proof', required: false, label: { en: 'Evidence', fr: 'Preuve' }, accept: ['.pdf'] },
    ], pages: [{ id: 'page', title, questionIds: ['sites'], branches: [], groups: [
      { id: 'details', title, repeatFor: 'sites', questionIds: ['region', 'place', 'proof'], groups: [] },
    ] }],
  })
}

function renderSurveys(props: object[]) {
  const input = JSON.stringify(props)
  const output = execFileSync('bun', [fileURLToPath(new URL('./render-survey.mjs', import.meta.url))], { input, encoding: 'utf8' })
  return output.trim().split('\n').map(line => String(JSON.parse(line)))
}

test('repeated controls, nested required rules and evidence follow each row without designer settings', () => {
  const cases = [{ presentation: 'radio', locale: 'fr' }, { presentation: 'dropdown', locale: 'en' }] as const
  const props = cases.map(({ presentation, locale }) => ({
    definition: questionnaire(presentation), modelValue, locale, showErrors: true,
  }))
  for (const { definition } of props) expect(validateDefinition(definition).kind).toBe('valid')
  const pages = renderSurveys([...props, {
    definition: questionnaire('radio'), locale: 'fr', readonly: true,
    modelValue: { ...modelValue, 'place@r_a': 'city',
      'proof@r_a': JSON.stringify([{ id: 'file', name: 'north.pdf', size: 1, type: 'application/pdf' }]),
      'proof@r_b': JSON.stringify([{ id: 'file', name: 'south.pdf', size: 2, type: 'application/pdf' }]) },
  }])
  for (const [index, { locale }] of cases.entries()) {
    const html = pages[index] ?? ''
    const first = html.split('name="place@r_a"')[1]?.split('</gcds-')[0]
    const second = html.split('name="place@r_b"')[1]?.split('</gcds-')[0]
    expect(first).toContain(message[locale])
    expect(first).toContain('required')
    expect(first).toContain(city.label[locale])
    expect(second).toContain(village.label[locale])
    expect(second).not.toContain('required')
    expect(html).toContain(locale === 'fr' ? 'Preuve (entrée 1)' : 'Evidence (entry 1)')
    expect(new Set(Array.from(html.matchAll(/uploader-id="([^"]+)"/g), match => match[1])).size).toBe(2)
  }
  expect(pages[2]).toMatch(/Ville.*Preuve \(entrée 1\).*north.pdf.*Village.*Preuve \(entrée 2\).*south.pdf/s)
  expect(pages[2]).not.toContain('gcds-file-uploader')
})

test('designed application controls retain subgroup order and visibility in edit and review', () => {
  const questions = [
    { type: 'select', id: 'open', presentation: 'radio', options: yesNoOptions() },
    { type: 'text', id: 'name', wordLimit: 20 }, { type: 'textarea', id: 'plan', wordLimit: 200 },
    { type: 'multiselect', id: 'locations', options: [city, village] },
    { type: 'checkboxes', id: 'regions', options: [north, south] },
    { type: 'date', id: 'start' }, { type: 'currency', id: 'amount', currency: 'CAD' },
    { type: 'address', id: 'site' }, { type: 'contact', id: 'person' }, { type: 'attestation', id: 'confirm' },
  ].map(question => applicationQuestionSchema.parse({ ...question, required: false, label: title }))
  const definition = surveyV6Schema.parse({
    schemaVersion: 6, title, designer: {}, questions,
    pages: [{ id: 'page', title, questionIds: ['open'], branches: [], groups: [
      { id: 'outer', title: { en: 'Details', fr: 'Détails' }, questionIds: ['name', 'plan'],
        visibleWhen: { match: 'any', conditions: [{ match: 'all', conditions: [{ questionId: 'open', operator: 'equals', value: 'yes' }] }] },
        groups: [{ id: 'inner', title: { en: 'Delivery', fr: 'Exécution' }, questionIds: questions.slice(3).map(question => question.id), groups: [] }] },
    ] }],
  })
  const answers = { open: 'yes', name: 'Example', locations: '["city"]', regions: '["south"]', amount: '0', confirm: 'yes' }
  const [edit, review, hidden] = renderSurveys([
    { definition, modelValue: answers, locale: 'en' },
    { definition, modelValue: answers, locale: 'fr', readonly: true },
    { definition, modelValue: { ...answers, open: 'no' }, locale: 'en', readonly: true },
  ])
  expect(edit).toMatch(/Details.*name="name".*name="plan".*Delivery.*name="locations" multiple.*name="regions".*name="start".*name="amount".*name="site-street1".*name="person-name".*name="confirm"/s)
  expect(review).toMatch(/Détails.*Example.*Exécution.*Ville.*Sud.*0\s\$.*Confirmé/s)
  expect(hidden).toContain('No')
  expect(hidden).not.toContain('Example')
  expect(hidden).not.toContain('Delivery')
})

const extendedQuestions = [
  { type: 'email', id: 'mail' },
  { type: 'number', id: 'count' },
  { type: 'computed', id: 'summary', required: false, sourceIds: ['count'], template: { en: 'Count = {{count}}', fr: 'Nombre = {{count}}' } },
  { type: 'table', id: 'grid', totals: 'both', columns: [{ id: 'units', label: title, type: 'number', required: true }] },
  { type: 'activities', id: 'work', config: { maxRows: 3, outcomes: [], responsibleParties: [],
    requireOutcomes: false, requireResponsibleParties: false, bilingual: false } },
  { type: 'budget', id: 'costs', config: {
    maxRows: 3, categories: [{ id: 'items', label: title }], fiscalYears: [{ id: 'year', label: title }],
    currencies: ['CAD'], fundingTypes: [], fundingSubtypes: [],
    costItems: [{ id: 'travel', label: title, categoryId: 'items',
      calculation: { mode: 'manual', sourceCategoryId: null, percentage: null, allowOverride: false } }],
  } },
]
const extendedDefinition = surveyV6Schema.parse({
  schemaVersion: 6, title, designer: {},
  questions: extendedQuestions.map(question => ({ label: { en: question.id, fr: question.id }, required: true, ...question })),
  pages: [{ id: 'page', title, questionIds: extendedQuestions.map(question => question.id), branches: [], groups: [] }],
})

test('email, number and row questions expose localized errors and correction targets, calculated text stays read-only', () => {
  const [html] = renderSurveys([{ definition: extendedDefinition, locale: 'fr', showErrors: true, modelValue: {
    mail: 'bad', count: '0', grid: '[{"id":"r_a","cells":{"units":"bad"}}]',
  } }])
  expect(html).toMatch(/name="mail".*type="email".*Saisissez une adresse courriel/s)
  expect(html).toMatch(/name="count".*inputmode="decimal".*Nombre = 0/s)
  expect(html).not.toContain('name="summary"')
  for (const id of ['grid', 'work', 'costs']) {
    expect(html).toContain(`role="group" tabindex="-1" aria-label="${id}"`)
  }
  expect(html).toMatch(/name="grid-r_a-units"[^>]*error-message="Saisissez un nombre/)
  expect(html).toContain('Ajouter une ligne')
  expect(html).toContain('Ajouter une activité')
  expect(html).toContain('Ajouter un coût')
})

test('review retains single-language activities and presents exact table and budget totals in French', () => {
  const text = { en: 'Plant trees', fr: '' }
  const [html] = renderSurveys([{ definition: extendedDefinition, locale: 'fr', readonly: true, modelValue: {
    count: '4', grid: JSON.stringify([{ id: 'r_a', cells: { units: '0.1' } }, { id: 'r_b', cells: { units: '0.2' } }]),
    work: JSON.stringify({ version: 1, rows: [{ id: 'r_a', name: text, description: text, expectedResults: text,
      startDate: '2026-01-01', endDate: '2026-02-01', outcomeIds: [], responsiblePartyIds: [] }] }),
    costs: JSON.stringify({ version: 1, rows: [{ id: 'r_b', costItemId: 'travel', fiscalYearId: 'year', subsection: 'Road',
      description: 'Bus', currency: 'CAD', totalCost: '12.30', programFunding: '10', percentage: '', otherFunding: [] }] }),
  } }])
  expect(html).toMatch(/Nombre = 4.*Total · Lieux.*0,3/s)
  expect(html).toContain('Plant trees')
  expect(html).toContain('Coût total 12,30 CAD')
  expect(html).toContain('Montant non financé 2,30 CAD')
  expect(html).not.toContain('gcds-button')
})

test('inspector names each kind and restricts validation rules to editable fields', () => {
  const pages = renderSurveys(extendedQuestions.map(({ id }) => ({
    target: id, definition: extendedDefinition, locale: 'en', specialized: true, doneLabel: 'Done',
  })))
  for (const [index, label] of ['Email address', 'Number', 'Calculated text', 'Table', 'Activities', 'Budget'].entries()) {
    expect(pages[index]).toContain(`${label} · ${extendedQuestions[index]?.id}`)
  }
  expect(pages[0]).toContain('Compare answers or values')
  expect(pages[0]).not.toContain('Decimal precision')
  expect(pages[1]).toContain('Decimal precision')
  expect(pages[2]).not.toContain('forms-required')
  expect(pages[2]).not.toContain('question-add-rule')
  for (const html of pages.slice(3)) expect(html).toContain('Number of selections or entries')
})

test('stream budget controls and review resolve the same saved item in either language', () => {
  const definition = structuredClone(extendedDefinition)
  const question = definition.questions.find(item => item.type === 'budget')
  if (question?.type !== 'budget') throw new Error('Missing budget')
  question.config.sourceStreamIds = ['a', 'b']
  question.config.categories = ['Salle', 'Local'].map(fr => ({ id: fr, label: { en: 'Room hire', fr } }))
  question.config.costItems = question.config.categories.map(({ id }) => ({
    ...question.config.costItems[0]!, id: 'coffee_' + id, categoryId: id, label: { en: 'Coffee', fr: 'Café' },
  }))
  const costs = JSON.stringify({ version: 1, rows: [{ ...newBudgetRow('r_a', question.config), costItemId: 'coffee_Local' }] })
  const [edit, review, frenchEdit, frenchReview] = renderSurveys(['en', 'fr'].flatMap(locale =>
    [false, true].map(readonly => ({ definition, locale, readonly, modelValue: { costs } }))))
  expect(edit).toContain('value="coffee_Salle">Room hire (Salle) / Coffee</option>')
  expect(edit).toContain('value="coffee_Local">Room hire (Local) / Coffee</option>')
  expect(review).toContain('<dd>Room hire (Local) / Coffee</dd>')
  expect(frenchEdit).toContain('value="coffee_Local">Local / Café</option>')
  expect(frenchReview).toContain('<dd>Local / Café</dd>')
})
