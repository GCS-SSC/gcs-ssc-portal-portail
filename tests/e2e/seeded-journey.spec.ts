import { pageUrl } from './helpers/page-url'
import { routeRecordId } from 'portal-portail-record-ids'
import { nanoid } from 'nanoid'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_ADMIN_ORIGIN: adminOrigin, TEST_PORTAL_ORIGIN: portalOrigin, DEMO_PASSWORD: password } = process.env
if (!adminOrigin || !portalOrigin || !password) throw new Error('Run this suite with bun run test:e2e')

async function signIn(page: Page, origin: string, email: string, language: 'en' | 'fr', password: string) {
  await page.goto(pageUrl(origin + '/?lang=' + language + (origin === portalOrigin ? '&mode=signin' : '')))
  await page.locator('gcds-input input[type=email]').fill(email)
  await page.locator('gcds-input input[type=password]').fill(password)
  await page.getByRole('button', { name: language === 'fr' ? 'Se connecter' : 'Sign in', exact: true }).click()
}

test('Admin chooses an agency and returns to the picker', async ({ page }) => {
  await page.goto(adminOrigin + '/')
  await expect(page).toHaveURL(adminOrigin + '/en')
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Demo persona' })).toHaveCount(0)
  await signIn(page, adminOrigin, 'demo-admin@example.test', 'en', password)
  await expect(page.getByRole('heading', { level: 1, name: 'Select a funding agency' })).toBeVisible()
  const agency = page.getByRole('link', { name: 'CAA', exact: true })
  await agency.press('Enter')
  await expect(page).toHaveURL(url => url.pathname === '/en/funding' && url.searchParams.get('agency') === routeRecordId('agency', '1301'))
  const switchAgency = page.getByRole('link', { name: 'Change agency', exact: true })
  await expect(switchAgency).toBeVisible()
  await expect(switchAgency).toHaveText('Change')
  await page.reload()
  await expect(switchAgency).toBeVisible()
  const agencyLabel = page.locator('gcds-header [slot="search"] > span')
  await expect(agencyLabel).toHaveText('Community Access Agency')
  await page.setViewportSize({ width: 375, height: 812 })
  await expect(agencyLabel).toHaveText('CAA')
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveCSS('border-right-width', '1px')
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveCSS('padding-left', '12px')
  await expect(page.locator('gcds-header [slot="search"] > span')).toHaveCSS('padding-right', '12px')
  await switchAgency.press('Enter')
  await expect(agency).toBeVisible()
  await expect(switchAgency).toHaveCount(0)
})

test('both agreement confirmation actions fit on a narrow French screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 })
  await signIn(page, adminOrigin, 'demo-admin@example.test', 'fr', password)
  await expect(page).toHaveURL(/accueil/)
  await page.goto(pageUrl(adminOrigin + '/forms?' + new URLSearchParams({
    agency: routeRecordId('agency', '1301'), context: routeRecordId('context', '1304'),
  }), 'fr'))
  await page.locator('select#publication-organization').selectOption('1305')
  const action = page.getByRole('button', { name: 'Publier l’ensemble', exact: true })
  await expect(action).toBeEnabled()
  await action.press('Enter')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Community Access Society')
  const cancel = dialog.getByRole('button', { name: 'Annuler', exact: true })
  const confirm = dialog.getByRole('button', { name: 'Publier l’ensemble', exact: true })
  await page.evaluate(() => document.fonts.ready)
  await expect.poll(() => dialog.evaluate(element => {
    const actions = element.querySelector('.dialog-actions')
    return actions && actions.getBoundingClientRect().bottom <= element.getBoundingClientRect().bottom
  })).toBe(true)
  await expect(cancel).toBeInViewport({ ratio: 1 })
  await expect(confirm).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(action).toBeFocused()
  expect(await page.pageErrors()).toEqual([])
})

