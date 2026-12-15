import { expect, test } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { button, monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD: password } = process.env
const identity = z.object({ id: z.string() })

for (const locale of ['en', 'fr'] as const) {
  test(`agreement budget conflict reloads current allocations before retry (${locale})`, async ({ page }) => {
    if (!origin || !password) throw new Error('Run with bun run test:e2e')
    const french = locale === 'fr'
    const errors = monitor(page)
    await page.setViewportSize({ width: french ? 360 : 1280, height: 900 })
    const headers = { origin }
    async function write(method: 'POST' | 'PUT', url: string, data: object): Promise<unknown> {
      const response = await page.request.fetch(url, { method, headers, data })
      await expect(response).toBeOK()
      return response.json()
    }
    await write('POST', origin + '/v1/auth/sign-in/email', { email: 'demo-admin@example.test', password })
    const agency = identity.parse(await write('POST', origin + '/v1/access/agencies', {
      source: 'manual', acronym: french ? 'ABF' : 'ABE', name: { en: 'Budget agency ' + locale, fr: 'Agence de budget ' + locale },
    }))
    const path = origin + '/v1/business/agencies/' + agency.id
    const allocate = async () => identity.parse(await write('POST', path + '/record-ids', {})).id
    const program = await allocate()
    const stream = await allocate()
    const agreement = await allocate()
    const budget = await allocate()
    const source = await allocate()
    const group = await allocate()
    const line = await allocate()
    const title = { en: 'Local travel', fr: 'Déplacements locaux' }
    const revised = { en: 'Regional travel', fr: 'Déplacements régionaux' }
    const record = (id: string, kind: string, parentId: string | null, en: string, fr: string) =>
      ({ id, kind, parentId, title: { en, fr }, amountCents: null })
    const shared = [
      { ...record(program, 'program', null, 'Workshops', 'Ateliers'), description: title },
      record(stream, 'stream', program, 'Outreach', 'Sensibilisation'),
      record(agreement, 'agreement', stream, 'Community visits', 'Visites communautaires'),
    ]
    const records = [
      ...shared, { ...record(budget, 'budget', agreement, 'First year', 'Première année'), fiscalYear: 2026 },
      record(source, 'streamCategory', stream, title.en, title.fr),
      { ...record(group, 'category', budget, title.en, title.fr), streamCategoryId: source },
      { ...record(line, 'lineItem', group, 'Rail', 'Train'), amountCents: 4500 },
    ]
    const year = { year: 2026, label: '2026–27', periodStart: '2026-04' }
    await write('POST', path + '/fiscal-years', year)
    await write('PUT', path + '/catalogue', { expectedRevision: 0, records: shared })
    await write('PUT', path + '/catalogue', { expectedRevision: 1, records, expectedFiscalYears: [year] })
    const profile = pageUrl(origin + '/funding?' + new URLSearchParams({
      agency: routeRecordId('agency', agency.id), record: routeRecordId('record', agreement),
    }), locale)
    const read = async () => (await (await page.request.get(path + '?context=' + agreement)).json()).selectedContext
    const open = button(page, french ? 'Configurer le contexte de financement' : 'Configure funding context')
    const opens = page.locator('gcds-input #context-opensAt')
    const select = page.locator('gcds-select #context-budget')
    const save = button(page, french ? 'Enregistrer le contexte de financement' : 'Save funding context')
    const contextUrl = path + '/contexts/' + agreement
    const budgetLink = page.getByRole('link', { name: 'Budget', exact: true })
    const stay = button(page.getByRole('dialog'), french ? 'Rester' : 'Stay')
    const number = page.locator('gcds-input #agreement-number')
    async function stayOnProfile() {
      await budgetLink.press('Enter')
      await expect(stay).toBeFocused()
      await stay.press('Enter')
      await expect(budgetLink).toBeFocused()
    }
    await page.goto(profile)
    await open.press('Enter')
    await opens.fill('2026-01-01T00:00:00Z')
    await page.locator('gcds-input #context-closesAt').fill('2099-01-01T00:00:00Z')
    await select.selectOption(budget)
    await expect(page.getByText(french ? 'Budget total · 45,00 CAD' : 'Total budget · CAD 45.00')).toBeVisible()
    await write('PUT', path + '/catalogue', {
      expectedRevision: 2, records: records.map(item =>
        item.id === line ? { ...item, amountCents: 4517 } : item.id === source ? { ...item, title: revised } : item),
    })
    const conflict = page.waitForResponse(contextUrl)
    await save.press('Enter')
    expect((await conflict).status()).toBe(409)
    expect(await read()).toBeNull()
    const error = page.locator('gcds-error-message')
    await expect(error).toContainText(french ? 'La fiche a changé' : 'The record has changed')
    await page.keyboard.press('Tab')
    const reload = button(page, french ? 'Recharger les fiches' : 'Reload records')
    await expect(reload).toBeFocused()
    await expect(save).toBeDisabled()
    await page.route(french ? path + '?browse=*' : path + '/catalogue?view=*', route => route.fulfill({ status: 503 }), { times: 1 })
    await reload.press('Enter')
    await expect(error).toContainText(french ? 'Impossible de terminer la demande' : 'The request could not be completed')
    await expect(save).toBeDisabled()
    await stayOnProfile()
    async function verifyPending(action: typeof save, url: string) {
      const waiting = Promise.withResolvers<void>()
      const release = Promise.withResolvers<void>()
      await page.route(url, async route => {
        waiting.resolve()
        await release.promise
        await route.continue()
      }, { times: 1 })
      await action.press('Enter')
      await waiting.promise
      try {
        await opens.focus()
        await expect.soft(opens).not.toBeFocused()
      } finally {
        release.resolve()
      }
    }
    await verifyPending(reload, path + '/catalogue?view=*')
    await expect(page.getByText(french ? /Fiches rechargées/ : /Records reloaded/)).toBeVisible()
    await expect(page.getByText(french ? 'Budget total · 45,17 CAD' : 'Total budget · CAD 45.17')).toBeVisible()
    await expect(opens).toHaveValue('2026-01-01T00:00:00Z')
    await expect(select).toHaveValue(budget)
    expect(await read()).toBeNull()
    await stayOnProfile()
    await opens.fill('')
    await save.press('Enter')
    await expect(opens).toBeFocused()
    await opens.fill('2026-01-01T00:00:00Z')
    await number.fill('  VISITS-26  ')
    const failedSave = Promise.withResolvers<void>()
    await page.route(contextUrl, async route => {
      await failedSave.promise
      await route.fulfill({ status: 503 })
    }, { times: 1 })
    await save.press('Enter')
    await expect(save).toBeDisabled()
    await budgetLink.press('Enter')
    await expect(page).toHaveURL(profile)
    await expect(page.getByRole('dialog')).toHaveCount(0)
    failedSave.resolve()
    await expect(error).toContainText(french ? 'Impossible de terminer la demande' : 'The request could not be completed')
    await stayOnProfile()
    const toggle = page.locator('gcds-lang-toggle a')
    await toggle.press('Enter')
    await expect(page).toHaveURL(pageUrl(profile, french ? 'en' : 'fr'))
    await expect(select).toHaveValue(budget)
    await expect(opens).toHaveValue('2026-01-01T00:00:00Z')
    await expect(number).toHaveValue('  VISITS-26  ')
    await toggle.press('Enter')
    await expect(page).toHaveURL(profile)
    expect(await read()).toBeNull()
    const refresh = Promise.withResolvers<void>()
    await page.route(path + '?browse=*', async route => {
      await refresh.promise
      if (french) await route.fulfill({ status: 503 })
      else await route.continue()
    }, { times: 1 })
    const summary = page.waitForResponse(path + '?browse=*')
    await verifyPending(save, contextUrl)
    const savedMessage = page.getByText(french ? 'Contexte de financement enregistré.' : 'Funding context saved.')
    await expect(savedMessage).toBeVisible()
    await expect(number).toHaveValue('VISITS-26')
    await number.fill('NEXT')
    await expect(savedMessage).toBeHidden()
    refresh.resolve()
    expect((await summary).status()).toBe(french ? 503 : 200)
    if (french) await expect(error).toContainText('Impossible de terminer la demande')
    await expect(page.getByRole('table').getByText('2026-01-01T00:00:00Z')).toBeVisible()
    await expect(number).toHaveValue('NEXT')
    await number.fill('VISITS-26')
    await budgetLink.press('Enter')
    await expect(page.getByRole('heading', { name: 'Budget', exact: true })).toBeFocused()
    await page.goBack()
    await open.press('Enter')
    await expect(opens).toHaveValue('2026-01-01T00:00:00Z')
    if (french) {
      await reload.press('Enter')
      await expect(error).toHaveCount(0)
    }
    await page.reload()
    await open.press('Enter')
    await expect(opens).toHaveValue('2026-01-01T00:00:00Z')
    const categoryId = 'category-' + group
    const subsectionId = 'section-' + line
    const saved = await read()
    expect(saved).toMatchObject({ revision: 1, context: { agreementNumber: 'VISITS-26', financial: [{
      fiscalYearId: budget, lines: [{ categoryId, subsectionId, budgetLineItemId: line }],
      balance: { agreementValue: '45.17', categories: [{ id: categoryId, label: revised,
        subsections: [{ id: subsectionId, allocatedAmount: '45.17' }] }] },
    }] } })
    const revisedDate = '2026-02-01T00:00:00Z'
    await write('PUT', contextUrl, { expectedRevision: 1, context: { ...saved.context, opensAt: revisedDate } })
    await select.selectOption(budget)
    await stayOnProfile()
    await expect(select).toHaveValue(budget)
    await save.press('Enter')
    await expect(reload).toBeVisible()
    await reload.press('Enter')
    await expect(opens).toHaveValue(revisedDate)
    await expect(select).toHaveValue('')
    await budgetLink.press('Enter')
    await expect(page.getByText(revised[locale], { exact: true })).toBeVisible()
    await expect(page.locator('.budget-total dd')).toContainText(french ? '45,17' : '45.17')
    expect(await read()).toMatchObject({ revision: 2, context: { opensAt: revisedDate, financial: saved.context.financial } })
    expect(errors.filter(message => message !== '409 ' + contextUrl && !message.startsWith('503 ' + path)
      && !/status of (409|503)/.test(message))).toEqual([])
  })
}
