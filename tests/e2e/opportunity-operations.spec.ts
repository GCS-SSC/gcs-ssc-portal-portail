import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { displayRecordId, routeRecordId } from 'portal-portail-record-ids'
import { Pool } from 'pg'
import { z } from 'zod'
import { withRejectedPauseCommit } from '../../scripts/testing/pause-commit'
import { portalLayoutFixture } from '../../scripts/testing/portal-layout-fixture'
import { publishedOpportunity } from './helpers/opportunity-operations'
import { opportunityLink, overviewTab } from './helpers/admin-opportunity'
import { pageUrl } from './helpers/page-url'

const receipt = z.object({ submissionId: z.string() })
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })
const narrow = { width: 375, height: 812 }

async function download(page: Page, label: string) {
  await expect(button(page, label)).toBeEnabled()
  const pending = page.waitForEvent('download')
  await button(page, label).press('Enter')
  const file = await pending
  return (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/)
}

test('RP-1–2 • recover activity and export submitted evidence across pages', async ({ page, browser }) => {
  test.setTimeout(120_000)
  const applicant = await browser.newPage()
  try {
    const { overview, reports, review, id, endpoint } = await publishedOpportunity(page, applicant)
    const stream = routeRecordId('agency', '1301') + '.' + routeRecordId('stream', '1307')
    const fragment = '#report-results'
    await page.goto(overview + '&page=3&q=Workshop&sort=name&stream=' + stream + '&filter=north&filter=south' + fragment)
    await overviewTab(page, 'Application activity')
    expect(new URL(page.url()).hash).toBe(fragment)
    const report = page.locator('section.report')
    const counts = report.locator('dd')
    async function follow(target: Locator) {
      await expect(target).toHaveAttribute('href', /#report-results$/)
      const destination = new URL(await target.getAttribute('href') ?? '', page.url())
      expect(destination.pathname).toBe(new URL(page.url()).pathname)
      expect(Object.fromEntries(destination.searchParams)).toMatchObject({ page: '3', q: 'Workshop', sort: 'name', stream })
      expect(destination.searchParams.getAll('filter')).toEqual(['north', 'south'])
      await target.press('Enter')
      await expect(page).toHaveURL(destination.href)
    }
    await expect(report.locator('dt')).toHaveText(['Started', 'In progress', 'Submitted', 'Completion rate', 'Start requests', 'Withdrawn', 'Cancelled'])
    await expect(counts).toHaveText(['0', '0', '0', 'No starts', '0', '0', '0'])
    await expect(report.getByText('All organizations and versions', { exact: true })).toBeVisible()
    await expect(report.getByText('No applications have been submitted for this opportunity.')).toBeVisible()
    await expect(button(report, 'View submitted applications')).toBeDisabled()
    await expect(opportunityLink(report, 'View submitted applications')).toHaveCount(0)
    const activation = await applicant.request.post(endpoint + '/drafts', {
      headers: { origin: new URL(endpoint).origin }, data: {},
    })
    await expect(activation).toBeOK()
    const references: string[] = []
    for (let index = 1; index <= 21; index++) {
      const submission = await review('Workshop proposal number ' + index)
      const result = receipt.parse(await submission.submit())
      references.push(displayRecordId('submission', result.submissionId))
    }
    await review('Private unfinished work')
    await page.route(reports, route => route.fulfill({ status: 503 }), { times: 1 })
    await page.reload()
    await expect(report.getByRole('alert')).toHaveText('Application activity could not be loaded.')
    await expect(counts).toHaveCount(0)
    await button(report, 'Retry').press('Enter')
    await expect(counts).toHaveText(['22', '1', '21', '95.5%', '23', '0', '0'])
    const explanation = button(report, 'How applications are counted')
    await explanation.press('Enter')
    await expect(report.getByText(/Submitted includes applications/)).toBeVisible()
    await explanation.press('Enter')
    await expect(report.getByText(/Submitted includes applications/)).toBeHidden()
    await follow(opportunityLink(report, 'View submitted applications'))
    await expect(report.getByRole('article')).toHaveCount(20)
    await expect(report.getByText(/All organizations and versions/)).toBeVisible()
    await expect(button(report, 'Previous page')).toBeDisabled()
    await expect(opportunityLink(report, 'Previous page')).toHaveCount(0)
    await follow(opportunityLink(report, 'Next page'))
    const first = opportunityLink(report, 'View application ' + references[0])
    await expect(first).toBeVisible()
    const list = page.url()
    expect(new URL(list).searchParams.get('reportPage')).toBe('2')
    await page.reload()
    await expect(button(report, 'Next page')).toBeDisabled()
    await expect(opportunityLink(report, 'Next page')).toHaveCount(0)
    const tab = page.context().waitForEvent('page')
    await first.click({ modifiers: ['ControlOrMeta'] })
    const separate = await tab
    try {
      await expect(separate.getByText('Workshop proposal number 1', { exact: true })).toBeVisible()
      await expect(separate).toHaveURL(new URL(await first.getAttribute('href') ?? '', list).href)
      await expect(page).toHaveURL(list)
    } finally {
      await separate.close()
    }
    await follow(first)
    await expect(report.getByRole('heading', { name: 'Submitted application', exact: true })).toBeFocused()
    await expect(report.getByText('Workshop proposal number 1', { exact: true })).toBeVisible()
    await expect(report.getByText('Workshop Society ' + id)).toBeVisible()
    const detail = page.url()
    expect(new URL(detail).searchParams.get('submission')).toBe(references[0])
    await page.route(url => url.href === reports + '/submissions?page=2', route => route.fulfill({ status: 503 }), { times: 1 })
    await page.goBack()
    await expect(page).toHaveURL(list)
    await button(report, 'Retry').press('Enter')
    await expect(first).toBeFocused()
    await page.goForward()
    await expect(page).toHaveURL(detail)
    await expect(report.getByText('Workshop proposal number 1', { exact: true })).toBeVisible()
    await page.route(reports + '/submissions/*', route => route.fulfill({ status: 503 }), { times: 1 })
    await page.reload()
    await button(report, 'Retry').press('Enter')
    await expect(report.getByText('Workshop proposal number 1', { exact: true })).toBeVisible()
    await follow(opportunityLink(report, 'Back to submitted applications'))
    await expect(first).toBeFocused()
    await expect(page).toHaveURL(list)
    await expect(report.getByText('Page 2')).toBeVisible()
    const answersLabel = 'Download all answers (CSV)'
    await page.route(reports + '/export', route => route.fulfill({ status: 503 }), { times: 1 })
    await button(report, answersLabel).press('Enter')
    await expect(report.getByRole('alert')).toContainText('Download failed')
    const answers = await download(page, answersLabel)
    await expect(report.getByRole('alert')).toHaveCount(0)
    const checks = await download(page, 'Download application checks (CSV)')
    expect(answers).toHaveLength(22)
    expect(checks).toHaveLength(22)
    expect(checks[0]).toBe('"application","revision","applicationRevision","eligible","legalName","organizationType","registeredAddress","confirmed","amountCents","spendingLocation"')
    for (const [index, reference] of references.entries()) {
      const prefix = '"' + reference + '","1",'
      const row = answers.find(line => line.startsWith(prefix))
      expect(row).toContain('"update","update","Progress update","État d’avancement"')
      expect(row).toContain('"""Workshop proposal number ' + (index + 1) + '"""')
      expect(checks.find(line => line.startsWith(prefix))).toBe(prefix + '"2","true","Workshop Society ' + id + '","Non-profit","12 Example Street, Ottawa","true","250000","Ottawa"')
    }
    await follow(opportunityLink(report, 'Back to overview'))
    await expect(counts).toHaveText(['22', '1', '21', '95.5%', '23', '0', '0'])
    await expect(opportunityLink(page, 'Application activity')).toBeFocused()
    const activity = new URL(page.url()).searchParams
    expect(Object.fromEntries(activity)).toMatchObject({ tab: 'activity', page: '3', stream, q: 'Workshop', sort: 'name' })
    expect(activity.has('reportPage') || activity.has('submission')).toBe(false)
    await page.setViewportSize(narrow)
    await page.goto(detail)
    await expect(report.getByText('Workshop proposal number 1', { exact: true })).toBeVisible()
    await page.locator('gcds-lang-toggle').getByRole('link').press('Enter')
    await expect(page).toHaveURL(pageUrl(detail, 'fr'))
    await page.reload()
    await expect(report.getByText('Workshop proposal number 1', { exact: true })).toBeVisible()
    await follow(opportunityLink(report, 'Retour aux demandes soumises'))
    await expect(opportunityLink(report, 'Voir la demande ' + references[0])).toBeFocused()
    await expect(page).toHaveURL(pageUrl(list, 'fr'))
    await follow(opportunityLink(report, 'Page précédente'))
    await expect(report.getByRole('article')).toHaveCount(20)
    await follow(opportunityLink(report, 'Retour à l’aperçu'))
    await expect(opportunityLink(page, 'Activité des demandes')).toBeFocused()
    await follow(opportunityLink(report, 'Voir les demandes soumises'))
    await expect(report.getByRole('article')).toHaveCount(20)
    await expect(report.getByText(/Tous les organismes et toutes les versions/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await expect(page.locator('gcds-breadcrumbs-item').getByRole('link').last()).toHaveAttribute('href', /tab=activity#report-results$/)
    await follow(opportunityLink(page, 'Retour au sommaire de l’appel'))
    await expect(opportunityLink(page, 'Activité des demandes')).toBeFocused()
    await follow(opportunityLink(page, 'Retour aux appels de propositions'))
    await expect(page.locator('[data-result="' + displayRecordId('opportunity', id) + '"] h3 a')).toBeFocused()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  } finally {
    await applicant.close()
  }
})

test('PB-3–4 • cancelling preserves intake and pausing protects the draft and prior receipt', async ({ page, browser }) => {
  test.setTimeout(90_000)
  const applicant = await browser.newPage({ viewport: narrow })
  try {
    const { overview, workspace, review, reopen, endpoint, title, id } = await publishedOpportunity(page, applicant)
    const submitted = await review('Three library workshops')
    const original = await submitted.submit()
    const reference = routeRecordId('submission', receipt.parse(original).submissionId)
    const pending = await review('Two museum workshops')
    await page.goto(overview)
    await overviewTab(page, 'Application')
    await button(page, 'Manage form').press('Enter')
    const unpublish = button(page, 'Unpublish to edit · Community Access Society')
    const dialog = page.getByRole('dialog', { name: 'Unpublish to edit · ' + title.en })
    const confirm = button(dialog, 'Confirm')
    const yes = dialog.getByRole('checkbox', { name: 'Yes' })
    for (const exit of ['No', 'Cancel', 'Escape']) {
      await unpublish.press('Enter')
      await expect(dialog.getByText('Community Access Society')).toBeVisible()
      await expect(dialog.getByText(/will be unable to submit/)).toBeVisible()
      await expect(confirm).toBeDisabled()
      await yes.press('Space')
      await expect(confirm).toBeEnabled()
      if (exit === 'Escape') await page.keyboard.press('Escape')
      else await button(dialog, exit).press('Enter')
      await expect(dialog).toBeHidden()
      await expect(unpublish).toBeFocused()
      const publication = await applicant.request.get(endpoint + '/publication')
      await expect(publication).toBeOK()
      expect(await publication.json()).toMatchObject({ intakePaused: false })
    }
    await unpublish.press('Enter')
    await expect(confirm).toBeDisabled()
    await yes.press('Space')
    await expect(confirm).toBeEnabled()
    await confirm.press('Enter')
    await expect(dialog).toBeHidden()
    await expect(button(page, 'Review application')).toBeVisible()
    await page.goto(overview)
    await overviewTab(page, 'Application')
    const application = page.locator('.funding-tab-panel')
    await expect(application.getByText('Draft', { exact: true })).toBeVisible()
    await expect(button(application, 'Continue setup')).toBeVisible()
    await button(application, 'Version details').press('Enter')
    await expect(application.getByText('Last edited', { exact: true })).toBeVisible()
    await expect(application.locator('gcds-details dd').first()).toHaveText('3')
    await pending.submit(409)
    expect(await submitted.submit()).toEqual(original)
    await applicant.goto(workspace)
    await expect(applicant.getByText('La réception des demandes est suspendue. Vos brouillons restent accessibles.')).toBeVisible()
    await applicant.goto(workspace + '&draft=' + pending.draft)
    await expect(applicant.getByText('La réception des demandes est suspendue. Votre brouillon est enregistré.')).toBeVisible()
    await expect(applicant.getByText('Two museum workshops')).toBeVisible()
    await expect(button(applicant, 'Enregistrer le brouillon')).toHaveCount(0)
    await applicant.goto(workspace + '&submission=' + reference)
    await expect(applicant.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
    await applicant.reload()
    await expect(applicant.getByText('Three library workshops')).toBeVisible()
    await expect(applicant.getByText('Workshop Society ' + id)).toBeVisible()
    await expect(applicant.getByText('Soumis', { exact: true })).toBeVisible()
    expect(await applicant.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await reopen()
    await pending.submit(409)
    await applicant.goto(workspace + '&draft=' + pending.draft)
    await expect(applicant.getByRole('textbox', { name: /État d’avancement/ })).toHaveValue('Two museum workshops')
    await button(applicant, 'Vérifier').press('Enter')
    await expect(applicant.getByRole('heading', { name: 'Vérifier vos réponses' })).toBeVisible()
    await button(applicant, 'Soumettre').press('Enter')
    await expect(applicant.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
    await expect(applicant.getByText('Two museum workshops')).toBeVisible()
  } finally {
    await applicant.close()
  }
})

for (const language of ['en', 'fr'] as const) {
  test('P5 • retry a committed pause with a second active recipient • ' + language, async ({ page, browser }) => {
    const connectionString = process.env.ADMIN_MIGRATION_DATABASE_URL
    if (!connectionString || new URL(connectionString).pathname !== '/gcs_admin_demo')
      throw new Error('Requires the disposable PostgreSQL browser harness')
    const fr = language === 'fr'
    const unpublish = fr ? 'Dépublier pour modifier' : 'Unpublish to edit'
    const retry = fr ? 'Réessayer de dépublier' : 'Retry unpublishing'
    const confirm = fr ? 'Confirmer' : 'Confirm'
    const publish = fr ? 'Confirmer et publier' : 'Confirm and publish'
    const yes = fr ? 'Oui' : 'Yes'
    const cancel = fr ? 'Annuler' : 'Cancel'
    const active = fr ? 'Demandes acceptées' : 'Accepting applications'
    const paused = fr ? 'Demandes suspendues' : 'Applications paused'
    const recipient = 'Community Access Society'
    const other = 'Portal Layout Workshop'
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    const applicant = await browser.newPage()
    const database = new Pool({ connectionString })
    try {
      const { overview, review, endpoint, id } = await publishedOpportunity(page, applicant)
      page.on('console', event => {
        if (event.type() !== 'error') return
        if (event.location().url.endsWith('/opportunities/' + id + '/application') && event.text().includes('status of 500')) return
        errors.push(event.text())
      })
      const submitted = await review('Workshops before pause')
      const original = await submitted.submit()
      const current = async () => (await applicant.request.get(endpoint + '/publication')).json()
      const url = pageUrl(overview, language)
      const publishButton = button(page, publish)
      const organization = page.getByRole('combobox', { name: fr ? /Sélectionnez une organisation/ : /Select an organization/ })
      const row = (name: string) => page.getByRole('article', { name, exact: true })
      if (fr) await page.setViewportSize(narrow)
      await page.goto(url + '&section=publish')
      await organization.selectOption(portalLayoutFixture.organization)
      await expect(publishButton).toBeEnabled()
      await publishButton.press('Enter')
      await expect(row(other)).toContainText(active)
      await page.goto(url + '&section=application')
      const dialog = page.getByRole('dialog')
      const approve = async () => {
        await expect(button(dialog, confirm)).toBeDisabled()
        await dialog.getByRole('checkbox', { name: yes }).press('Space')
        await expect(button(dialog, confirm)).toBeEnabled()
        await button(dialog, confirm).press('Enter')
      }
      await button(page, unpublish + ' · ' + recipient).press('Enter')
      await withRejectedPauseCommit(database, async () => {
        const failed = page.waitForResponse(response => response.url().endsWith('/application') && response.request().method() === 'PUT')
        const hold = Promise.withResolvers<void>()
        const sendingPause = page.waitForRequest(request => request.method() === 'PUT' && request.url().endsWith('/application'))
        await page.route('**/opportunities/' + id + '/application', async route => {
          await hold.promise
          await route.continue()
        }, { times: 1 })
        await approve()
        await sendingPause
        try {
          const choice = dialog.getByRole('checkbox', { name: yes })
          await expect.soft(choice).toBeDisabled()
          await page.keyboard.press('Escape')
          await expect.soft(dialog).toBeVisible()
          await expect.soft(choice).toBeChecked()
        } finally {
          hold.resolve()
        }
        expect((await failed).status()).toBe(500)
      })
      const reload = button(page, fr ? 'Recharger la demande' : 'Reload application')
      await expect(reload).toBeVisible()
      const resume = button(page, retry + ' · ' + recipient)
      if (fr) {
        await expect(resume).toBeVisible()
        await reload.press('Enter')
        await expect(reload).toHaveCount(0)
      } else {
        await page.getByRole('link', { name: 'Back to opportunity overview' }).press('Enter')
        await overviewTab(page, 'Audience and publication')
        await expect(row(recipient)).toContainText(paused)
        await expect(row(other)).toContainText(active)
        await overviewTab(page, 'Application')
        await button(page, 'Manage form').press('Enter')
      }
      await expect(resume).toBeVisible()
      await page.route(url => url.pathname.endsWith('/agencies/1301') && url.searchParams.get('context') === id, async route => {
        const response = await route.fetch()
        const data = await response.json()
        for (const item of data.organizations) if (item.id === portalLayoutFixture.organization) item.name = recipient
        await route.fulfill({ response, json: data })
      }, { times: 1 })
      await page.reload()
      const named = button(page, retry + ' · ' + recipient + ' · ' + displayRecordId('organization', '1305'))
      await expect(named).toBeVisible()
      await expect(button(page, unpublish + ' · ' + recipient + ' · ' + displayRecordId('organization', portalLayoutFixture.organization))).toBeVisible()
      await named.press('Enter')
      await expect(dialog).toContainText(displayRecordId('organization', '1305'))
      await page.keyboard.press('Escape')
      await expect(named).toBeFocused()
      await page.reload()
      await expect(resume).toBeVisible()
      await expect(button(page, unpublish + ' · ' + other)).toBeVisible()
      await expect(button(page, unpublish)).toHaveCount(0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      for (const exit of [fr ? 'Non' : 'No', cancel, 'Escape']) {
        await resume.press('Enter')
        await expect(dialog.getByText(recipient)).toBeVisible()
        await expect(dialog.getByText(fr ? /déjà suspendue/ : /already paused/)).toBeVisible()
        await expect(button(dialog, confirm)).toBeDisabled()
        await dialog.getByRole('checkbox', { name: yes }).press('Space')
        if (exit === 'Escape') await page.keyboard.press('Escape')
        else await button(dialog, exit).press('Enter')
        await expect(resume).toBeFocused()
      }
      const interrupted = await current()
      expect(interrupted).toMatchObject({ intakePaused: true, applicationRevision: 2 })
      await page.goto(url + '&tab=audience')
      await expect(row(recipient)).toContainText(paused)
      await expect(row(other)).toContainText(active)
      await row(recipient).getByRole('button', { name: /Community Access Society/ }).press('Enter')
      await expect(organization).toHaveValue('1305')
      await expect(publishButton).toHaveCount(0)
      await organization.selectOption(portalLayoutFixture.organization)
      await expect(publishButton).toBeEnabled()
      await organization.selectOption('1305')
      await expect(publishButton).toHaveCount(0)
      await button(page, fr ? 'Gérer la demande' : 'Manage application').press('Enter')
      await resume.press('Enter')
      await approve()
      const release = button(page, fr ? 'Vérifier la demande' : 'Review application')
      await expect(release).toBeEnabled()
      await expect(page.getByText(fr ? 'Demande enregistrée.' : 'Application saved.', { exact: true })).toBeVisible()
      await expect(resume).toHaveCount(0)
      expect(await current()).toEqual(interrupted)
      await release.press('Enter')
      await button(page, confirm).press('Enter')
      await expect(button(page, unpublish)).toBeVisible()
      expect(await current()).toEqual(interrupted)
      await page.goto(url + '&tab=audience')
      await row(recipient).getByRole('button', { name: /Community Access Society/ }).press('Enter')
      await expect(publishButton).toBeEnabled()
      await publishButton.press('Enter')
      await expect(row(recipient)).toContainText(active)
      await expect(row(other)).toContainText(active)
      expect(await current()).toMatchObject({ intakePaused: false, applicationRevision: 4 })
      expect(await submitted.submit()).toEqual(original)
      expect(errors).toEqual([])
    } finally {
      await database.end()
      await applicant.close()
    }
  })
}

test('R2 • missing receipts, empty pages and expired sessions have distinct exits', async ({ page, browser }) => {
  const applicant = await browser.newPage()
  try {
    const { overview, reports, review } = await publishedOpportunity(page, applicant)
    const { submissionId } = receipt.parse(await (await review('Workshop session')).submit())
    const list = overview + '&section=submissions'
    const report = page.locator('section.report')
    const requests: string[] = []
    page.on('request', request => {
      if (request.url().startsWith(reports + '/submissions')) requests.push(request.url())
    })
    for (const value of [submissionId, routeRecordId('form', submissionId)]) {
      await page.goto(list + '&submission=' + value)
      await expect(report.getByText('This record is no longer available.')).toBeVisible()
      await page.reload()
      await expect(report.getByText('This record is no longer available.')).toBeVisible()
      await expect(button(report, 'Retry')).toHaveCount(0)
    }
    expect(requests).toEqual([])
    await page.goto(list + '&submission=' + routeRecordId('submission', '99999999'))
    await expect(report.getByText('This record is no longer available.')).toBeVisible()
    await opportunityLink(report, 'Back to submitted applications').press('Enter')
    await expect(report.getByRole('article')).toHaveCount(1)
    await expect(report.getByRole('heading', { level: 2 })).toBeFocused()
    await page.goto(list + '&reportPage=2')
    await expect(button(report, 'Download all answers (CSV)')).toBeDisabled()
    await expect(report.getByText('No applications on this page.')).toBeVisible()
    await page.route(url => url.href === reports + '/submissions?page=1', route => route.fulfill({ status: 503 }), { times: 1 })
    await opportunityLink(report, 'Previous page').press('Enter')
    await button(report, 'Retry').press('Enter')
    const view = opportunityLink(report, 'View application ' + routeRecordId('submission', submissionId))
    await expect(view).toBeVisible()
    await page.context().clearCookies()
    await view.press('Enter')
    await expect(report.getByText(/Your session has ended/)).toBeVisible()
    await expect(button(report, 'Retry')).toHaveCount(0)
    await report.getByRole('link', { name: 'Sign in' }).press('Enter')
    await expect(page).toHaveURL(new URL('/en', list).href)
  } finally {
    await applicant.close()
  }
})

test('R2 • readers and revoked writers leave reports without a retry or a file', async ({ page, browser }) => {
  const applicant = await browser.newPage()
  const staff = await browser.newPage({ viewport: narrow })
  try {
    const { overview, review, id } = await publishedOpportunity(page, applicant)
    const { submissionId } = receipt.parse(await (await review('Private application')).submit())
    const { origin } = new URL(overview)
    const headers = { origin }
    const credentials = { email: 'review-' + id + '@example.test', password: process.env.DEMO_PASSWORD }
    const account = await page.request.post(origin + '/v1/access/accounts', {
      headers, data: { ...credentials, name: 'Workshop reviewer' },
    })
    await expect(account).toBeOK()
    const { id: userId } = z.object({ id: z.string() }).parse(await account.json())
    async function role(value: 'viewer' | 'editor') {
      await expect(await page.request.put(origin + '/v1/access/grants', {
        headers, data: { userId, agencyId: '1301', role: value },
      })).toBeOK()
    }
    await role('viewer')
    await expect(await staff.request.post(origin + '/v1/auth/sign-in/email', { headers, data: credentials })).toBeOK()
    const list = pageUrl(overview + '&section=submissions', 'fr')
    const report = staff.locator('section.report')
    const files: string[] = []
    staff.on('download', file => files.push(file.suggestedFilename()))
    const view = opportunityLink(report, 'Voir la demande ' + routeRecordId('submission', submissionId))
    const downloadChecks = button(report, 'Télécharger les vérifications (CSV)')
    for (const action of [undefined, view, downloadChecks]) {
      if (action) await role('editor')
      await staff.goto(list)
      if (action) {
        await expect(action).toBeEnabled()
        await role('viewer')
        await action.press('Enter')
      }
      await expect(report.getByText(/Vous n’avez pas l’autorisation/)).toBeVisible()
      await expect(button(report, 'Réessayer')).toHaveCount(0)
      await expect(report.getByRole('article')).toHaveCount(0)
      await expect(report.getByText('Private application')).toHaveCount(0)
      await opportunityLink(report, 'Retour à l’aperçu').press('Enter')
      await expect(report.getByText('Commencées', { exact: true })).toBeVisible()
      await expect(report.getByText('Voir les demandes soumises', { exact: true })).toHaveCount(0)
    }
    expect(files).toEqual([])
  } finally {
    await applicant.close()
    await staff.close()
  }
})

test('P5 • a stalled response after a pause reloads the committed release only once', async ({ page, browser }) => {
  const applicant = await browser.newPage({ viewport: narrow })
  const release = Promise.withResolvers<void>()
  try {
    const { overview, endpoint, id } = await publishedOpportunity(page, applicant)
    await page.goto(overview + '&section=application')
    const dialog = page.getByRole('dialog')
    await button(page, 'Unpublish to edit · Community Access Society').press('Enter')
    await dialog.getByRole('checkbox', { name: 'Yes' }).press('Space')
    const path = '**/opportunities/' + id + '/application'
    let writes = 0
    await page.route(path, async route => {
      if (route.request().method() !== 'PUT') return route.continue()
      writes++
      const response = await route.fetch()
      await expect(response).toBeOK()
      await release.promise
      await route.fulfill({ response })
    })
    const confirm = button(dialog, 'Confirm')
    await expect(confirm).toBeEnabled()
    const sent = page.waitForRequest(path)
    await confirm.press('Enter')
    expect((await sent).method()).toBe('PUT')
    const read = await page.waitForResponse(response => response.url().endsWith('/' + id + '/application')
      && response.request().method() === 'GET', { timeout: 15000 })
    expect(read.status()).toBe(200)
    await expect(dialog).toBeHidden()
    await expect(button(page, 'Review application')).toBeVisible()
    expect(await (await applicant.request.get(endpoint + '/publication')).json()).toMatchObject({ intakePaused: true })
    expect(writes).toBe(1)
    expect(await page.pageErrors()).toEqual([])
  } finally {
    release.resolve()
    await applicant.close()
  }
})
