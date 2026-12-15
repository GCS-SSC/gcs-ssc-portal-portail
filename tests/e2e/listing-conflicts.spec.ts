import { expect, test as base } from '@playwright/test'
import type { Page } from '@playwright/test'
import { z } from 'zod'
import { publishedOpportunity } from './helpers/opportunity-operations'
import { pageUrl } from './helpers/page-url'
import { saveTask } from './helpers/admin-opportunity'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const fields = (page: Page) => page.locator('.listing-form').getByRole('textbox')
const reload = 'Reload latest version and keep my edits'
const save = 'Save and return'
const frenchSave = 'Enregistrer et revenir'
const frenchReload = 'Recharger la dernière version et conserver mes modifications'

type Listing = { url: string; grant: (role: 'editor' | 'viewer') => Promise<void> }
const test = base.extend<{ colleague: Page; listing: Listing }>({
  colleague: async ({ browser }, use) => {
    const colleague = await browser.newPage()
    await use(colleague)
    await colleague.close()
  },
  listing: async ({ page, browser, colleague }, use) => {
    const applicant = await browser.newPage()
    const { overview, endpoint, id } = await publishedOpportunity(page, applicant)
    const origin = new URL(overview).origin
    const headers = { origin }
    const data = { email: 'editor-' + id + '@example.test', password: process.env.DEMO_PASSWORD }
    const created = await page.request.post(origin + '/v1/access/accounts', { headers, data: { ...data, name: 'Listing editor' } })
    await expect(created).toBeOK()
    const account = z.object({ id: z.string() }).parse(await created.json())
    async function grant(role: 'editor' | 'viewer') {
      const response = await page.request.put(origin + '/v1/access/grants', {
        headers, data: { agencyId: '1301', userId: account.id, role },
      })
      await expect(response).toBeOK()
    }
    await grant('editor')
    await expect(colleague.request.post(origin + '/v1/auth/sign-in/email', { headers, data })).resolves.toBeOK()
    const live = async () => (await applicant.request.get(endpoint + '/publication')).json()
    const pin = await live()
    expect(pin).toMatchObject({ contextRevision: 1 })
    const failures: string[] = []
    for (const editor of [page, colleague]) {
      editor.on('pageerror', error => failures.push(error.message))
      editor.on('console', message => {
        if (message.type() === 'error' && !/Failed to load resource.*(403|409|503)/.test(message.text())) failures.push(message.text())
      })
      editor.on('response', response => {
        if (response.status() < 400) return
        if (![403, 409, 503].includes(response.status()) || !response.url().endsWith('/opportunities')) failures.push(response.url())
      })
    }
    await use({ url: overview + '&section=listing&task=', grant })
    expect(failures).toEqual([])
    expect(await live()).toEqual(pin)
    await applicant.close()
  },
})

async function stale(page: Page, action = save) {
  const response = page.waitForResponse(item => item.url().endsWith('/opportunities') && item.request().method() === 'PUT')
  await button(page, action).press('Enter')
  expect((await response).status()).toBe(409)
  await expect(page.locator('.listing-form [role=alert]').first()).toBeFocused()
}

test('P7 · retry a failed read, revalidate merged dates and resolve a second conflict', async ({ page, colleague, listing }) => {
  const opening = '2030-02-01T00:00:00Z'
  const closing = '2030-01-01T00:00:00Z'
  const correction = '2030-04-01T00:00:00Z'
  const competing = '2030-03-01T00:00:00Z'
  await page.goto(listing.url + 'closesAt')
  await fields(page).nth(1).fill(closing)
  await colleague.goto(listing.url + 'opensAt')
  await fields(colleague).first().fill(opening)
  await saveTask(colleague, 'Opening date and time')
  await stale(page)
  await page.route('**/v1/business/agencies/*/opportunities', route => route.fulfill({ status: 503 }), { times: 1 })
  await button(page, reload).press('Enter')
  await expect(page.getByText(/The request could not be completed/)).toBeVisible()
  await expect(button(page, save)).toBeDisabled()
  await expect(fields(page).nth(1)).toHaveValue(closing)
  await button(page, reload).press('Enter')
  await expect(fields(page).first()).toHaveValue(opening)
  await expect(fields(page).nth(1)).toHaveValue(closing)
  await button(page, save).press('Enter')
  await expect(page.locator('a[href="#listing-closesAt"]')).toBeVisible()
  await fields(page).nth(1).fill(correction)
  await colleague.locator('#listing-task-closesAt').press('Enter')
  await fields(colleague).nth(1).fill(competing)
  await saveTask(colleague, 'Closing date and time')
  await stale(page)
  await button(page, reload).press('Enter')
  await expect(page.getByRole('heading', { name: 'Choose which changes to keep' })).toBeFocused()
  await expect(page.getByText(correction, { exact: true })).toBeVisible()
  await expect(page.getByText(competing, { exact: true })).toBeVisible()
  await expect(button(page, save)).toBeDisabled()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Keep my changes')).toBeFocused()
  await page.keyboard.press('Enter')
  const committed = page.waitForResponse(item => item.url().endsWith('/opportunities') && item.request().method() === 'PUT')
  await saveTask(page, 'Closing date and time')
  expect(await (await committed).json()).toMatchObject({ revision: 4, context: { opensAt: opening, closesAt: correction } })
  await page.reload()
  await page.locator('#listing-task-opensAt').press('Enter')
  await expect(fields(page).first()).toHaveValue(opening)
  await expect(fields(page).nth(1)).toHaveValue(correction)
})

