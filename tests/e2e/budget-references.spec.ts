import { expect, test } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { monitor } from './helpers/application-rehearsal'
import { agreementCatalogue } from './helpers/funding-catalogue'
import { pageUrl } from './helpers/page-url'

for (const locale of ['en', 'fr'] as const) {
  test('agreement budget references reject invalid selections and retain valid fallback in ' + locale, async ({ page }) => {
    test.skip(!process.env.TEST_ADMIN_ORIGIN || !process.env.DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
    const fr = locale === 'fr'
    await page.setViewportSize({ width: fr ? 375 : 1280, height: 900 })
    const { api, allocate, catalogue, headers, read, records, agreement, budgetUrl, year } = await agreementCatalogue(page)
    const next = { year: 2029, label: '2029–30', periodStart: '2029-04' }
    await expect(await page.request.post(api + '/fiscal-years', { headers, data: next })).toBeOK()
    const budget = async (fiscalYear: number) => ({
      id: await allocate(), kind: 'budget', parentId: agreement, amountCents: null, fiscalYear,
      title: { en: 'Annual costs ' + fiscalYear, fr: 'Coûts annuels ' + fiscalYear },
    })
    const first = await budget(2028)
    const second = await budget(2029)
    await expect(await page.request.put(catalogue, {
      headers, data: { expectedRevision: 1, records: [...records, second, first], expectedFiscalYears: [year, next] },
    })).toBeOK()
    const before = await read()
    const errors = monitor(page)
    const url = pageUrl(budgetUrl, locale)
    const reference = routeRecordId('record', second.id)
    const valid = url + '&budget=' + reference
    const selected = (label: string) => page.getByRole('link', { name: label, exact: true })
    const missing = page.getByRole('heading', { name: fr ? '404 — Page introuvable' : '404 — Page not found' })
    const exit = page.getByRole('main').getByRole('link', { name: fr ? 'Catalogue de financement' : 'Funding catalogue', exact: true })
    const reads: string[] = []
    page.on('request', request => {
      if (request.url().startsWith(api)) reads.push(request.url())
    })
    const bare = new URL(url)
    bare.pathname += '/'
    bare.searchParams.delete('record')
    expect((await page.request.head(bare.href + '&budget')).status()).toBe(404)
    expect((await page.request.head(valid)).status()).toBe(200)
    for (const value of [second.id, routeRecordId('fiscalYear', second.id), 'R-!', '', reference + '&budget=' + reference]) {
      const invalid = url + '&budget=' + value
      expect((await page.goto(invalid))?.status()).toBe(404)
      await expect(missing).toBeVisible()
      expect((await page.reload())?.status()).toBe(404)
      await expect(missing).toBeVisible()
      await expect(exit).toBeVisible()
      await expect(page.locator('#agreement-budget-heading')).toHaveCount(0)
    }
    await page.locator('gcds-lang-toggle a').press('Enter')
    await expect(page.getByRole('heading', { name: fr ? '404 — Page not found' : '404 — Page introuvable' })).toBeVisible()
    expect(new URL(page.url()).searchParams.getAll('budget')).toEqual([reference, reference])
    expect(reads).toEqual([])
    await page.goBack()
    await expect(missing).toBeVisible()
    await exit.press('Enter')
    await expect(page).toHaveURL(destination => destination.searchParams.get('view') === 'catalogue' && !destination.searchParams.has('budget'))
    for (const address of [url, url + '&budget=' + routeRecordId('record', await allocate())]) {
      expect((await page.goto(address))?.status()).toBe(200)
      await expect(selected('2028–2029')).toHaveAttribute('aria-current', 'page')
      expect((await page.reload())?.status()).toBe(200)
      await expect(page.getByRole('region', { name: first.title[locale] })).toBeVisible()
    }
    await selected('2029–2030').press('Enter')
    await expect(page).toHaveURL(valid)
    expect((await page.goto(valid))?.status()).toBe(200)
    await expect(selected('2029–2030')).toHaveAttribute('aria-current', 'page')
    expect((await page.reload())?.status()).toBe(200)
    await expect(page.getByRole('region', { name: second.title[locale] })).toBeVisible()
    expect(await read()).toEqual(before)
    expect(errors.filter(error => !error.startsWith('404 ' + url) && !/status of 404/.test(error))).toEqual([])
  })
}

test('Back to an invalid budget protects an unsaved programme in the catalogue', async ({ page }) => {
  const { funding, read } = await agreementCatalogue(page)
  const before = await read()
  const invalid = pageUrl(funding + '&budget=bad')
  expect((await page.goto(invalid))?.status()).toBe(404)
  await page.getByRole('main').getByRole('link', { name: 'Funding catalogue', exact: true }).press('Enter')
  await page.getByRole('button', { name: 'Add record · Program' }).press('Enter')
  const title = page.locator('input#funding-title-en')
  await title.fill('Draft programme')
  await page.goBack()
  const discard = page.getByRole('button', { name: 'Discard changes' })
  await expect(discard).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(title).toHaveValue('Draft programme')
  await expect(page).toHaveURL(url => url.searchParams.get('view') === 'catalogue')
  await page.goBack()
  await discard.press('Enter')
  await expect(page).toHaveURL(invalid)
  await expect(page.getByRole('heading', { name: '404 — Page not found' })).toBeVisible()
  expect(await read()).toEqual(before)
})
