import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Pool } from 'pg'
import { routeRecordId } from 'portal-portail-record-ids'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { monitorWrites } from './helpers/application-rehearsal'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD: password, ADMIN_MIGRATION_DATABASE_URL: connectionString } = process.env
const access = origin + '/en/access'
const agency = routeRecordId('agency', '1301')
const id = z.object({ id: z.string() })
const input = (page: Page, field: string) => page.locator('gcds-input input#access-' + field)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })

async function write(page: Page, path: string, method: 'POST' | 'PUT', data: object, status = 200) {
  if (!origin) throw new Error('Missing Admin origin')
  const response = await page.request.fetch(origin + '/v1/' + path, { method, headers: { origin }, data })
  expect(response.status(), path).toBe(status)
  return response
}

async function login(page: Page, email = 'demo-admin@example.test') {
  await write(page, 'auth/sign-in/email', 'POST', { email, password })
}

async function staffAccount(page: Page) {
  const email = 'access-' + nanoid(8).toLowerCase() + '@example.test'
  const response = await write(page, 'access/accounts', 'POST', { name: 'Fictional Officer', email, password }, 201)
  return { email, userId: id.parse(await response.json()).id }
}

const original = { acronym: 'FRB', name: { en: 'Fictional River Board', fr: 'Conseil fictif du fleuve' } }
async function newAgency(page: Page) {
  const response = await write(page, 'access/agencies', 'POST', { ...original, source: 'connected' }, 201)
  return id.parse(await response.json()).id
}

const db = new Pool({ connectionString })
test.use({ trace: 'off' })
test.skip(!origin || !password || !connectionString, 'Run with the seeded PostgreSQL browser harness.')
test.afterAll(async () => { await db.end() })
test.afterEach(async ({ page }) => {
  expect(await page.pageErrors()).toEqual([])
  const errors = (await page.consoleMessages()).filter(message => message.type() === 'error').map(message => message.text())
  expect(errors.filter(text => !/Failed to load resource.*(503|409)/.test(text))).toEqual([])
  expect((await page.requests()).filter(request => request.failure() && request.failure()?.errorText !== 'net::ERR_ABORTED')
    .map(request => request.url())).toEqual([])
})

test.afterEach(async ({ page }, result) => {
  if (result.status !== result.expectedStatus) await page.close()
})

