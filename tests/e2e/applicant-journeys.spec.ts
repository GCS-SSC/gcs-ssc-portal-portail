import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_PORTAL_ORIGIN: productionOrigin, DEMO_PASSWORD: password } = process.env

function observePage(page: Page) {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') failures.push(message.text())
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') failures.push(request.url())
  })
  page.on('response', response => {
    if (response.status() >= 500) failures.push(response.url())
  })
  return failures
}

async function expectNarrowLayout(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
}

test('PostgreSQL applicant registers and creates an isolated organization in French', async ({ page }) => {
  test.skip(!productionOrigin || !password, 'Requires seeded PostgreSQL Portal')
  if (!password) throw new Error('Missing demo password')
  const failures = observePage(page)
  const email = 'applicant-' + randomUUID() + '@example.test'
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(productionOrigin + '/?lang=fr&mode=signup')
  await page.locator('gcds-input #applicant-name').fill('Camille Fiction')
  await page.locator('gcds-input #applicant-email').fill(email)
  await page.locator('gcds-input #applicant-password').fill(password)
  await page.getByRole('button', { name: 'Créer un compte', exact: true }).click()
  await page.locator('gcds-input #new-organization').fill('Collectif fictif de Camille')
  await page.getByRole('button', { name: 'Créer l’organisation', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Occasions de financement', exact: true }).last()).toBeVisible()
  await page.reload()
  await expect(page.getByText('Collectif fictif de Camille', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Ententes', exact: true }).last().click()
  await expect(page.getByText('Aucune entente ne vous est accessible pour cette organisation.')).toBeVisible()
  await page.goto(productionOrigin + '/funding?lang=fr')
  await expect(page.getByText('Aucune occasion de financement ne vous est accessible pour cette organisation.')).toBeVisible()
  await page.goto(productionOrigin + '/notifications?lang=fr')
  await expect(page.getByText('Aucune notification ne requiert votre intervention.')).toBeVisible()
  await page.goto(productionOrigin + '/people-and-profile?lang=fr')
  await expect(page.getByText('Camille Fiction · ' + email, { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Créer un lien d’invitation' })).toBeVisible()
  await expectNarrowLayout(page)
  expect(failures).toEqual([])
})
