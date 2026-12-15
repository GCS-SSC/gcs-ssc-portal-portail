import { applicationQuestionSchema, createFormDefinition } from '@gcs-ssc-portal-portail/forms'
import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { pageUrl } from './helpers/page-url'
import { button, monitor, monitorWrites } from './helpers/application-rehearsal'
import { opportunityLink } from './helpers/admin-opportunity'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env
const agencyId = '1301'
const eligibility = { en: 'Only local libraries qualify.', fr: 'Seules les bibliothèques locales sont admissibles.' }
const other = { formId: '1308', revision: 1 }

function withoutBrowserHttpMessages(errors: string[]) {
  return errors.filter(error => !/^Failed to load resource: the server responded with a status of (409|503)\b/.test(error))
}

const names = {
  en: {
    title: 'Application', working: 'Unfinished questionnaire', commit: 'Save revision to library and use it',
    reload: 'Reload application', retry: 'Retry saving the selected revision', revision: 'Revision',
    edit: 'Edit section', discard: 'Discard working copy', add: 'Add a new question',
  },
  fr: {
    title: 'Demande', working: 'Questionnaire inachevé', commit: 'Enregistrer la version dans la bibliothèque et l’utiliser',
    reload: 'Recharger la demande', retry: 'Réessayer d’enregistrer la version sélectionnée', revision: 'Révision',
    edit: 'Modifier la section', discard: 'Supprimer la copie de travail', add: 'Ajouter une question',
  },
}

async function openApplication(page: Page, { language = 'en', pinned = false }: { language?: keyof typeof names; pinned?: boolean } = {}) {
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
  const library = path + '/forms/' + formId
  const forms = pinned ? [{ formId, revision: 1 }, other] : []
  if (pinned) {
    await expect(await page.request.put(library, {
      headers, data: { expectedRevision: 0, definition: { ...definition, title: { en: 'Original', fr: 'Original' } } },
    })).toBeOK()
  }
  const draft = {
    action: 'save', expectedRevision: 0, contextRevision: 1, acknowledged: false, forms,
    workingDefinition: { formId, definition },
  }
  await expect(await page.request.put(application, { headers, data: draft })).toBeOK()
  const query = new URLSearchParams({
    agency: routeRecordId('agency', agencyId), opportunity: routeRecordId('opportunity', id), section: 'application',
  })
  if (language === 'fr') await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/opportunities?' + query, language))
  const working = page.getByRole('heading', { name: names[language].working + ' · ' + title[language] })
  await expect(working).toBeVisible()
  const records = path + '?context=' + id + '&browse=none'
  return { formId, application, library, working, headers, draft, definition, records }
}

async function secondWriter(page: Page, request: APIRequestContext) {
  if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
  const headers = { origin: TEST_ADMIN_ORIGIN }
  const credentials = { email: 'editor-' + nanoid(10) + '@example.test', password: DEMO_PASSWORD }
  const account = await page.request.post(TEST_ADMIN_ORIGIN + '/v1/access/accounts', {
    headers, data: { ...credentials, name: 'Library editor' },
  })
  await expect(account).toBeOK()
  const { id: userId } = z.object({ id: z.string() }).parse(await account.json())
  async function grant(role: 'editor' | 'viewer') {
    await expect(await page.request.put(TEST_ADMIN_ORIGIN + '/v1/access/grants', {
      headers, data: { userId, agencyId, role },
    })).toBeOK()
  }
  await grant('editor')
  await expect(await request.post(TEST_ADMIN_ORIGIN + '/v1/auth/sign-in/email', { headers, data: credentials })).toBeOK()
  return grant
}

