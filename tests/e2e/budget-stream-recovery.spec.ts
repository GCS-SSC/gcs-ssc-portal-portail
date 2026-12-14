import { applicationQuestionSchema, createFormDefinition, defaultGrantConfig } from '@gcs-ssc-portal-portail/forms'
import { expect, test } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { button, monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

test('writers refresh stale Budget choices without losing section edits in either builder', async ({ page, browser }) => {
  const origin = process.env.TEST_ADMIN_ORIGIN
  test.skip(!origin || !process.env.DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
  if (!origin) return
  const { newOpportunity } = await import('./helpers/opportunity-operations')
  const applicant = await browser.newPage()
  const opportunity = await newOpportunity(page, applicant)
  await applicant.close()
  const errors = monitor(page)
  await page.setViewportSize({ width: 375, height: 812 })
  const headers = { origin }
  const agency = origin + '/v1/business/agencies/1301'
  const catalogue = agency + '/catalogue'
  const { records, revision } = z.object({ revision: z.number(), records: z.array(z.unknown()) }).parse(await (await page.request.get(catalogue)).json())
  const sourceStreamIds = ['1708', '1709']
  const categoryId = 'category_3pn28pakpbu2x'
  const categories = [{ id: categoryId, label: { en: 'Outreach events', fr: 'Activités de sensibilisation' } }]
  const costItems = [
    { id: 'item_189hpjrkaydxv', label: { en: 'Printing', fr: 'Impression' } },
    { id: 'item_35w8w777p9xsz', label: { en: 'Room rental', fr: 'Location de salle' } },
    { id: 'item_3o68211r570tt', label: { en: 'Vehicle rental', fr: 'Location de véhicule' } },
  ].map(item => ({ ...item, categoryId, calculation: { mode: 'manual', sourceCategoryId: null, percentage: null, allowOverride: false } }))
  const title = { en: 'Event expenses', fr: 'Dépenses de l’activité' }
  const budget = applicationQuestionSchema.parse({
    id: 'costs', label: { en: 'Travel costs', fr: 'Frais de déplacement' }, type: 'budget', required: true,
    config: { ...defaultGrantConfig('budget'), categories, costItems, sourceStreamIds },
  })
  const definition = { ...createFormDefinition(), title, questions: [budget],
    pages: [{ id: 'details', title, questionIds: [budget.id], groups: [], branches: [] }] }
  const formId = await opportunity.allocate()
  const form = agency + '/forms/' + formId
  await expect(await page.request.put(form, { headers, data: { expectedRevision: 0, definition } })).toBeOK()
  await expect(await page.request.put(opportunity.setup, { headers, data: {
    action: 'save', expectedRevision: 0, contextRevision: 1, forms: [], acknowledged: false,
    workingDefinition: { formId: await opportunity.allocate(), definition },
  } })).toBeOK()
  const extra = { id: await opportunity.allocate(), kind: 'streamLineItem', parentId: '1710',
    title: { en: 'Bus fare', fr: 'Billet d’autobus' }, amountCents: null }
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: revision, records: [...records, extra] } })).toBeOK()

  for (const standalone of [false, true]) {
    const url = standalone ? pageUrl(origin + '/forms/' + routeRecordId('form', formId) + '?agency=' + routeRecordId('agency', '1301'), 'fr')
      : opportunity.overview + '&section=application'
    await page.goto(url)
    const section = button(page, standalone ? 'Modifier la section' : 'Edit section')
    const done = button(page, standalone ? 'Enregistrer et revenir' : 'Save and go back')
    const save = button(page, standalone ? 'Enregistrer le brouillon' : 'Save application')
    const advance = button(page, standalone ? 'Enregistrer et continuer' : 'Save and continue')
    const changed = standalone ? 'Voyage' : 'Travel'
    const error = page.locator('gcds-error-message[message-id="admin-request-error"]')
    if (!standalone) {
      await button(page, 'Save revision to library and use it').press('Enter')
      await expect(error).toContainText('Travel costs')
      await expect(page.getByRole('heading', { name: 'Application', exact: true })).toBeFocused()
    }
    await section.press('Enter')
    await page.locator(standalone ? '#section-fr' : '#section-en').fill(changed)
    await done.press('Enter')
    const endpoint = standalone ? form : opportunity.setup
    const response = () => page.waitForResponse(item => item.url() === endpoint && item.request().method() === 'PUT')
    const rejected = response()
    await save.press('Enter')
    expect((await rejected).status()).toBe(422)
    await expect(error).toContainText(standalone ? 'Frais de déplacement' : 'Travel costs')
    await expect(error).toContainText(standalone ? 'Rouvrez les paramètres des volets' : 'Reopen the funding stream settings')
    await section.press('Enter')
    await button(page, standalone ? 'Modifier la question' : 'Edit question').press('Enter')
    await advance.press('Enter')
    await advance.press('Enter')
    await expect(page.getByText(extra.title[standalone ? 'fr' : 'en'], { exact: true })).toBeVisible()
    await advance.press('Enter')
    await done.press('Enter')
    const retry = response()
    await save.press('Enter')
    expect((await retry).status()).toBe(200)
    await expect(error).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('heading', { name: standalone ? '1. Voyage' : '3. Travel', exact: true })).toBeVisible()
  }
  expect(errors.filter(item => !item.startsWith('422 ') && !item.includes('status of 422'))).toEqual([])
})
