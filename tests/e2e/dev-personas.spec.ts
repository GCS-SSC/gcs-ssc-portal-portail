import { pageUrl } from './helpers/page-url'
import { randomInt } from 'node:crypto'
import { expect, test } from '@playwright/test'

const origin = process.env.TEST_PORTAL_DEV_ORIGIN
test.skip(!origin, 'Requires a Portal dev server using the local demo fixtures')

test('Portal signs in as seed personas with distinct permissions', async ({ page }) => {
  if (!origin) throw new Error('Set TEST_PORTAL_DEV_ORIGIN')
  const headers = { origin, accept: 'application/json' }
  await page.goto(pageUrl(origin + '/?mode=signin'))
  const persona = page.getByRole('combobox', { name: 'Demo person' })
  const email = page.getByRole('textbox', { name: /Email address/ })
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true })
  await expect(persona).toHaveValue('demo-applicant@example.test')
  const disclosure = page.getByRole('button', { name: 'Choose a demo person' })
  await expect(persona.locator('option:checked')).toHaveText('Demo Applicant · demo-applicant@example.test')
  await disclosure.press('Enter')
  await expect(persona).toBeHidden()
  await disclosure.press('Enter')
  await expect(persona).toBeVisible()
  await expect(email).toHaveValue('demo-applicant@example.test')
  await page.getByRole('link', { name: 'Create an account', exact: true }).click()
  await expect(persona).toHaveCount(0)
  await page.getByRole('main').getByRole('link', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(url => url.searchParams.get('mode') === 'signin')
  await page.reload()
  await expect(persona).toHaveValue('demo-applicant@example.test')
  await signIn.click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  const organizations = origin + '/v1/organizations'
  expect(await (await page.request.get(organizations)).json()).toContainEqual({
    id: '1305', name: 'Community Access Society', role: 'owner',
  })
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(persona).toHaveValue('demo-applicant@example.test')

  const subject = origin + '/v1/business/organizations/1305/agreements/1304/subjects/agreement'
  const draft = subject + '/drafts/' + randomInt(10_000_000, 100_000_000)
  const data = {
    expectedRevision: 0, publicationId: '1302',
    forms: [{ formId: '1308', answers: { update: 'The fictional workshop was completed.' } }],
  }
  await persona.selectOption('demo-contributor@example.test')
  await expect(email).toHaveValue('demo-contributor@example.test')
  await page.locator('#applicant-password').fill('incorrect-password')
  await signIn.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed' })).toBeVisible()
  await persona.selectOption('demo-contributor@example.test')
  await signIn.click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  expect(await (await page.request.get(organizations)).json()).toContainEqual({
    id: '1305', name: 'Community Access Society', role: 'member',
  })
  const saved = await page.request.put(draft, { data, headers })
  expect(saved.ok(), await saved.text()).toBe(true)
  const { revision } = await saved.json()
  expect(await (await page.request.get(draft)).json()).toMatchObject({ revision, forms: data.forms })
  expect((await page.request.post(draft + '/cancel', { data: { expectedRevision: revision }, headers })).ok()).toBe(true)
  await page.getByRole('button', { name: 'Sign out' }).click()

  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(pageUrl(origin + '/agreements?lang=fr'))
  const profil = page.getByRole('combobox', { name: 'Personne fictive' })
  await expect(profil).toHaveValue('demo-applicant@example.test')
  await profil.focus()
  await profil.press('End')
  await expect(profil).toBeFocused()
  await expect(profil).toHaveValue('demo-viewer@example.test')
  await page.getByRole('button', { name: 'Se connecter', exact: true }).click()
  await expect(page.getByText('Entente d’accès communautaire', { exact: true }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('Entente d’accès communautaire', { exact: true }).first()).toBeVisible()
  expect((await page.request.get(subject + '/publication')).status()).toBe(200)
  const denied = await page.request.put(draft, { data, headers })
  expect(denied.status()).toBe(403)
  expect(await denied.json()).toMatchObject({ statusMessage: 'Subject access denied' })
})
