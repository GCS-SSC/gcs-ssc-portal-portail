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
    await write('POST', path + '/fiscal-years', { year: 2026, label: '2026–27', periodStart: '2026-04' })
    await write('PUT', path + '/catalogue', { expectedRevision: 0, records: shared })
    await write('PUT', path + '/catalogue', { expectedRevision: 1, records })
    const profile = pageUrl(origin + '/funding?' + new URLSearchParams({
      agency: routeRecordId('agency', agency.id), record: routeRecordId('record', agreement),
    }), locale)
    const read = async () => (await (await page.request.get(path + '?context=' + agreement)).json()).selectedContext
    const open = button(page, french ? 'Configurer le contexte de financement' : 'Configure funding context')
    const opens = page.locator('gcds-input #context-opensAt')
    const select = page.locator('gcds-select #context-budget')
    const save = button(page, french ? 'Enregistrer le contexte de financement' : 'Save funding context')
    const contextUrl = path + '/contexts/' + agreement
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
    await reload.press('Enter')
    await expect(page.getByText(french ? /Fiches rechargées/ : /Records reloaded/)).toBeVisible()
    await expect(page.getByText(french ? 'Budget total · 45,17 CAD' : 'Total budget · CAD 45.17')).toBeVisible()
    await expect(opens).toHaveValue('2026-01-01T00:00:00Z')
    await expect(select).toHaveValue(budget)
    expect(await read()).toBeNull()
    await save.press('Enter')
    await expect(page.getByText(french ? 'Contexte de financement enregistré.' : 'Funding context saved.')).toBeVisible()
    await page.reload()
    await open.press('Enter')
    await expect(opens).toHaveValue('2026-01-01T00:00:00Z')
    const categoryId = 'category-' + group
    const subsectionId = 'section-' + line
    const saved = await read()
    expect(saved).toMatchObject({ revision: 1, context: { financial: [{
      fiscalYearId: budget, lines: [{ categoryId, subsectionId, budgetLineItemId: line }],
      balance: { agreementValue: '45.17', categories: [{ id: categoryId, label: revised,
        subsections: [{ id: subsectionId, allocatedAmount: '45.17' }] }] },
    }] } })
    const revisedDate = '2026-02-01T00:00:00Z'
    await write('PUT', contextUrl, { expectedRevision: 1, context: { ...saved.context, opensAt: revisedDate } })
    await select.selectOption(budget)
    await save.press('Enter')
    await expect(reload).toBeVisible()
    await reload.press('Enter')
    await expect(opens).toHaveValue(revisedDate)
    await page.getByRole('link', { name: 'Budget', exact: true }).press('Enter')
    await expect(page.getByText(revised[locale], { exact: true })).toBeVisible()
    await expect(page.locator('.budget-total dd')).toContainText(french ? '45,17' : '45.17')
    expect(await read()).toMatchObject({ revision: 2, context: { opensAt: revisedDate, financial: saved.context.financial } })
    expect(errors.filter(message => message !== '409 ' + contextUrl && !message.startsWith('503 ' + path)
      && !/status of (409|503)/.test(message))).toEqual([])
  })
}
