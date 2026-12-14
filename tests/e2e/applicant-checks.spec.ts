import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { opportunityInformation } from '../../scripts/testing/portal-layout-fixture'
import { pageUrl } from './helpers/page-url'

const { TEST_PORTAL_ORIGIN: origin, DEMO_PASSWORD: password } = process.env
const subject = origin + '/v1/business/organizations/1305/opportunities/1312'
const opportunity = '/funding/' + routeRecordId('opportunity', '1312')
const organization = routeRecordId('organization', '1305')
const agency = routeRecordId('agency', '1301')

async function signIn(page: Page) {
  if (!origin || !password) throw new Error('Run with the disposable PostgreSQL browser harness')
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(pageUrl(origin + '/?mode=signin&lang=en'))
  await page.locator('#applicant-email').fill('demo-applicant@example.test')
  await page.locator('#applicant-password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
}

async function narrow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
}

for (const lang of ['en', 'fr'] as const) {
  const fr = lang === 'fr'
  const query = new URLSearchParams({ organization, agency, lang })
  const listing = pageUrl((origin ?? 'http://localhost') + opportunity + '?' + query)
  const workspace = pageUrl((origin ?? 'http://localhost') + opportunity + '/apply?' + query)
  const criteria = opportunityInformation(false).eligibility[lang]
  const eligibility = fr ? 'Admissibilité' : 'Eligibility'
  const change = fr ? 'Modifier la réponse' : 'Change answer'
  const proceed = fr ? 'Continuer' : 'Continue'
  const stopped = fr ? /Vous ne pouvez pas continuer/ : /You cannot continue/
  const checks = fr ? 'Vérifications obligatoires' : 'Required checks'
  const review = fr ? 'Vérifier' : 'Review'
  const submit = fr ? 'Soumettre' : 'Submit'

  test.describe('Application in ' + lang, () => {
    test.skip(!origin || !password, 'Requires seeded PostgreSQL Portal')
    test.beforeEach(async ({ page }) => {
      page.on('response', response => {
        if (response.status() >= 500) expect.soft(response.status(), response.url()).toBeLessThan(500)
      })
      await signIn(page)
    })

    test.afterEach(async ({ page }) => {
      expect(await page.pageErrors()).toEqual([])
    })

    test('listing criteria match eligibility and both ineligible exits leave no reservation', async ({ page }) => {
      const writes: string[] = []
      page.on('request', request => {
        if (request.method() !== 'GET' && request.url().startsWith(subject + '/drafts')) writes.push(request.url())
      })
      const main = page.getByRole('main')
      const button = (name: string) => main.getByRole('button', { name, exact: true })
      const link = (name: string) => main.getByRole('link', { name, exact: true })
      await page.goto(listing)
      await link(eligibility).press('Enter')
      await expect(main.locator('.funding-tab-panel').getByText(criteria, { exact: true })).toBeVisible()
      await link(fr ? 'Comment présenter une demande' : 'How to apply').press('Enter')
      await link(fr ? 'Ouvrir les demandes' : 'Open applications').press('Enter')
      await expect(page).toHaveURL(workspace)
      await expect(main.getByText(criteria, { exact: true })).toBeVisible()
      const radios = main.getByRole('radio')
      await expect(radios).toHaveCount(2)
      await expect(main.getByRole('radio', { checked: true })).toHaveCount(0)
      await button(proceed).press('Enter')
      await expect(main.getByText(fr ? 'Sélectionnez Oui ou Non.' : 'Select Yes or No.')).toBeVisible()
      await expect(radios.first()).toBeFocused()
      await page.keyboard.press('ArrowDown')
      await expect(radios.last()).toBeChecked()
      await button(proceed).press('Enter')
      await expect(main.getByText(stopped)).toBeFocused()
      await expect(main.getByRole('heading', { name: checks })).toHaveCount(0)
      await expect(button(submit)).toHaveCount(0)
      await narrow(page)
      await button(change).press('Enter')
      await expect(radios.last()).toBeChecked()
      await button(proceed).press('Enter')
      await link(fr ? 'Retour à la possibilité de financement' : 'Return to opportunity').press('Enter')
      await expect(page).toHaveURL(listing)
      await page.goto(workspace)
      await radios.last().press('Space')
      await button(proceed).press('Enter')
      await expect(main.getByText(stopped)).toBeVisible()
      await link(fr ? 'Retour aux possibilités de financement' : 'Back to funding opportunities').press('Enter')
      await expect(page).toHaveURL(pageUrl(origin + '/funding?' + new URLSearchParams({ organization, lang })))
      expect(writes).toEqual([])
      expect(await (await page.request.get(subject + '/drafts?agencyId=1301')).json()).toEqual([])
    })

    test('incomplete checks survive resume and cancellation requires confirmation', async ({ page }) => {
      const main = page.getByRole('main')
      const button = (name: string) => main.getByRole('button', { name, exact: true })
      await page.goto(workspace)
      await main.getByRole('radio').first().press('Space')
      await button(proceed).press('Enter')
      await expect(main.getByRole('heading', { name: checks })).toBeVisible()
      await expect(main.locator('#legalName')).toHaveValue('Community Access Society')
      await main.locator('#organizationType').fill('Cooperative')
      await button(fr ? 'Enregistrer le brouillon' : 'Save draft').press('Enter')
      await expect(main.getByText(fr ? 'Brouillon enregistré.' : 'Draft saved.')).toBeVisible()
      const draft = page.url()
      await page.goto(workspace)
      await main.getByRole('link', { name: fr ? /Reprendre le brouillon/ : /Continue draft/ }).press('Enter')
      await expect(page).toHaveURL(draft)
      await page.reload()
      await expect(main.locator('#organizationType')).toHaveValue('Cooperative')
      await expect(main.getByRole('alert').filter({ hasText: fr ? /Terminez les vérifications/ : /Complete the required checks/ })).toBeVisible()
      await main.locator('#requested-amount').fill(fr ? '999' : '50001')
      await button(review).press('Enter')
      await expect(main.getByText(fr ? /fourchette de financement/ : /within the funding range/)).toBeVisible()
      await expect(main.getByText(fr ? /Confirmez les renseignements sur l’organisation/ : /Confirm the organization details/)).toBeVisible()
      await expect(button(submit)).toHaveCount(0)
      await narrow(page)
      const cancel = button(fr ? 'Annuler le brouillon' : 'Cancel draft')
      page.once('dialog', dialog => dialog.dismiss())
      await cancel.press('Enter')
      await expect(main.locator('#organizationType')).toHaveValue('Cooperative')
      page.once('dialog', dialog => dialog.accept())
      await cancel.press('Enter')
      await expect(main.getByText(fr ? 'Brouillon annulé' : 'Draft cancelled')).toBeVisible()
      await page.goto(workspace)
      await expect(main.getByRole('radio')).toHaveCount(2)
    })

    test('changing eligibility preserves answers, invalidates review and requires fresh confirmation', async ({ page }) => {
      if (!origin) throw new Error('Missing Portal origin')
      const headers = { origin }
      const main = page.getByRole('main')
      const button = (name: string) => main.getByRole('button', { name, exact: true })
      const progress = main.getByRole('textbox', { name: fr ? /État d’avancement/ : /Progress update/ })
      const answer = fr ? 'Trois ateliers prévus.' : 'Three workshops planned.'
      const correction = fr ? 'Quatre ateliers prévus.' : 'Four workshops planned.'
      await page.goto(workspace)
      await main.getByRole('radio').first().press('Space')
      await button(proceed).press('Enter')
      await main.locator('#organizationType').fill('Cooperative')
      await main.locator('#registeredAddress').fill('12 Example Street')
      const confirm = main.getByRole('checkbox', { name: fr ? /Je confirme/ : /I confirm/ })
      await confirm.press('Space')
      await expect(confirm).toBeChecked()
      await expect(confirm).toBeFocused()
      await confirm.press('Space')
      await expect(confirm).not.toBeChecked()
      await expect(confirm).toBeFocused()
      await confirm.press('Space')
      await expect(confirm).toBeChecked()
      await main.locator('#organizationType').fill('Association')
      await expect(confirm).not.toBeChecked()
      await confirm.press('Space')
      await expect(confirm).toBeChecked()
      await main.locator('#registeredAddress').fill('14 Example Street')
      await expect(confirm).not.toBeChecked()
      await confirm.press('Space')
      await main.locator('#requested-amount').fill('2500')
      await main.locator('#spending-location').fill('Ottawa')
      await progress.fill(answer)
      const reviewed = page.waitForResponse(response => response.url().startsWith(subject + '/drafts/') && new URL(response.url()).pathname.endsWith('/review'))
      await button(review).press('Enter')
      const first = await reviewed
      const { reviewToken } = z.object({ reviewToken: z.string() }).parse(await first.json())
      const { expectedRevision } = z.object({ expectedRevision: z.number() }).parse(first.request().postDataJSON())
      const draftId = z.string().regex(/^\d+$/).parse(new URL(first.url()).pathname.split('/').at(-2))
      expect(new URL(page.url()).searchParams.get('draft')).toBe(routeRecordId('draft', draftId))
      const destination = origin + '/v1/business/organizations/1305/submissions/' + draftId + '?contextId=1312&subject=application&agencyId=1301'
      await expect(button(submit)).toBeVisible()
      await expect(main.getByText(answer, { exact: true })).toBeVisible()
      const edit = button(fr ? 'Modifier les réponses' : 'Edit answers')
      await expect(edit).toBeEnabled()
      await edit.press('Enter')
      await expect(progress).toHaveValue(answer)
      await button(change).press('Enter')
      const saved = page.waitForResponse(response => response.url().startsWith(subject + '/drafts/') && response.request().method() === 'PUT')
      await main.getByRole('radio').last().press('Space')
      const updated = z.object({ revision: z.number(), applicationChecks: z.object({ eligible: z.literal(false) }) }).parse(await (await saved).json())
      await expect(main.getByText(stopped)).toBeVisible()
      await page.reload()
      await expect(main.getByText(stopped)).toBeVisible()
      await expect(button(review)).toHaveCount(0)
      await expect(button(submit)).toHaveCount(0)
      expect((await page.request.post(first.url(), { headers, data: { expectedRevision: updated.revision } })).status()).toBe(422)
      expect((await page.request.post(destination, { headers, data: { expectedRevision, reviewToken } })).status()).toBe(409)
      await button(change).press('Enter')
      await main.getByRole('radio').first().press('Space')
      await button(proceed).press('Enter')
      await expect(progress).toHaveValue(answer)
      await expect(confirm).toBeChecked()
      await expect(main.locator('#spending-location')).toHaveValue('Ottawa')
      await progress.fill(correction)
      await button(review).press('Enter')
      await expect(main.getByText(correction, { exact: true })).toBeVisible()
      await narrow(page)
      let original: unknown
      await page.route(url => url.href === destination, async route => {
        const accepted = await route.fetch()
        original = await accepted.json()
        await route.abort('failed')
      }, { times: 1 })
      await expect(button(submit)).toBeEnabled()
      await button(submit).press('Enter')
      await expect(main.getByRole('alert').filter({ hasText: fr ? /Impossible d’effectuer cette action/ : /The action could not be completed/ })).toBeVisible()
      const submitted = page.waitForResponse(response => response.url() === destination && response.request().method() === 'POST')
      await expect(button(submit)).toBeEnabled()
      await button(submit).press('Enter')
      const result = await submitted
      const receipt = await result.json()
      expect(receipt).toEqual(original)
      expect(receipt).toMatchObject({
        eligibility: opportunityInformation(false).eligibility,
        applicationChecks: { eligible: true, confirmed: true, amountCents: 250000, registeredAddress: '14 Example Street', spendingLocation: 'Ottawa' },
        items: [{ formId: '1308', answers: { update: correction } }],
      })
      await expect(page).toHaveURL(url => url.searchParams.get('submission') === routeRecordId('submission', receipt.submissionId))
      await page.reload()
      await expect(main.getByRole('heading', { name: fr ? 'Soumission reçue' : 'Submission received' })).toBeVisible()
      await expect(main.getByText(criteria, { exact: true })).toBeVisible()
      await expect(main.getByRole('heading', { name: checks })).toHaveCount(1)
      await expect(main.getByText('14 Example Street', { exact: true })).toBeVisible()
      await expect(main.getByText('Ottawa', { exact: true })).toBeVisible()
      await expect(main.getByText(correction, { exact: true })).toBeVisible()
      await expect(main.getByText(answer, { exact: true })).toHaveCount(0)
      await narrow(page)
    })
  })
}

