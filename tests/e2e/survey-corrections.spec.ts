import { applicationQuestionSchema, createFormDefinition, yesNoOptions } from '@gcs-ssc-portal-portail/forms'
import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

const fields = [
  ['date', 'Start date', 'Date de début'],
  ['attestation', 'Declaration', 'Déclaration'],
  ['upload', 'Attach plan', 'Joignez le plan'],
  ['checkboxes', 'Regions', 'Régions'],
  ['multiselect', 'Services', 'Services'],
  ['address', 'Office address', 'Adresse du bureau'],
  ['contact', 'Project contact', 'Personne-ressource'],
  ['currency', 'Estimated cost', 'Coût estimé'],
  ['select', 'Local project', 'Projet local'],
] as const

async function corrections(scope: Locator, language: 'en' | 'fr') {
  const summary = scope.locator('.local-error-index')
  await expect(summary.locator('h3')).toBeFocused()
  await expect(summary.getByRole('link')).toHaveCount(fields.length)
  for (const [type, en, fr] of fields) {
    const name = language === 'en' ? en : fr
    const link = summary.getByRole('link', { name })
    const target = scope.locator('.survey-page ' + await link.getAttribute('href'))
    for (const activation of ['keyboard', 'pointer']) {
      if (activation === 'keyboard') await link.press('Enter')
      else await link.click()
      if (type === 'currency' || type === 'select') {
        await expect(target.locator('input').first()).toBeFocused()
      } else {
        await expect(target).toBeFocused()
        await expect(target).toHaveRole('group')
        await expect(target).toHaveAccessibleName(new RegExp(name))
        await expect(target).toHaveAccessibleDescription(/.+/)
      }
    }
  }
}

