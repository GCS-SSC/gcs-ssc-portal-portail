import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { button, monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD: password } = process.env

async function openProfile(page: Page, locale: 'en' | 'fr') {
  if (!origin || !password) throw new Error('Run with bun run test:e2e')
  const french = locale === 'fr'
  const errors = monitor(page)
  await page.setViewportSize({ width: french ? 375 : 1280, height: french ? 812 : 900 })
  await expect(await page.request.post(origin + '/v1/auth/sign-in/email', {
    headers: { origin }, data: { email: 'demo-admin@example.test', password },
  })).toBeOK()
  const profile = pageUrl(origin + '/funding?' + new URLSearchParams({
    agency: routeRecordId('agency', '1301'), record: routeRecordId('record', '1304'),
  }), locale)
  const writes: string[] = []
  page.on('request', request => {
    if (request.method() === 'PUT') writes.push(request.url())
  })
  const open = button(page, french ? 'Configurer le contexte de financement' : 'Configure funding context')
  const number = page.locator('gcds-input #agreement-number')
  const opens = page.locator('gcds-input #context-opensAt')
  const closes = page.locator('gcds-input #context-closesAt')
  const budget = page.getByRole('link', { name: 'Budget', exact: true })
  const dialog = page.getByRole('dialog', { name: french ? 'Abandonner vos modifications non enregistrées?' : 'Discard your unsaved changes?' })
  const stay = button(dialog, french ? 'Rester' : 'Stay')
  await page.goto(profile)
  await open.press('Enter')
  return { profile, open, number, opens, closes, budget, dialog, stay, writes, errors }
}

for (const locale of ['en', 'fr'] as const) {
  const french = locale === 'fr'
  test(`agreement Profile protects uncommitted context on navigation (${locale})`, async ({ page }) => {
    const { profile, open, number, opens, budget, dialog, stay, writes, errors } = await openProfile(page, locale)
    await number.fill('DRAFT-001')
    await budget.press('Enter')
    await expect(stay).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(budget).toBeFocused()
    await expect(page).toHaveURL(profile)
    await expect(number).toHaveValue('DRAFT-001')

    const toggle = page.locator('gcds-lang-toggle a')
    await toggle.press('Enter')
    await expect(page).toHaveURL(pageUrl(profile, french ? 'en' : 'fr'))
    await expect(number).toHaveValue('DRAFT-001')
    await toggle.press('Enter')
    await expect(page).toHaveURL(profile)
    await open.press('Enter')
    await page.getByRole('link', { name: french ? 'Changer d’organisme' : 'Change agency' }).press('Enter')
    await stay.press('Enter')
    await open.press('Enter')
    await expect(number).toHaveValue('DRAFT-001')
    const unload = page.waitForEvent('dialog').then(async warning => {
      await warning.dismiss()
      return warning.type()
    })
    await page.evaluate(() => location.reload())
    expect(await unload).toBe('beforeunload')
    await expect(number).toHaveValue('DRAFT-001')

    await budget.press('Enter')
    await expect(stay).toBeFocused()
    await page.keyboard.press('Tab')
    await expect(button(dialog, french ? 'Abandonner les modifications' : 'Discard changes')).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Budget', exact: true })).toBeFocused()
    await page.getByRole('link', { name: french ? 'Profil' : 'Profile', exact: true }).press('Enter')
    await open.press('Enter')
    await expect(number).toHaveValue('')
    await opens.fill('2027-01-01T00:00:00Z')
    await page.goBack()
    await stay.press('Enter')
    await expect(page).toHaveURL(profile + '&section=profile')
    await expect(opens).toHaveValue('2027-01-01T00:00:00Z')
    const stream = page.getByRole('link', { name: french ? 'Accès communautaire' : 'Community access', exact: true })
    await stream.press('Enter')
    await stay.press('Enter')
    await expect(stream).toBeFocused()
    if (french) await button(page, 'Menu').press('Enter')
    await button(page, french ? 'Se déconnecter' : 'Sign out').press('Enter')
    await stay.press('Enter')
    await expect(opens).toHaveValue('2027-01-01T00:00:00Z')
    await opens.fill('2020-01-01T00:00:00Z')
    await budget.press('Enter')
    await expect(page.getByRole('heading', { name: 'Budget', exact: true })).toBeFocused()
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test(`agreement Profile identifies invalid UTC times without losing edits (${locale})`, async ({ page }) => {
    const { opens, closes, budget, stay, writes, errors } = await openProfile(page, locale)
    if (french) await page.setViewportSize({ width: 320, height: 812 })
    const save = button(page, french ? 'Enregistrer le contexte de financement' : 'Save funding context')
    await opens.fill('2026-02-30T12:00:00Z')
    await save.press('Enter')
    await expect(opens).toBeFocused()
    await expect(opens).toHaveAttribute('aria-invalid', 'true')
    await expect(opens).toHaveAccessibleDescription(french ? /Entrez les deux heures/ : /Enter both UTC times/)
    await opens.fill('2020-01-01T00:00:00Z')
    await closes.fill('2019-01-01T00:00:00Z')
    await save.press('Enter')
    await expect(closes).toBeFocused()
    await expect(opens).toHaveAttribute('aria-invalid', 'false')
    await expect(closes).toHaveAccessibleDescription(french ? /La fermeture doit suivre/ : /closing time after/)
    await budget.press('Enter')
    await stay.press('Enter')
    await expect(closes).toHaveValue('2019-01-01T00:00:00Z')
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test(`agreement Profile preserves edits on the current section link (${locale})`, async ({ page }) => {
    const { profile, number, dialog, writes, errors } = await openProfile(page, locale)
    await number.fill('KEEP-001')
    const current = page.getByRole('link', { name: french ? 'Profil' : 'Profile', exact: true })
    await current.press('Enter')
    await expect(page).toHaveURL(profile + '&section=profile')
    await expect(dialog).toBeHidden()
    await expect(number).toHaveValue('KEEP-001')
    await page.goBack()
    await expect(page).toHaveURL(profile)
    await expect(number).toHaveValue('KEEP-001')
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  })

  test(`agreement Profile keeps terms during catalogue error recovery (${locale})`, async ({ page }) => {
    const { number, budget, stay, writes, errors } = await openProfile(page, locale)
    await number.fill('KEEP-001')
    const catalogue = origin + '/v1/business/agencies/1301/catalogue'
    await page.route(catalogue, route => route.request().method() === 'PUT'
      ? route.fulfill({ status: 409 }) : route.continue())
    await button(page, french ? 'Modifier le dossier' : 'Edit record').press('Enter')
    const editor = page.getByRole('dialog')
    await editor.getByRole('textbox', { name: french ? 'Titre anglais' : 'English title' }).fill('Changed name')
    await button(editor, french ? 'Enregistrer le dossier' : 'Save record').press('Enter')
    await expect(editor.getByRole('alert')).toBeVisible()
    const cancel = button(editor, french ? 'Annuler' : 'Cancel')
    await expect(cancel).toBeEnabled()
    await cancel.press('Enter')
    const reload = button(page, french ? 'Recharger le catalogue' : 'Reload catalogue')
    await expect(reload).toBeEnabled()
    await reload.press('Enter')
    await expect(reload).toBeHidden()
    await expect(number).toBeVisible()
    await expect(number).toHaveValue('KEEP-001')
    await budget.press('Enter')
    await expect(stay).toBeFocused()
    await stay.press('Enter')
    await expect(number).toHaveValue('KEEP-001')
    expect(writes).toEqual([catalogue])
    expect(errors.filter(error => error !== '409 ' + catalogue && !error.includes('status of 409'))).toEqual([])
  })
}