test('a changed bundle keeps prior work until cancellation and requires both questionnaires after restart', async ({ page, browser }) => {
  const admin = process.env.TEST_ADMIN_ORIGIN
  test.skip(!admin || !origin || !password, 'Requires both disposable PostgreSQL apps')
  if (!admin || !origin) throw new Error('Missing browser harness')
  test.setTimeout(90_000)
  const { publishedOpportunity } = await import('./helpers/opportunity-operations')
  const applicant = await browser.newPage({ viewport: { width: 320, height: 800 } })
  try {
    const { id, endpoint, review } = await publishedOpportunity(page, applicant)
    const pending = await review('Original workshop plans.')
    const detail = origin + '/funding/' + routeRecordId('opportunity', id)
    const query = new URLSearchParams({ organization, agency, lang: 'en' })
    const workspace = pageUrl(detail + '/apply?' + query)
    const draft = workspace + '&draft=' + pending.draft
    const main = applicant.getByRole('main')
    const button = (name: string) => main.getByRole('button', { name, exact: true })
    await applicant.goto(draft)
    await expect(main.getByRole('textbox', { name: /Progress update/ })).toHaveValue('Original workshop plans.')
    const headers = { origin: admin }
    const base = admin + '/v1/business/agencies/1301'
    const setup = base + '/opportunities/' + id + '/application'
    const revision = z.object({ revision: z.number() })
    const allocate = async () => {
      const result = await page.request.post(base + '/record-ids', { headers, data: {} })
      await expect(result).toBeOK()
      return z.object({ id: z.string() }).parse(await result.json()).id
    }
    const extra = { formId: await allocate(), revision: 1 }
    const title = { en: 'Additional information', fr: 'Renseignements supplémentaires' }
    await expect(await page.request.put(base + '/forms/' + extra.formId, {
      headers, data: { expectedRevision: 0, definition: {
        schemaVersion: 6, title, attachments: { enabled: false },
        questions: [{ id: 'details', type: 'text', label: title, required: true, wordLimit: 300 }],
        pages: [{ id: 'details-page', title, questionIds: ['details'], groups: [], branches: [] }],
      } },
    })).toBeOK()
    const current = revision.parse(await (await page.request.get(setup)).json())
    const { organizationId, contextId, publicationId } = z.object({
      organizationId: z.string(), contextId: z.string(), publicationId: z.string(),
    }).parse(await (await applicant.request.get(endpoint + '/publication')).json())
    const primary = { formId: '1308', revision: 1 }
    const pause = await page.request.put(setup, {
      headers, data: { organizationId, publicationId, forms: [primary], action: 'unpublish', acknowledged: true, expectedRevision: current.revision, contextRevision: 1 },
    })
    await expect(pause).toBeOK()
    await applicant.goto(pageUrl(detail + '?' + query))
    await expect(main.getByText('Applications paused', { exact: true })).toBeVisible()
    await expect(main.getByRole('link', { name: 'Funding application', exact: true })).toHaveCount(0)
    await applicant.goto(workspace)
    await expect(main.getByRole('link', { name: /View draft/ })).toHaveAttribute('href', new URL(draft).pathname + new URL(draft).search)
    const forms = [primary, extra]
    const release = await page.request.put(setup, {
      headers, data: { forms, action: 'publish', acknowledged: true, expectedRevision: revision.parse(await pause.json()).revision, contextRevision: 1 },
    })
    await expect(release).toBeOK()
    await expect(await page.request.post(base + '/publications', {
      headers, data: {
        organizationId, contextId, publicationId: await allocate(), applicationRevision: revision.parse(await release.json()).revision,
        contextRevision: 1, bundles: [{ subject: 'application', forms }],
      },
    })).toBeOK()
    await pending.submit(409)
    await applicant.goto(draft)
    await expect(main.getByRole('alert').filter({ hasText: /Your saved answers cannot be used/ })).toBeVisible()
    await main.getByRole('link', { name: 'Return to saved work' }).press('Enter')
    await expect(main.getByRole('heading', { name: 'Your applications', exact: true })).toBeVisible()
    await applicant.goto(draft)
    const restart = button('Cancel draft and restart')
    applicant.once('dialog', dialog => dialog.dismiss())
    await restart.press('Enter')
    await applicant.reload()
    await expect(restart).toBeVisible()
    applicant.once('dialog', dialog => dialog.accept())
    await restart.press('Enter')
    await expect(applicant).toHaveURL(workspace)
    await expect(main.getByRole('radio')).toHaveCount(2)
    await expect(main.getByRole('radio', { checked: true })).toHaveCount(0)
    await main.getByRole('radio').first().press('Space')
    await button('Continue').press('Enter')
    await main.locator('#organizationType').fill('Cooperative')
    await main.locator('#registeredAddress').fill('14 Example Street')
    await main.getByRole('checkbox', { name: /I confirm/ }).press('Space')
    await main.locator('#requested-amount').fill('2500')
    await main.locator('#spending-location').fill('Ottawa')
    const progress = main.getByRole('textbox', { name: /Progress update/ })
    await expect(progress).toHaveValue('')
    await progress.fill('Revised workshop plans.')
    await main.locator('#submission-form').selectOption(extra.formId)
    await main.getByRole('textbox', { name: /Additional information/ }).fill('Two additional locations.')
    await button('Review').press('Enter')
    await expect(main.getByRole('heading', { name: 'Required checks' })).toHaveCount(1)
    await expect(button('Submit')).toBeEnabled()
    await button('Submit').press('Enter')
    await expect(main.getByRole('heading', { name: 'Submission received' })).toBeVisible()
    await applicant.reload()
    await expect(main.locator('.funding-application .survey-answer dd')).toHaveText(['Revised workshop plans.', 'Two additional locations.'])
    await expect(main.getByRole('heading', { name: 'Eligibility', exact: true })).toHaveCount(1)
    await expect(main.getByRole('heading', { name: 'Required checks' })).toHaveCount(1)
    await narrow(applicant)
    expect(await applicant.pageErrors()).toEqual([])
  } finally {
    await applicant.close()
  }
})
