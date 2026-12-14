import { applicationQuestionSchema, createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { pageUrl } from './helpers/page-url'
import { opportunityLink } from './helpers/admin-opportunity'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env
const agencyId = '1301'
const eligibility = { en: 'Only local libraries qualify.', fr: 'Seules les bibliothèques locales sont admissibles.' }
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })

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
  const formId = await allocate()
  const application = path + '/opportunities/' + id + '/application'
  const question = applicationQuestionSchema.parse({
    id: 'project', label: { en: 'Project name', fr: 'Nom du projet' }, required: true, type: 'text', wordLimit: 300,
  })
  const definition = {
    ...createFormDefinition(), title, questions: [question],
    pages: [{ id: 'details', title: { en: 'Details', fr: 'Détails' }, questionIds: [question.id], groups: [], branches: [] }],
  }
  await expect(await page.request.put(application, {
    headers, data: {
      action: 'save', expectedRevision: 0, contextRevision: 1, acknowledged: false, forms: [],
      workingDefinition: { formId, definition },
    },
  })).toBeOK()
  const query = new URLSearchParams({
    agency: routeRecordId('agency', agencyId), opportunity: routeRecordId('opportunity', id), section: 'application',
  })
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/opportunities?' + query))
  await expect(page.getByRole('heading', { name: 'Unfinished questionnaire · ' + title.en })).toBeVisible()
  return { formId, application, libraryPath: path + '/forms/' }
}

test('reload recovers a committed library revision after interrupted attachment', async ({ page }) => {
  const { formId, application, libraryPath } = await openApplication(page)
  const library = libraryPath + formId
  const writes: string[] = []
  page.on('request', request => {
    if (request.method() === 'PUT' && request.url().startsWith(libraryPath)) writes.push(request.url())
  })
  let committed = false
  page.on('response', response => {
    if (response.url() === library && response.request().method() === 'PUT' && response.ok()) committed = true
  })
  await page.route(application, route => {
    if (!committed || route.request().method() !== 'PUT') return route.continue()
    return route.fulfill({ status: 503, json: { statusCode: 503 } })
  }, { times: 1 })
  const saved = page.waitForResponse(response => response.url() === library && response.request().method() === 'PUT')
  const interrupted = page.waitForResponse(response => response.url() === application && response.request().method() === 'PUT')
  await button(page, 'Save revision to library and use it').click()
  const pin = { formId, revision: 1 }
  expect(await (await saved).json()).toMatchObject(pin)
  expect((await interrupted).status()).toBe(503)
  await expect(button(page, 'Reload application')).toBeVisible()
  await page.reload()
  const retry = button(page, 'Retry saving the selected revision')
  await expect(retry).toBeVisible()
  await retry.press('Enter')
  const revision = page.getByRole('heading', { name: /Library grants .* Revision 1/ })
  await expect(revision).toBeVisible()
  await page.reload()
  await expect(revision).toBeVisible()
  const result = await page.request.get(application)
  await expect(result).toBeOK()
  const setup = await result.json()
  expect(setup.forms).toEqual([pin])
  expect(setup).not.toHaveProperty('workingDefinition')
  expect(writes).toEqual([library])
})

test('Back protects an unsaved question until the editor discards it', async ({ page }) => {
  const { application } = await openApplication(page)
  await button(page, 'Edit section').click()
  await button(page, 'Add a new question').click()
  const prompt = page.locator('input#prompt-en')
  await prompt.fill('Unsaved project cost')
  const back = opportunityLink(page, 'Back to opportunity overview')
  await back.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await button(dialog, 'Stay').press('Enter')
  await expect(prompt).toHaveValue('Unsaved project cost')
  await back.press('Enter')
  await button(dialog, 'Discard changes').press('Enter')
  await expect(opportunityLink(page, 'Back to opportunities')).toBeVisible()
  await expect(page).toHaveURL(url => url.searchParams.get('tab') === 'application' && !url.searchParams.has('section'))
  await expect(page.locator('nav.funding-tabs [aria-current="page"]')).toHaveText('Application')
  const result = await page.request.get(application)
  await expect(result).toBeOK()
  expect(await result.json()).toMatchObject({ revision: 1, workingDefinition: { definition: { questions: [{ id: 'project' }] } } })
})