test('P7 · reconcile French and English text, then discard a conflicting edit from review', async ({ page, colleague, listing }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  await page.goto(pageUrl(listing.url + 'summary&returnTo=review', 'fr'))
  await fields(page).nth(1).fill('Ateliers pour tous')
  await colleague.goto(listing.url + 'summary')
  await fields(colleague).first().fill('Community workshops')
  await saveTask(colleague, 'Short description')
  await stale(page, frenchSave)
  await button(page, frenchReload).press('Enter')
  await expect(fields(page).first()).toHaveValue('Community workshops')
  await button(page, frenchSave).press('Enter')
  const opener = page.locator('#listing-task-summary')
  await expect(opener).toBeFocused()
  await page.reload()
  await opener.press('Enter')
  await expect(fields(page).nth(1)).toHaveValue('Ateliers pour tous')
  await fields(page).nth(1).fill('Ateliers en famille')
  await colleague.goto(listing.url + 'summary')
  await fields(colleague).nth(1).fill('Ateliers gratuits')
  await saveTask(colleague, 'Short description')
  await stale(page, frenchSave)
  await button(page, frenchReload).press('Enter')
  await expect(page.getByRole('heading', { name: 'Choisir les modifications à conserver' })).toBeFocused()
  await expect(page.getByText('Ateliers gratuits', { exact: true })).toBeVisible()
  await expect(page.getByText('Ateliers en famille', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const writes: string[] = []
  page.on('request', request => { if (request.method() === 'PUT') writes.push(request.url()) })
  await button(page, 'Conserver mes modifications').press('Enter')
  await button(page, 'Annuler').press('Enter')
  await page.getByRole('dialog').press('Escape')
  await expect(fields(page).nth(1)).toHaveValue('Ateliers en famille')
  await button(page, 'Annuler').press('Enter')
  await button(page, 'Abandonner les modifications').press('Enter')
  await expect(opener).toBeFocused()
  await expect(page.getByText('Ateliers gratuits', { exact: true })).toBeVisible()
  await expect(page.getByText('Modifications enregistrées.')).toHaveCount(0)
  expect(writes).toEqual([])
})

test('P7 · choose instructions and an ordered link list separately', async ({ page, colleague, listing }) => {
  await page.goto(listing.url + 'instructions')
  await fields(page).first().fill('Send the schedule.')
  await button(page, 'Remove link 1').press('Enter')
  await colleague.goto(listing.url + 'instructions')
  await fields(colleague).first().fill('Send the agenda.')
  await fields(colleague).nth(1).fill('Envoyez le calendrier.')
  await fields(colleague).last().fill('https://example.test/guide')
  await saveTask(colleague, 'How to apply')
  await stale(page)
  await button(page, reload).press('Enter')
  await expect(page.getByText('How to apply — English', { exact: true })).toBeVisible()
  await button(page, 'Keep my changes').press('Enter')
  await expect(page.getByRole('heading', { name: 'Choose which changes to keep' })).toBeFocused()
  await expect(button(page, save)).toBeDisabled()
  await expect(page.getByText('Not provided', { exact: true })).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'https://example.test/guide' })).toContainText('Guide des ateliers')
  await button(page, 'Use saved version').press('Enter')
  await saveTask(page, 'How to apply')
  await page.reload()
  await page.locator('#listing-task-instructions').press('Enter')
  await expect(fields(page).first()).toHaveValue('Send the schedule.')
  await expect(fields(page).nth(1)).toHaveValue('Envoyez le calendrier.')
  await expect(fields(page).last()).toHaveValue('https://example.test/guide')
})

