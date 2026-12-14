import { opportunityInformation, workshopChecks } from '../../scripts/testing/portal-layout-fixture'
import { pageUrl } from './helpers/page-url'
import { routeRecordId } from 'portal-portail-record-ids'
import { nanoid } from 'nanoid'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_PORTAL_ORIGIN: productionOrigin, DEMO_PASSWORD: password } = process.env

function observePage(page: Page) {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') failures.push(message.text())
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') failures.push(request.url())
  })
  page.on('response', response => {
    if (response.status() >= 500) failures.push(response.url())
  })
  return failures
}

async function expectNarrowLayout(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
}

test('PostgreSQL applicant registers and creates an isolated organization in French', async ({ page }) => {
  test.skip(!productionOrigin || !password, 'Requires seeded PostgreSQL Portal')
  if (!password) throw new Error('Missing demo password')
  const failures = observePage(page)
  const email = 'applicant-' + nanoid().toLowerCase() + '@example.test'
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(pageUrl(productionOrigin + '/?lang=fr&mode=signup'))
  await page.locator('gcds-input #applicant-name').fill('Camille Fiction')
  await page.locator('gcds-input #applicant-email').fill(email)
  await page.locator('gcds-input #applicant-password').fill(password)
  await page.getByRole('button', { name: 'Créer un compte', exact: true }).click()
  const main = page.getByRole('main')
  await expect(main.getByText('Vous ne faites encore partie d’aucune organisation.')).toBeVisible()
  const create = main.getByRole('link', { name: 'Créer une organisation' })
  await create.press('Enter')
  await main.getByRole('link', { name: 'Annuler', exact: true }).click()
  expect(await (await page.request.get(productionOrigin + '/v1/organizations')).json()).toEqual([])
  await create.click()
  await page.locator('gcds-input #new-organization').fill('Collectif fictif de Camille')
  await page.getByRole('button', { name: 'Créer l’organisation', exact: true }).click()
  await expect(page.getByRole('main').getByRole('link', { name: 'Financement', exact: true })).toBeVisible()
  await page.reload()
  await expect(main.getByRole('link', { name: 'Financement', exact: true })).toBeVisible()
  await expect(main.getByRole('heading', { name: 'Que souhaitez-vous faire?' })).toHaveCount(0)
  expect(await (await page.request.get(productionOrigin + '/v1/organizations')).json()).toContainEqual(
    expect.objectContaining({ name: 'Collectif fictif de Camille', role: 'owner' }),
  )
  const otherActivity = await page.request.get(productionOrigin + '/v1/business/organizations/1305/activity')
  expect(otherActivity.status()).toBe(403)
  await page.getByRole('link', { name: 'Ententes', exact: true }).last().click()
  await expect(page.getByText('Aucune entente ne vous est accessible pour cette organisation.')).toBeVisible()
  await page.goto(pageUrl(productionOrigin + '/funding?lang=fr'))
  await expect(page.getByText('Aucune occasion de financement ne vous est accessible pour cette organisation.')).toBeVisible()
  await page.goto(pageUrl(productionOrigin + '/notifications?lang=fr'))
  await expect(page.getByText('Aucune notification ne requiert votre intervention.')).toBeVisible()
  await page.goto(pageUrl(productionOrigin + '/people-and-profile?lang=fr'))
  await expect(page.getByText('Camille Fiction · ' + email, { exact: true })).toBeVisible()
  await page.locator('gcds-top-nav').getByRole('button', { name: 'Menu', exact: true }).click()
  await page.getByRole('button', { name: 'Profil', exact: true }).click()
  await page.getByRole('link', { name: 'Invitations', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Créer un lien d’invitation' })).toBeVisible()
  await expectNarrowLayout(page)
  expect(failures).toEqual([])
})

test('Applicant can open manual application receipts in both languages', async ({ page }) => {
  test.skip(!productionOrigin || !password, 'Requires seeded PostgreSQL Portal')
  if (!password) throw new Error('Missing demo password')
  const failures = observePage(page)
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(pageUrl(productionOrigin + '/?mode=signin&lang=en'))
  await page.locator('gcds-input input[type=email]').fill('demo-applicant@example.test')
  await page.locator('gcds-input input[type=password]').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)

  const workspace = productionOrigin + '/funding/' + routeRecordId('opportunity', '1312') + '/apply'
  const query = {
    organization: routeRecordId('organization', '1305'), agency: routeRecordId('agency', '1301'), lang: 'en',
  }
  const applicationId = routeRecordId('submission', '1314')
  await page.goto(pageUrl(workspace + '?' + new URLSearchParams(query)))
  const applicationLink = page.getByRole('link', { name: new RegExp(applicationId) })
  const applicationRow = page.getByRole('listitem').filter({ has: applicationLink })
  const pendingId = routeRecordId('submission', '1315')
  const pendingRow = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: new RegExp(pendingId) }) })
  await expect(applicationRow.getByText('Submitted', { exact: true })).toBeVisible()
  await expect(pendingRow.getByText('Submitted', { exact: true })).toBeVisible()
  await expectNarrowLayout(page)
  await applicationLink.focus()
  await expect(applicationLink).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Submission received' })).toBeVisible()
  await expect(page).toHaveURL(url => url.searchParams.get('submission') === applicationId)
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Submission received' })).toBeVisible()
  await expectNarrowLayout(page)

  await expect(page.getByText(opportunityInformation(false).eligibility.en, { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Required checks', exact: true })).toHaveCount(1)
  await expect(page.getByText(workshopChecks.registeredAddress, { exact: true })).toBeVisible()
  await page.goto(pageUrl(workspace + '?' + new URLSearchParams({ ...query, lang: 'fr', submission: applicationId })))
  await expect(page.getByText(opportunityInformation(false).eligibility.fr, { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Vérifications obligatoires', exact: true })).toHaveCount(1)
  await expect(page.getByText(workshopChecks.registeredAddress, { exact: true })).toBeVisible()
  await expect(page.getByText('The fictional community workshop was completed.', { exact: true })).toBeVisible()
  await expect(page.getByText('Soumis', { exact: true })).toBeVisible()
  await expectNarrowLayout(page)
  await page.getByRole('link', { name: 'Retour aux dossiers' }).click()
  await expect(applicationRow.getByText('Soumis', { exact: true })).toBeVisible()
  await expect(pendingRow.getByText('Soumis', { exact: true })).toBeVisible()
  await expectNarrowLayout(page)
  await page.goto(pageUrl(workspace + '?' + new URLSearchParams({ ...query, submission: pendingId })))
  await expect(page.getByRole('heading', { name: 'Submission received' })).toBeVisible()
  await expect(page.getByText('Submitted', { exact: true })).toBeVisible()
  await expectNarrowLayout(page)
  expect(failures).toEqual([])
})

test('Portal keeps the approved Home and live catalogue UI', async ({ page }) => {
  test.skip(!productionOrigin || !password, 'Requires seeded PostgreSQL Portal')
  if (!password) throw new Error('Missing demo password')
  const failures = observePage(page)
  await page.goto(pageUrl(productionOrigin + '/?mode=signin'))
  await page.locator('#applicant-email').fill('demo-applicant@example.test')
  await page.locator('#applicant-password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  const main = page.getByRole('main')
  await main.getByRole('link', { name: 'Open organization — Community Access Society' }).press('Enter')
  await expect(main.getByRole('heading', { name: 'What would you like to do?' })).toHaveCount(0)
  await expect(main.getByRole('heading', { name: 'Recent activity' })).toBeVisible()
  await main.getByRole('link', { name: 'Agreements' }).click()
  const search = main.getByRole('textbox', { name: 'Search agreements' })
  await expect(main.getByRole('link', { name: 'Community access agreement' })).toBeVisible()
  await search.fill('no matching record')
  await expect(main.getByText(/No agreements match your search/)).toBeVisible()
  await main.getByRole('button', { name: 'Clear all filters' }).click()
  await main.getByRole('link', { name: 'Community access agreement' }).press('Enter')
  await expect(main.getByRole('heading', { name: 'Community access agreement', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Funding', exact: true }).click()
  await page.getByRole('link', { name: 'Your applications', exact: true }).click()
  await expect(main.getByRole('heading', { name: 'Your applications', exact: true })).toBeVisible()
  const applicationId = routeRecordId('submission', '1314')
  await main.getByRole('textbox', { name: 'Search applications' }).fill(applicationId)
  await expect(main.getByRole('link', { name: new RegExp(applicationId) })).toBeVisible()
  await expect(main.getByRole('link', { name: new RegExp(routeRecordId('submission', '1315')) })).toHaveCount(0)
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(pageUrl(productionOrigin + '/funding?lang=fr'))
  const fundingSearch = main.getByRole('textbox', { name: 'Rechercher des occasions' })
  const filters = main.getByRole('complementary', { name: 'Filtrer les occasions' })
  const choices = [
    'Accès communautaire', 'Organismes sans but lucratif', 'À l’échelle du Canada',
    'Agence d’accès communautaire', /50\s*000\s*\$ ou moins/,
  ].map(name => filters.getByRole('checkbox', { name, exact: true }))
  for (const choice of choices) {
    await choice.press('Space')
    await expect(choice).toBeChecked()
  }
  await expect(page).toHaveURL(url => ['stream', 'applicants', 'regions', 'amounts'].every(key => url.searchParams.has(key))
    && url.searchParams.get('funders') === routeRecordId('agency', '1301'))
  await page.reload()
  for (const choice of choices) await expect(choice).toBeChecked()
  await expect(main.getByRole('link', { name: 'Financement de projets communautaires' })).toBeVisible()
  await filters.getByRole('button', { name: 'Effacer tous les filtres' }).click()
  for (const choice of choices) await expect(choice).not.toBeChecked()
  await fundingSearch.fill('patrimoine')
  await expect(main.getByText(/Aucune occasion ne correspond à votre recherche/)).toBeVisible()
  await expect(main.getByRole('link', { name: 'Financement de projets communautaires' })).toHaveCount(0)
  await fundingSearch.fill('projets')
  await expect(main.getByRole('link', { name: 'Financement de projets communautaires' })).toBeVisible()
  await expectNarrowLayout(page)
  expect(failures).toEqual([])
})
