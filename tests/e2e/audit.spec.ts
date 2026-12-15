import { pageUrl } from './helpers/page-url'
import { displayRecordId, routeRecordId } from 'portal-portail-record-ids'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_ADMIN_ORIGIN, TEST_PORTAL_ORIGIN, DEMO_PASSWORD } = process.env

test.skip(!TEST_ADMIN_ORIGIN || !TEST_PORTAL_ORIGIN || !DEMO_PASSWORD, 'Requires the built production demo.')

async function signInRoot(page: Page) {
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
  return errors
}

async function openFiscalChange(page: Page, lang: 'en' | 'fr', requestId: string) {
  const french = lang === 'fr'
  const relation = 'business.agency_fiscal_years'
  await page.getByRole('button', { name: french ? /^Filtres/ : /^Filters/ }).click()
  await page.locator('input#audit-relation').fill(relation)
  await page.locator('input#audit-request').fill(requestId)
  await page.getByRole('button', { name: french ? 'Appliquer les filtres' : 'Apply filters' }).click()
  const details = page.getByRole('button', { name: (french ? 'Détails' : 'Details') + ' · ' + relation })
  await expect(details).toBeVisible()
  await details.press('Enter')
  await expect(page.getByRole('dialog')).toContainText(requestId)
  return details
}

test('root reads only the agency and year for committed fiscal year changes', async ({ page }) => {
  const errors = await signInRoot(page)
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  const agency = routeRecordId('agency', '1301')
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/configuration/agency?agency=' + agency, 'en'))
  const dialog = page.getByRole('dialog')
  const writes: { method: string, requestId: string }[] = []
  page.on('response', response => {
    const method = response.request().method()
    if (response.url().endsWith('/fiscal-years') && method !== 'GET') {
      writes.push({ method, requestId: response.headers()['x-request-id'] })
    }
  })
  await page.getByRole('button', { name: 'Add fiscal year' }).press('Enter')
  await page.locator('input#fiscal-year-label').fill('Private label')
  await page.locator('input#fiscal-year-start').fill('2099-04')
  await dialog.getByRole('button', { name: 'Add fiscal year' }).click()
  const remove = page.getByRole('button', { name: 'Remove · Private label' })
  await remove.press('Enter')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await remove.click()
  await dialog.getByRole('button', { name: 'Remove' }).click()
  await expect(remove).toHaveCount(0)
  expect(writes.map(write => write.method)).toEqual(['POST', 'DELETE'])
  for (const [lang, width] of [['en', 1280], ['fr', 360], ['fr', 1280], ['en', 360]] as const) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/audit', lang))
    for (const { method, requestId } of writes) {
      const removed = method === 'DELETE'
      if (removed) await page.reload()
      const details = await openFiscalChange(page, lang, requestId)
      const fields = dialog.locator('pre')
      expect(JSON.parse(await fields.nth(removed ? 0 : 1).innerText())).toEqual({ agency_id: agency, year: '2099' })
      await expect(fields.nth(removed ? 1 : 0)).toHaveText('—')
      if (removed) await page.keyboard.press('Escape')
      else await dialog.getByRole('button', { name: lang === 'en' ? 'Close' : 'Fermer' }).click()
      await expect(details).toBeFocused()
    }
  }
  expect(errors).toEqual([])
})

test('Admin reads both logs and dismisses row details using the keyboard', async ({ page }) => {
  const errors = await signInRoot(page)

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

test('root can identify staff action targets in Administration audit details', async ({ page }) => {
  if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url())
  })
  const headers = { origin: TEST_ADMIN_ORIGIN }
  const login = await page.request.post(TEST_ADMIN_ORIGIN + '/v1/auth/sign-in/email', {
    headers, data: { email: 'demo-admin@example.test', password: DEMO_PASSWORD },
  })
  await expect(login).toBeOK()
  const { user }: { user: { id: string } } = await login.json()
  const access = TEST_ADMIN_ORIGIN + '/v1/access'
  const name = { en: 'Audit Test Agency', fr: 'Agence de test du journal' }
  const agency = await page.request.post(access + '/agencies', {
    headers, data: { name, acronym: 'ATA', source: 'connected' },
  })
  await expect(agency).toBeOK()
  const { id: agencyId }: { id: string } = await agency.json()
  await expect(await page.request.put(access + '/agencies/' + agencyId, {
    headers, data: { name, acronym: 'ATAC', expected: { name, acronym: 'ATA' } },
  })).toBeOK()
  const account = await page.request.post(access + '/accounts', {
    headers, data: { name: 'Fictional Account', email: randomUUID() + '@example.test', password: randomUUID() },
  })
  await expect(account).toBeOK()
  const { id: userId }: { id: string } = await account.json()
  for (const role of ['viewer', 'editor', 'administrator', null]) {
    await expect(await page.request.put(access + '/grants', { headers, data: { agencyId, userId, role } })).toBeOK()
  }
  const key = await page.request.post(access + '/keys', {
    headers, data: { agencyId, connectionId: randomUUID(), operations: ['connection:read'] },
  })
  await expect(key).toBeOK()
  const { id: keyId }: { id: string } = await key.json()
  await expect(await page.request.delete(access + '/keys/' + keyId, { headers })).toBeOK()
  for (const id of [agencyId, userId, keyId]) expect(id).toMatch(/^\d+$/)
  const agencyRef = displayRecordId('agency', agencyId)
  const keyRef = displayRecordId('key', keyId)
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/access', 'en'))
  await expect(page.getByRole('listitem').filter({ hasText: agencyRef })).toContainText(name.en)
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/access?view=keys&agency=' + agencyRef, 'en'))
  await expect(page.locator('main')).toContainText(keyRef)

  const relation = 'public.admin_access_audit'
  const expected = [
    ['agency.create', agencyId, agencyRef], ['agency.rename', agencyId, agencyRef],
    ['key.issue', keyId, keyRef], ['key.revoke', keyId, keyRef],
    ...['account.create', 'grant.set.viewer', 'grant.set.editor', 'grant.set.administrator', 'grant.revoke']
      .map(action => [action, userId, displayRecordId('person', userId)]),
  ]
  for (const [lang, width] of [['en', 1280], ['en', 360], ['fr', 1280], ['fr', 360]] as const) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/audit', lang))
    if (width === 360) await page.reload()
    const history = page.waitForResponse(response => new URL(response.url()).searchParams.get('q') === relation)
    await page.locator('input#audit-search').fill(relation)
    await page.getByRole('button', { name: lang === 'en' ? 'Search' : 'Rechercher', exact: true }).click()
    type Entry = { after_values: { action: string, target_id: string }, request_id: string }
    const { items }: { items: Entry[] } = await (await history).json()
    const rows = page.getByRole('button', { name: /^(Details|Détails) · public\.admin_access_audit/ })
    await expect(rows).toHaveCount(items.length)
    for (const [action, targetId, reference] of expected) {
      const index = items.findIndex(item => item.after_values.action === action && item.after_values.target_id === targetId)
      expect(index, action).toBeGreaterThanOrEqual(0)
      expect(items[index].after_values).toEqual({ action, actor_id: user.id, target_id: targetId })
      const details = rows.nth(index)
      await details.press('Enter')
      const dialog = page.getByRole('dialog')
      await expect(dialog).toContainText(items[index].request_id)
      expect(JSON.parse(await dialog.locator('pre').last().innerText())).toMatchObject({
        action, actor_id: displayRecordId('person', user.id), target_id: reference,
      })
      await page.keyboard.press('Escape')
      await expect(details).toBeFocused()
    }
  }
  expect(errors).toEqual([])
})
