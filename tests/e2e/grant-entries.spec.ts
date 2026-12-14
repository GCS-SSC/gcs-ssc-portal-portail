import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { applicationQuestionSchema, emptyActivityConfig, emptyBudgetConfig } from '@gcs-ssc-portal-portail/forms'
import { button, completeChecks, monitor, openApplication, questionnaires } from './helpers/application-rehearsal'

test.skip(!process.env.TEST_ADMIN_ORIGIN || !process.env.DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')

function grantDefinition() {
  const definition = questionnaires()[0]!
  const label = { en: 'Workshop', fr: 'Atelier' }
  definition.questions = [
    applicationQuestionSchema.parse({
      id: 'activities', type: 'activities', label, required: true,
      config: { ...emptyActivityConfig(), maxRows: 1, requireOutcomes: false, requireResponsibleParties: false },
    }),
    applicationQuestionSchema.parse({
      id: 'budget', type: 'budget', label: { en: 'Budget', fr: 'Budget' }, required: true,
      config: {
        ...emptyBudgetConfig(), fiscalYears: [{ id: 'year', label }], categories: [{ id: 'fees', label }],
        costItems: [{ id: 'rent', label, categoryId: 'fees', calculation: {
          mode: 'manual', percentage: null, sourceCategoryId: null, allowOverride: false,
        } }],
        fundingTypes: [{ id: 'local', label, stacking: true, costSharing: false }],
        fundingSubtypes: [{ id: 'town', label, typeId: 'local' }],
      },
    }),
  ]
  definition.pages[0]!.questionIds = definition.questions.map(question => question.id)
  return definition
}

async function grantPreview(page: Page) {
  const errors = monitor(page)
  const urls = await openApplication(page, [grantDefinition()])
  await page.goto(urls[0]!)
  await button(page, 'Preview').click()
  return { preview: page.locator('.form-preview'), errors }
}

test('keyboard additions enter the new grant fields and removals restore the matching action', async ({ page }) => {
  const { preview, errors } = await grantPreview(page)
  const activity = button(preview, 'Add an activity')
  await activity.press('Enter')
  await expect(preview.locator('.grant-fields input').first()).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(preview.locator('.grant-fields textarea').first()).toBeFocused()
  await button(preview, 'Remove entry 1').press('Enter')
  await expect(activity).toBeFocused()
  const cost = button(preview, 'Add a cost')
  await cost.press('Enter')
  await expect(preview.locator('.grant-fields select').first()).toBeFocused()
  const source = button(preview, 'Add a funding source')
  await source.press('Enter')
  await expect(preview.locator('.grant-fields select').last()).toBeFocused()
  await button(preview, 'Remove source').press('Enter')
  await expect(source).toBeFocused()
  await button(preview, 'Remove entry 1').press('Enter')
  await expect(cost).toBeFocused()
  expect(errors).toEqual([])
})

test('French budget distinguishes missing cost from zero and recomputes the gap', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { preview, errors } = await grantPreview(page)
  await page.locator('select#preview-language').selectOption('fr')
  await button(preview, 'Ajouter un coût').press('Enter')
  const cost = preview.locator('input[id$="-totalCost"]')
  await preview.locator('input[id$="-programFunding"]').fill('20,25')
  await expect(preview).toContainText('Financement demandé au programme 20,25 CAD')
  await expect(preview).toContainText('Coût total —')
  await expect(preview).toContainText('Montant non financé —')
  await cost.fill('0')
  await expect(preview).toContainText('Coût total 0,00 CAD')
  await expect(preview).toContainText('Montant non financé -20,25 CAD')
  await cost.fill('30')
  await expect(preview).toContainText('Montant non financé 9,75 CAD')
  await cost.clear()
  await expect(preview).toContainText('Montant non financé —')
  expect(errors).toEqual([])
})

test('application preview restores activity focus on repeated keyboard entry', async ({ page }) => {
  const errors = monitor(page)
  await openApplication(page, [grantDefinition()])
  await button(page, 'Preview application').press('Enter')
  const preview = page.locator('.application-preview')
  await preview.locator('input#preview-eligible-yes').press('Space')
  await button(preview, 'Continue').press('Enter')
  await completeChecks(preview)
  const activity = button(preview, 'Add an activity')
  for (let attempt = 0; attempt < 2; attempt++) {
    await activity.press('Enter')
    await expect(preview.locator('.grant-fields input').first()).toBeFocused()
    await button(preview, 'Remove entry 1').press('Enter')
    await expect(activity).toBeFocused()
  }
  expect(errors).toEqual([])
})

test('a Portal draft resumes with the activity and missing budget cost intact', async ({ page, browser }) => {
  const { newOpportunity } = await import('./helpers/opportunity-operations')
  const applicant = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const errors = monitor(applicant)
  try {
    const opportunity = await newOpportunity(page, applicant)
    const formId = await opportunity.allocate()
    const headers = { origin: new URL(opportunity.setup).origin }
    const forms = [{ formId, revision: 1 }]
    await expect(await page.request.put(headers.origin + '/v1/business/agencies/1301/forms/' + formId, {
      headers, data: { expectedRevision: 0, definition: grantDefinition() },
    })).toBeOK()
    await expect(await page.request.put(opportunity.setup, {
      headers, data: { action: 'save', forms, expectedRevision: 0, contextRevision: 1, acknowledged: false },
    })).toBeOK()
    await opportunity.publish(forms, 1)
    await applicant.goto(opportunity.workspace)
    const main = applicant.getByRole('main')
    await main.getByRole('radio').first().press('Space')
    await button(main, 'Continuer').press('Enter')
    await button(main, 'Ajouter une activité').press('Enter')
    const name = main.locator('.grant-fields input').first()
    await expect(name).toBeFocused()
    await name.fill('Atelier')
    await button(main, 'Ajouter un coût').press('Enter')
    await main.locator('input[id$="-programFunding"]').fill('20,25')
    await button(main, 'Enregistrer le brouillon').press('Enter')
    await expect(main.getByText('Brouillon enregistré.')).toBeVisible()
    await applicant.reload()
    await expect(name).toHaveValue('Atelier')
    await expect(main).toContainText('Financement demandé au programme 20,25 CAD')
    await expect(main).toContainText('Coût total —')
    await expect(main).toContainText('Montant non financé —')
    const cost = main.locator('input[id$="-totalCost"]')
    await cost.fill('0')
    await expect(main).toContainText('Coût total 0,00 CAD')
    await cost.clear()
    await expect(main).toContainText('Coût total —')
    expect(errors).toEqual([])
  } finally {
    await applicant.close()
  }
})
