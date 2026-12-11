import { pageUrl } from './helpers/page-url'
import { routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_ADMIN_ORIGIN: adminOrigin, TEST_PORTAL_ORIGIN: portalOrigin, DEMO_PASSWORD: password } = process.env
if (!adminOrigin || !portalOrigin || !password) throw new Error('Run this suite with bun run test:e2e')

async function login(page: Page, origin: string, email: string, secret: string, language: 'en' | 'fr') {
  await page.goto(pageUrl(origin + '/?mode=signin&lang=' + language))
  await page.locator('gcds-input input[type=email]').fill(email)
  await page.locator('gcds-input input[type=password]').fill(secret)
  await page.getByRole('button', { name: language === 'en' ? 'Sign in' : 'Se connecter', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
}

test('drafts reserve capacity and staff status appears on the bilingual receipt', async ({ page, browser }) => {
  test.setTimeout(90_000)
  const portal = await browser.newPage({ viewport: { width: 360, height: 800 } })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  portal.on('pageerror', error => errors.push(error.message))
  try {
    await login(page, adminOrigin, 'demo-admin@example.test', password, 'en')
    for (const [id, title] of [
      ['quarter-one-browser', { en: 'Q1 Report', fr: 'Rapport du T1' }],
      ['quarter-two-browser', { en: 'Q2 Report', fr: 'Rapport du T2' }],
    ] as const) {
      expect((await page.request.put(adminOrigin + '/v1/business/agencies/1301/forms/' + id, {
        headers: { origin: adminOrigin }, data: { expectedRevision: 0, definition: {
          schemaVersion: 6, title, attachments: { enabled: false },
          questions: [{ id: 'update', type: 'text', label: { en: 'Update', fr: 'Bilan' }, required: true, maxLength: 180 }],
          pages: [{ id: 'report', title, questionIds: ['update'], groups: [], branches: [] }],
        } },
      })).ok()).toBe(true)
    }

    const library = adminOrigin + '/forms?agency=' + routeRecordId('agency', '1301')
    await page.goto(pageUrl(library))
    await page.getByRole('link', { name: 'Other forms and submissions', exact: true }).click()
    await page.getByRole('button', { name: 'Create a form category', exact: true }).click()
    await page.locator('#other-category-en').fill('Quarterly Submissions')
    await page.locator('#other-category-fr').fill('Soumissions trimestrielles')
    await page.getByRole('button', { name: 'Create category', exact: true }).click()
    await expect(page.getByText('Category created.', { exact: true })).toBeVisible()
    await page.locator('#other-form-select').selectOption('quarter-one-browser')
    await page.locator('#other-form-audience').selectOption('agreements')
    await page.locator('#other-form-numbers').fill('1304')
    const runCount = page.locator('#other-form-run-count')
    await runCount.fill('0')
    await page.getByRole('button', { name: 'Publish other form', exact: true }).click()
    await expect(page.getByText('Enter a whole number from 1 to 2,147,483,647.')).toBeVisible()
    await runCount.fill('2')
    await page.getByRole('button', { name: 'Publish other form', exact: true }).click()
    await expect(page.getByText('Queued agreement links · 1', { exact: true })).toBeVisible()

    await page.locator('#other-form-select').selectOption('quarter-two-browser')
    await page.locator('#other-form-category').selectOption('')
    await page.locator('#other-form-frequency').selectOption('unlimited')
    await expect(runCount).toHaveCount(0)
    await page.locator('#other-form-audience').selectOption('agreements')
    await page.locator('#other-form-numbers').fill('1304')
    await page.getByRole('button', { name: 'Publish other form', exact: true }).click()
    await expect(page.getByText('Queued agreement links · 1', { exact: true })).toBeVisible()
    await login(portal, portalOrigin, 'demo-applicant@example.test', password, 'fr')

    const catalogue = portalOrigin + '/v1/business/organizations/1305/agreements'
    await expect.poll(async () => (await (await portal.request.get(catalogue)).text()).includes('quarter-two-browser'), { timeout: 20_000 }).toBe(true)
    await portal.goto(pageUrl(portalOrigin + '/agreements/' + routeRecordId('agreement', '1304') + '?lang=fr'))
    const navigation = portal.locator('gcds-side-nav')
    const menu = navigation.getByRole('button', { name: 'Menu', exact: true })
    await menu.press('Enter')
    const disclosure = navigation.getByRole('button', { name: 'Autres formulaires', exact: true })
    await disclosure.press('Enter')
    await expect(navigation.getByRole('link', { name: 'Rapport du T2' })).toBeVisible()
    await expect(navigation.getByRole('link', { name: 'Rapport du T1' })).toHaveCount(0)
    await navigation.getByRole('link', { name: 'Soumissions trimestrielles' }).press('Enter')
    await expect(portal.getByRole('heading', { level: 1, name: 'Soumissions trimestrielles' })).toBeVisible()
    await expect(portal).toHaveURL(/\/categories-de-formulaires\/B-[A-Z0-9]{4}\?/)
    const categoryPage = portal.url()
    await portal.reload()
    await expect(portal.getByRole('heading', { level: 1, name: 'Soumissions trimestrielles' })).toBeVisible()
    await portal.getByRole('link', { name: 'Rapport du T1' }).click()
    await portal.getByRole('button', { name: 'Commencer un brouillon' }).click()
    const answer = portal.locator('gcds-input input').first()
    await answer.fill('Le premier trimestre est terminé.')
    await portal.getByRole('button', { name: 'Enregistrer le brouillon' }).click()
    await expect(portal.getByText('Brouillon enregistré.', { exact: true })).toBeVisible()
    await portal.reload()
    await expect(answer).toHaveValue('Le premier trimestre est terminé.')
    await portal.getByRole('button', { name: 'Vérifier', exact: true }).click()
    await expect(portal.getByRole('heading', { name: 'Vérifier vos réponses' })).toBeFocused()
    await portal.getByRole('button', { name: 'Soumettre', exact: true }).click()
    await expect(portal.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
    const receipt = portal.url()
    await portal.goto(pageUrl(categoryPage))
    await expect(portal.getByRole('link', { name: 'Rapport du T1' })).toBeVisible()

    await page.goto(pageUrl(library))
    await page.getByRole('link', { name: 'Other forms and submissions', exact: true }).click()
    await page.getByRole('listitem').filter({ hasText: 'Q1 Report' }).getByRole('button', { name: 'Review submission' }).click()
    const review = page.getByRole('dialog', { name: 'Q1 Report' })
    await expect(review.getByText('Le premier trimestre est terminé.')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(review).toBeHidden()
    await expect(page.getByRole('listitem').filter({ hasText: 'Q1 Report' }).getByRole('button', { name: 'Review submission' })).toBeFocused()
    await page.getByRole('listitem').filter({ hasText: 'Q1 Report' }).getByRole('button', { name: 'Review submission' }).click()
    await review.getByRole('textbox', { name: 'English status label' }).fill('Reviewed')
    await review.getByRole('textbox', { name: 'French status label' }).fill('Examiné')
    await review.getByRole('combobox', { name: 'Badge colour' }).selectOption('green')
    await review.getByRole('combobox', { name: 'Terminal status' }).selectOption('true')
    await review.getByRole('button', { name: 'Save status' }).click()
    await expect(page.getByText('Status saved.', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Submissions', exact: true })).toBeFocused()

    await portal.reload()
    await portal.getByRole('link', { name: 'Rapport du T1' }).click()
    await expect(portal.getByRole('heading', { level: 1, name: 'Rapport du T1' })).toBeVisible()
    const limitedPage = portal.url()
    await portal.getByRole('button', { name: 'Commencer un brouillon' }).click()
    await expect(portal.getByRole('heading', { name: 'Brouillon', exact: true })).toBeVisible()
    const reservedDraft = portal.url()
    await portal.goto(pageUrl(limitedPage))
    await expect(portal.getByText('Ce formulaire a atteint sa limite de soumissions.')).toBeVisible()
    await portal.getByRole('link', { name: /Reprendre le brouillon/ }).click()
    await expect(portal).toHaveURL(reservedDraft)
    await answer.fill('Le rapport suivant est prêt.')
    await portal.getByRole('button', { name: 'Vérifier', exact: true }).click()
    await portal.getByRole('button', { name: 'Soumettre', exact: true }).click()
    await expect(portal.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
    const secondReceipt = portal.url()
    await portal.goto(pageUrl(limitedPage))
    await expect(portal.getByText('Ce formulaire a atteint sa limite de soumissions.')).toBeVisible()
    await expect(portal.getByRole('button', { name: 'Commencer un brouillon' })).toHaveCount(0)

    await portal.goto(pageUrl(secondReceipt))
    portal.once('dialog', dialog => dialog.accept())
    await portal.getByRole('button', { name: 'Retirer la soumission' }).click()
    await expect(portal.getByText('Retiré', { exact: true })).toBeVisible()
    await portal.goto(pageUrl(limitedPage))
    await portal.getByRole('button', { name: 'Commencer un brouillon' }).click()
    portal.once('dialog', dialog => dialog.dismiss())
    await portal.getByRole('button', { name: 'Annuler le brouillon' }).click()
    await expect(portal.getByRole('heading', { name: 'Brouillon', exact: true })).toBeVisible()
    portal.once('dialog', dialog => dialog.accept())
    await portal.getByRole('button', { name: 'Annuler le brouillon' }).click()
    await expect(portal.getByText('Brouillon annulé', { exact: true })).toBeVisible()

    await portal.goto(pageUrl(categoryPage))
    await menu.press('Enter')
    await expect(navigation.getByRole('link', { name: 'Rapport du T2' })).toBeVisible()
    await expect(portal.getByRole('link', { name: 'Rapport du T1' })).toBeVisible()
    await portal.goto(pageUrl(receipt))
    await expect(portal.getByText('Le premier trimestre est terminé.')).toBeVisible()
    await expect(portal.locator('[data-colour=green]')).toHaveText('Examiné')
    await expect(portal.getByText('Final', { exact: true })).toBeVisible()

    await portal.goto(pageUrl(categoryPage))
    await menu.press('Enter')
    await navigation.getByRole('link', { name: 'Rapport du T2' }).click()
    await expect(portal.getByRole('heading', { level: 1, name: 'Rapport du T2' })).toBeVisible()
    await expect.poll(() => portal.evaluate(() => document.body.style.position)).not.toBe('fixed')
    const unlimitedPage = portal.url()
    await portal.getByRole('button', { name: 'Commencer un brouillon' }).click()
    await portal.locator('gcds-input input').first().fill('Le deuxième trimestre est terminé.')
    await portal.getByRole('button', { name: 'Vérifier', exact: true }).click()
    await portal.getByRole('button', { name: 'Soumettre', exact: true }).click()
    await expect(portal.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
    await portal.goto(pageUrl(unlimitedPage))
    await portal.getByRole('button', { name: 'Commencer un brouillon' }).click()
    await expect(portal.getByRole('heading', { name: 'Brouillon', exact: true })).toBeVisible()
    expect(await portal.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
    expect(errors).toEqual([])
  } finally {
    await portal.close()
  }
})
