import { applicationQuestionSchema, createFormDefinition, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import type { SurveyDefinition } from '@gcs-ssc-portal-portail/forms'
import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { pageUrl } from './page-url'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env
const agencyId = '1301'
const eligibility = { en: 'Only local libraries qualify.', fr: 'Seules les bibliothèques locales sont admissibles.' }
export const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })

export function monitor(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.method() + ' ' + request.url())
  })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  return errors
}

export async function openApplication(page: Page, definitions = questionnaires()) {
  if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/?lang=en'))
  await page.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
  await page.locator('gcds-input input[type=password]').fill(DEMO_PASSWORD)
  await button(page, 'Sign in').click()
  await expect(page).toHaveURL(/\/home/)
  const path = TEST_ADMIN_ORIGIN + '/v1/business/agencies/' + agencyId
  const headers = { origin: TEST_ADMIN_ORIGIN }
  async function allocate() {
    const response = await page.request.post(path + '/record-ids', { headers, data: {} })
    await expect(response).toBeOK()
    return z.object({ id: z.string().regex(/^[1-9]\d*$/) }).parse(await response.json()).id
  }
  const id = await allocate()
  const businessReference = 'LIB-' + nanoid(8)
  const title = { en: 'Library grants ' + businessReference, fr: 'Subventions aux bibliothèques ' + businessReference }
  const saved = await page.request.put(path + '/opportunities', {
    headers,
    data: {
      id, expectedRevision: 0, title, businessReference, supportEmail: 'libraries@example.test',
      streamIds: ['1307'], information: { eligibility, minimumCents: 100, maximumCents: 50000 },
    },
  })
  await expect(saved).toBeOK()
  const forms = []
  for (const definition of definitions) {
    const formId = await allocate()
    await expect(await page.request.put(path + '/forms/' + formId, {
      headers, data: { expectedRevision: 0, definition },
    })).toBeOK()
    forms.push({ formId, revision: 1 })
  }
  const application = path + '/opportunities/' + id + '/application'
  await expect(await page.request.put(application, {
    headers, data: { action: 'save', expectedRevision: 0, contextRevision: 1, acknowledged: false, forms },
  })).toBeOK()
  const query = new URLSearchParams({
    agency: routeRecordId('agency', agencyId), opportunity: routeRecordId('opportunity', id), section: 'application',
  })
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/opportunities?' + query))
  await expect(button(page, 'Preview application')).toBeEnabled()
  return forms.map(({ formId }) => pageUrl(TEST_ADMIN_ORIGIN + '/forms/' + routeRecordId('form', formId)
    + '?agency=' + routeRecordId('agency', agencyId)))
}

export function questionnaires(): SurveyDefinition[] {
  const options = [
    { value: 'west', label: { en: 'West', fr: 'Ouest' } },
    { value: 'east', label: { en: 'East', fr: 'Est' } },
  ]
  function question(id: string, en: string, fr: string, settings: object) {
    return applicationQuestionSchema.parse({ id, label: { en, fr }, required: true, ...settings })
  }
  function form(en: string, fr: string, questions: ReturnType<typeof question>[]) {
    const title = { en, fr }
    return {
      ...createFormDefinition(), title, questions,
      pages: [{ id: 'details', title, questionIds: questions.map(item => item.id), groups: [], branches: [] }],
    }
  }
  return [
    form('Proposal', 'Proposition', [
      question('project', 'Project name', 'Nom du projet', { type: 'text', wordLimit: 300 }),
      question('renew', 'Renewal?', 'Renouvellement?', { type: 'select', presentation: 'radio', options: yesNoOptions() }),
      question('need', 'Describe the need', 'Décrivez le besoin', {
        type: 'textarea', wordLimit: 3,
        visibleWhen: { match: 'all', conditions: [{ questionId: 'renew', operator: 'equals', value: 'no' }] },
      }),
    ]),
    form('Delivery', 'Réalisation', [
      question('base', 'Main branch', 'Succursale principale', { type: 'select', options }),
      question('areas', 'Regions served', 'Régions desservies', { type: 'checkboxes', options }),
      question('start', 'Start date', 'Date de début', { type: 'date' }),
      question('plan', 'Attach plan', 'Joignez le plan', { type: 'upload', accept: ['.pdf'], maxFiles: 1, maxBytes: 1024 }),
    ]),
  ]
}

export async function completeChecks(preview: Locator, amountCents = '250') {
  const checks = {
    legalName: 'Sample Library', organizationType: 'Charity', registeredAddress: '1 Fictional Lane',
    spendingLocation: 'Ottawa', amountCents,
  }
  for (const [key, value] of Object.entries(checks)) await preview.locator('input#preview-' + key).fill(value)
  await preview.locator('input#preview-confirmed-yes').press('Space')
  await button(preview, 'Continue').click()
}

export function monitorWrites(page: Page) {
  const writes: string[] = []
  page.on('request', request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.method() + ' ' + request.url())
  })
  return writes
}