test('required composite corrections in Admin preview and French Portal review', async ({ page, browser }) => {
  const origin = process.env.TEST_ADMIN_ORIGIN
  test.skip(!origin || !process.env.DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
  if (!origin) return
  test.setTimeout(90000)
  const { newOpportunity } = await import('./helpers/opportunity-operations')
  const applicant = await browser.newPage({ viewport: { width: 375, height: 812 } })
  try {
    const errors = monitor(page)
    const applicantErrors = monitor(applicant)
    const opportunity = await newOpportunity(page, applicant)
    const formId = await opportunity.allocate()
    const title = { en: 'Delivery', fr: 'Réalisation' }
    const questions = fields.map(([type, en, fr]) => applicationQuestionSchema.parse({
      id: 'field_' + type, type, required: true, label: { en, fr },
      ...(['multiselect', 'checkboxes', 'select'].includes(type) ? { options: yesNoOptions() } : {}),
      ...(type === 'currency' ? { currency: 'CAD' } : {}),
      ...(type === 'upload' ? { accept: ['.pdf'], maxFiles: 1, maxBytes: 1024 } : {}),
    }))
    const definition = { ...createFormDefinition(), title, questions,
      pages: [{ id: 'details', title, questionIds: questions.map(item => item.id), groups: [], branches: [] }] }
    const headers = { origin }
    await expect(await page.request.put(origin + '/v1/business/agencies/1301/forms/' + formId, {
      headers, data: { expectedRevision: 0, definition },
    })).toBeOK()
    const secondId = await opportunity.allocate()
    const project = { en: 'Project', fr: 'Projet' }
    const question = applicationQuestionSchema.parse({
      id: 'project_name', type: 'text', wordLimit: 300, required: true, label: { en: 'Project name', fr: 'Nom du projet' },
    })
    const second = { ...createFormDefinition(), title: project, questions: [question],
      pages: [{ id: 'project', title: project, questionIds: [question.id], groups: [], branches: [] }] }
    await expect(await page.request.put(origin + '/v1/business/agencies/1301/forms/' + secondId, {
      headers, data: { expectedRevision: 0, definition: second },
    })).toBeOK()
    const forms = [{ formId, revision: 1 }, { formId: secondId, revision: 1 }]
    await expect(await page.request.put(opportunity.setup, {
      headers, data: { action: 'save', expectedRevision: 0, contextRevision: 1, acknowledged: false, forms },
    })).toBeOK()
    await page.goto(opportunity.overview + '&section=application')
    await page.getByRole('button', { name: 'Preview application' }).click()
    const preview = page.locator('.application-preview')
    const next = preview.getByRole('button', { name: 'Continue', exact: true })
    await preview.locator('#preview-eligible-yes').press('Space')
    await next.click()
    const checks = { legalName: 'Workshop Society', organizationType: 'Charity', registeredAddress: '1 Fictional Lane',
      spendingLocation: 'Ottawa', amountCents: '2500' }
    for (const [key, value] of Object.entries(checks)) await preview.locator('input#preview-' + key).fill(value)
    await preview.locator('#preview-confirmed-yes').press('Space')
    await next.click()
    await next.press('Enter')
    await corrections(preview, 'en')
    await page.goto(pageUrl(origin + '/forms/' + routeRecordId('form', formId) + '?agency=' + routeRecordId('agency', '1301')))
    await page.getByRole('button', { name: 'Preview', exact: true }).press('Enter')
    const standalone = page.locator('.form-preview')
    await standalone.getByRole('button', { name: 'Finish preview' }).click()
    await corrections(standalone, 'en')
    const region = standalone.locator('input#field_checkboxes-yes')
    await region.press('Space')
    await expect(region).toBeFocused()
    await expect(standalone.getByRole('link', { name: /Regions/ })).toHaveCount(0)
    await region.press('Space')
    await expect(region).toBeFocused()
    await expect(standalone.getByRole('link', { name: /Regions/ })).toHaveCount(1)
    expect(errors).toEqual([])
    await opportunity.publish(forms, 1)
    await applicant.goto(opportunity.workspace)
    const main = applicant.getByRole('main')
    await main.getByRole('radio').first().press('Space')
    await main.getByRole('button', { name: 'Continuer', exact: true }).press('Enter')
    await main.locator('#organizationType').fill('Coopérative')
    await main.locator('#registeredAddress').fill('12 rue Exemple')
    await main.getByRole('checkbox', { name: /Je confirme que/ }).press('Space')
    await main.locator('#requested-amount').fill('2500')
    await main.locator('#spending-location').fill('Gatineau')
    const review = main.getByRole('button', { name: 'Vérifier', exact: true })
    const waitForReview = () => applicant.waitForResponse(response => new URL(response.url()).pathname.endsWith('/review'))
    const rejected = waitForReview()
    await review.click()
    const rejection = await rejected
    expect(rejection.status()).toBe(422)
    await corrections(main, 'fr')
    const projectError = main.getByRole('button', { name: project.fr, exact: true })
    await projectError.press('Enter')
    const projectLink = main.getByRole('link', { name: /Nom du projet/ })
    await expect(projectLink).toBeVisible()
    await expect(main.locator('.local-error-index h3')).toBeFocused()
    await main.getByRole('button', { name: title.fr, exact: true }).click()
    await expect(main.locator('.local-error-index h3')).toBeFocused()
    const declaration = main.getByRole('checkbox', { name: /Déclaration/ })
    await declaration.press('Space')
    await expect(main.getByRole('link', { name: /Déclaration/ })).toHaveCount(0)
    const retry = waitForReview()
    await review.press('Enter')
    expect((await retry).status()).toBe(422)
    await expect(main.locator('.local-error-index h3')).toBeFocused()
    await expect(main.locator('.local-error-index a')).toHaveCount(fields.length - 1)
    await projectError.click()
    await projectLink.press('Enter')
    const answer = main.locator('input#project_name')
    await expect(answer).toBeFocused()
    await answer.fill('Bibliothèque')
    await answer.press('Enter')
    await expect(main.getByText('Brouillon enregistré.', { exact: true })).toBeVisible()
    await applicant.reload()
    await expect(declaration).toBeChecked()
    await main.locator('select#submission-form').selectOption({ label: project.fr })
    await expect(answer).toHaveValue('Bibliothèque')
    const expected = ['422 ' + rejection.url(), expect.stringContaining('status of 422')]
    expect(applicantErrors).toEqual([...expected, ...expected])
  } finally {
    await applicant.close()
  }
})
