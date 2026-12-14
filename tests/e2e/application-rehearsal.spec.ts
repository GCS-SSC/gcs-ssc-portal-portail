import { applicationQuestionSchema, createFormDefinition, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env
const agencyId = '1301'
const eligibility = { en: 'Only local libraries qualify.', fr: 'Seules les bibliothèques locales sont admissibles.' }
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })

function monitor(page: Page) {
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

async function openApplication(page: Page) {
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
  for (const definition of questionnaires()) {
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
}

function questionnaires() {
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

async function completeChecks(preview: Locator) {
  const checks = {
    legalName: 'Sample Library', organizationType: 'Charity', registeredAddress: '1 Fictional Lane',
    spendingLocation: 'Ottawa', amountCents: '250',
  }
  for (const [key, value] of Object.entries(checks)) await preview.locator('input#preview-' + key).fill(value)
  await preview.locator('input#preview-confirmed-yes').press('Space')
  await button(preview, 'Continue').click()
}

test('AP-5–6 · rehearse two ordered questionnaires in both languages without saving answers', async ({ page }) => {
  test.skip(!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
  test.setTimeout(90_000)
  const errors = monitor(page)
  await openApplication(page)
  const writes: string[] = []
  page.on('request', request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method())) writes.push(request.method() + ' ' + request.url())
  })
  await page.setViewportSize({ width: 375, height: 812 })
  await button(page, 'Preview application').press('Enter')
  const preview = page.locator('.application-preview')
  const language = preview.locator('select#preview-language')
  const next = button(preview, 'Continue')
  const yes = preview.locator('input#preview-eligible-yes')
  await preview.locator('input#preview-eligible-no').press('Space')
  await next.click()
  await expect(next).toHaveCount(0)
  await button(preview, 'Change answer').click()
  await yes.press('Space')
  await next.click()
  await completeChecks(preview)
  const project = preview.locator('input#project')
  const need = preview.locator('textarea')
  await project.fill('Book bus')
  await preview.locator('input#renew-yes').press('Space')
  await expect(need).toHaveCount(0)
  await preview.locator('input#renew-no').press('Space')
  await need.fill('Serve more remote communities')
  await next.click()
  await expect(preview.locator('.local-error-index')).toBeVisible()
  await need.fill('Serve remote communities')
  await language.selectOption('fr')
  await expect(project).toHaveValue('Book bus')
  await expect(need).toHaveValue('Serve remote communities')
  await expect(preview.locator('input#renew-no')).toBeChecked()
  const continuer = button(preview, 'Continuer')
  await continuer.click()
  await preview.locator('input#base-east').press('Space')
  await preview.locator('input#areas-east').press('Space')
  await preview.locator('input#areas-west').press('Space')
  const date = preview.locator('gcds-date-input')
  await date.locator('input#year').fill('2027')
  await date.locator('select#month').selectOption({ index: 2 })
  await date.locator('input#day').fill('29')
  await preview.locator('input[type=file]').setInputFiles({
    name: 'route.pdf', mimeType: 'application/pdf', buffer: Buffer.from('Fictional route'),
  })
  await continuer.click()
  await expect(preview.locator('.local-error-index')).toBeVisible()
  await date.locator('input#day').fill('28')
  await continuer.click()
  await expect(preview.getByRole('heading', { name: 'Vérifiez vos réponses' })).toBeFocused()
  await expect(preview.locator('h4')).toHaveText([/Proposition/, /Réalisation/])
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  const answers = preview.locator('.survey-answer dd')
  await expect(answers).toHaveText(['Book bus', 'Non', 'Serve remote communities', 'Est', 'Ouest, Est', '2027-02-28'])
  await expect(preview).toContainText('route.pdf')
  await language.selectOption('en')
  await expect(preview.getByRole('heading', { name: 'Review your answers' })).toBeVisible()
  await expect(answers).toHaveText(['Book bus', 'No', 'Serve remote communities', 'East', 'West, East', '2027-02-28'])
  await expect(preview).toContainText('route.pdf')
  await button(preview, 'Restart preview').click()
  await expect(yes).not.toBeChecked()
  await yes.press('Space')
  await next.click()
  await expect(preview.locator('input#preview-legalName')).toHaveValue('')
  await completeChecks(preview)
  await expect(project).toHaveValue('')
  await expect(preview.locator('input#renew-no')).not.toBeChecked()
  await expect(need).toHaveCount(0)
  await button(preview, 'Return to application builder').click()
  await expect(button(page, 'Preview application')).toBeVisible()
  expect(writes).toEqual([])
  expect(errors).toEqual([])
})
