import { randomUUID } from 'node:crypto'
import { displayRecordId, routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_ADMIN_ORIGIN, ADMIN_STATIC_ORIGIN, DEMO_PASSWORD } = process.env

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page, id: string) => page.locator(`gcds-input input[id="${id}"]`)
const select = (page: Page, id: string) => page.locator(`gcds-select select[id="${id}"]`)

async function signIn(page: Page, origin: string, email: string, password?: string) {
  await page.goto(origin + '/?lang=en')
  await page.locator('gcds-input input[type=email]').fill(email)
  if (password) await page.locator('gcds-input input[type=password]').fill(password)
  await button(page, 'Sign in').click()
  await expect(page).toHaveURL(/\/workspace/)
}

test.describe('generated Admin demo', () => {
  test.skip(!ADMIN_STATIC_ORIGIN, 'Serve the generated Admin output and set ADMIN_STATIC_ORIGIN.')

  test('root creates an agency and agency administrator manages local staff', async ({ page }) => {
    if (!ADMIN_STATIC_ORIGIN) throw new Error('Missing static origin')
    await page.goto(ADMIN_STATIC_ORIGIN + '/access')
    await expect(button(page, 'Sign in')).toBeVisible()
    await signIn(page, ADMIN_STATIC_ORIGIN, 'admin-807@example.test')
    await page.goto(ADMIN_STATIC_ORIGIN + '/access?lang=en')
    await input(page, 'access-agency-name').fill('Test River Agency')
    await button(page, 'Create organization').click()
    await expect(page.getByRole('heading', { name: 'Agency administrators · Test River Agency' })).toBeVisible()
    await input(page, 'access-person-name').fill('Fictional Administrator')
    await input(page, 'access-person-email').fill('fictional-admin@example.test')
    await button(page, 'Grant administrator access').click()
    await expect(page.getByText('Demo administrator access granted.')).toBeVisible()
    await page.reload()
    await select(page, 'access-agency').selectOption({ label: 'Test River Agency · Manual' })
    await expect(page.getByText('fictional-admin@example.test')).toBeVisible()

    await signIn(page, ADMIN_STATIC_ORIGIN, 'admin-806@example.test')
    await page.goto(ADMIN_STATIC_ORIGIN + '/access?lang=en')
    await expect(page.getByRole('heading', { name: 'Agency staff · Cedar River Funding Agency' })).toBeVisible()
    await expect(button(page, 'Create organization')).toHaveCount(0)
    await input(page, 'access-person-name').fill('Fictional Colleague')
    await input(page, 'access-person-email').fill('fictional-staff@example.test')
    await button(page, 'Add staff member').click()
    await expect(page.getByText('Staff member added.')).toBeVisible()
    await page.reload()
    await expect(page.getByText('fictional-staff@example.test')).toBeVisible()
    const remove = page.getByRole('button', { name: /Remove.*Fictional Colleague/ })
    await remove.click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(page.getByText('fictional-staff@example.test')).toBeVisible()
    await remove.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(page.getByText('fictional-staff@example.test')).toHaveCount(0)
  })

  test('manual funding and organization link persist across direct entry and reload', async ({ page }) => {
    if (!ADMIN_STATIC_ORIGIN) throw new Error('Missing static origin')
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('requestfailed', request => errors.push(request.url()))
    page.on('response', response => {
      if (response.status() >= 400 || new URL(response.url()).pathname.startsWith('/api/')) errors.push(response.url())
    })
    await signIn(page, ADMIN_STATIC_ORIGIN, 'admin-806@example.test')
    await page.goto(ADMIN_STATIC_ORIGIN + '/funding?lang=en')
    await button(page, 'Add record · Program').click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: 'English title' }).fill('Fictional Program')
    await dialog.getByRole('textbox', { name: 'French title' }).fill('Programme fictif')
    await dialog.getByRole('textbox', { name: 'English description' }).fill('Program description')
    await dialog.getByRole('textbox', { name: 'French description' }).fill('Description du programme')
    await dialog.getByRole('button', { name: 'Simulate save' }).click()
    await expect(dialog).toBeHidden()
    await page.reload()
    await expect(page.getByRole('link', { name: 'Fictional Program' })).toBeVisible()

    await page.goto(`${ADMIN_STATIC_ORIGIN}/organizations/${routeRecordId('organization', '902')}?lang=en`)
    await expect(page.getByText('This Portal organization is not linked to a GCS organization.')).toBeVisible()
    await select(page, 'gcs-organization').selectOption('1402')
    await button(page, 'Link organization').click()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(button(page, 'Link organization')).toBeFocused()
    await button(page, 'Link organization').click()
    await dialog.getByRole('button', { name: 'Link organization', exact: true }).click()
    await page.reload()
    await expect(page.getByText('GCS-ORG-1002', { exact: true })).toBeVisible()
    await button(page, 'Unlink organization').click()
    await dialog.getByRole('button', { name: 'Unlink organization', exact: true }).click()
    await expect(page.getByText('This Portal organization is not linked to a GCS organization.')).toBeVisible()
    expect(errors).toEqual([])
  })
  test('extension catalogue stays read-only while local form versions can be published', async ({ page }) => {
    if (!ADMIN_STATIC_ORIGIN) throw new Error('Missing static origin')
    await page.setViewportSize({ width: 320, height: 780 })
    await signIn(page, ADMIN_STATIC_ORIGIN, 'admin-804@example.test')
    await page.goto(ADMIN_STATIC_ORIGIN + '/funding?lang=en')
    await expect(page.getByText('Fictional GCS extension records · Read only')).toBeVisible()
    await expect(button(page, 'Add record · Program')).toHaveCount(0)
    await page.getByRole('link', { name: '2027 Shoreline Safety' }).click()
    await page.getByRole('link', { name: 'Design opportunity forms' }).click()
    await page.getByRole('link', { name: `Open form: Project application · ${displayRecordId('form', '1005')}`, exact: true }).click()
    await page.getByRole('textbox', { name: 'Form title in English' }).fill('Shoreline project report')
    await page.getByRole('textbox', { name: 'Form title in French' }).fill('Rapport du projet riverain')
    await button(page, 'Save draft').click()
    await expect(page.getByText('Draft saved locally. The separate Portal demo is unaffected.')).toBeVisible()
    await button(page, 'Publish local version').click()
    const dialog = page.getByRole('dialog', { name: 'Publish this local version?' })
    await expect(dialog).toContainText('Shoreline project report')
    await dialog.getByRole('button', { name: 'Publish local version', exact: true }).click()
    await expect(page.getByText('A local version was published. Later edits apply only to the draft.')).toBeVisible()
    await page.goto(page.url().replace('lang=en', 'lang=fr'))
    await expect(page.getByRole('heading', { name: 'Rapport du projet riverain' })).toBeVisible()
    await expect(page.getByText(/Versions publiées\s*:\s*2/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  })

})

