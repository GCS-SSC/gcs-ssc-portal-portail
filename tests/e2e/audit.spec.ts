import { pageUrl } from './helpers/page-url'
import { displayRecordId } from 'portal-portail-record-ids'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const { TEST_ADMIN_ORIGIN, TEST_PORTAL_ORIGIN, DEMO_PASSWORD } = process.env

test.skip(!TEST_ADMIN_ORIGIN || !TEST_PORTAL_ORIGIN || !DEMO_PASSWORD, 'Requires the built production demo.')

test('Admin reads both logs and dismisses row details using the keyboard', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url())
  })
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/?lang=en'))
  await page.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
  await page.locator('gcds-input input[type=password]').fill(DEMO_PASSWORD ?? '')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)

  await page.setViewportSize({ width: 874, height: 930 })
  await page.getByRole('button', { name: 'Administration', exact: true }).click()
  await page.locator('gcds-header').getByRole('link', { name: 'Audit', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Audit', exact: true })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Audit' })).toBeVisible()
  const search = page.getByRole('button', { name: 'Search', exact: true })
  const filters = page.getByRole('button', { name: 'Filters', exact: true })
  const controls = await Promise.all([page.locator('input#audit-search').boundingBox(), search.boundingBox(), filters.boundingBox()])
  const bottom = controls.map(box => box ? box.y + box.height : -1)
  expect(Math.min(...bottom)).toBeGreaterThan(0)
  expect(Math.max(...bottom) - Math.min(...bottom)).toBeLessThanOrEqual(2)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(874)
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await page.getByRole('combobox', { name: 'Database', exact: true }).selectOption('portal')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  const opportunityEvents = page.waitForResponse(response => new URL(response.url()).searchParams.get('q') === 'business.opportunities')
  await page.locator('gcds-input input#audit-search').fill('business.opportunities')
  await search.click()
  type Change = {
    relation: string
    before_key: { id: string } | null
    after_key: { id: string } | null
    before_values: Record<string, unknown> | null
    after_values: Record<string, unknown> | null
  }
  const history: { items: Change[] } = await (await opportunityEvents).json()
  const latest = history.items[0]
  expect(latest?.relation).toBe('business.opportunities')
  const key = latest?.after_key ?? latest?.before_key
  expect(key?.id).toBeTruthy()
  expect(latest?.after_values ?? latest?.before_values).not.toHaveProperty('context')
  const opportunityDetails = page.getByRole('button', { name: /^Details · business\.opportunities/ }).first()
  await opportunityDetails.press('Enter')
  await expect(page.getByRole('dialog')).toContainText(displayRecordId('opportunity', key?.id))
  await page.keyboard.press('Escape')
  await expect(opportunityDetails).toBeFocused()
  const adminHistory = await page.request.get(TEST_ADMIN_ORIGIN + '/v1/audit?source=admin&relation=business.opportunities')
  expect(adminHistory.ok()).toBe(true)
  expect(await adminHistory.json()).toMatchObject({ items: [] })
  const setupHistory = await page.request.get(TEST_ADMIN_ORIGIN + '/v1/audit?source=admin&relation=business.application_setups')
  await expect(setupHistory).toBeOK()
  const setupEvents: { items: Change[] } = await setupHistory.json()
  expect(setupEvents.items.length).toBeGreaterThan(0)
  for (const event of setupEvents.items) {
    expect(event.relation).toBe('business.application_setups')
    expect(event.after_values ?? event.before_values).toEqual({ revision: expect.stringMatching(/^[1-9]\d*$/) })
  }
  await page.locator('gcds-input input#audit-search').fill('PORTAL_MEMBERSHIP')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('row', { name: /public\.portal_membership/ }).first()).toBeVisible()
  await expect(page.getByRole('row', { name: /public\.portal_organization/ })).toHaveCount(0)
  await page.locator('gcds-input input#audit-search').fill('%')
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByText('No changes match the filters.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear search', exact: true }).click()
  await page.getByRole('button', { name: 'Filters (1)', exact: true }).click()
  await page.locator('gcds-input input#audit-from').fill('2026-06-02')
  await page.locator('gcds-input input#audit-to').fill('2026-06-01')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByText('Check dates, identifiers and field lengths.')).toBeVisible()
  await page.keyboard.press('Escape')
  const invalid = await page.request.get(TEST_ADMIN_ORIGIN + '/v1/audit?from=2026-06-02&to=2026-06-01')
  expect(invalid.status()).toBe(400)
  const today = new Date().toISOString().slice(0, 10)
  const dated = await page.request.get(TEST_ADMIN_ORIGIN + '/v1/audit?' + new URLSearchParams({
    source: 'portal', from: today, to: today, relation: 'public.portal_membership',
  }))
  expect(dated.ok()).toBe(true)
  const datedEntries: { items: { relation: string; occurred_at: string }[] } = await dated.json()
  expect(datedEntries.items.length).toBeGreaterThan(0)
  expect(datedEntries.items.every(item => item.relation === 'public.portal_membership'
    && item.occurred_at.startsWith(today))).toBe(true)
  const details = page.getByRole('button', { name: /^Details/ }).first()
  await details.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(details).toBeFocused()

  await page.setViewportSize({ width: 360, height: 800 })
  const logNavigation = page.locator('main').getByRole('navigation').filter({ has: page.getByRole('link', { name: 'Access Log', exact: true }) })
  await logNavigation.getByRole('link', { name: 'Access Log', exact: true }).click()
  await expect(logNavigation.getByRole('link', { name: 'Access Log', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: 'Filters', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/access-log?lang=fr'))
  await expect(page.getByRole('heading', { name: 'Journal des accès' })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Journal des accès' })).toBeVisible()
  const accessMatches = await page.request.get(TEST_ADMIN_ORIGIN + '/v1/audit/access?q=SUCCESS&target=admin&transaction=committed')
  expect(accessMatches.ok()).toBe(true)
  const matches: { items: { target: string; outcome: string; transaction_outcome: string }[] } = await accessMatches.json()
  expect(matches.items.length).toBeGreaterThan(0)
  expect(matches.items.every(item => item.target === 'admin' && item.outcome === 'success'
    && item.transaction_outcome === 'committed')).toBe(true)
  await page.getByRole('button', { name: 'Filtres', exact: true }).click()
  await page.locator('gcds-input input#audit-request').fill(randomUUID())
  await page.getByRole('button', { name: 'Appliquer les filtres' }).click()
  await expect(page.getByText('Aucune requête ne correspond aux filtres.')).toBeVisible()
  await page.route('**/v1/audit/access?**', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
  await page.getByRole('button', { name: 'Filtres (1)', exact: true }).click()
  await page.getByRole('button', { name: 'Effacer les filtres' }).click()
  await page.getByRole('button', { name: 'Réessayer' }).click()
  await expect(page.getByRole('button', { name: /^Détails/ }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Journal des accès' })).toBeVisible()
  const denied = await page.request.get(TEST_PORTAL_ORIGIN + '/v1/audit')
  expect(denied.headers()['content-type']).toMatch(/^text\/html/)
  expect(errors).toEqual([])
})
