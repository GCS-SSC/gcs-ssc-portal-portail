import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: admin, DEMO_PASSWORD: password } = process.env
const headers = { origin: admin ?? '' }
const identity = z.object({ id: z.string() })

async function create(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(admin + '/v1/access/' + path, { headers, data })
  expect(response.status()).toBe(201)
  return identity.parse(await response.json()).id
}

async function login(request: APIRequestContext, email: string) {
  const response = await request.post(admin + '/v1/auth/sign-in/email', { headers, data: { email, password } })
  expect(response.ok()).toBe(true)
}

async function emptyAgency(root: APIRequestContext, page: Page) {
  await login(root, 'demo-admin@example.test')
  const name = { en: 'Fictional Lake Agency', fr: 'Agence fictive du lac' }
  const agencyId = await create(root, 'agencies', { name, acronym: 'FLA', source: 'manual' })
  const email = 'lake-' + nanoid(8) + '@example.test'
  const userId = await create(root, 'accounts', { name: 'Lake staff', email, password })
  async function grant(role: 'editor' | 'viewer') {
    const response = await root.put(admin + '/v1/access/grants', { headers, data: { agencyId, userId, role } })
    expect(response.ok()).toBe(true)
  }
  await grant('editor')
  await login(page.request, email)
  return { agencyId, grant }
}

