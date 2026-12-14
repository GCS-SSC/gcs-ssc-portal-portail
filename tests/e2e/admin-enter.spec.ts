import { expect, test } from '@playwright/test'
import { button, completeChecks, monitor, monitorWrites, openApplication } from './helpers/application-rehearsal'

test.skip(!process.env.TEST_ADMIN_ORIGIN || !process.env.DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
test.use({ viewport: { width: 375, height: 812 } })

for (const field of ['forms-title-en', 'section-fr']) {
  test('Enter validates ' + field + ' within the active editor', async ({ page }) => {
    const errors = monitor(page)
    const [url] = await openApplication(page)
    await page.goto(url!)
    const section = field === 'section-fr'
    const writes = monitorWrites(page)
    if (section) await button(page, 'Edit section').click()
    const input = page.locator('input#' + field)
    if (section) {
      await input.fill('')
      await input.press('Enter')
      await expect(page.locator('.form-builder > [role=alert]')).toBeFocused()
    }
    await input.fill('Orchard')
    await input.press('Enter')
    if (section) {
      await expect(page.locator('.form-builder input#forms-title-en')).toBeVisible()
      await button(page, 'Edit section').click()
      await expect(input).toHaveValue('Orchard')
      expect(writes).toEqual([])
    } else {
      await expect(page.getByText('Form revision saved.')).toBeVisible()
      expect(writes).toHaveLength(1)
      expect(writes[0]).toMatch(/^PUT .*\/forms\//)
      await page.reload()
      await expect(input).toHaveValue('Orchard')
    }
    expect(errors).toEqual([])
  })
}

for (const stage of ['checks', 'application question', 'standalone question']) {
  test('Enter validates the preview locally at ' + stage, async ({ page }) => {
    const errors = monitor(page)
    const [url] = await openApplication(page)
    const standalone = stage === 'standalone question'
    if (standalone) await page.goto(url!)
    const writes = monitorWrites(page)
    await button(page, standalone ? 'Preview' : 'Preview application').click()
    const preview = page.locator(standalone ? '.form-preview' : '.application-preview')
    if (!standalone) {
      await preview.locator('input#preview-eligible-yes').press('Space')
      await button(preview, 'Continue').click()
    }
    if (stage === 'checks') {
      await preview.locator('input#preview-amountCents').press('Enter')
      await expect(preview.locator('input#preview-legalName')).toBeFocused()
      await completeChecks(preview)
      await expect(preview.locator('input#project')).toBeVisible()
    } else {
      if (!standalone) await completeChecks(preview)
      const project = preview.locator('input#project')
      await project.press('Enter')
      await expect(preview.locator('.local-error-index h3')).toBeFocused()
      await preview.locator('input#renew-yes').press('Space')
      await project.fill('Orchard')
      await project.press('Enter')
      await expect(preview.getByText(standalone ? 'Preview confirmation' : 'Delivery', { exact: false }).first()).toBeVisible()
    }
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })
}

test('Enter creates a questionnaire editor only with both titles', async ({ page }) => {
  const errors = monitor(page)
  await openApplication(page)
  const writes = monitorWrites(page)
  await button(page, 'Create a new form').click()
  const english = page.locator('input#application-title-en')
  await english.fill('Orchard')
  await english.press('Enter')
  await expect(button(page, 'Create a new form')).toBeDisabled()
  expect(writes).toEqual([])
  const french = page.locator('input#application-title-fr')
  await french.fill('Verger')
  await french.press('Enter')
  await expect(page.locator('input#forms-title-fr')).toHaveValue('Verger')
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatch(/^POST .*\/record-ids$/)
  expect(errors).toEqual([])
})
