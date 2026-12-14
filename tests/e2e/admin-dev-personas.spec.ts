import { pageUrl } from './helpers/page-url'
import { expect, test } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'

const origin = process.env.TEST_ADMIN_DEV_ORIGIN
test.skip(!origin, 'Requires an Administration dev server using the local demo fixtures')

test('Administration switches between root and agency staff', async ({ page }) => {
  if (!origin) throw new Error('Set TEST_ADMIN_DEV_ORIGIN')
  await page.goto(pageUrl(origin + '/'))
  const picker = page.getByRole('combobox', { name: 'Demo persona' })
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
  const profile = origin + '/v1/access/me'
  const access = origin + '/v1/access'
  const catalogue = origin + '/v1/business/agencies/1301/catalogue'
  await expect(picker).toHaveValue('demo-admin@example.test')
  await signIn.click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  expect(await (await page.request.get(profile)).json()).toMatchObject({ isRoot: true })
  expect((await page.request.get(access)).status()).toBe(200)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(picker).toHaveValue('demo-admin@example.test')

  for (const [email, role] of [
    ['demo-agency-admin@example.test', 'administrator'],
    ['demo-agency-editor@example.test', 'editor'],
  ]) {
    await picker.selectOption(email)
    await expect(page.getByRole('textbox', { name: 'Email address' })).toHaveValue(email)
    await signIn.click()
    await expect(page).toHaveURL(/\/(?:home|accueil)/)
    const account = await (await page.request.get(profile)).json()
    expect(account).toMatchObject({ isRoot: false, agencies: [{ id: '1301', role }] })
    expect((await page.request.get(access)).status()).toBe(403)
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(picker).toHaveValue('demo-admin@example.test')
  }

  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(pageUrl(origin + '/?lang=fr'))
  const profil = page.getByRole('combobox', { name: 'Profil de démonstration' })
  const connect = page.getByRole('button', { name: 'Se connecter', exact: true })
  await expect(profil).toHaveValue('demo-admin@example.test')
  await profil.focus()
  await profil.press('End')
  await expect(profil).toBeFocused()
  await expect(profil).toHaveValue('demo-agency-viewer@example.test')
  await page.locator('#login-password').fill('incorrect-password')
  await connect.click()
  const feedback = page.getByRole('alert').filter({ hasText: /courriel/i })
  await expect(feedback).toBeFocused()
  await profil.selectOption('demo-agency-viewer@example.test')
  await connect.click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  await expect(page.getByRole('heading', { name: 'CAA' })).toBeVisible()
  expect(await (await page.request.get(profile)).json()).toMatchObject({
    isRoot: false, agencies: [{ id: '1301', role: 'viewer' }],
  })
  expect((await page.request.get(catalogue)).status()).toBe(200)
  expect((await page.request.put(catalogue, { headers: { origin }, data: {} })).status()).toBe(403)
  await page.getByRole('link', { name: 'CAA', exact: true }).press('Enter')
  const tasks = page.locator('.funding-tasks')
  await tasks.getByRole('link', { name: 'Appels de propositions', exact: true }).press('Enter')
  const agency = routeRecordId('agency', '1301')
  await expect(page).toHaveURL(url => url.pathname === '/fr/appels-de-propositions' && url.searchParams.get('agency') === agency)
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Rechercher des occasions' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Ajouter un appel de propositions|Modifier · )/ })).toHaveCount(0)
  const application = new URLSearchParams({ agency, opportunity: routeRecordId('opportunity', '1312'), tab: 'application' })
  await page.goto(pageUrl(origin + '/opportunities?' + application, 'fr'))
  const panel = page.locator('.funding-tab-panel')
  await expect(page.locator('.funding-tabs [aria-current="page"]')).toHaveText('Demande')
  await expect(panel.getByRole('button', { name: 'Voir le formulaire' })).toBeVisible()
  await expect(panel.getByRole('button', { name: /Gérer le formulaire|Poursuivre la configuration|Configurer la demande/ })).toHaveCount(0)
  await expect(page.locator('.opportunity-summary').getByRole('button')).toHaveCount(0)
  const tabs = page.locator('nav.funding-tabs')
  await tabs.getByRole('link', { name: 'Public et publication' }).press('Enter')
  await expect(panel.getByRole('heading', { name: 'Public et publication' })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Publier pour une organisation' })).toHaveCount(0)
  await expect(panel.getByRole('button', { name: /Vérifier (la publication|et publier)/ })).toHaveCount(0)
  await tabs.getByRole('link', { name: 'Activité des demandes' }).press('Enter')
  await expect(panel.getByText('Taux d’achèvement', { exact: true })).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Voir les demandes soumises' })).toHaveCount(0)
  const query = new URLSearchParams({ agency, view: 'catalogue' })
  await page.goto(pageUrl(origin + '/funding?' + query, 'fr'))
  for (const title of ['Investissement communautaire', 'Espaces communautaires', 'Résilience locale', 'Sensibilisation régionale']) {
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  }
  const spaces = page.locator('article.funding-result').filter({ has: page.getByRole('heading', { name: 'Espaces communautaires', exact: true }) })
  await expect(spaces.getByText('R-6PE6', { exact: true })).toBeVisible()
  await spaces.getByRole('link', { name: 'Installations accessibles', exact: true }).press('Enter')
  await expect(page).toHaveURL(url => url.searchParams.get('record') === 'R-ENT3')
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Installations accessibles', level: 1 })).toBeVisible()
  const streamProfile = page.getByRole('region', { name: 'Profil', exact: true })
  await expect(streamProfile.getByText('Installations accessibles', { exact: true })).toBeVisible()
  await expect(streamProfile.getByRole('textbox')).toHaveCount(0)
})