test('Admin cancels and confirms publication of an exact revision', async ({ page, browser }) => {
  await signIn(page, adminOrigin, 'demo-admin@example.test', 'en', password)
  await expect(page).toHaveURL(/home/)
  await page.goto(pageUrl(adminOrigin + '/forms?' + new URLSearchParams({ agency: routeRecordId('agency', '1301'), context: routeRecordId('context', '1304') })))
  await expect(page).toHaveURL(url => ['agency', 'context'].every(key =>
    /^[GX]-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(url.searchParams.get(key) ?? '')))
  await page.locator('gcds-select #publication-organization').selectOption('1305')
  await expect(page.locator('.production-form ol')).toContainText('Project progress report · Revision 1')
  const publish = page.getByRole('button', { name: 'Publish bundle', exact: true })
  await publish.click()
  const dialog = page.getByRole('dialog', { name: 'Publish these form revisions?' })
  await expect(dialog).toContainText('Project progress report · Revision 1')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(publish).toBeFocused()
  const endpoint = adminOrigin + '/v1/business/agencies/1301/publications'
  const attempts: { publicationId: string; expectedHead: string }[] = []
  await page.route(endpoint, async route => {
    attempts.push(route.request().postDataJSON())
    if (attempts.length === 2) expect((await route.fetch()).ok()).toBe(true)
    await route.fulfill({ status: 503, json: {} })
  }, { times: 2 })
  await publish.click()
  await dialog.getByRole('button', { name: 'Publish bundle', exact: true }).click()
  const retry = page.getByRole('button', { name: 'Retry publication', exact: true })
  await expect(retry).toBeVisible()
  await expect(page.locator('select#publication-organization')).toBeDisabled()
  await expect(page.locator('select#publication-organization')).toHaveValue('1305')
  const lostResponse = page.waitForResponse(response => response.url() === endpoint && response.status() === 503)
  await retry.press('Enter')
  await lostResponse
  await expect(page.getByText('Publication could not be confirmed. Check the result or retry with the same reference.', { exact: true })).toBeVisible()
  const check = page.getByRole('button', { name: 'Check publication', exact: true })
  await expect(check).toBeEnabled()
  expect(attempts).toHaveLength(2)
  expect(attempts[0]?.expectedHead).toEqual(expect.any(String))
  expect(attempts[1]).toEqual(attempts[0])
  const refresh = Promise.withResolvers<void>()
  const next = page.getByRole('button', { name: 'Prepare another publication', exact: true })
  await page.route(url => url.pathname === '/v1/business/agencies/1301' && url.searchParams.get('context') === '1304', async route => {
    await refresh.promise
    await route.fulfill({ status: 503, json: {} })
  }, { times: 1 })
  await check.press('Enter')
  await expect(page.getByText('Published in Portal.', { exact: true })).toBeVisible()
  await expect(retry).toHaveCount(0)
  try {
    await expect(next).toBeDisabled()
  } finally {
    refresh.resolve()
  }
  const reload = page.getByRole('button', { name: 'Reload records', exact: true })
  await expect(reload).toBeVisible()
  await expect(next).toBeDisabled()
  await reload.press('Enter')
  await expect(next).toBeEnabled()
  await next.press('Enter')
  expect(attempts).toHaveLength(2)
  await expect(page.locator('gcds-select #publication-organization')).toHaveValue('')
  await expect(page.locator('.production-form ol')).toHaveCount(0)
  await expect(publish).toBeDisabled()

  const portal = await browser.newPage()
  try {
    await signIn(portal, portalOrigin, 'demo-applicant@example.test', 'en', password)
    await expect(portal).toHaveURL(/\/(?:home|accueil)/)
    const response = await portal.request.get(portalOrigin +
      '/v1/business/organizations/1305/agreements/1304/subjects/agreement/publication')
    expect(response.ok()).toBe(true)
    const publication = await response.json()
    expect(publication.publicationId).toBe(attempts[0]?.publicationId)
    expect(publication.bundles[0].forms[0]).toMatchObject({ formId: '1308', revision: 1 })
  } finally {
    await portal.close()
  }
})

