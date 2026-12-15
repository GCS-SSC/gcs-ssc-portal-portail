import { expect, test } from '@playwright/test'
import { Pool } from 'pg'
import { nanoid } from 'nanoid'
import { z } from 'zod'
import { readRouteId, routeRecordId } from 'portal-portail-record-ids'
import { button, monitor } from './helpers/application-rehearsal'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, PORTAL_MIGRATION_DATABASE_URL: databaseUrl, DEMO_PASSWORD: password } = process.env
const agencyId = '1301'
const contextId = '976401'
const title = { en: 'Project progress report', fr: 'Rapport d’avancement du projet' }
const label = { en: 'Garden expenses', fr: 'Dépenses du jardin' }
const balance = {
  currency: 'CAD', agreementValue: '500.00', alreadyClaimed: '0.00', asOf: '2026-04-01T00:00:00Z', periodStart: '2026-04',
  categories: [{ id: 'garden', label, subsections: [{ id: 'seed', label, allocatedAmount: '500.00', alreadyClaimed: '0.00' }] }],
}

async function seedAgreement(db: Pool) {
  const context = {
    kind: 'agreement', title: label, streamId: '1307', opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
    financial: [{ fiscalYearId: '501', balance, lines: [{ categoryId: 'garden', subsectionId: 'seed', budgetLineItemId: '502' }] }],
  }
  await db.query('INSERT INTO business.funding_records (agency_id,id,revision,record) VALUES ($1,$2,1,$3)',
    [agencyId, contextId, { id: contextId, title: label, kind: 'agreement', parentId: '1307', amountCents: null }])
  await db.query('INSERT INTO business.contexts (agency_id,revision,context_id,context) VALUES ($1,1,$2,business.pin_agreement($1,$2,$3::jsonb))',
    [agencyId, contextId, context])
}

