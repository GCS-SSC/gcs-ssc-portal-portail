import { pageUrl } from './helpers/page-url'
import { nanoid } from 'nanoid'
import { routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page, id: string) => page.locator(`gcds-input input[id="${id}"]`)
const select = (page: Page, id: string) => page.locator(`gcds-select select[id="${id}"]`)

async function signIn(page: Page, origin: string, email: string, password: string) {
  await page.goto(pageUrl(origin + '/?lang=en'))
  await page.locator('gcds-input input[type=email]').fill(email)
  await page.locator('gcds-input input[type=password]').fill(password)
  await button(page, 'Sign in').click()
  await expect(page).toHaveURL(/\/(?:workspace|espace-de-travail)/)
}

test.describe('PostgreSQL Admin', () => {
  test.skip(!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')

  test('root provisions a staff account and can revoke its agency access', async ({ page, browser }) => {
    if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
    const suffix = nanoid(8)
    const email = `admin-staff-${suffix}@example.test`
    await signIn(page, TEST_ADMIN_ORIGIN, 'demo-admin@example.test', DEMO_PASSWORD)
    await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/access?lang=en'))
    await input(page, 'access-agency-en').fill('Fictional Test Agency')
    await input(page, 'access-agency-fr').fill('Agence de test fictive')
    const createdAgency = page.waitForResponse(response => response.url().endsWith('/v1/access/agencies') && response.status() === 201)
    await button(page, 'Create funding agency').click()
    const { id: agencyId } = await (await createdAgency).json()
    expect(agencyId).toMatch(/^\d+$/)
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
      const agencyPath = TEST_ADMIN_ORIGIN + '/v1/business/agencies/'
      expect((await staff.request.get(agencyPath + agencyId)).status()).toBe(200)
      expect((await staff.request.get(agencyPath + '1301')).status()).toBe(403)
      await staff.goto(pageUrl(TEST_ADMIN_ORIGIN + '/access?lang=en'))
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
    await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/funding?lang=en&agency=' + routeRecordId('agency', '1301')))
    const suffix = nanoid(8)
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
      await expect(dialog.getByRole('textbox', { name: 'English title' })).toBeFocused()
      await dialog.getByRole('textbox', { name: 'English title' }).fill(name)
      await dialog.getByRole('textbox', { name: 'French title' }).fill(french)
      if (kind === 'Program') {
        await dialog.getByRole('textbox', { name: 'English description' }).fill('Fictional funding program')
        await dialog.getByRole('textbox', { name: 'French description' }).fill('Programme de financement fictif')
      }
      await dialog.getByRole('button', { name: 'Save record', exact: true }).click()
      await expect(dialog).toBeHidden()
      if (kind === 'Stream') await button(page, 'Browse streams').click()
      await page.getByRole('link', { name, exact: true }).click()
      await expect(page).toHaveURL(url => /^R-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(url.searchParams.get('record') ?? ''))
    }
    await button(page, 'Configure funding context').click()
    await input(page, 'context-opensAt').fill('2026-01-01T00:00:00Z')
    await input(page, 'context-closesAt').fill('2099-01-01T00:00:00Z')
    await input(page, 'context-proponentIds').fill(routeRecordId('proponent', 'test-proponent'))
    await button(page, 'Save funding context').click()
    await expect(page.getByText('Funding context saved.')).toBeVisible()
    await page.getByRole('link', { name: 'Manage organization links' }).click()
    await select(page, 'link-organization').selectOption('1305')
    await select(page, 'link-proponent').selectOption('test-proponent')
    await button(page, 'Save organization link').click()
    await expect(page.getByText('Organization link saved.')).toBeVisible()
    await page.reload()
    const edit = button(page, 'Edit · Community Access Society')
    await edit.click()
    await button(page, 'Cancel').click()
    await expect(edit).toBeFocused()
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
    await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/forms?' + query))
    await button(page, 'Create form').click()
    await page.getByRole('textbox', { name: 'Form title in English' }).fill('Fictional progress report')
    await page.getByRole('textbox', { name: 'Form title in French' }).fill('Rapport d’étape fictif')
    await button(page, 'Save draft').click()
    await expect(page.getByText('Form revision saved.')).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Fictional progress report' })).toBeVisible()
    const editedTitle = page.getByRole('textbox', { name: 'Form title in English' })
    await editedTitle.fill('Fictional revised progress report')
    const english = new URL(page.url())
    await page.getByRole('link', { name: 'Français', exact: true }).click()
    await expect(page).toHaveURL(url => /^\/fr\/formulaires\/M-[A-Z0-9]{4}$/.test(url.pathname) && url.search === english.search)
    await expect(page.getByRole('heading', { name: 'Rapport d’étape fictif' })).toBeVisible()
    await expect(page.getByRole('textbox', { name: 'Titre du formulaire en anglais' })).toHaveValue('Fictional revised progress report')
  })
})