test('Portal rejects bad credentials and permits a retry', async ({ page }) => {
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'en', 'incorrect-password')
  await expect(page.getByRole('button', { name: 'Choose a demo person' })).toHaveCount(0)
  await expect(page.getByRole('combobox', { name: 'Demo person' })).toHaveCount(0)
  const developmentEndpoint = await page.request.get(portalOrigin + '/v1/__dev/seed-login')
  expect(developmentEndpoint.headers()['content-type']).toContain('text/html')
  await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed' })).toBeVisible()
  const field = page.locator('gcds-input input[type=password]')
  await field.fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  await expect(page.getByRole('heading', { name: 'Your organizations' })).toBeVisible()
  expect(await (await page.request.get(portalOrigin + '/v1/organizations')).json()).toContainEqual(
    expect.objectContaining({ name: 'Community Access Society', role: 'owner' }),
  )
})

test('Owner invitation gives the new applicant organization membership only', async ({ page, browser }) => {
  const email = 'invite-' + nanoid().toLowerCase() + '@example.test'
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'en', password)
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  await page.goto(pageUrl(portalOrigin + '/people-and-profile?lang=en&organization=' + routeRecordId('organization', '1305')))
  const peopleMenu = page.getByRole('button', { name: 'Profile', exact: true })
  await peopleMenu.press('Enter')
  await page.getByRole('link', { name: 'Invitations', exact: true }).click()
  await expect(page.getByRole('main').locator('gcds-side-nav')).toHaveCount(0)
  await page.locator('gcds-input #invite-email').fill(email)
  await page.getByRole('button', { name: 'Create invitation link', exact: true }).click()
  const invitation = page.locator('gcds-input #invite-link')
  await expect(invitation).toBeVisible()
  const address = await invitation.inputValue()
  expect(new URL(address).hash).toMatch(/^#invitation=/)

  const member = await browser.newPage()
  try {
    await member.goto(pageUrl(portalOrigin + '/?lang=en&mode=signup'))
    await member.locator('gcds-input #applicant-name').fill('Fictional Invitee')
    await member.locator('gcds-input #applicant-email').fill(email)
    await member.locator('gcds-input #applicant-password').fill(password)
    await member.getByRole('button', { name: 'Create an account', exact: true }).click()
    await expect(member).toHaveURL(/\/(?:home|accueil|people-and-profile|personnes-et-profil)/)
    await member.goto(pageUrl(address))
    await member.getByRole('button', { name: 'Accept invitation', exact: true }).click()
    await expect(member.getByText('Community Access Society', { exact: true }).first()).toBeVisible()
    const response = await member.request.get(portalOrigin +
      '/v1/business/organizations/1305/agreements/1304/subjects/agreement/publication')
    expect(response.status()).toBe(403)
    expect(await (await member.request.get(portalOrigin + '/v1/business/organizations/1305/activity')).json()).toEqual([])

    await member.getByRole('button', { name: 'Profile', exact: true }).click()
    await expect(member.getByRole('link', { name: 'People', exact: true })).toBeVisible()
    await expect(member.locator('gcds-nav-group gcds-nav-link').filter({ hasText: /Invitations|Transfer ownership/ })).toHaveCount(0)
    await peopleMenu.click()
    await page.getByRole('link', { name: 'People', exact: true }).click()
    await page.getByRole('button', { name: 'Edit · Fictional Invitee', exact: true }).click()
    const editor = page.getByRole('region', { name: 'Edit permissions' })
    await editor.getByRole('combobox', { name: 'Permission level' }).selectOption('viewer')
    await editor.getByRole('button', { name: 'Save permissions' }).click()
    await expect(page.getByText('Permissions saved.', { exact: true })).toBeVisible()
    expect((await member.request.get(portalOrigin +
      '/v1/business/organizations/1305/agreements/1304/subjects/agreement/publication')).status()).toBe(200)

    await peopleMenu.click()
    await page.getByRole('link', { name: 'Transfer ownership', exact: true }).click()
    await page.getByRole('combobox', { name: 'New owner' }).selectOption({ label: 'Fictional Invitee' })
    await page.getByRole('button', { name: 'Transfer ownership', exact: true }).click()
    const transfer = page.getByRole('dialog', { name: 'Confirm ownership transfer' })
    await expect(transfer).toBeVisible()
    await transfer.getByRole('button', { name: 'Cancel', exact: true }).click()
    await expect(transfer).toBeHidden()
  } finally {
    await member.close()
  }
})