for (const locale of ['en', 'fr'] as const) {
  const french = locale === 'fr'
  const subject = french ? 'forecast' : 'claim'
  test('Reopen a saved ' + subject + ' form for editing only in ' + locale, async ({ page, browser }) => {
    if (!origin || !databaseUrl || !password || new URL(databaseUrl).pathname !== '/gcs_portal_demo')
      throw new Error('Requires the disposable PostgreSQL browser harness')
    const db = new Pool({ connectionString: databaseUrl })
    const errors = monitor(page)
    const width = french ? 375 : 1280
    const agency = routeRecordId('agency', agencyId)
    const link = (name: string) => page.getByRole('link', { name, exact: true })
    const forms = link(french ? 'Formulaires' : 'Forms')
    const save = button(page, french ? 'Enregistrer le brouillon' : 'Save draft')
    const done = button(page, french ? 'Enregistrer et revenir' : 'Save and go back')
    const fields = button(page, french ? 'Champs financiers' : 'Financial fields')
    const editForms = french ? 'Modifier les formulaires avec des champs de demande de remboursement ou de prévision'
      : 'Edit forms with Claim or Forecast fields'
    const disclosure = button(page, editForms)
    const chooser = page.locator('select#publication-form')
    const revision = french ? 'Version' : 'Revision'
    const preview = async () => {
      await button(page, french ? 'Aperçu' : 'Preview').press('Enter')
      await expect(page.locator('.form-preview h2')).toBeFocused()
      await expect(page.locator('.form-preview')).toContainText(label[locale])
      await expect(page.locator('.form-preview .financial-baseline')).toContainText(french ? '500,00' : '500.00')
      await button(page, french ? 'Configurer' : 'Configure').press('Enter')
      await expect(page.locator('#forms-mode-heading')).toBeFocused()
    }
    let formId: string | undefined
    try {
      await seedAgreement(db)
      await page.setViewportSize({ width, height: 900 })
      await page.goto(pageUrl(origin + '/', locale))
      await page.locator('input[type=email]').fill('demo-admin@example.test')
      await page.locator('input[type=password]').fill(password)
      await button(page, french ? 'Se connecter' : 'Sign in').press('Enter')
      await expect(page).toHaveURL(/home|accueil/)
      await page.goto(pageUrl(origin + '/funding?' + new URLSearchParams({ agency, record: routeRecordId('record', contextId), section: 'forms' }), locale))
      await link(french ? 'Publier des formulaires' : 'Publish forms').press('Enter')
      await button(page, french ? 'Créer un formulaire' : 'Create form').press('Enter')
      await page.locator('input#forms-title-en').fill(title.en)
      await page.locator('input#forms-title-fr').fill(title.fr)
      await button(page, french ? 'Ajouter une section' : 'Add a new section').press('Enter')
      await page.locator('input#section-en').fill('Expenses')
      await page.locator('input#section-fr').fill('Dépenses')
      await fields.press('Enter')
      if (french) await page.locator('select#forms-add-type').press('End')
      await expect(page.locator('select#forms-add-type')).toHaveValue(subject)
      await button(page, french ? 'Ajouter un champ' : 'Add field').press('Enter')
      await page.locator('input#forms-question-label-en').fill(label.en)
      await page.locator('input#forms-question-label-fr').fill(label.fr)
      await done.press('Enter')
      await expect(page.locator('.form-builder ol')).toContainText(label[locale])
      await done.press('Enter')
      await save.press('Enter')
      const reference = new URL(page.url()).pathname.split('/').at(-1)
      formId = readRouteId('form', reference)
      if (!formId) throw new Error('Missing form reference')
      const saved = page.locator('.form-reference')
      await expect(saved).toHaveText(reference + ' · ' + revision + ' 1')
      const reopen = async (name: string, version: number, context: string) => {
        await expect(disclosure).toBeVisible()
        await disclosure.press('Enter')
        await expect(page.getByText(french ? /ne peuvent pas être publiés/ : /cannot be published/)).toBeVisible()
        const edit = link(name + ' · ' + revision + ' ' + version + ' · ' + reference)
        await expect(edit).toBeVisible()
        if (context === contextId && version === 1) await page.screenshot({ path: test.info().outputPath('financial-forms.png'), fullPage: true })
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
        await edit.press('Enter')
        await expect(page).toHaveURL(url => url.pathname.endsWith('/' + reference) && url.searchParams.get('agency') === agency
          && url.searchParams.get('context') === routeRecordId('context', context) && !url.searchParams.has('create'))
        await expect(saved).toHaveText(reference + ' · ' + revision + ' ' + version)
      }
      await forms.press('Enter')
      await expect(chooser.locator('option[value="1308"]')).toContainText(title[locale])
      await expect(chooser.locator('option[value="' + formId + '"]')).toHaveCount(0)
      await reopen(title[locale], 1, contextId)
      await preview()
      const input = page.locator('input#forms-title-' + locale)
      await input.fill('Unsaved')
      await forms.press('Enter')
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(forms).toBeFocused()
      await expect(input).toHaveValue('Unsaved')
      await forms.press('Enter')
      await button(dialog, french ? 'Abandonner les modifications' : 'Discard changes').press('Enter')
      await expect(chooser).toBeVisible()
      await page.reload()
      await reopen(title[locale], 1, contextId)
      await expect(input).toHaveValue(title[locale])
      const revised = french ? 'Rapport révisé' : 'Revised report'
      await input.fill(revised)
      const sent = page.waitForRequest(request => request.method() === 'PUT' && request.url().endsWith('/forms/' + formId))
      await save.press('Enter')
      const definition = z.object({ definition: z.record(z.string(), z.unknown()) }).parse((await sent).postDataJSON()).definition
      await expect(saved).toContainText(revision + ' 2')
      await page.reload()
      await expect(input).toHaveValue(revised)
      await expect(saved).toContainText(revision + ' 2')
      await page.goto(pageUrl(origin + '/forms?' + new URLSearchParams({ agency, context: routeRecordId('context', '1304'), view: 'publish' }), locale))
      const publishingPage = page.url()
      await reopen(revised, 2, '1304')
      const editorPage = page.url()
      await preview()
      await button(page, french ? 'Modifier la section' : 'Edit section').press('Enter')
      const settings = button(page, french ? 'Paramètres de réponse' : 'Answer settings')
      await settings.press('Enter')
      const snapshot = page.locator('.subsection').filter({ has: page.getByRole('heading', {
        name: french ? 'Configuration financière' : 'Financial configuration', exact: true,
      }) })
      await expect(snapshot.locator('p strong')).toHaveText(balance.periodStart)
      await expect(snapshot).toContainText(french ? '500,00' : '500.00')
      await expect(snapshot).not.toContainText('1304')
      await done.press('Enter')
      await expect(settings).toBeFocused()
      await fields.press('Enter')
      await expect(link(french ? 'Catalogue de financement' : 'Funding catalogue')).toBeVisible()
      await expect(page.locator('select#forms-add-type')).toHaveCount(0)
      await done.press('Enter')
      await forms.press('Enter')
      await expect(page).toHaveURL(url => url.searchParams.get('context') === routeRecordId('context', '1304') && url.searchParams.get('view') === 'publish')
      await page.goto(pageUrl(origin + '/forms?' + new URLSearchParams({ agency, view: 'other' }), locale))
      await expect(page.locator('select#other-form-select')).toBeVisible()
      await expect(page.locator('select#other-form-select option[value="' + formId + '"]')).toHaveCount(0)
      const path = origin + '/v1/business/agencies/' + agencyId
      const pin = { formId, revision: 2 }
      const other = await page.request.post(path + '/other-forms/review', { headers: { origin },
        data: { form: pin, maxRuns: null, audience: { kind: 'all' } } })
      expect(other.status()).toBe(422)
      const workflow = { subject, fiscalYearId: '501', cadence: 'monthly', questions: [pin] }
      for (const attempt of [
        { publicationId: '976402', bundles: [{ subject: 'agreement', forms: [pin] }] },
        { publicationId: '976403', bundles: [], financialWorkflows: [workflow] },
      ]) {
        const response = await page.request.post(path + '/publications', { headers: { origin },
          data: { contextId, contextRevision: 1, expectedHead: null, organizationId: '1305', ...attempt } })
        expect(response.status()).toBe(422)
      }
      await page.goto(pageUrl(origin + '/forms?' + new URLSearchParams({ agency, context: routeRecordId('context', contextId), view: 'publish' }), locale))
      await page.locator('select#publication-organization').selectOption('1305')
      await chooser.selectOption('1308')
      const addForm = button(page, french ? 'Ajouter une version de formulaire' : 'Add form revision')
      await expect(addForm).toBeEnabled()
      await addForm.press('Enter')
      const pins = page.locator('form.production-form ol li')
      await expect(pins).toHaveCount(1)
      const year = page.locator('select#publication-year-' + subject)
      await year.press('End')
      await page.locator('select#publication-subject').press('End')
      await expect(chooser.locator('option[value="' + formId + '"]')).toHaveCount(0)
      await chooser.selectOption('1308')
      const addQuestionnaire = button(page, french ? 'Ajouter le questionnaire' : 'Add questionnaire')
      await expect(addQuestionnaire).toBeEnabled()
      await addQuestionnaire.press('Enter')
      await expect(pins).toHaveCount(2)
      const publish = french ? 'Publier les processus financiers' : 'Publish financial workflows'
      await button(page, publish).press('Enter')
      await expect(dialog).not.toContainText(revised)
      await button(dialog, publish).press('Enter')
      await expect(page.getByText(french ? 'Publication effectuée dans le Portail.' : 'Published in Portal.', { exact: true })).toBeVisible()
      await page.reload()
      await page.locator('select#publication-organization').selectOption('1305')
      await expect(year).toHaveValue('501')
      await expect(pins).toHaveCount(2)
      const ordinary = { formId: '1308', revision: 1 }
      const history = await db.query('SELECT organization_id, payload FROM business.publications WHERE agency_id=$1 AND context_id=$2', [agencyId, contextId])
      expect(history.rows).toMatchObject([{ organization_id: '1305', payload: { bundles: [
        { subject: 'agreement', forms: [ordinary] },
        { subject, forms: [{ formId: 'agreement-' + subject, definition: { questions: expect.arrayContaining([
          expect.objectContaining({ type: subject, config: expect.objectContaining(balance) }),
        ]) } }, ordinary] },
      ] } }])
      await link(french ? 'Retour aux formulaires de l’entente' : 'Back to agreement forms').press('Enter')
      await expect(page).toHaveURL(url => url.searchParams.get('section') === 'forms')
      const headers = { origin }
      const email = 'fictional-form-' + nanoid(8).toLowerCase() + '@example.test'
      const account = await page.request.post(origin + '/v1/access/accounts', {
        headers, data: { email, name: 'Fictional Form Officer', password },
      })
      await expect(account).toBeOK()
      const userId = z.object({ id: z.string() }).parse(await account.json()).id
      const grant = (role: 'editor' | 'viewer' | null) => page.request.put(origin + '/v1/access/grants', {
        headers, data: { agencyId, userId, role },
      })
      const staff = await browser.newPage({ viewport: { width, height: 900 } })
      const staffErrors = monitor(staff)
      try {
        await expect(await grant('viewer')).toBeOK()
        await expect(await staff.request.post(origin + '/v1/auth/sign-in/email', { headers, data: { email, password } })).toBeOK()
        await staff.goto(publishingPage)
        await expect(staff.getByRole('link', { name: french ? 'Retour aux formulaires de l’entente' : 'Back to agreement forms' })).toBeVisible()
        await expect(button(staff, editForms)).toHaveCount(0)
        await staff.goto(editorPage)
        await expect(staff.locator('.form-preview .financial-baseline')).toContainText(french ? '500,00' : '500.00')
        await expect(staff.locator('input#forms-title-en')).toHaveCount(0)
        const denied = await staff.request.put(path + '/forms/' + formId, { headers, data: { expectedRevision: 2, definition } })
        expect(denied.status()).toBe(403)
        await expect(await grant('editor')).toBeOK()
        await staff.goto(publishingPage)
        await button(staff, editForms).press('Enter')
        await staff.getByRole('link', { name: revised + ' · ' + revision + ' 2 · ' + reference, exact: true }).press('Enter')
        await expect(staff).toHaveURL(editorPage)
        await staff.locator('input#forms-title-' + locale).fill(revised + ' 3')
        await button(staff, french ? 'Enregistrer le brouillon' : 'Save draft').press('Enter')
        await expect(staff.locator('.form-reference')).toContainText(revision + ' 3')
        await staff.reload()
        await expect(staff.locator('input#forms-title-' + locale)).toHaveValue(revised + ' 3')
        expect(staffErrors).toEqual([])
      } finally {
        await staff.close()
        await expect(await grant(null)).toBeOK()
      }
      expect(errors).toEqual([])
    } finally {
      await db.query('DELETE FROM business.publications WHERE agency_id=$1 AND context_id=$2', [agencyId, contextId])
      await db.query('DELETE FROM business.contexts WHERE agency_id=$1 AND context_id=$2', [agencyId, contextId])
      await db.query('DELETE FROM business.funding_records WHERE agency_id=$1 AND id=$2', [agencyId, contextId])
      if (formId) await db.query('DELETE FROM business.forms WHERE agency_id=$1 AND form_id=$2', [agencyId, formId])
      await db.end()
    }
  })
}
