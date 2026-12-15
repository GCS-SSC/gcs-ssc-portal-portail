import { expect, test } from '@playwright/test'
import { z } from 'zod'
import type { Page } from '@playwright/test'
import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import { pageUrl } from './page-url'

export async function reviewForecast(page: Page, origin: string, reference: string) {
  const url = origin + '/forms?agency=' + routeRecordId('agency', '1301') + '&view=other'
  const id = readRouteId('forecast', reference)
  const api = origin + '/v1/business/agencies/1301/submissions/'
  const row = page.getByRole('listitem').filter({ hasText: reference })
  const review = row.getByRole('button', { name: /Review submission|Examiner la soumission/ })
  const dialog = page.getByRole('dialog')
  const errors: string[] = []
  page.on('console', message => {
    if (message.type() === 'error' && !/server responded with a status of (403|409|503)/.test(message.text())) errors.push(message.text())
  })
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => errors.push(request.url()))
  await page.goto(pageUrl(url))
  await expect(page.getByRole('listitem').filter({ hasText: 'Financial agreement' })).toHaveCount(2)
  await expect(row).toContainText('Community Access Society')
  await expect(row).toContainText('Forecast')
  await expect(row).toContainText('Revision 1')
  const application = page.getByRole('listitem').filter({ hasText: routeRecordId('submission', '1314') })
  await application.getByRole('button', { name: /Review submission/ }).press('Enter')
  await expect(dialog).toContainText('Canadian non-profit organizations may apply.')
  await expect(dialog).toContainText('12 Example Street, Ottawa, ON')
  await expect(dialog).toContainText('2,500.00')
  await page.keyboard.press('Escape')
  await page.route(api + id + '?revision=1', route => route.fulfill({ status: 403, json: {} }), { times: 1 })
  await review.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('do not have permission')
  await expect(dialog).not.toContainText('Projet prêt.')
  await expect(dialog).not.toContainText('12 Example Street')
  await expect(dialog.locator('#submission-status-en')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(review).toBeFocused()
  await page.route(api + id + '?revision=1', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
  await review.press('Enter')
  await expect(dialog.getByRole('alert')).toBeFocused()
  await expect(dialog.locator('#submission-status-en')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Try again' }).press('Enter')
  await expect(dialog).toContainText(reference)
  await expect(dialog).toContainText('forecast-plan.pdf')
  await expect(dialog).toContainText('application/pdf')
  await expect(dialog).toContainText('25.00')
  await expect(dialog).toContainText('Projet prêt.')
  await expect(dialog).not.toContainText('"amounts"')
  const content = await dialog.innerText()
  expect(content.indexOf('forecast-plan.pdf')).toBeLessThan(content.indexOf('Projet prêt.'))
  await page.keyboard.press('Escape')
  await expect(review).toBeFocused()
  await review.press('Enter')
  await expect(dialog).toContainText('Projet prêt.')
  await dialog.getByRole('button', { name: 'Cancel' }).press('Enter')
  await expect(review).toBeFocused()

  const save = dialog.getByRole('button', { name: 'Save status' })
  await review.press('Enter')
  await dialog.locator('#submission-status-en').fill('Stale')
  await expect(save).toBeDisabled()
  await dialog.locator('#submission-status-fr').fill('Ancien')
  const status = { label: { en: 'In progress', fr: 'En cours' }, colour: 'blue', terminal: false }
  const other = await page.request.post(api + 'status', {
    headers: { origin }, data: { submissionId: id, revision: 1, expectedSequence: 0, expectedStatus: null, status },
  })
  expect(other.ok()).toBe(true)
  await save.press('Enter')
  await expect(dialog.getByRole('alert')).toBeFocused()
  await expect(save).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Reload submissions' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Submissions', exact: true })).toBeFocused()
  await expect(row).toContainText('In progress')
  await expect(review).toBeEnabled()
  await review.press('Enter')
  await expect(dialog.locator('#submission-status-en')).toHaveValue('In progress')
  await dialog.locator('#submission-status-en').fill('Checked')
  await page.route(api + 'status', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
  await page.route(api + id + '?revision=1', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
  await save.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('could not be confirmed')
  await expect(save).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Check status' }).press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('unchanged')
  await expect(dialog.locator('#submission-status-en')).toHaveValue('Checked')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto(pageUrl(url, 'fr'))
  await expect(row).toContainText('En cours')
  await page.reload()
  await expect(row).toContainText('Prévision')
  await review.press('Enter')
  await expect(dialog).toContainText('Projet prêt.')
  await expect(dialog).toContainText('25,00')
  await expect(dialog).toContainText('En cours')
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true)
  await page.screenshot({ animations: 'disabled', path: test.info().outputPath('receipt-review-fr.png') })
  await dialog.locator('#submission-status-en').fill('Verified')
  await dialog.locator('#submission-status-fr').fill('Vérifié')
  let writes = 0
  await page.route(api + 'status', async route => {
    writes++
    expect(route.request().postDataJSON().expectedSequence).toBe(0)
    expect(route.request().postDataJSON().expectedStatus).toEqual(status)
    expect((await route.fetch()).ok()).toBe(true)
    await route.fulfill({ status: 503, json: {} })
  })
  await dialog.getByRole('button', { name: 'Enregistrer le statut' }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Soumissions', exact: true })).toBeFocused()
  await expect(row).toContainText('Vérifié')
  await expect(page.getByText('Statut enregistré.', { exact: true })).toBeVisible()
  expect(writes).toBe(1)
  expect(errors).toEqual([])
}

const expenseDate = '2026-04-19'

export async function setClaimDate(page: Page, { origin, agreementId, agencyId, draft }: {
  origin: string; agreementId: string; agencyId: string; draft: string | null
}) {
  const draftId = readRouteId('draft', draft ?? '')
  if (!draftId) throw new Error('Expected a saved claim draft')
  const url = origin + '/v1/business/organizations/1305/agreements/' + agreementId + '/subjects/claim/drafts/' + draftId + '?agencyId=' + agencyId
  const current = await page.request.get(url)
  await expect(current).toBeOK()
  const { revision, publicationId, forms } = z.object({
    revision: z.number(), publicationId: z.string(),
    forms: z.array(z.object({ formId: z.string(), answers: z.record(z.string(), z.string()) })),
  }).parse(await current.json())
  const item = forms.find(form => form.answers.expenses)
  if (!item?.answers.expenses) throw new Error('Expected an expense answer')
  const answer = z.looseObject({ rows: z.array(z.looseObject({ description: z.string() })) }).parse(JSON.parse(item.answers.expenses))
  item.answers.expenses = JSON.stringify({
    ...answer, rows: answer.rows.map(row => row.description === 'Workshop materials' ? { ...row, claimDate: expenseDate } : row),
  })
  await expect(await page.request.put(url, {
    headers: { origin }, data: { expectedRevision: revision, publicationId, forms },
  })).toBeOK()
}

export async function reviewClaimDate(page: Page, origin: string, reference: string) {
  const url = origin + '/forms?agency=' + routeRecordId('agency', '1301') + '&view=other'
  for (const locale of ['en', 'fr'] as const) {
    const french = locale === 'fr'
    await page.setViewportSize({ width: french ? 375 : 1280, height: 850 })
    await page.goto(pageUrl(url, locale))
    const row = page.getByRole('listitem').filter({ hasText: reference })
    const review = row.getByRole('button', { name: /Review submission|Examiner la soumission/ })
    await review.press('Enter')
    const dialog = page.getByRole('dialog')
    const expense = dialog.getByRole('row').filter({ hasText: 'Workshop materials' })
    await expect(expense).toBeVisible()
    const view = dialog.getByRole('button', { name: french ? 'Voir' : 'View', exact: true })
    await expect(view).toBeVisible()
    await view.press('Enter')
    const details = dialog.locator('.survey-claim-row:visible')
    await expect(details).toContainText('Workshop materials')
    await expect(details).toContainText(french ? 'Date de la demande de remboursement' : 'Claim date')
    await expect(details.locator('time')).toHaveText(expenseDate)
    await expect(details.locator('time')).toHaveAttribute('datetime', expenseDate)
    await expect(details).toContainText(french ? '12,50' : '12.50')
    await page.keyboard.press('Escape')
    await expect(review).toBeFocused()
  }
  await page.setViewportSize({ width: 1280, height: 850 })
}
