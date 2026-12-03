import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const { TEST_ADMIN_ORIGIN, TEST_PORTAL_ORIGIN, DEMO_PASSWORD } = process.env

test.skip(!TEST_ADMIN_ORIGIN || !TEST_PORTAL_ORIGIN || !DEMO_PASSWORD, 'Requires the built production demo.')

test('Admin reads both logs and dismisses row details using the keyboard', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => errors.push(request.url()))
  await page.goto(TEST_ADMIN_ORIGIN + '/?lang=en')
  await page.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
  await page.locator('gcds-input input[type=password]').fill(DEMO_PASSWORD ?? '')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/workspace/)

  await page.goto(TEST_ADMIN_ORIGIN + '/audit?lang=en')
  await expect(page.getByRole('heading', { name: 'Audit', exact: true })).toBeVisible()
  await page.locator('gcds-select select#audit-source').selectOption('portal')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  const details = page.getByRole('button', { name: 'Details', exact: true }).first()
  await details.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(details).toBeFocused()

  await page.goto(TEST_ADMIN_ORIGIN + '/access-log?lang=fr')
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(page.getByRole('heading', { name: 'Journal des accès' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Appliquer les filtres' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Détails', exact: true }).first()).toBeVisible()
  await page.locator('gcds-input input#audit-request').fill(randomUUID())
  await page.getByRole('button', { name: 'Appliquer les filtres' }).click()
  await expect(page.getByText('Aucune requête ne correspond aux filtres.')).toBeVisible()
  await page.route('**/api/audit/access?**', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
  await page.getByRole('button', { name: 'Effacer les filtres' }).click()
  await page.getByRole('button', { name: 'Réessayer' }).click()
  await expect(page.getByRole('button', { name: 'Détails', exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Journal des accès' })).toBeVisible()
  const denied = await page.request.get(TEST_PORTAL_ORIGIN + '/api/audit')
  expect(denied.headers()['content-type']).toMatch(/^text\/html/)
  expect(errors).toEqual([])
})