for (const locale of ['en', 'fr'] as const) {
  test('first agreement budget recovers missing prerequisites in ' + locale, async ({ page, request }) => {
    test.skip(!admin || !password, 'Run with the seeded PostgreSQL browser harness.')
    test.setTimeout(60_000)
    const fr = locale === 'fr'
    const width = fr ? 375 : 1280
    await page.setViewportSize({ width, height: 900 })
    const { agencyId, grant } = await emptyAgency(request, page)
    const agency = routeRecordId('agency', agencyId)
    const api = admin + '/v1/business/agencies/' + agencyId
    const failures: string[] = []
    const failedReads: string[] = []
    page.on('pageerror', error => failures.push(error.message))
    page.on('requestfailed', request => {
      if (request.failure()?.errorText !== 'net::ERR_ABORTED') failures.push(request.url())
    })
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().includes('503')) failures.push(message.text())
    })
    page.on('response', response => {
      if (response.status() === 503) failedReads.push(response.url())
      else if (response.status() >= 400) failures.push(response.url())
    })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const link = (name: string) => page.getByRole('link', { name, exact: true })
    const input = (id: string) => page.locator('gcds-input input[id="' + id + '"]')
    const dialog = page.getByRole('dialog')
    const save = button(fr ? 'Enregistrer le dossier' : 'Save record')
    const addBudget = button(fr ? 'Ajouter un budget' : 'Add budget')
    const addLine = button(fr ? 'Ajouter un poste budgétaire' : 'Add line item')
    const configure = button(fr ? 'Configurer le contexte de financement' : 'Configure funding context')
    const setup = link(fr ? 'Configurer les exercices de l’organisme' : 'Set up agency fiscal years')
    const back = link(fr ? 'Retour au budget de l’entente' : 'Back to agreement budget')
    const error = page.getByText(fr ? 'Impossible de charger les exercices financiers.' : 'Fiscal years could not be loaded.')
    const noYears = page.getByText(fr ? /Aucun exercice financier/ : /This agency has no fiscal years/)
    const exhausted = page.getByText(fr ? /Tous les exercices financiers/ : /All fiscal years are assigned/)
    const retry = button(fr ? 'Réessayer' : 'Try again')
    const budgetHeading = page.getByRole('heading', { level: 2, name: 'Budget', exact: true })
    const setTitle = async (en: string, french: string) => {
      await expect(input('funding-title-en')).toBeFocused()
      await input('funding-title-en').fill(en)
      await input('funding-title-fr').fill(french)
    }
    const failRead = () => page.route(api + '/fiscal-years', route => route.fulfill({ status: 503 }), { times: 1 })
    const fits = () => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.goto(pageUrl(admin + '/funding?agency=' + agency, locale))
    await page.locator('.funding-tasks').getByRole('link', { name: fr ? 'Financement' : 'Funding' }).press('Enter')
    await expect(page.getByText(fr ? 'Aucun dossier pour le moment.' : 'No records yet.')).toBeVisible()
    for (const [kind, en, french] of [
      [fr ? 'Programme' : 'Program', 'Lake program', 'Programme du lac'],
      [fr ? 'Volet' : 'Stream', 'Lake stream', 'Volet du lac'],
      [fr ? 'Entente' : 'Agreement', 'Lake agreement', 'Entente du lac'],
    ] as const) {
      if (en === 'Lake agreement') await link(fr ? 'Ententes' : 'Agreements').press('Enter')
      await button((fr ? 'Ajouter un dossier · ' : 'Add record · ') + kind).press('Enter')
      await setTitle(en, french)
      if (en === 'Lake program') {
        await dialog.locator('textarea[id="funding-description-en"]').fill('Fictional program')
        await dialog.locator('textarea[id="funding-description-fr"]').fill('Programme fictif')
      }
      await save.press('Enter')
      await expect(dialog).toBeHidden()
      if (en !== 'Lake program') await link(fr ? french : en).press('Enter')
      const heading = page.getByRole('heading', { level: 1, name: fr ? french : en })
      await expect(heading).toBeVisible()
      expect(new URL(page.url()).searchParams.get('record')).toMatch(/^R-[A-Z0-9]+$/)
      await page.reload()
      await expect(heading).toBeVisible()
    }
    const agreement = new URL(page.url()).searchParams.get('record')
    await configure.press('Enter')
    const openBudget = link(fr ? 'Ouvrir le budget de l’entente' : 'Open agreement budget')
    const stay = button(fr ? 'Rester' : 'Stay')
    const discard = button(fr ? 'Abandonner les modifications' : 'Discard changes')
    await input('agreement-number').fill('DRAFT-ONLY')
    await openBudget.press('Enter')
    await expect(stay).toBeFocused()
    await stay.press('Enter')
    await expect(openBudget).toBeFocused()
    await expect(input('agreement-number')).toHaveValue('DRAFT-ONLY')
    await openBudget.press('Enter')
    await discard.press('Enter')
    await expect(budgetHeading).toBeFocused()
    await expect(noYears).toBeVisible()
    await link(fr ? 'Profil' : 'Profile').press('Enter')
    await expect(configure).toBeVisible()
    await failRead()
    await page.reload()
    if (fr) await configure.press('Enter')
    else await link('Budget').press('Enter')
    await expect(error).toBeVisible()
    await expect(noYears).toHaveCount(0)
    await expect(setup).toHaveCount(0)
    if (!fr) await expect(addBudget).toBeDisabled()
    await fits()
    if (fr) await link('Budget').press('Enter')
    await expect(error).toBeVisible()
    await retry.press('Enter')
    await expect(budgetHeading).toBeFocused()
    await expect(noYears).toBeVisible()
    await expect(addBudget).toBeDisabled()
    await expect(link(fr ? 'Exercices financiers' : 'Fiscal years')).toHaveCount(0)
    await setup.press('Enter')
    const yearButton = button(fr ? 'Ajouter un exercice financier' : 'Add fiscal year')
    await yearButton.press('Enter')
    await expect(input('fiscal-year-label')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(yearButton).toBeFocused()
    await yearButton.press('Enter')
    await input('fiscal-year-label').fill('2028–29')
    await input('fiscal-year-start').fill('2028-04')
    const release = Promise.withResolvers<void>()
    await page.route(api + '/fiscal-years', async route => {
      await release.promise
      await route.continue()
    }, { times: 1 })
    const submitted = page.waitForRequest(api + '/fiscal-years')
    await dialog.getByRole('button', { name: fr ? 'Ajouter un exercice financier' : 'Add fiscal year' }).press('Enter')
    try {
      expect((await submitted).postDataJSON()).toEqual({ year: 2028, label: '2028–29', periodStart: '2028-04' })
      await input('fiscal-year-start').focus()
      await expect.soft(input('fiscal-year-start')).not.toBeFocused()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeVisible()
      await expect(input('fiscal-year-label')).toHaveValue('2028–29')
    } finally {
      release.resolve()
    }
    await expect(dialog).toBeHidden()
    await page.reload()
    await expect(page.getByRole('table').getByText('2028–29')).toBeVisible()
    await back.press('Enter')
    await expect(budgetHeading).toBeFocused()
    await expect(page).toHaveURL(url => url.searchParams.get('record') === agreement && url.searchParams.get('agency') === agency)
    await expect(setup).toHaveCount(0)
    await expect(addBudget).toBeEnabled()
    await addBudget.press('Enter')
    await page.keyboard.press('Escape')
    await expect(addBudget).toBeFocused()
    await addBudget.press('Enter')
    await setTitle('Lake budget', 'Budget du lac')
    await save.press('Enter')
    await expect(dialog.getByRole('alert')).toBeVisible()
    await dialog.getByRole('combobox').selectOption('2028')
    await save.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(exhausted).toBeVisible()
    await expect(addBudget).toBeDisabled()
    await expect(addLine).toBeDisabled()
    await expect(page.getByText(fr ? /Ajoutez une catégorie de coûts au volet/ : /Add a cost category to this agreement’s stream/)).toBeVisible()
    await expect(page).toHaveURL(url => /^R-/.test(url.searchParams.get('budget') ?? ''))
    const budgetUrl = page.url()
    const selectedBudget = new URL(budgetUrl).searchParams.get('budget')
    await link(fr ? 'Profil' : 'Profile').press('Enter')
    await configure.press('Enter')
    await expect(input('agreement-number')).toHaveValue('')
    const contextBudget = page.locator('select[id="context-budget"]')
    const saveTerms = button(fr ? 'Enregistrer le contexte de financement' : 'Save funding context')
    const budgetLabel = { label: fr ? 'Budget du lac' : 'Lake budget' }
    await contextBudget.selectOption(budgetLabel)
    await expect(page.getByText(fr ? /Aucun poste budgétaire/ : /No line items have been added/)).toBeVisible()
    await expect(openBudget).toBeVisible()
    await expect(saveTerms).toBeDisabled()
    await contextBudget.selectOption('')
    await expect(saveTerms).toBeEnabled()
    await expect(openBudget).toHaveCount(0)
    await contextBudget.selectOption(budgetLabel)
    await input('context-opensAt').fill('2028-03-01T00:00:00Z')
    await openBudget.press('Enter')
    await stay.press('Enter')
    await expect(input('context-opensAt')).toHaveValue('2028-03-01T00:00:00Z')
    await openBudget.press('Enter')
    await discard.press('Enter')
    await expect(budgetHeading).toBeFocused()
    await expect(page).toHaveURL(url => url.searchParams.get('budget') === selectedBudget && url.searchParams.get('section') === 'budget')
    const costs = link(fr ? 'Gérer les catégories de coûts du volet' : 'Manage stream cost categories')
    await fits()
    await costs.press('Enter')
    await expect(page).toHaveURL(url => url.searchParams.get('section') === 'cost-categories')
    await page.reload()
    await button(fr ? 'Ajouter une catégorie de coûts' : 'Add cost category').press('Enter')
    await setTitle('Travel', 'Voyages')
    await save.press('Enter')
    await expect(dialog).toBeHidden()
    await back.press('Enter')
    await expect(page).toHaveURL(budgetUrl)
    await expect(budgetHeading).toBeFocused()
    await expect(costs).toHaveCount(0)
    await addLine.press('Enter')
    await setTitle('Bus fare', 'Billet d’autobus')
    await input('funding-amount').fill(fr ? '123,45' : '123.45')
    await save.press('Enter')
    await expect(page.getByRole('table').getByText(fr ? 'Billet d’autobus' : 'Bus fare')).toBeVisible()
    await failRead()
    await page.reload()
    const total = page.locator('.budget-total dd')
    await expect(total).toHaveText(fr ? '123,45 $' : '$123.45')
    await expect(page.getByRole('table').getByText(fr ? 'Voyages' : 'Travel')).toBeVisible()
    await expect(error).toBeVisible()
    await expect(exhausted).toHaveCount(0)
    await link(fr ? 'Profil' : 'Profile').press('Enter')
    await configure.press('Enter')
    await expect(error).toBeVisible()
    await input('context-opensAt').fill('2028-04-01T00:00:00Z')
    await retry.press('Enter')
    await expect(input('context-opensAt')).toHaveValue('2028-04-01T00:00:00Z')
    await expect(error).toHaveCount(0)
    const budgets = page.locator('select[id="context-budget"]')
    await expect(budgets).toBeFocused()
    await budgets.selectOption({ label: fr ? 'Budget du lac' : 'Lake budget' })
    await expect(page.getByText((fr ? 'Exercice financier' : 'Fiscal year') + ' · 2028–29')).toBeVisible()
    await fits()
    await input('context-closesAt').fill('2029-04-01T00:00:00Z')
    const saveContext = button(fr ? 'Enregistrer le contexte de financement' : 'Save funding context')
    const contextWrite = () => page.waitForResponse(response => response.request().method() === 'PUT'
      && response.url().startsWith(api + '/contexts/') && response.ok())
    const firstContext = contextWrite()
    await saveContext.press('Enter')
    const saved = await (await firstContext).json()
    expect(saved.context.financial).toMatchObject([{ balance: { agreementValue: '123.45', periodStart: '2028-04' } }])
    await failRead()
    await page.reload()
    await configure.press('Enter')
    await expect(error).toBeVisible()
    await expect(input('context-closesAt')).toHaveValue('2029-04-01T00:00:00Z')
    await input('context-closesAt').fill('2029-05-01T00:00:00Z')
    const datesOnly = contextWrite()
    await saveContext.press('Enter')
    expect(await (await datesOnly).json()).toMatchObject({
      revision: 2, context: { closesAt: '2029-05-01T00:00:00Z', financial: saved.context.financial },
    })
    await grant('viewer')
    await page.goto(budgetUrl)
    await expect(total).toHaveText(fr ? '123,45 $' : '$123.45')
    await expect(addBudget).toHaveCount(0)
    await expect(addLine).toHaveCount(0)
    await expect(setup).toHaveCount(0)
    const catalogue = await (await page.request.get(api + '/catalogue')).json()
    expect(catalogue).toMatchObject({ revision: 6, records: expect.arrayContaining([
      expect.objectContaining({ kind: 'lineItem', amountCents: 12345 }),
    ]) })
    expect((await page.request.put(api + '/catalogue', { headers, data: {
      expectedRevision: catalogue.revision, records: catalogue.records.filter((item: { kind: string }) => item.kind !== 'lineItem'),
    } })).status()).toBe(403)
    const data = { year: 2029, label: '2029–30', periodStart: '2029-04' }
    for (const path of [api, admin + '/v1/business/agencies/1301']) {
      expect((await page.request.post(path + '/fiscal-years', { headers, data })).status()).toBe(403)
    }
    expect(await (await page.request.get(api + '/catalogue')).json()).toEqual(catalogue)
    expect(await (await page.request.get(api + '/fiscal-years')).json()).toHaveLength(1)
    expect(failedReads).toEqual(Array(3).fill(api + '/fiscal-years'))
    expect(failures).toEqual([])
  })
}