test('P7 · a stale skip needs a choice before clearing the new supporting information', async ({ page, colleague, listing }) => {
  await page.goto(listing.url + 'support&returnTo=review')
  await expect(button(page, 'Skip supporting information')).toBeVisible()
  await colleague.goto(listing.url + 'support')
  await fields(colleague).first().fill('Bring a schedule.')
  await saveTask(colleague, 'Supporting information')
  await stale(page, 'Skip supporting information')
  await button(page, reload).press('Enter')
  await expect(page.getByText('Skipped', { exact: true })).toBeVisible()
  await expect(page.getByText('Bring a schedule.', { exact: true })).toBeVisible()
  await expect(button(page, save)).toBeDisabled()
  await button(page, 'Keep my changes').press('Enter')
  await expect(button(page, 'Add supporting information')).toBeVisible()
  const submit = button(page, save)
  await expect(submit).toBeEnabled()
  await submit.focus()
  await expect(submit).toBeFocused()
  const saved = page.waitForResponse(response => response.url().endsWith('/opportunities') && response.request().method() === 'PUT')
  await page.keyboard.press('Enter')
  expect((await saved).status()).toBe(200)
  await expect(page.locator('#listing-task-support')).toBeFocused()
  await page.reload()
  await expect(page.getByText('Skipped', { exact: true })).toBeVisible()
  await expect(page.getByText('Bring a schedule.', { exact: true })).toHaveCount(0)
})

test('P7 · enforce the latest award range and recheck write access on retry', async ({ page, colleague, listing }) => {
  await colleague.goto(listing.url + 'maximumCents')
  await fields(colleague).fill('70000')
  await page.goto(listing.url + 'totalCents')
  await fields(page).fill('60000')
  await saveTask(page, 'Total funding available (CAD)')
  await stale(colleague)
  await button(colleague, reload).press('Enter')
  await expect(button(colleague, save)).toBeEnabled()
  await button(colleague, save).press('Enter')
  await expect(fields(colleague)).toHaveAttribute('aria-invalid', 'true')
  await fields(colleague).fill('55000.50')
  await listing.grant('viewer')
  await button(colleague, save).press('Enter')
  await expect(colleague.getByText('You do not have permission to perform this action.')).toBeVisible()
  await expect(fields(colleague)).toHaveValue('55000.50')
  await listing.grant('editor')
  await saveTask(colleague, 'Maximum per application (CAD)')
  await page.reload()
  await page.locator('#listing-task-maximumCents').press('Enter')
  await expect(fields(page)).toHaveValue('55000.50')
  await button(page, 'Cancel').press('Enter')
  await page.locator('#listing-task-totalCents').press('Enter')
  await expect(fields(page)).toHaveValue('60000.00')
})

test('P7 · compare complete objective lists and return to the latest checklist without saving', async ({ page, colleague, listing }) => {
  await page.goto(listing.url + 'objectives')
  await fields(page).first().fill('Run a science fair.')
  await colleague.goto(listing.url + 'objectives')
  await button(colleague, 'Add Objectives').press('Enter')
  await fields(colleague).nth(2).fill('Visit schools.')
  await fields(colleague).nth(3).fill('Visiter les écoles.')
  await saveTask(colleague, 'Objectives')
  await stale(page)
  await button(page, reload).press('Enter')
  const versions = page.getByRole('region', { name: 'Choose which changes to keep' }).getByRole('list')
  await expect(versions.first().getByRole('listitem')).toHaveCount(1)
  await expect(versions.last().getByRole('listitem')).toHaveCount(2)
  await expect(versions.first()).toContainText('Run a science fair.')
  await expect(versions.last()).toContainText('Visiter les écoles.')
  const writes: string[] = []
  page.on('request', request => { if (request.method() === 'PUT') writes.push(request.url()) })
  await button(page, 'Cancel').press('Enter')
  await button(page, 'Discard changes').press('Enter')
  const opener = page.locator('#listing-task-objectives')
  await expect(opener).toBeFocused()
  await opener.press('Enter')
  await expect(fields(page)).toHaveCount(4)
  await expect(fields(page).last()).toHaveValue('Visiter les écoles.')
  expect(writes).toEqual([])
})