for (const language of ['en', 'fr'] as const) {
  const copy = names[language]

  for (const pinned of [true, false]) {
    test(language + ' · recover ' + (pinned ? 'revision 2 in place' : 'revision 1 without pins') + ' after the library advances', async ({ page, request }) => {
      const { formId, application, library, headers, draft, definition, records } = await openApplication(page, { language, pinned })
      const grant = await secondWriter(page, request)
      const errors = monitor(page)
      const writes = monitorWrites(page)
      const pin = { formId, revision: pinned ? 2 : 1 }
      const forms = pinned ? [pin, other] : [pin]
      await page.route(application, route => route.fulfill({ status: 503, json: { statusCode: 503 } }), { times: 1 })
      const saved = page.waitForResponse(library)
      const interrupted = page.waitForResponse(application)
      await button(page, copy.commit).press('Enter')
      expect(await (await saved).json()).toEqual(pin)
      expect((await interrupted).status()).toBe(503)
      await expect(button(page, copy.reload)).toBeVisible()
      const heading = page.getByRole('heading', { level: 2, name: copy.title, exact: true })
      await expect(heading).toBeFocused()
      const retry = button(page, copy.retry)
      if (!pinned) {
        await page.reload()
        await expect(retry).toBeVisible()
      }
      const latest = { ...definition, title: { en: 'Next edition', fr: 'Prochaine édition' } }
      await expect(await request.put(library, { headers, data: { expectedRevision: pin.revision, definition: latest } })).toBeOK()
      await page.reload()
      await expect(retry).toBeVisible()
      await expect(page.getByRole('heading', { level: 3 }).filter({ hasText: definition.title[language] }))
        .toContainText(routeRecordId('form', formId) + ' · ' + copy.revision + ' ' + pin.revision)
      await expect(button(page, copy.commit)).toHaveCount(0)
      if (pinned) {
        await grant('viewer')
        const denied = await request.put(application, {
          headers, data: { action: 'save', expectedRevision: 1, contextRevision: 1, acknowledged: false, forms },
        })
        expect(denied.status()).toBe(403)
        await expect(await page.request.put(application, {
          headers, data: { ...draft, expectedRevision: 1, acknowledged: true },
        })).toBeOK()
        const stale = page.waitForResponse(application)
        await retry.press('Enter')
        expect((await stale).status()).toBe(409)
        await expect(heading).toBeFocused()
        const refreshed = page.waitForResponse(application)
        await button(page, copy.reload).press('Enter')
        expect(await (await refreshed).json()).toMatchObject({ revision: 2, acknowledged: true, workingDefinition: draft.workingDefinition })
        await expect(retry).toBeVisible()
      }
      const attached = page.waitForResponse(response => response.url() === application && response.request().method() === 'PUT')
      await retry.press('Enter')
      expect((await attached).status()).toBe(200)
      const revision = page.getByRole('heading', { level: 3 }).filter({ hasText: definition.title[language] })
      await expect(revision).toContainText(copy.revision + ' ' + pin.revision)
      await page.reload()
      await expect(revision).toBeVisible()
      const result = await page.request.get(application)
      await expect(result).toBeOK()
      const setup = await result.json()
      expect(setup).toMatchObject({ revision: pinned ? 3 : 2, forms, acknowledged: pinned, published: false })
      expect(setup).not.toHaveProperty('workingDefinition')
      const catalogue = await page.request.get(records)
      await expect(catalogue).toBeOK()
      const current = await catalogue.json()
      expect(current).toMatchObject({
        forms: expect.arrayContaining([expect.objectContaining({ formId, revision: pin.revision + 1, definition: latest })]),
        pinnedForms: pinned ? [{ ...pin, definition }, other] : [{ ...pin, definition }], publications: [],
      })
      expect(current).not.toHaveProperty('workingSuccessor')
      expect(writes).toEqual(['PUT ' + library, ...Array(pinned ? 3 : 2).fill('PUT ' + application)])
      expect(withoutBrowserHttpMessages(errors))
        .toEqual(pinned ? ['503 ' + application, '409 ' + application] : ['503 ' + application])
    })
  }

  test(language + ' · a different successor keeps the draft editable even when the head matches', async ({ page }) => {
    const { application, library, headers, draft, definition, working, records, formId } = await openApplication(page, { language, pinned: true })
    const errors = monitor(page)
    const different = { ...definition, title: { ...definition.title, fr: 'Une autre demande' } }
    await expect(await page.request.put(library, { headers, data: { expectedRevision: 1, definition: different } })).toBeOK()
    await expect(await page.request.put(library, { headers, data: { expectedRevision: 2, definition } })).toBeOK()
    await page.reload()
    await expect(working).toBeVisible()
    await expect(button(page, copy.retry)).toHaveCount(0)
    expect(await (await page.request.get(records)).json()).toMatchObject({
      workingSuccessor: { formId, revision: 2, definition: different }, pinnedForms: draft.forms,
      forms: expect.arrayContaining([{ formId, revision: 3, definition }]),
    })
    const conflict = page.waitForResponse(library)
    await button(page, copy.commit).press('Enter')
    expect((await conflict).status()).toBe(409)
    await button(page, copy.reload).press('Enter')
    await expect(working).toBeVisible()
    await button(page, copy.edit).press('Enter')
    await expect(button(page, copy.add)).toBeVisible()
    await page.reload()
    await expect(working).toBeVisible()
    expect(await (await page.request.get(application)).json()).toMatchObject({
      revision: 1, forms: draft.forms, workingDefinition: draft.workingDefinition,
    })
    const discarded = page.waitForResponse(application)
    await button(page, copy.discard).press('Enter')
    expect((await discarded).status()).toBe(200)
    await expect(working).toHaveCount(0)
    await page.reload()
    const setup = await (await page.request.get(application)).json()
    expect(setup).toMatchObject({ revision: 2, forms: draft.forms })
    expect(setup).not.toHaveProperty('workingDefinition')
    expect(withoutBrowserHttpMessages(errors))
      .toEqual(['409 ' + library])
  })
}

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