test('French applicant saves, resumes, reviews and reads back a submitted report on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'fr', password)
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  await page.getByRole('link', { name: 'Ouvrir l’organisation — Community Access Society', exact: true }).press('Enter')
  await page.getByRole('main').getByRole('link', { name: 'Ententes', exact: true }).click()
  await page.getByRole('link', { name: 'Entente d’accès communautaire', exact: true }).click()
  const navigation = page.locator('gcds-side-nav')
  await navigation.getByRole('button', { name: 'Menu', exact: true }).press('Enter')
  await navigation.getByRole('button', { name: 'Autres formulaires', exact: true }).press('Enter')
  await navigation.getByRole('link', { name: 'Rapport d’avancement du projet', exact: true }).press('Enter')
  await expect(page).toHaveURL(url => /^\/fr\/ententes\/A-[ACDEFHJKMNPQRTUVWXY34679]{4}\/formulaires\/M-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(url.pathname))
  await page.getByRole('button', { name: 'Commencer un brouillon', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Brouillon', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Soumettre', exact: true })).toHaveCount(0)
  await expect(page.getByText('Vérifiez vos réponses et les limites financières actuelles avant de soumettre.')).toBeVisible()
  const answer = 'La rencontre communautaire a eu lieu.'
  const field = page.locator('gcds-input input').first()
  await field.fill(answer)
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click()
  await expect(page.getByText('Brouillon enregistré.', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Retour aux dossiers', exact: true }).click()
  await page.getByRole('link', { name: /Reprendre le brouillon/ }).click()
  await expect(field).toHaveValue(answer)
  await expect(page).toHaveURL(url => /^D-[ACDEFHJKMNPQRTUVWXY34679]{4}$/.test(url.searchParams.get('draft') ?? ''))
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Vérifier vos réponses' })).toBeFocused()
  await page.getByRole('button', { name: 'Soumettre', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
  const receiptId = await page.locator('.receipt-id').textContent()
  expect(receiptId).toMatch(/^S-[ACDEFHJKMNPQRTUVWXY34679]{4}$/)
  expect(new URL(page.url()).searchParams.get('submission')).toBe(receiptId)
  await page.reload()
  await expect(page.getByText(answer, { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('retired and wrong-entity record URLs show an unavailable notice', async ({ page }) => {
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'en', password)
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  for (const invalid of ['demo-agreement', '~7JHVD', routeRecordId('claim', '1304')]) {
    await page.goto(pageUrl(portalOrigin + '/agreements/' + invalid))
    await expect(page.getByRole('heading', { name: 'This record is unavailable' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Community access agreement' })).toHaveCount(0)
  }
  const current = portalOrigin + '/agreements/' + routeRecordId('agreement', '1304')
  await page.goto(pageUrl(current + '?agency=' + routeRecordId('agency', '1301') + '&agency=' + routeRecordId('agency', '1302')))
  await expect(page.getByRole('heading', { name: 'This record is unavailable' })).toBeVisible()
  await page.goto(pageUrl(current))
  await expect(page.getByRole('heading', { name: 'Community access agreement' })).toBeVisible()
})