test('P7 · keep a saved funding organization outside the current editor’s directory', async ({ page, colleague, listing }) => {
  const origin = new URL(listing.url).origin
  const headers = { origin }
  const create = async (acronym: string) => {
    const response = await page.request.post(origin + '/v1/access/agencies', { headers, data: {
      acronym, source: 'manual', name: { en: 'Community fund ' + acronym, fr: 'Fonds communautaire ' + acronym },
    } })
    await expect(response).toBeOK()
    return z.object({ id: z.string() }).parse(await response.json()).id
  }
  const local = await create('CFL')
  const remote = await create('CFR')
  const session = await (await colleague.request.get(origin + '/v1/auth/get-session')).json()
  await expect(await page.request.put(origin + '/v1/access/grants', {
    headers, data: { agencyId: local, userId: session.user.id, role: 'viewer' },
  })).toBeOK()
  await colleague.goto(listing.url + 'funder&returnTo=review')
  const funder = colleague.locator('select#listing-funder')
  await funder.selectOption(local)
  await expect(funder.locator('option[value="' + remote + '"]')).toHaveCount(0)
  await page.goto(listing.url + 'funder')
  await page.locator('select#listing-funder').selectOption(remote)
  await saveTask(page, 'Funding organization')
  await stale(colleague)
  await button(colleague, reload).press('Enter')
  await expect(colleague.getByText(/Community fund CFR/)).toBeVisible()
  const writes: string[] = []
  colleague.on('request', request => { if (request.method() === 'PUT') writes.push(request.url()) })
  await button(colleague, 'Use saved version').press('Enter')
  await expect(colleague.locator('#listing-task-funder')).toBeFocused()
  await expect(colleague.getByText('Community fund CFR', { exact: true })).toBeVisible()
  await colleague.reload()
  await expect(colleague.getByText('Community fund CFR', { exact: true })).toBeVisible()
  expect(writes).toEqual([])
})

test('P7 · a language change reformats only the saved amount in a conflict', async ({ page, colleague, listing }) => {
  await colleague.goto(listing.url + 'maximumCents')
  await fields(colleague).fill('33445.8')
  await page.goto(listing.url + 'maximumCents')
  await fields(page).fill('32123.4')
  await saveTask(page, 'Maximum per application (CAD)')
  await stale(colleague)
  await button(colleague, reload).press('Enter')
  await expect(colleague.getByText('32123.40', { exact: true })).toBeVisible()
  await colleague.getByRole('link', { name: 'Français' }).press('Enter')
  await expect(colleague.getByText('32123,40', { exact: true })).toBeVisible()
  await expect(colleague.getByText('33445.8', { exact: true })).toBeVisible()
  await button(colleague, 'Utiliser la version enregistrée').press('Enter')
  await expect(fields(colleague)).toHaveValue('32123,40')
  await button(colleague, 'Annuler').press('Enter')
  await expect(colleague.locator('#listing-task-maximumCents')).toBeFocused()
})

test('P7 · a language change keeps discard protection on a listing draft', async ({ page, listing }) => {
  await page.goto(listing.url + 'summary')
  const summary = fields(page).first()
  await summary.fill('Before changing languages')
  await page.locator('gcds-lang-toggle a').press('Enter')
  const cancel = button(page, 'Annuler')
  await expect(cancel).toBeVisible()
  await expect(summary).toHaveValue('Before changing languages')
  await cancel.press('Enter')
  await expect(button(page, 'Rester')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(summary).toHaveValue('Before changing languages')
  await cancel.press('Enter')
  await button(page, 'Abandonner les modifications').press('Enter')
  await expect(page.locator('#listing-task-summary')).toBeFocused()
  await page.locator('#listing-task-summary').press('Enter')
  await expect(summary).not.toHaveValue('Before changing languages')
})

test('P7 · a delayed save keeps the submitted listing amount fixed', async ({ page, listing }) => {
  await page.goto(listing.url + 'maximumCents')
  const amount = page.locator('input#listing-amount')
  await amount.fill('32123.41')
  const release = Promise.withResolvers<void>()
  await page.route('**/v1/business/agencies/*/opportunities', async route => {
    await release.promise
    await route.continue()
  }, { times: 1 })
  const writing = page.waitForRequest(request => request.url().endsWith('/opportunities') && request.method() === 'PUT')
  await button(page, save).press('Enter')
  await writing
  try {
    await amount.focus()
    await expect.soft(amount).not.toBeFocused()
    await page.keyboard.type('7')
    await expect.soft(amount).toHaveValue('32123.41')
  } finally {
    release.resolve()
  }
  await expect(page.locator('#listing-task-maximumCents')).toBeFocused()
  await page.reload()
  await page.locator('#listing-task-maximumCents').press('Enter')
  await expect(amount).toHaveValue('32123.41')
})