test.describe('PostgreSQL Admin', () => {
  test.skip(!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')

  test('root provisions a staff account and can revoke its agency access', async ({ page, browser }) => {
    if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
    const suffix = randomUUID().slice(0, 8)
    const agencyId = `agency-${suffix}`
    const email = `admin-staff-${suffix}@example.test`
    await signIn(page, TEST_ADMIN_ORIGIN, 'demo-admin@example.test', DEMO_PASSWORD)
    await page.goto(TEST_ADMIN_ORIGIN + '/access?lang=en')
    await input(page, 'access-agency-id').fill(agencyId)
    await input(page, 'access-agency-en').fill('Fictional Test Agency')
    await input(page, 'access-agency-fr').fill('Agence de test fictive')
    await button(page, 'Create funding agency').click()
    await expect(page.getByText('Funding agency created.')).toBeVisible()
    await input(page, 'access-name').fill('Fictional Staff Account')
    await input(page, 'access-email').fill(email)
    await input(page, 'access-password').fill(DEMO_PASSWORD)
    await button(page, 'Create staff account').click()
    await expect(page.getByText('Staff account created.')).toBeVisible()
    await select(page, 'access-role-agency').selectOption(agencyId)
    await select(page, 'access-role').selectOption('viewer')
    await button(page, 'Save agency role').click()
    await expect(page.getByText('Agency role saved.')).toBeVisible()

    const context = await browser.newContext()
    try {
      const staff = await context.newPage()
      await signIn(staff, TEST_ADMIN_ORIGIN, email, DEMO_PASSWORD)
      const agencyPath = TEST_ADMIN_ORIGIN + '/api/business/agencies/'
      expect((await staff.request.get(agencyPath + agencyId)).status()).toBe(200)
      expect((await staff.request.get(agencyPath + '1301')).status()).toBe(403)
      await staff.goto(TEST_ADMIN_ORIGIN + '/access?lang=en')
      await expect(button(staff, 'Create funding agency')).toHaveCount(0)

      await select(page, 'access-role').selectOption('remove')
      await button(page, 'Save agency role').click()
      await expect(page.getByText('Agency role saved.')).toBeVisible()
      expect((await staff.request.get(agencyPath + agencyId)).status()).toBe(403)
    } finally {
      await context.close()
    }
  })

  test('root configures manual funding and links a Portal organization to it', async ({ page }) => {
    if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
    await signIn(page, TEST_ADMIN_ORIGIN, 'demo-admin@example.test', DEMO_PASSWORD)
    await page.goto(TEST_ADMIN_ORIGIN + '/funding?lang=en&agency=' + routeRecordId('agency', '1301'))
    const suffix = randomUUID().slice(0, 8)
    const dialog = page.getByRole('dialog')
    const program = `Fictional Program ${suffix}`
    const stream = `Fictional Stream ${suffix}`
    const agreement = `Fictional Agreement ${suffix}`
    for (const [kind, name, french] of [
      ['Program', program, `Programme fictif ${suffix}`],
      ['Stream', stream, `Volet fictif ${suffix}`],
      ['Agreement', agreement, `Entente fictive ${suffix}`],
    ]) {
      await button(page, `Add record · ${kind}`).click()
      await dialog.getByRole('textbox', { name: 'English title' }).fill(name)
      await dialog.getByRole('textbox', { name: 'French title' }).fill(french)
      if (kind === 'Program') {
        await dialog.getByRole('textbox', { name: 'English description' }).fill('Fictional funding program')
        await dialog.getByRole('textbox', { name: 'French description' }).fill('Programme de financement fictif')
      }
      await dialog.getByRole('button', { name: 'Save record', exact: true }).click()
      await expect(dialog).toBeHidden()
      await page.getByRole('link', { name, exact: true }).click()
    }
    await button(page, 'Configure funding context').click()
    await input(page, 'context-opensAt').fill('2026-01-01T00:00:00Z')
    await input(page, 'context-closesAt').fill('2099-01-01T00:00:00Z')
    await input(page, 'context-proponentIds').fill('test-proponent')
    await button(page, 'Save funding context').click()
    await expect(page.getByText('Funding context saved.')).toBeVisible()
    await page.goto(TEST_ADMIN_ORIGIN + '/funding?lang=en&agency=' + routeRecordId('agency', '1301'))
    const context = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: agreement, exact: true }) })
    await context.getByRole('link', { name: 'Manage organization links for this record' }).click()
    await select(page, 'link-organization').selectOption('1305')
    await select(page, 'link-proponent').selectOption('test-proponent')
    await button(page, 'Save organization link').click()
    await expect(page.getByText('Organization link saved.')).toBeVisible()
    await page.reload()
    const unlink = button(page, 'Unlink · Community Access Society')
    await expect(unlink).toBeVisible()
    await unlink.click()
    const unlinkDialog = page.getByRole('dialog', { name: 'Remove organization link?' })
    await page.keyboard.press('Escape')
    await expect(unlinkDialog).toBeHidden()
    await expect(unlink).toBeFocused()
    await unlink.click()
    await unlinkDialog.getByRole('button', { name: 'Unlink', exact: true }).click()
    await expect(page.getByText('Organization link removed.')).toBeVisible()
    await page.reload()
    const link = page.getByRole('listitem').filter({ hasText: 'Community Access Society' })
    await expect(link).toContainText('Inactive')
    await expect(link).toContainText('Revision 2')
  })

  test('form author saves a bilingual revision and reopens it after reload', async ({ page }) => {
    if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
    await signIn(page, TEST_ADMIN_ORIGIN, 'demo-admin@example.test', DEMO_PASSWORD)
    const query = new URLSearchParams({ lang: 'en', agency: routeRecordId('agency', '1301'), context: routeRecordId('context', '1304') })
    await page.goto(TEST_ADMIN_ORIGIN + '/forms?' + query)
    await page.getByRole('link', { name: 'Create form' }).click()
    await page.getByRole('textbox', { name: 'Form title in English' }).fill('Fictional progress report')
    await page.getByRole('textbox', { name: 'Form title in French' }).fill('Rapport d’étape fictif')
    await button(page, 'Save draft').click()
    await expect(page.getByText('Form revision saved.')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Fictional progress report' })).toBeVisible()
    await page.goto(page.url().replace('lang=en', 'lang=fr'))
    await expect(page.getByRole('heading', { name: 'Rapport d’étape fictif' })).toBeVisible()
  })
})
