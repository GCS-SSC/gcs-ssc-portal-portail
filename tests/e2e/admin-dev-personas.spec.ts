import { pageUrl } from './helpers/page-url'
import { expect, test } from '@playwright/test'

const origin = process.env.TEST_ADMIN_DEV_ORIGIN
test.skip(!origin, 'Requires an Administration dev server launched with --seed')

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
  await expect(page).toHaveURL(/\/(?:workspace|espace-de-travail)/)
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
    await expect(page).toHaveURL(/\/(?:workspace|espace-de-travail)/)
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
  await expect(page).toHaveURL(/\/(?:workspace|espace-de-travail)/)
  await expect(page.getByRole('heading', { name: 'Agence d’accès communautaire' })).toBeVisible()
  expect(await (await page.request.get(profile)).json()).toMatchObject({
    isRoot: false, agencies: [{ id: '1301', role: 'viewer' }],
  })
  expect((await page.request.get(catalogue)).status()).toBe(200)
  expect((await page.request.put(catalogue, { headers: { origin }, data: {} })).status()).toBe(403)
})
