import { pageUrl } from './helpers/page-url'
import { routeRecordId } from 'portal-portail-record-ids'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { z } from 'zod'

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
      ['7401', { en: 'Q1 Report', fr: 'Rapport du T1' }],
      ['7402', { en: 'Q2 Report', fr: 'Rapport du T2' }],
    ] as const) {
      expect((await page.request.put(adminOrigin + '/v1/business/agencies/1301/forms/' + id, {
        headers: { origin: adminOrigin }, data: { expectedRevision: 0, definition: {
          schemaVersion: 6, title, attachments: { enabled: false },
          questions: [{ id: 'update', type: 'text', label: { en: 'Update', fr: 'Bilan' }, required: true, maxLength: 180 }],
          pages: [{ id: 'report', title, questionIds: ['update'], groups: [], branches: [] }],
        } },
      })).ok()).toBe(true)
    }

    const agreementForms = adminOrigin + '/funding?' + new URLSearchParams({ agency: routeRecordId('agency', '1301'), record: routeRecordId('record', '1304'), section: 'forms' })
    await page.goto(pageUrl(agreementForms))
    await page.getByRole('link', { name: 'Other forms and submissions', exact: true }).click()
    await page.locator('#other-form-select').selectOption('7401')
    await page.getByRole('link', { name: 'Edit selected form' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Q1 Report' })).toBeVisible()
    await page.locator('gcds-breadcrumbs').getByRole('link', { name: 'Forms', exact: true }).click()
    await expect(page).toHaveURL(url => url.searchParams.get('view') === 'other')
    await page.getByRole('button', { name: 'Create a form category', exact: true }).click()
    await page.locator('#other-category-en').fill('Quarterly Submissions')
    await page.locator('#other-category-fr').fill('Soumissions trimestrielles')
    const releaseCategory = Promise.withResolvers<void>()
    const categoryPath = adminOrigin + '/v1/business/agencies/1301/other-forms/categories'
    await page.route(categoryPath, async route => {
      await releaseCategory.promise
      await route.continue()
    }, { times: 1 })
    const categoryWrite = page.waitForRequest(categoryPath)
    await page.getByRole('button', { name: 'Create category', exact: true }).click()
    const submittedCategory = await categoryWrite
    try {
      expect(submittedCategory.postDataJSON().title).toEqual({ en: 'Quarterly Submissions', fr: 'Soumissions trimestrielles' })
      const name = page.locator('input#other-category-fr')
      await name.focus()
      await expect.soft(name).not.toBeFocused()
    } finally {
      releaseCategory.resolve()
    }
    await expect(page.getByText('Category created.', { exact: true })).toBeVisible()
    await expect(page.locator('input#other-category-fr')).toHaveValue('')
    await expect(page.locator('select#other-form-category option:checked')).toHaveText('Quarterly Submissions')
    await page.locator('#other-form-select').selectOption('7401')
    const audience = page.locator('#other-form-audience')
    const entries = page.locator('#other-form-numbers')
    const publish = page.getByRole('button', { name: 'Publish other form', exact: true })
    const otherForms = adminOrigin + '/v1/business/agencies/1301/other-forms'
    const commands: string[] = []
    page.on('request', request => {
      if (request.url() === otherForms + '/publish') commands.push(request.postDataJSON().commandId)
    })
    await audience.selectOption('agreements')
    await entries.fill('North, West')
    await expect(publish).toBeEnabled()
    const lookup = page.waitForRequest(request => request.url().startsWith(otherForms + '/'))
    await publish.press('Enter')
    expect((await lookup).postDataJSON().audience.numbers).toEqual(['North, West'])
    await expect(page.getByText(/Check the agreement numbers or IDs/)).toBeVisible()
    await audience.selectOption('records')
    await entries.fill('1304')
    await expect(publish).toBeEnabled()
    await publish.press('Enter')
    await expect(page.getByText(/Enter up to 1,000 valid references/)).toBeVisible()
    await expect(entries).toBeFocused()
    await entries.fill(routeRecordId('record', '1304'))
    const runCount = page.locator('#other-form-run-count')
    await runCount.fill('0')
    await page.getByRole('button', { name: 'Publish other form', exact: true }).click()
    await expect(page.getByText('Enter a whole number from 1 to 2,147,483,647.')).toBeVisible()
    await runCount.fill('2')
    const confirmation = page.getByRole('dialog', { name: 'Publish this form?' })
    const held = Promise.withResolvers<void>()
    const release = Promise.withResolvers<void>()
    await page.route(otherForms + '/review', async route => {
      const response = await route.fetch()
      held.resolve()
      await release.promise
      await route.fulfill({ response })
    }, { times: 1 })
    await publish.press('Enter')
    await held.promise
    try {
      await entries.focus()
      await expect(entries).not.toBeFocused()
      await page.locator('#other-category-en').focus()
      await expect(page.locator('#other-category-en')).not.toBeFocused()
    } finally {
      release.resolve()
    }
    await expect(confirmation).toBeVisible()
    await expect(confirmation).toContainText('Quarterly Submissions')
    await page.keyboard.press('Escape')
    await expect(publish).toBeFocused()
    for (const exit of ['Escape', 'Cancel']) {
      await publish.press('Enter')
      await expect(confirmation).toContainText('Q1 Report')
      await expect(confirmation).toContainText('Quarterly Submissions')
      await expect(confirmation).toContainText('Community Access Society')
      await expect(confirmation).toContainText('Agreement ID · ' + routeRecordId('record', '1304'))
      if (exit === 'Escape') await page.keyboard.press('Escape')
      else await confirmation.getByRole('button', { name: 'Cancel' }).press('Enter')
      await expect(publish).toBeFocused()
      await expect(entries).toHaveValue(routeRecordId('record', '1304'))
      expect(commands).toEqual([])
    }
    await page.route(otherForms + '/publish', async route => {
      expect((await route.fetch()).ok()).toBe(true)
      await route.fulfill({ status: 503, json: {} })
    }, { times: 1 })
    await publish.press('Enter')
    await confirmation.getByRole('button', { name: 'Confirm publication' }).press('Enter')
    await expect(confirmation.getByRole('alert')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(confirmation).toBeHidden()
    await entries.fill(' ' + routeRecordId('record', '1304') + '\n\n')
    await page.getByRole('button', { name: 'Retry publication' }).press('Enter')
    await confirmation.getByRole('button', { name: 'Retry publication' }).press('Enter')
    await expect(page.getByText('Publications · 1', { exact: true })).toBeFocused()
    expect(commands).toHaveLength(2)
    expect(commands[1]).toBe(commands[0])

    await page.setViewportSize({ width: 360, height: 800 })
    await page.goto(pageUrl(page.url(), 'fr'))
    await page.reload()
    await expect(audience).toHaveValue('all')
    await page.locator('#other-form-select').selectOption('7402')
    await page.locator('#other-form-category').selectOption('')
    await page.locator('#other-form-frequency').selectOption('unlimited')
    await expect(runCount).toHaveCount(0)
    await audience.selectOption('records')
    await entries.fill(routeRecordId('record', '1304'))
    const prepare = page.getByRole('button', { name: 'Publier l’autre formulaire', exact: true })
    await expect(prepare).toBeEnabled()
    await prepare.press('Enter')
    const confirmer = page.getByRole('dialog', { name: 'Publier ce formulaire?' })
    await expect(confirmer).toContainText('Rapport du T2')
    await expect(confirmer).toContainText('Entente d’accès communautaire')
    expect(await confirmer.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
    const actions = confirmer.locator('.dialog-actions')
    const fitsDialog = () => actions.evaluate(element => {
      const bounds = element.closest('dialog')?.getBoundingClientRect()
      const position = element.getBoundingClientRect()
      return !!bounds && position.bottom <= bounds.bottom && position.top >= bounds.top
    })
    await expect(confirmer.getByRole('heading', { level: 2 })).toBeFocused()
    await expect.poll(fitsDialog).toBe(true)
    await page.setViewportSize({ width: 320, height: 800 })
    await expect(confirmer.getByText(routeRecordId('organization', '1305'), { exact: true })).toBeInViewport({ ratio: 1 })
    await expect.poll(fitsDialog).toBe(true)
    await page.keyboard.press('End')
    await expect(confirmer.getByText('Entente d’accès communautaire')).toBeInViewport()
    expect(await fitsDialog()).toBe(true)
    await page.keyboard.press('Tab')
    await expect(confirmer.getByRole('button', { name: 'Annuler' })).toBeFocused()
    const cataloguePath = adminOrigin + '/v1/business/agencies/1301/catalogue'
    const catalogueState = z.object({
      revision: z.number(), records: z.array(z.looseObject({ id: z.string(), title: z.object({ en: z.string(), fr: z.string() }) })),
    })
    const before = catalogueState.parse(await (await page.request.get(cataloguePath)).json())
    const rename = (records: typeof before.records, expectedRevision: number) => page.request.put(cataloguePath, {
      headers: { origin: adminOrigin }, data: { expectedRevision, records },
    })
    const corrected = 'Entente communautaire corrigée'
    const renamed = before.records.map(item => item.id === '1304' ? { ...item, title: { ...item.title, fr: corrected } } : item)
    await expect(await rename(renamed, before.revision)).toBeOK()
    try {
      const conflict = page.waitForResponse(otherForms + '/publish')
      await confirmer.getByRole('button', { name: 'Confirmer la publication' }).press('Enter')
      expect((await conflict).status()).toBe(409)
      await expect(page.getByText(/Vérifiez de nouveau les destinataires/)).toBeVisible()
      await expect(prepare).toBeEnabled()
      await prepare.press('Enter')
      await expect(confirmer).toContainText(corrected)
      await confirmer.getByRole('button', { name: 'Confirmer la publication' }).press('Enter')
      await expect(page.getByText('Publications · 1', { exact: true })).toBeFocused()
    } finally {
      await expect(await rename(before.records, before.revision + 1)).toBeOK()
    }
    expect(commands.at(-1)).not.toBe(commands.at(-2))
    await login(portal, portalOrigin, 'demo-applicant@example.test', password, 'fr')

    const catalogue = portalOrigin + '/v1/business/organizations/1305/agreements'
    expect(await (await portal.request.get(catalogue)).text()).toContain('7402')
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

    await page.goto(pageUrl(agreementForms))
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

    const secondReference = new URL(secondReceipt).searchParams.get('submission')
    if (!secondReference) throw new Error('Missing Other form receipt reference')
    await page.reload()
    const secondRow = page.getByRole('listitem').filter({ hasText: secondReference })
    const reviewSecond = secondRow.getByRole('button', { name: /Review submission/ })
    await reviewSecond.press('Enter')
    await expect(review).toContainText('Le rapport suivant est prêt.')
    await review.locator('#submission-status-en').fill('Pending')
    await review.locator('#submission-status-fr').fill('En attente')
    await portal.goto(pageUrl(secondReceipt))
    portal.once('dialog', dialog => dialog.accept())
    await portal.getByRole('button', { name: 'Retirer la soumission' }).click()
    await expect(portal.getByText('Retiré', { exact: true })).toBeVisible()
    await review.getByRole('button', { name: 'Save status' }).press('Enter')
    await expect(review.getByRole('alert')).toBeFocused()
    await review.getByRole('button', { name: 'Reload submissions' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Submissions', exact: true })).toBeFocused()
    await expect(secondRow).toContainText('Withdrawn')
    await expect(reviewSecond).toBeEnabled()
    await reviewSecond.press('Enter')
    await expect(review).toContainText('Le rapport suivant est prêt.')
    await expect(review).toContainText('Withdrawn')
    await expect(review.getByRole('button', { name: 'Save status' })).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(reviewSecond).toBeFocused()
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

test('a stalled receipt status save reads the submitted record before allowing a retry', async ({ page }) => {
  await login(page, adminOrigin, 'demo-admin@example.test', password, 'en')
  await page.goto(pageUrl(adminOrigin + '/forms?agency=' + routeRecordId('agency', '1301') + '&view=other'))
  const reference = routeRecordId('submission', '1314')
  const review = page.getByRole('button', { name: 'Review submission ' + reference, exact: true })
  await review.press('Enter')
  const dialog = page.getByRole('dialog')
  const english = dialog.locator('#submission-status-en')
  await english.fill('Reviewed')
  await dialog.locator('#submission-status-fr').fill('Examiné')
  const status = adminOrigin + '/v1/business/agencies/1301/submissions/status'
  const held = Promise.withResolvers<void>()
  const release = Promise.withResolvers<void>()
  let attempts = 0
  await page.route(status, async route => {
    attempts++
    held.resolve()
    await release.promise
    await route.fulfill({ status: 503, json: {} })
  })
  const read = page.waitForResponse('**/submissions/1314?revision=1', { timeout: 15000 })
  try {
    await dialog.getByRole('button', { name: 'Save status' }).press('Enter')
    await held.promise
    await english.focus()
    await expect.soft(english).not.toBeFocused({ timeout: 1000 })
    expect((await read).status()).toBe(200)
    await expect(dialog.getByRole('alert')).toContainText('unchanged')
    await expect(english).toHaveValue('Reviewed')
    await page.keyboard.press('Escape')
    await expect(review).toBeFocused()
    expect(attempts).toBe(1)
  } finally {
    release.resolve()
  }
})
