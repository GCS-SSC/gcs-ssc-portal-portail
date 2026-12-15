import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { button, monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: admin, TEST_PORTAL_ORIGIN: portal, DEMO_PASSWORD: password } = process.env
if (!admin || !portal || !password) throw new Error('Run with the seeded PostgreSQL browser harness.')
const headers = { origin: admin }
const id = z.string().regex(/^[1-9]\d*$/)
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const dates = { opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z' }
const answer = 'Le sentier est ouvert au public.'

async function login(request: APIRequestContext, origin: string, email: string) {
  const response = await request.post(origin + '/v1/auth/sign-in/email', { headers: { origin }, data: { email, password } })
  await expect(response).toBeOK()
  return z.object({ user: z.object({ id: z.string() }) }).parse(await response.json()).user.id
}

async function delegate(page: Page, viewer: APIRequestContext, suffix: string) {
  await login(page.request, headers.origin, 'demo-admin@example.test')
  await page.goto(pageUrl(admin + '/access'))
  await link(page, 'Create funding agency').press('Enter')
  const acronym = 'TF-' + suffix
  await page.locator('input#access-agency-acronym').fill(acronym)
  await page.locator('input#access-agency-en').fill('Trail Fund ' + suffix)
  await page.locator('input#access-agency-fr').fill('Fonds des sentiers ' + suffix)
  const created = page.waitForResponse(response => response.url() === admin + '/v1/access/agencies' && response.status() === 201)
  await button(page, 'Create funding agency').press('Enter')
  const { id: agencyId } = z.object({ id, source: z.literal('manual') }).parse(await (await created).json())
  await expect(page.getByText('Funding agency created.')).toBeVisible()
  for (const role of ['editor', 'viewer']) {
    const data = { email: role + '-' + suffix + '@example.test', name: 'Trail ' + role + ' ' + suffix, password }
    const account = await page.request.post(admin + '/v1/access/accounts', { headers, data })
    await expect(account).toBeOK()
    const userId = z.object({ id: z.string() }).parse(await account.json()).id
    await expect(await page.request.put(admin + '/v1/access/grants', { headers, data: { userId, role, agencyId } })).toBeOK()
  }
  await page.context().clearCookies()
  await login(page.request, headers.origin, 'editor-' + suffix + '@example.test')
  await login(viewer, headers.origin, 'viewer-' + suffix + '@example.test')
  await page.goto(pageUrl(admin + '/home'))
  await link(page, acronym).press('Enter')
  await expect(page).toHaveURL(url => url.searchParams.get('agency') === routeRecordId('agency', agencyId))
  await page.locator('.funding-tasks').getByRole('link', { name: 'Funding', exact: true }).press('Enter')
  return agencyId
}

async function createRecord(page: Page, kind: 'Program' | 'Stream' | 'Agreement', french: string, suffix: string) {
  const name = 'Trail ' + kind + ' ' + suffix
  const dialog = page.getByRole('dialog')
  await button(page, 'Add record · ' + kind).press('Enter')
  await expect(dialog.getByRole('textbox', { name: 'English title' })).toBeFocused()
  await dialog.getByRole('textbox', { name: 'English title' }).fill(name)
  await dialog.getByRole('textbox', { name: 'French title' }).fill(french + ' ' + suffix)
  if (kind === 'Program') {
    await dialog.getByRole('textbox', { name: 'English description' }).fill('Maintain local trails.')
    await dialog.getByRole('textbox', { name: 'French description' }).fill('Entretenir les sentiers locaux.')
  }
  await button(dialog, 'Save record').press('Enter')
  await expect(dialog).toBeHidden()
  if (kind !== 'Program') await link(page, name).press('Enter')
  const heading = page.getByRole('heading', { name, level: 1 })
  await expect(heading).toBeVisible()
  const recordId = id.parse(readRouteId('record', new URL(page.url()).searchParams.get('record')))
  await page.reload()
  await expect(heading).toBeVisible()
  return recordId
}

async function publish(page: Page, agencyPath: string, agreementId: string, suffix: string) {
  await button(page, 'Configure funding context').press('Enter')
  await page.locator('input#context-opensAt').fill(dates.opensAt)
  await page.locator('input#context-closesAt').fill(dates.closesAt)
  await button(page, 'Save funding context').press('Enter')
  await expect(page.getByText('Funding context saved.')).toBeVisible()
  await link(page, 'Forms').press('Enter')
  await link(page, 'Publish forms').press('Enter')
  await button(page, 'Create form').press('Enter')
  const title = 'Trail report ' + suffix
  await page.getByRole('textbox', { name: 'Form title in English' }).fill(title)
  await page.getByRole('textbox', { name: 'Form title in French' }).fill('Rapport du sentier ' + suffix)
  await button(page, 'Add a new section').press('Enter')
  await page.locator('input#section-en').fill('Progress')
  await page.locator('input#section-fr').fill('Progrès')
  await button(page, 'Add a new question').press('Enter')
  await page.locator('input#prompt-en').fill('Work completed')
  await page.locator('input#prompt-fr').fill('Travaux terminés')
  await page.locator('input#optional-no').press('Space')
  await button(page, 'Save and continue').press('Enter')
  await page.getByRole('radio', { name: 'Short answer', exact: true }).press('Space')
  await button(page, 'Save and continue').press('Enter')
  await button(page, 'Save and go back').press('Enter')
  await button(page, 'Save draft').press('Enter')
  await expect(page.getByText('Form revision saved.')).toBeVisible()
  const formId = id.parse(readRouteId('form', new URL(page.url()).pathname.split('/').at(-1)))
  await page.reload()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await page.locator('gcds-breadcrumbs').getByRole('link', { name: 'Forms' }).press('Enter')
  await page.locator('select#publication-organization').selectOption('1305')
  await page.locator('select#publication-form').selectOption(formId)
  await button(page, 'Add form revision').click()
  const publishBundle = button(page, 'Publish bundle')
  const dialog = page.getByRole('dialog')
  await expect(publishBundle).toBeEnabled()
  await publishBundle.press('Enter')
  await expect(dialog).toContainText('Community Access Society')
  await expect(dialog).toContainText(title + ' · Revision 1')
  await page.keyboard.press('Escape')
  await expect(publishBundle).toBeFocused()
  const history = async () => (await page.request.get(agencyPath + '?context=' + agreementId)).json()
  expect(await history()).toMatchObject({ publications: [] })
  await publishBundle.press('Enter')
  await button(dialog, 'Publish bundle').press('Enter')
  await expect(page.getByText('Published in Portal.')).toBeVisible()
  const saved = z.object({ publications: z.tuple([z.object({ publicationId: id })]) }).parse(await history())
  await link(page, 'Back to agreement forms').press('Enter')
  await expect(page.getByRole('row').filter({ hasText: title })).toContainText(routeRecordId('form', formId))
  return { formId, publicationId: saved.publications[0].publicationId }
}

test('a new agency editor publishes the first agreement questionnaire and reviews its Portal receipt', async ({ page, browser, request }) => {
  const suffix = nanoid(7).toLowerCase()
  const errors = monitor(page)
  const agencyId = await delegate(page, request, suffix)
  const agencyPath = admin + '/v1/business/agencies/' + agencyId
  const add = button(page, 'Add record · Program')
  await add.press('Enter')
  await button(page.getByRole('dialog'), 'Save record').press('Enter')
  await expect(page.getByRole('dialog').getByText('Enter a title of 1 to 120 characters.').first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(add).toBeFocused()
  expect(await (await request.get(agencyPath + '/catalogue')).json()).toEqual({ revision: 0, records: [] })
  const programId = await createRecord(page, 'Program', 'Programme des sentiers', suffix)
  const title = { en: 'Unauthorized edit', fr: 'Modification interdite' }
  const edit = { id: programId, kind: 'program', parentId: null, title, description: title, amountCents: null }
  const write = { headers, data: { expectedRevision: 1, records: [edit] } }
  expect((await request.put(agencyPath + '/catalogue', write)).status()).toBe(403)
  expect((await page.request.put(admin + '/v1/business/agencies/1301/catalogue', write)).status()).toBe(403)
  const streamId = await createRecord(page, 'Stream', 'Volet des sentiers', suffix)
  await link(page, 'Agreements').press('Enter')
  const agreementId = await createRecord(page, 'Agreement', 'Entente des sentiers', suffix)
  const { formId, publicationId } = await publish(page, agencyPath, agreementId, suffix)

  const applicant = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const portalErrors = monitor(applicant)
  const userId = await login(applicant.request, portal, 'demo-applicant@example.test')
  const subject = portal + '/v1/business/organizations/1305/agreements/' + agreementId + '/subjects/agreement'
  const publication = subject + '/publication?agencyId=' + agencyId
  const grant = (role: 'manager' | null) => applicant.request.put(portal + '/v1/organizations/1305/grants', {
    headers: { origin: portal }, data: { userId, agencyId, kind: 'agreement', recordId: agreementId, subject: 'agreement', role },
  })
  try {
    expect((await applicant.request.get(publication)).status()).toBe(403)
    expect((await applicant.request.post(subject + '/drafts?agencyId=' + agencyId, { headers: { origin: portal }, data: {} })).status()).toBe(403)
    await expect(await grant('manager')).toBeOK()
    const published = await applicant.request.get(publication)
    expect(published.status()).toBe(200)
    expect(await published.json()).toMatchObject({
      agencyId, contextId: agreementId, contextRevision: 1, publicationId, organizationId: '1305',
      context: { ...dates, streamId, program: { id: programId, title: { en: 'Trail Program ' + suffix } }, financial: [] },
      bundles: [{ subject: 'agreement', forms: [{ formId, revision: 1 }] }],
    })
    await applicant.goto(pageUrl(portal + '/agreements/' + routeRecordId('agreement', agreementId), 'fr'))
    const nav = applicant.locator('gcds-side-nav')
    await button(nav, 'Menu').press('Enter')
    await button(nav, 'Autres formulaires').press('Enter')
    await nav.getByRole('link', { name: 'Rapport du sentier ' + suffix }).press('Enter')
    await button(applicant, 'Commencer un brouillon').press('Enter')
    await applicant.getByRole('textbox', { name: /Travaux terminés/ }).fill(answer)
    await button(applicant, 'Vérifier').press('Enter')
    await expect(applicant.getByRole('heading', { name: 'Vérifier vos réponses' })).toBeFocused()
    await button(applicant, 'Soumettre').press('Enter')
    await expect(applicant.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
    const reference = new URL(applicant.url()).searchParams.get('submission') ?? ''
    id.parse(readRouteId('submission', reference))
    await applicant.reload()
    await expect(applicant.locator('.receipt-id')).toHaveText(reference)
    await expect(applicant.getByText(answer, { exact: true })).toBeVisible()

    await link(page, 'Other forms and submissions').press('Enter')
    const row = page.getByRole('listitem').filter({ hasText: reference })
    await expect(row).toContainText('Trail Agreement ' + suffix)
    const review = row.getByRole('button', { name: /Review submission/ })
    await review.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Trail report ' + suffix)
    await expect(dialog).toContainText(answer)
    await page.keyboard.press('Escape')
    await expect(review).toBeFocused()
    expect([...errors, ...portalErrors]).toEqual([])
  } finally {
    await expect(await grant(null)).toBeOK()
    await applicant.close()
  }
})