test('root corrects only the named agency and can discard, recover and retry in French', async ({ page, browser }) => {
  await login(page)
  const agencyId = await newAgency(page)
  const { userId, email } = await staffAccount(page)
  await write(page, 'access/grants', 'PUT', { agencyId, userId, role: 'editor' })
  const other = async () => (await db.query("SELECT * FROM admin_agency WHERE id = '1301'")).rows
  const before = await other()
  const reference = routeRecordId('agency', agencyId)
  const target = access + '?view=edit-agency&agency=' + reference
  const row = page.locator('.access-records li').filter({ hasText: reference })
  const edit = row.getByRole('link', { name: 'Edit · ' + original.name.en, exact: true })
  const acronym = input(page, 'agency-acronym')
  const english = input(page, 'agency-en')
  const french = input(page, 'agency-fr')
  await page.goto(access)
  await expect(edit).toHaveAttribute('href', new URL(target).pathname + new URL(target).search)
  await edit.press('Enter')
  await expect(page.getByRole('heading', { name: 'Edit funding agency' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await expect(acronym).toHaveValue('FRB')
  await expect(english).toHaveValue(original.name.en)
  await expect(french).toHaveValue(original.name.fr)
  await expect(page.locator('form')).toContainText('Connected')
  await expect(page.locator('#access-agency-source')).toHaveCount(0)
  await english.fill('Cancelled')
  await link(page, 'Cancel').press('Enter')
  await expect(edit).toBeFocused()
  await edit.press('Enter')
  await expect(english).toHaveValue(original.name.en)
  await english.press('Escape')
  await expect(edit).toBeFocused()
  await page.goto(target)
  await page.reload()
  await expect(english).toHaveValue(original.name.en)
  await english.fill('Temporary change')
  await link(page, 'Staff accounts').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(english).toHaveValue('Temporary change')
  await link(page, 'Staff accounts').press('Enter')
  await button(page, 'Discard changes').press('Enter')
  await expect(input(page, 'email')).toBeVisible()
  await page.goBack()
  await expect(english).toHaveValue(original.name.en)
  await english.fill('  Fictional River Commission  ')
  await french.fill('   ')
  await button(page, 'Save changes').press('Enter')
  await expect(french).toBeFocused()
  await expect(page.locator('form gcds-error-message').first()).toBeVisible()
  await french.fill('Commission fictive du fleuve')
  await page.setViewportSize({ width: 375, height: 812 })
  await page.getByRole('link', { name: /^fr$/i }).press('Enter')
  await expect(english).toHaveValue('  Fictional River Commission  ')
  await acronym.fill('FRC')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  const save = button(page, 'Enregistrer les modifications')
  await page.route('**/v1/access/agencies/' + agencyId, route => route.fulfill({ status: 503 }), { times: 1 })
  await save.press('Enter')
  await expect(page.getByText(/Impossible de terminer la demande/)).toBeVisible()
  await expect(page.locator('form [role="alert"][tabindex]')).toBeFocused()
  await expect(save).toBeEnabled()
  await expect(acronym).toHaveValue('FRC')
  await page.route('**/v1/access/me', route => route.fulfill({ status: 503 }), { times: 1 })
  await save.press('Enter')
  await expect(row.getByRole('link', { name: 'Modifier · Commission fictive du fleuve', exact: true })).toBeFocused()
  await expect(page.getByText('Organisme de financement modifié.')).toBeVisible()
  await button(page, 'Réessayer').press('Enter')
  await expect(page.locator('gcds-error-message')).toHaveCount(0)
  expect((await db.query(`SELECT id, acronym, name_en, name_fr, source, user_id, role FROM admin_agency
    JOIN admin_agency_grant ON agency_id = id WHERE id = $1`, [agencyId])).rows).toEqual([{
    id: agencyId, acronym: 'FRC', name_en: 'Fictional River Commission', name_fr: 'Commission fictive du fleuve',
    source: 'connected', user_id: userId, role: 'editor',
  }])
  expect(await other()).toEqual(before)
  await page.goto(target)
  await expect(english).toHaveValue('Fictional River Commission')
  const expected = { acronym: 'FRC', name: { en: 'Fictional River Commission', fr: 'Commission fictive du fleuve' } }
  const update = { ...expected, acronym: 'FRC2', expected }
  await write(page, 'access/agencies/' + agencyId, 'PUT', update)
  await acronym.fill('STALE')
  await button(page, 'Save changes').press('Enter')
  await expect(page.getByText(/The record has changed/)).toBeVisible()
  await expect(acronym).toHaveValue('STALE')
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  await expect(acronym).toHaveValue('FRC2')
  await link(page, 'Change agency').press('Enter')
  await page.locator('gcds-card[href$="agency=' + reference + '"]').getByRole('link', { name: 'FRC2' }).press('Enter')
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveText('FRC2')
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveText(expected.name.en)
  const staff = await browser.newPage()
  try {
    await login(staff, email)
    await staff.goto(target)
    await expect(staff.getByText(/You do not have permission/)).toBeVisible()
    await expect(input(staff, 'agency-en')).toHaveCount(0)
    await write(staff, 'access/agencies/' + agencyId, 'PUT', { ...original, expected: { ...expected, acronym: 'FRC2' } }, 403)
  } finally { await staff.close() }
  expect((await db.query("SELECT target_id FROM admin_access_audit WHERE action = 'agency.rename' AND agency_id = $1", [agencyId])).rows)
    .toEqual([{ target_id: agencyId }, { target_id: agencyId }])
})

for (const mode of ['create', 'edit'] as const) {
  test('agency ' + mode + ' clears corrected errors as root types', async ({ page }) => {
    await login(page)
    await page.setViewportSize({ width: 375, height: 812 })
    const editing = mode === 'edit'
    const agencyId = editing ? await newAgency(page) : undefined
    const writes = monitorWrites(page)
    await page.goto(agencyId ? origin + '/fr/acces?view=edit-agency&agency=' + routeRecordId('agency', agencyId)
      : access + '?view=new-agency')
    const acronym = input(page, 'agency-acronym')
    const english = input(page, 'agency-en')
    const french = input(page, 'agency-fr')
    const alert = page.locator('form [role="alert"][tabindex]')
    for (const field of [acronym, english, french]) await field.fill(' ')
    await expect(page.locator('form gcds-error-message')).toHaveCount(0)
    await button(page, editing ? 'Enregistrer les modifications' : 'Create funding agency').press('Enter')
    await expect(acronym).toBeFocused()
    await expect(acronym).toHaveAccessibleDescription(editing ? /Saisissez un sigle/ : /Enter an acronym/)
    await expect(alert).toBeVisible()
    await acronym.fill('  ')
    await expect(acronym).toHaveAttribute('aria-invalid', 'true')
    await acronym.fill(' RFA ')
    await expect(acronym).toHaveAttribute('aria-invalid', 'false')
    await expect(acronym).toBeFocused()
    await expect(english).toHaveAttribute('aria-invalid', 'true')
    await english.fill('River Funding Agency')
    await expect(english).toHaveAttribute('aria-invalid', 'false')
    await expect(french).toHaveAttribute('aria-invalid', 'true')
    await page.locator('gcds-lang-toggle a').press('Enter')
    await expect(french).toHaveAccessibleDescription(editing ? /Enter a name/ : /Saisissez un nom/)
    await expect(alert).toBeVisible()
    await french.fill('Agence de financement des rivières')
    await expect(french).toHaveAttribute('aria-invalid', 'false')
    await expect(french).toBeFocused()
    await expect(alert).toHaveCount(0)
    await expect(page.locator('form gcds-error-message')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
    expect(writes).toEqual([])
    if (agencyId) {
      await french.press('Escape')
      await expect(page.locator('#edit-' + routeRecordId('agency', agencyId))).toBeFocused()
      expect(writes).toEqual([])
    } else {
      await button(page, 'Créer un organisme de financement').press('Enter')
      await expect(link(page, 'Modifier · Agence de financement des rivières')).toBeVisible()
      expect(writes).toEqual(['POST ' + origin + '/v1/access/agencies'])
    }
  })
}

test('the Edit link keeps focus when the refreshed agency list reorders', async ({ page }) => {
  await login(page)
  const create = await write(page, 'access/agencies', 'POST', {
    acronym: 'ACF', name: { en: 'Aardvark Community Fund', fr: 'Fonds communautaire Oryctérope' }, source: 'manual',
  }, 201)
  const reference = routeRecordId('agency', id.parse(await create.json()).id)
  await newAgency(page)
  await page.goto(access)
  const rows = page.locator('.access-records li')
  await expect(rows.first()).toContainText(reference)
  await rows.first().getByRole('link', { name: /^Edit/ }).press('Enter')
  await input(page, 'agency-en').fill('Zoological Community Fund')
  await button(page, 'Save changes').press('Enter')
  await expect(rows.last()).toContainText(reference)
  await expect(rows.last().getByRole('link', { name: 'Edit · Zoological Community Fund' })).toBeFocused()
})

test('invalid agency correction links stay unavailable on language change', async ({ page }) => {
  await login(page)
  for (const suffix of ['&agency=1301', '', '&agency=' + routeRecordId('form', '1301'),
    '&agency=' + routeRecordId('agency', '9999999'), '&agency=' + agency + '&agency=' + agency]) {
    const query = '?view=edit-agency' + suffix
    await page.goto(access + query)
    await expect(page.locator('gcds-error-message')).toBeVisible()
    const toggle = link(page, 'Français')
    await expect(toggle).toHaveAttribute('href', '/fr/acces' + query)
    await toggle.press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces' + query)
    await expect(page.locator('gcds-error-message')).toBeVisible()
    await expect(input(page, 'agency-en')).toHaveCount(0)
    await page.locator('.access-content').getByRole('link', { name: 'Organismes de financement' }).press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces')
  }
})

test('confirming discard on a same-agency link cancels a proposed removal', async ({ page }) => {
  await login(page)
  const { userId, email } = await staffAccount(page)
  const agencyId = await newAgency(page)
  await write(page, 'access/grants', 'PUT', { agencyId, userId, role: 'editor' })
  const roles = access + '?view=roles&agency=' + routeRecordId('agency', agencyId)
  await page.goto(roles + '&from=workspace')
  await page.locator('#access-role-user').selectOption(userId)
  const role = page.locator('select#access-role')
  await expect(role).toHaveValue('editor')
  await role.selectOption('remove')
  await link(page, 'Agency roles').press('Enter')
  await button(page, 'Discard changes').press('Enter')
  await expect(page).toHaveURL(roles)
  await expect(role).toHaveValue('editor')
  await expect(page.getByRole('list', { name: 'Current agency roles' })).toContainText(email)
  expect((await db.query('SELECT role FROM admin_agency_grant WHERE user_id = $1 AND agency_id = $2', [userId, agencyId])).rows)
    .toEqual([{ role: 'editor' }])
})

test.describe('Access draft recovery', () => {
  test.use({ viewport: { width: 375, height: 812 } })
  test.beforeEach(async ({ page }) => { await login(page) })

  test('staff entry survives Escape and a language switch, then clears on a same-section discard', async ({ page }) => {
    await staffAccount(page)
    const query = '?view=accounts&agency=' + agency
    const writes = monitorWrites(page)
    await page.goto(access + query + '&from=workspace')
    const roles = link(page, 'Agency roles')
    const name = input(page, 'name')
    const email = input(page, 'email')
    const credential = input(page, 'password')
    await name.fill('Fictional Reviewer')
    await roles.press('Enter')
    await expect(page.getByRole('dialog', { name: 'Discard unsaved changes?' })).toBeVisible()
    await expect(button(page, 'Cancel')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(roles).toBeFocused()
    await expect(name).toHaveValue('Fictional Reviewer')
    await email.fill('unsaved@example.test')
    await credential.fill(nanoid())
    await page.locator('gcds-lang-toggle a').press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces' + query + '&from=workspace')
    await expect(name).toHaveValue('Fictional Reviewer')
    await expect(email).toHaveValue('unsaved@example.test')
    expect((await credential.inputValue()).length).toBeGreaterThan(0)
    await link(page, 'Comptes du personnel').press('Enter')
    const dialog = page.getByRole('dialog', { name: 'Abandonner les modifications non enregistrées?' })
    await expect(dialog).toBeVisible()
    await expect(button(page, 'Annuler')).toBeFocused()
    await expect.poll(() => dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
    await page.keyboard.press('Tab')
    await expect(button(page, 'Abandonner les modifications')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces' + query)
    await expect(name).toHaveValue('')
    await expect(email).toHaveValue('')
    await expect.poll(async () => (await credential.inputValue()).length).toBe(0)
    await link(page, 'Rôles au sein des organismes').press('Enter')
    await expect(page.locator('#access-role-agency')).toHaveValue('1301')
    await expect(page.locator('#access-role-user')).toHaveValue('')
    expect(writes).toEqual([])
  })

  test('Back, reload and sign-out protect partial staff entries and never save them', async ({ page }) => {
    const writes = monitorWrites(page)
    await page.goto(access)
    const accounts = link(page, 'Staff accounts')
    await accounts.press('Enter')
    const email = input(page, 'email')
    await email.fill('unfinished')
    await page.goBack()
    await expect(button(page, 'Cancel')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(access + '?view=accounts')
    await expect(email).toHaveValue('unfinished')
    await expect(email).toBeFocused()
    await page.goBack()
    await button(page, 'Discard changes').press('Enter')
    await expect(page).toHaveURL(access)
    await accounts.press('Enter')
    await expect(email).toHaveValue('')
    const credential = input(page, 'password')
    await credential.fill(nanoid())
    const unload = page.waitForEvent('dialog').then(async warning => {
      await warning.dismiss()
      return warning.type()
    })
    await page.evaluate(() => location.reload())
    expect(await unload).toBe('beforeunload')
    await button(page, 'Menu').press('Enter')
    const signOut = button(page, 'Sign out')
    await signOut.press('Enter')
    await button(page, 'Cancel').press('Enter')
    await expect(signOut).toBeFocused()
    expect((await credential.inputValue()).length).toBeGreaterThan(0)
    expect(writes).toEqual([])
    await signOut.press('Enter')
    const signedOut = page.waitForResponse('**/v1/auth/sign-out')
    await button(page, 'Discard changes').press('Enter')
    expect((await signedOut).ok()).toBe(true)
    await expect(page.locator('#login-email')).toBeVisible()
    expect(writes).toEqual(['POST ' + origin + '/v1/auth/sign-out'])
  })

  for (const locale of ['en', 'fr']) {
    test('switching agencies never transfers a pending connection in ' + locale, async ({ page }) => {
      const other = await newAgency(page)
      const writes = monitorWrites(page)
      const fr = locale === 'fr'
      await page.goto(origin + (fr ? '/fr/acces' : '/en/access') + '?view=keys')
      const scope = page.locator('select#access-key-agency')
      const connection = input(page, 'connection')
      await scope.selectOption('1301')
      await connection.fill('7201')
      await connection.press('Shift+Tab')
      await expect(scope).toBeFocused()
      await scope.selectOption(other)
      const warning = page.getByRole('dialog')
      await expect(button(page, fr ? 'Annuler' : 'Cancel')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(scope).toHaveValue('1301')
      await expect(connection).toHaveValue('7201')
      await expect(scope).toBeFocused()
      await scope.selectOption(other)
      await warning.getByRole('button', { name: fr ? 'Abandonner les modifications' : 'Discard changes' }).press('Enter')
      await expect(scope).toHaveValue(other)
      await expect(connection).toHaveValue('')
      await expect(scope).toBeFocused()
      expect(writes).toEqual([])
    })
  }

  test('a pending connection keeps its agency on cancel and clears on discard', async ({ page }) => {
    const writes = monitorWrites(page)
    await page.goto(origin + '/fr/acces?view=keys&from=workspace')
    const scope = page.locator('#access-key-agency')
    const connection = input(page, 'connection')
    await scope.selectOption('1301')
    await connection.fill('unissued')
    const accounts = link(page, 'Comptes du personnel')
    await accounts.press('Enter')
    await expect(button(page, 'Annuler')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(accounts).toBeFocused()
    await expect(connection).toHaveValue('unissued')
    await expect(scope).toHaveValue('1301')
    await link(page, 'Clés API').press('Enter')
    await button(page, 'Abandonner les modifications').press('Enter')
    await expect(page).toHaveURL(origin + '/fr/acces?view=keys')
    await expect(connection).toHaveValue('')
    await expect(scope).toHaveValue('')
    await connection.fill('cleared')
    await connection.fill('')
    await accounts.press('Enter')
    await expect(input(page, 'email')).toBeVisible()
    expect(writes).toEqual([])
  })
})

test.describe('Access write recovery', () => {
  test.use({ viewport: { width: 375, height: 812 } })
  test.beforeEach(async ({ page }) => { await login(page) })

  const french = origin + '/fr/acces'
  const retry = (page: Page) => page.getByRole('button', { name: /^(Try again|Réessayer)$/ })
  const status = (page: Page) => page.locator('.access-content [role="status"]')
  const connectionRow = (page: Page, connection: string) =>
    page.locator('.access-records li').filter({ hasText: routeRecordId('source', connection) })

  async function interruptRefresh(page: Page, writeRequest: string, resource = '/v1/access') {
    const requests: string[] = []
    page.on('request', request => {
      const { pathname } = new URL(request.url())
      if (pathname.startsWith('/v1/access')) requests.push(request.method() + ' ' + pathname)
    })
    await page.route('**' + resource, route => route.fulfill({ status: 503 }), { times: 2 })
    return async (success: string, navigate?: () => Promise<void>) => {
      const read = 'GET ' + resource
      await expect(status(page)).toHaveText(success)
      await expect(retry(page)).toBeEnabled()
      await expect(page.locator('.access-content gcds-error-message')).toBeVisible()
      await expect(page.locator('.access-content form')).toHaveCount(0)
      if (resource === '/v1/access') await expect(page.locator('.access-records')).toHaveCount(0)
      await navigate?.()
      expect(requests).toEqual([writeRequest, read])
      await retry(page).press('Enter')
      await expect.poll(() => requests.length).toBe(3)
      await expect(page.locator('.access-content div[tabindex="-1"]')).toBeFocused()
      await expect(retry(page)).toBeEnabled()
      await expect(status(page)).toHaveText(success)
      await expect(page.locator('.access-content form')).toHaveCount(0)
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
      await retry(page).press('Enter')
      await expect(page.locator('#access-heading')).toBeFocused()
      await expect(retry(page)).toHaveCount(0)
      await expect(page.locator('.access-content gcds-error-message')).toHaveCount(0)
      await expect(status(page)).toHaveText(success)
      expect(requests).toEqual([writeRequest, read, read, read])
    }
  }

  test('a created account remains selected after navigating to Roles during recovery', async ({ page }) => {
    const email = 'officer-' + nanoid(8).toLowerCase() + '@example.test'
    await page.goto(access + '?view=accounts&agency=' + agency)
    await input(page, 'name').fill('Fictional Officer')
    await input(page, 'email').fill(email)
    await input(page, 'password').fill(password!)
    const recover = await interruptRefresh(page, 'POST /v1/access/accounts')
    await button(page, 'Create staff account').press('Enter')
    await recover('Staff account created.', async () => {
      await link(page, 'Agency roles').press('Enter')
      await expect(page.getByRole('heading', { name: 'Agency roles', exact: true })).toBeFocused()
      await expect(page).toHaveURL(access + '?view=roles&agency=' + agency)
      await expect(page.locator('.access-content form')).toHaveCount(0)
      const toggle = page.locator('gcds-lang-toggle').getByRole('link')
      await toggle.press('Enter')
      await expect(status(page)).toHaveText('Compte du personnel créé.')
      await expect(button(page, 'Réessayer')).toBeVisible()
      await toggle.press('Enter')
      await expect(page).toHaveURL(access + '?view=roles&agency=' + agency)
    })
    const accounts = await db.query('SELECT id FROM "user" WHERE email = $1', [email])
    expect(accounts.rowCount).toBe(1)
    await expect(page.locator('#access-role-user')).toHaveValue(accounts.rows[0].id)
    await expect(page.locator('#access-role-agency')).toHaveValue('1301')
    await expect(page.locator('select#access-role')).toHaveValue('')
    await page.goBack()
    await expect(input(page, 'password')).toHaveValue('')
    await expect(page.locator('.access-records')).toContainText(email)
  })

  test('a confirmed scoped grant survives a visit to Agencies during recovery', async ({ page }) => {
    const { userId } = await staffAccount(page)
    const target = access + '?view=roles&agency=' + agency
    await page.goto(target)
    await page.locator('#access-role-user').selectOption(userId)
    await page.locator('select#access-role').selectOption('editor')
    const recover = await interruptRefresh(page, 'PUT /v1/access/grants')
    await button(page, 'Save agency role').press('Enter')
    await recover('Agency role saved.', async () => {
      await link(page, 'Funding agencies').press('Enter')
      await expect(page).toHaveURL(access)
      await expect.soft(status(page)).toHaveCount(0)
      await page.goBack()
      await expect(page).toHaveURL(target)
      await expect(page.getByRole('heading', { name: 'Agency roles', exact: true })).toBeFocused()
      await expect(status(page)).toHaveText('Agency role saved.')
    })
    await expect(page.locator('#access-role-user')).toHaveValue(userId)
    await expect(page.locator('#access-role-agency')).toHaveValue('1301')
    await expect(page.locator('select#access-role')).toHaveValue('editor')
  })

  for (const proposed of ['editor', 'remove']) {
    test('refreshes the exact French grant after ' + proposed, async ({ page }) => {
      const { userId, email } = await staffAccount(page)
      const agencyId = await newAgency(page)
      await write(page, 'access/grants', 'PUT', { agencyId, userId, role: 'viewer' })
      await page.goto(french + '?view=roles')
      await page.locator('#access-role-user').selectOption(userId)
      await page.locator('#access-role-agency').selectOption(agencyId)
      const role = page.locator('select#access-role')
      await expect(role).toHaveValue('viewer')
      await role.selectOption(proposed)
      const recover = await interruptRefresh(page, 'PUT /v1/access/grants')
      await button(page, 'Enregistrer le rôle').press('Enter')
      await recover('Rôle enregistré.', async () => {
        await link(page, 'Comptes du personnel').press('Enter')
        await expect(page).toHaveURL(french + '?view=accounts')
        await expect(page.locator('form')).toHaveCount(0)
        await page.goBack()
        await expect(page.getByRole('heading', { name: 'Rôles au sein des organismes', exact: true })).toBeFocused()
        await expect(page).toHaveURL(french + '?view=roles')
      })
      await expect(page.locator('#access-role-user')).toHaveValue(userId)
      await expect(page.locator('#access-role-agency')).toHaveValue(agencyId)
      await expect(role).toHaveValue(proposed === 'remove' ? '' : proposed)
      const rows = await db.query('SELECT role FROM admin_agency_grant WHERE agency_id = $1 AND user_id = $2', [agencyId, userId])
      expect(rows.rows).toEqual(proposed === 'remove' ? [] : [{ role: proposed }])
      if (proposed === 'remove') await expect(page.locator('.access-records')).toHaveCount(0)
      else await expect(page.locator('.access-records li').filter({ hasText: email })).toContainText('Éditeur')
      await page.locator('#access-role-agency').selectOption('1301')
      await expect(status(page)).toHaveCount(0)
    })
  }

  for (const dismiss of ['close', 'Escape']) {
    test('an issued key stays hidden after ' + dismiss + ' through retry and reload', async ({ page }) => {
      const connection = 'issue-' + nanoid()
      await page.goto(access + '?view=keys')
      const scope = page.locator('#access-key-agency')
      await scope.selectOption('1301')
      await input(page, 'connection').fill(connection)
      const recover = await interruptRefresh(page, 'POST /v1/access/keys')
      const dismissed = Promise.withResolvers<void>()
      if (dismiss === 'Escape') {
        await page.route('**/v1/access', async route => {
          await dismissed.promise
          await route.fallback()
        }, { times: 1 })
      }
      await button(page, 'Issue API key').press('Enter')
      const token = page.locator('gcds-input input#issued-key')
      try {
        await expect(token).toBeVisible()
        if (dismiss === 'close') await button(page, 'Close and hide key').press('Enter')
        else await page.keyboard.press('Escape')
        await expect(token).toHaveCount(0)
      } finally {
        dismissed.resolve()
      }
      await expect(page.locator('.access-content div[tabindex="-1"]')).toBeFocused()
      await recover('API key issued')
      await expect(token).toHaveCount(0)
      await expect(scope).toHaveValue('1301')
      await expect(connectionRow(page, connection)).toContainText('Active')
      await page.reload()
      await expect(connectionRow(page, connection)).toHaveCount(1)
      await expect(token).toHaveCount(0)
    })
  }

  test('Back within API keys hides the issued token without a discard prompt or another write', async ({ page }) => {
    const previous = access + '?view=keys&from=workspace'
    const connection = 'back-' + nanoid()
    const writes = monitorWrites(page)
    await page.goto(previous)
    await link(page, 'API keys').press('Enter')
    await expect(page).toHaveURL(access + '?view=keys')
    await page.locator('#access-key-agency').selectOption('1301')
    await input(page, 'connection').fill(connection)
    await button(page, 'Issue API key').press('Enter')
    await expect(page.getByRole('dialog', { name: 'API key issued' })).toBeVisible()
    await page.goBack()
    await expect(page).toHaveURL(previous)
    await expect.poll(() => page.locator('input#issued-key, dialog[open]').count()).toBe(0)
    await expect(connectionRow(page, connection)).toContainText('Active')
    expect(writes).toEqual(['POST ' + origin + '/v1/access/keys'])
  })

  test('revocation hides stale controls and recovers an inactive key', async ({ page }) => {
    const connectionId = 'revoke-' + nanoid()
    const agencyId = await newAgency(page)
    await write(page, 'access/keys', 'POST', { connectionId, agencyId, operations: ['connection:read'] }, 201)
    const key = await db.query('SELECT id FROM agency_integration_key WHERE connection_id = $1', [connectionId])
    await page.goto(french + '?view=keys&agency=' + routeRecordId('agency', agencyId))
    const row = connectionRow(page, connectionId)
    const revoke = row.getByRole('button')
    await expect(revoke).toBeVisible()
    const recover = await interruptRefresh(page, 'DELETE /v1/access/keys/' + key.rows[0].id)
    await revoke.press('Enter')
    await page.keyboard.press('Escape')
    await revoke.press('Enter')
    await button(page, 'Révoquer la clé').press('Enter')
    await recover('Clé API révoquée.')
    await expect(row).toContainText('Inactif')
    await expect(revoke).toHaveCount(0)
    await expect(page.locator('#access-key-agency')).toHaveCount(0)
  })

  for (const mode of ['create', 'edit']) {
    test('agency ' + mode + ' protects the saved identity until profile recovery', async ({ page }) => {
      const agencyId = mode === 'edit' ? await newAgency(page) : undefined
      const name = 'Fictional Commission ' + nanoid(6)
      await page.goto(access + (agencyId ? '?view=edit-agency&agency=' + routeRecordId('agency', agencyId) : '?view=new-agency'))
      await input(page, 'agency-acronym').fill('FCC')
      await input(page, 'agency-en').fill(name)
      await input(page, 'agency-fr').fill('Commission fictive')
      const recover = await interruptRefresh(page, agencyId ? 'PUT /v1/access/agencies/' + agencyId : 'POST /v1/access/agencies', '/v1/access/me')
      await button(page, agencyId ? 'Save changes' : 'Create funding agency').press('Enter')
      const edit = link(page, 'Edit · ' + name)
      await recover(agencyId ? 'Funding agency updated.' : 'Funding agency created.', async () => {
        await expect(edit).toBeDisabled()
        await expect(link(page, 'Create funding agency')).toHaveCount(0)
        await link(page, 'Staff accounts').press('Enter')
        await expect(page).toHaveURL(access + '?view=accounts')
        await expect(page.locator('.access-content form')).toHaveCount(0)
        await page.goBack()
        await expect(page.getByRole('heading', { name: 'Funding agencies', exact: true })).toBeFocused()
        await expect(page).toHaveURL(access)
      })
      const saved = await db.query('SELECT id FROM admin_agency WHERE name_en = $1', [name])
      expect(saved.rowCount).toBe(1)
      if (agencyId) expect(saved.rows[0].id).toBe(agencyId)
      await expect(edit).toBeEnabled()
      await edit.press('Enter')
      await expect(page).toHaveURL(access + '?view=edit-agency&agency=' + routeRecordId('agency', saved.rows[0].id))
      await expect(input(page, 'agency-en')).toHaveValue(name)
    })
  }

  test('a late agency retry cannot replace the next staff profile', async ({ page }) => {
    const { email } = await staffAccount(page)
    const agencyId = await newAgency(page)
    await page.goto(access + '?view=edit-agency&agency=' + routeRecordId('agency', agencyId))
    await input(page, 'agency-acronym').fill('RBC')
    await page.route('**/v1/access/me', route => route.fulfill({ status: 503 }), { times: 1 })
    await button(page, 'Save changes').press('Enter')
    await expect(retry(page)).toBeVisible()
    const waiting = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    await page.route('**/v1/access/me', async route => {
      const response = await route.fetch()
      waiting.resolve()
      await release.promise
      await route.fulfill({ response })
    }, { times: 1 })
    await retry(page).press('Enter')
    await waiting.promise
    const empty = page.getByText('No funding agencies are available to this account.')
    try {
      await button(page, 'Menu').press('Enter')
      const signedOut = page.waitForResponse('**/v1/auth/sign-out')
      await button(page, 'Sign out').press('Enter')
      expect((await signedOut).ok()).toBe(true)
      const signIn = page.locator('main form').getByRole('button', { name: 'Sign in' })
      await expect(signIn).toBeEnabled()
      await page.locator('#login-email').fill(email)
      await page.locator('#login-password').fill(password!)
      await signIn.press('Enter')
      await expect(empty).toBeVisible()
      const late = page.waitForResponse('**/v1/access/me')
      release.resolve()
      await (await late).finished()
      await page.locator('gcds-lang-toggle').getByRole('link').press('Enter')
      await expect(page.getByText('Aucun organisme de financement n’est accessible à ce compte.')).toBeVisible()
      await expect(page.locator('gcds-card')).toHaveCount(0)
    } finally {
      release.resolve()
    }
  })

  test('duplicate staff email can be corrected without reloading', async ({ page }) => {
    const { email } = await staffAccount(page)
    await page.goto(access + '?view=accounts')
    await input(page, 'name').fill('Fictional Reviewer')
    await input(page, 'email').fill(email)
    await input(page, 'password').fill(password!)
    await button(page, 'Create staff account').press('Enter')
    await expect(page.getByText(/already uses this email address/)).toBeVisible()
    await link(page, 'Agency roles').press('Enter')
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).press('Enter')
    await expect(page.getByText(/already uses this email address/)).toBeVisible()
    await expect(input(page, 'name')).toHaveValue('Fictional Reviewer')
    await input(page, 'email').fill('new-' + email)
    await button(page, 'Create staff account').press('Enter')
    await expect(status(page)).toHaveText('Staff account created.')
    await expect.poll(async () => (await input(page, 'password').inputValue()).length).toBe(0)
    await link(page, 'Agency roles').press('Enter')
    await expect(page.locator('#access-role-user')).toHaveAccessibleDescription('Fictional Reviewer · new-' + email)
  })

  test('a connection belonging to another agency can be corrected in French', async ({ page }) => {
    const connectionId = 'other-' + nanoid()
    const agencyId = await newAgency(page)
    await write(page, 'access/keys', 'POST', { connectionId, agencyId, operations: ['connection:read'] }, 201)
    const existing = 'existing-' + nanoid()
    await write(page, 'access/keys', 'POST', { connectionId: existing, agencyId: '1301', operations: ['connection:read'] }, 201)
    await page.goto(french + '?view=keys&agency=' + agency)
    await input(page, 'connection').fill(connectionId)
    await button(page, 'Émettre une clé API').press('Enter')
    await expect(page.getByText(/appartient à un autre organisme/)).toBeVisible()
    await connectionRow(page, existing).getByRole('button').press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.locator('gcds-error-message[message-id="admin-request-error"]')).toHaveCount(0)
    await expect(input(page, 'connection')).toHaveAttribute('aria-invalid', 'true')
    await expect(page.getByText(/appartient à un autre organisme/)).toBeVisible()
    await expect(input(page, 'connection')).toHaveValue(connectionId)
    await input(page, 'connection').fill('new-' + connectionId)
    await button(page, 'Émettre une clé API').press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(connectionRow(page, 'new-' + connectionId)).toContainText('Actif')
    await expect(button(page, 'Émettre une clé API')).toBeFocused()
  })
})

for (const earlierFirst of [true, false]) {
  test('the newest staff profile wins when the older read finishes ' + (earlierFirst ? 'first' : 'last'), async ({ page, browser }) => {
    await login(page)
    const { userId, email } = await staffAccount(page)
    const grant = (role: 'viewer' | 'editor') => write(page, 'access/grants', 'PUT', { agencyId: '1301', userId, role })
    await grant('editor')
    const staff = await browser.newPage()
    const earlier = Promise.withResolvers<void>()
    const later = Promise.withResolvers<void>()
    const opened = Promise.withResolvers<void>()
    const revoked = Promise.withResolvers<void>()
    try {
      await login(staff, email)
      const url = origin + '/en/opportunities?agency=' + agency + '&opportunity=' + routeRecordId('opportunity', '1312') + '&tab=activity'
      await staff.goto(url)
      const submissions = link(staff, 'View submitted applications')
      await expect(submissions).toBeEnabled()
      const back = link(staff, 'Back to opportunity overview')
      let count = 0
      await staff.route('**/v1/access/me', async route => {
        const first = ++count === 1
        const response = await route.fetch()
        if (first) opened.resolve()
        else revoked.resolve()
        await (first ? earlier : later).promise
        await route.fulfill({ response })
      })
      await staff.route('**/reports/submissions?page=1', route => route.fulfill({ status: 403, json: {} }), { times: 1 })
      await submissions.press('Enter')
      await opened.promise
      await back.press('Enter')
      const check = button(staff, 'Check my access')
      await expect(check).toBeEnabled()
      await expect(submissions).toHaveCount(0)
      await grant('viewer')
      await check.press('Enter')
      await revoked.promise
      for (const pending of earlierFirst ? [earlier, later] : [later, earlier]) {
        const received = staff.waitForResponse('**/v1/access/me')
        pending.resolve()
        await (await received).finished()
        await expect(submissions).toHaveCount(0)
      }
      await expect(check).toHaveCount(0)
      await staff.goBack()
      await expect(staff.getByText('You do not have permission to perform this action.')).toBeVisible()
      await back.press('Enter')
      await expect(staff.getByText('Completion rate', { exact: true })).toBeVisible()
      await expect(submissions).toHaveCount(0)
      expect(await staff.pageErrors()).toEqual([])
    } finally {
      earlier.resolve()
      later.resolve()
      await staff.close()
    }
  })
}

for (const [language, outcome] of [['en', 'viewer'], ['fr', 'editor'], ['en', 'expired'], ['fr', 'removed']] as const) {
  test('R2 • denied reports recover only verified actions after a failed profile check • ' + language + ' • ' + outcome, async ({ page, browser }) => {
    const fr = language === 'fr'
    const staff = await browser.newPage(fr ? { viewport: { width: 375, height: 812 } } : {})
    try {
      await login(page)
      const { userId, email } = await staffAccount(page)
      const grant = (role: 'viewer' | 'editor' | null) => write(page, 'access/grants', 'PUT', { agencyId: '1301', userId, role })
      await grant('editor')
      await login(staff, email)
      const path = fr ? '/fr/appels-de-propositions' : '/en/opportunities'
      await staff.goto(origin + path + '?agency=' + agency + '&opportunity=' + routeRecordId('opportunity', '1312') + '&section=submissions')
      const report = staff.locator('section.report')
      const reference = routeRecordId('submission', '1314')
      const action = fr ? link(staff, 'Voir la demande ' + reference) : button(staff, 'Download application checks (CSV)')
      const open = report.getByText(fr ? 'Voir les demandes soumises' : 'View submitted applications', { exact: true })
      const check = button(staff, fr ? 'Vérifier mon accès' : 'Check my access')
      const totals = report.getByText(fr ? 'Taux d’achèvement' : 'Completion rate', { exact: true })
      const heading = report.getByRole('heading', { level: 2 })
      await expect(action).toBeEnabled()
      await grant('viewer')
      const files: string[] = []
      const restricted: string[] = []
      staff.on('download', file => files.push(file.suggestedFilename()))
      staff.on('request', request => {
        if (request.url().includes('/reports/')) restricted.push(request.url())
      })
      await staff.route('**/v1/access/me', route => route.fulfill({ status: 503 }), { times: 2 })
      const denied = staff.waitForResponse('**/reports/' + (fr ? 'submissions/1314' : 'export'))
      const profile = staff.waitForResponse('**/v1/access/me')
      await action.press('Enter')
      expect((await denied).status()).toBe(403)
      expect((await profile).status()).toBe(503)
      await expect(report.getByText(fr ? /Vous n’avez pas l’autorisation/ : /You do not have permission/)).toBeVisible()
      await expect(report.getByRole('article')).toHaveCount(0)
      await expect(report.getByText(reference, { exact: false })).toHaveCount(0)
      await link(staff, fr ? 'Retour à l’aperçu' : 'Back to overview').press('Enter')
      await expect(totals).toBeVisible()
      await expect(open).toHaveCount(0)
      await expect(staff.locator('.opportunity-summary').getByRole('button')).toHaveCount(0)
      await check.press('Enter')
      await expect(report.getByRole('alert')).toBeVisible()
      await expect(totals).toBeVisible()
      await expect(open).toHaveCount(0)
      await expect(check).toBeFocused()
      expect(await staff.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      if (outcome === 'editor') await grant('editor')
      if (outcome === 'expired') await staff.context().clearCookies()
      if (outcome === 'removed') await grant(null)
      await expect(check).toBeEnabled()
      const checked = staff.waitForResponse('**/v1/access/me', { timeout: 5000 })
      await check.press('Enter')
      expect((await checked).status()).toBe(outcome === 'expired' ? 401 : 200)
      await expect(check).toHaveCount(0)
      if (outcome === 'expired') {
        await expect(report.getByText(/Your session has ended/)).toBeVisible()
        await expect(report.getByRole('link', { name: 'Sign in' })).toBeVisible()
        await expect(totals).toHaveCount(0)
      } else if (outcome === 'removed') {
        await expect(staff.getByText('Aucun organisme de financement n’est accessible à ce compte.')).toBeVisible()
        await expect(report).toHaveCount(0)
      } else {
        await expect(heading).toBeFocused()
        await expect(totals).toBeVisible()
      }
      await expect(open).toHaveCount(outcome === 'editor' ? 1 : 0)
      expect(restricted).toHaveLength(1)
      expect(files).toEqual([])
      if (outcome === 'editor') {
        await link(staff, 'Voir les demandes soumises').press('Enter')
        await expect(action).toBeEnabled()
      }
      expect(await staff.pageErrors()).toEqual([])
      expect((await staff.consoleMessages()).filter(message => message.type() === 'error' && !/Failed to load resource.*(401|403|503)/.test(message.text()))).toEqual([])
      expect((await staff.requests()).filter(request => request.failure() && request.failure()?.errorText !== 'net::ERR_ABORTED')).toEqual([])
    } finally {
      await staff.close()
    }
  })
}
