import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'
import { z } from 'zod'
import { Pool } from 'pg'
import { routeRecordId } from 'portal-portail-record-ids'
import { withRejectedPublicationCommit } from '../../scripts/testing/publication-commit'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, PORTAL_MIGRATION_DATABASE_URL: databaseUrl, DEMO_PASSWORD: password } = process.env
const agencyId = '1301'
const contextId = '7700'
const title = { en: 'Garden report', fr: 'Rapport du jardin' }
const balance = {
  currency: 'CAD', agreementValue: '500.00', alreadyClaimed: '0.00', asOf: '2026-04-01T00:00:00Z', periodStart: '2026-04',
  categories: [{ id: 'garden', label: title, subsections: [{ id: 'seed', label: title, allocatedAmount: '500.00', alreadyClaimed: '0.00' }] }],
}
const context = {
  kind: 'agreement', title, streamId: '1307', opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
  financial: [{ fiscalYearId: '501', balance, lines: [{ categoryId: 'garden', subsectionId: 'seed', budgetLineItemId: '502' }] }],
}
const ordinary = { formId: '7701', revision: 1 }
const progress = { formId: '1308', revision: 1 }
const duplicate = { formId: '7703', revision: 1 }
const other = { formId: '7702', revision: 1, otherForm: { maxRuns: 2 } }
const generated = {
  formId: 'agreement-forecast', revision: 1, definition: {
    schemaVersion: 6, title, attachments: { enabled: true },
    questions: [{ id: 'amounts', type: 'forecast', label: title, config: { ...balance, cadence: 'quarterly' }, required: true }],
    pages: [{ id: 'forecast', title, questionIds: ['amounts'], groups: [], branches: [] }],
  },
}
const first = [
  { subject: 'agreement', forms: [ordinary, progress, other] },
  { subject: 'forecast', forms: [progress, generated, ordinary] },
]
const second = [{ subject: 'agreement', forms: [{ ...ordinary, revision: 2 }] }]

async function activate(button: Locator) {
  await expect(button).toBeEnabled()
  await button.press('Enter')
}

async function seed(db: Pool) {
  await db.query(`INSERT INTO portal_organization (id,name)
    SELECT (7800+i)::text, 'Orchard ' || lpad(i::text, 2, '0') FROM generate_series(1,26) AS i`)
  await db.query('INSERT INTO business.funding_records (agency_id,id,revision,record) VALUES ($1,$2,1,$3)',
    [agencyId, contextId, { id: contextId, title, kind: 'agreement', parentId: '1307', amountCents: null }])
  await db.query('INSERT INTO business.contexts (agency_id,revision,context_id,context) VALUES ($1,1,$2,business.pin_agreement($1,$2,$3::jsonb))',
    [agencyId, contextId, context])
  for (const [formId, revision, name] of [
    [ordinary.formId, 1, title], [duplicate.formId, 1, title], [ordinary.formId, 2, { en: 'Revised garden report', fr: 'Rapport du jardin révisé' }],
    [other.formId, 1, { en: 'Distributed form', fr: 'Formulaire distribué' }],
  ]) {
    await db.query(`INSERT INTO business.forms (agency_id, form_id, revision, definition)
      SELECT agency_id,$2,$3,jsonb_set(definition,'{title}',$4::jsonb) FROM business.forms
      WHERE agency_id=$1 AND form_id='1308' AND revision=1`, [agencyId, formId, revision, name])
  }
  for (const [organizationId, publicationId, bundles] of [['7801', '7710', first], ['7802', '7711', second]]) {
    await db.query(`INSERT INTO business.publications (agency_id,id,organization_id,context_id,request,payload)
      VALUES ($1,$2,$3,$4,$5,$6)`, [agencyId, publicationId, organizationId, contextId, { expectedHead: null },
      { formatVersion: 1, agencyId, publicationId, contextKind: 'agreement', contextRevision: 1, bundles }])
  }
}

for (const locale of ['en', 'fr'] as const) {
  test('Agreement recipient selection, review and cadence change in ' + locale, async ({ page }) => {
    if (!origin || !databaseUrl || !password || new URL(databaseUrl).pathname !== '/gcs_portal_demo')
      throw new Error('Requires the disposable PostgreSQL browser harness')
    const adminUrl = process.env.ADMIN_MIGRATION_DATABASE_URL
    if (!adminUrl || new URL(adminUrl).pathname !== '/gcs_admin_demo') throw new Error('Requires the disposable Admin database')
    const admin = new Pool({ connectionString: adminUrl })
    const db = new Pool({ connectionString: databaseUrl })
    const history = async () => (await db.query<{ organization_id: string; request: object; payload: { publicationId: string } }>(
      `SELECT organization_id, request, payload FROM business.publications
      WHERE agency_id=$1 AND context_id=$2 ORDER BY sequence`, [agencyId, contextId])).rows
    const french = locale === 'fr'
    const endpoint = origin + '/v1/business/agencies/' + agencyId + '/publications'
    const errors: string[] = []
    const expectedError = (url: string, status: string) => url === endpoint && /409|500|503/.test(status)
      || url.startsWith(endpoint + '/') && status.includes('503')
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => {
      if (message.type() === 'error' && !expectedError(message.location().url, message.text())) errors.push(message.text())
    })
    page.on('response', response => {
      if (response.status() >= 400 && !expectedError(response.url(), String(response.status()))) errors.push(response.url())
    })
    try {
      expect(routeRecordId('form', ordinary.formId)).toMatch(/^M-[A-Z0-9]{4}$/)
      expect(routeRecordId('organization', '7801')).toMatch(/^N-[A-Z0-9]{4}$/)
      await seed(db)
      const initial = await history()
      await page.setViewportSize({ width: french ? 375 : 1280, height: 900 })
      await page.goto(pageUrl(origin + '/', locale))
      await page.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
      await page.locator('gcds-input input[type=password]').fill(password)
      await page.getByRole('button', { name: french ? 'Se connecter' : 'Sign in', exact: true }).press('Enter')
      await expect(page).toHaveURL(/home|accueil/)
      await page.goto(pageUrl(origin + '/forms?' + new URLSearchParams({
        agency: routeRecordId('agency', agencyId), context: routeRecordId('context', contextId), view: 'publish',
      }), locale))
      const recipient = page.locator('select#publication-organization')
      const search = page.locator('input#publication-search')
      const form = page.locator('.production-form').filter({ has: recipient })
      const chooser = page.locator('select#publication-form')
      const subject = page.locator('select#publication-subject')
      const year = page.locator('select#publication-year-forecast')
      const cadence = page.locator('select#publication-forecast-cadence')
      const dialog = page.getByRole('dialog')
      const publishName = french ? 'Publier les processus financiers' : 'Publish financial workflows'
      const publish = form.getByRole('button', { name: publishName, exact: true })
      const review = async () => {
        await activate(publish)
        await expect(dialog).toContainText('Orchard 01 ·')
      }
      const chooseFirst = async () => {
        await search.fill('Orchard 01')
        await recipient.press('ArrowDown')
        await expect(recipient).toHaveValue('7801')
        await expect(form.locator('ol').first().locator('li')).toHaveText([
          new RegExp(title[locale] + (french ? ' · Version 1' : ' · Revision 1')),
          french ? /Rapport d’avancement du projet · Version 1/ : /Project progress report · Revision 1/,
        ])
        await expect(chooser.locator('option[value="7702"]')).toHaveCount(0)
        await expect(year).toHaveValue('501')
        await expect(cadence).toHaveValue('quarterly')
        await expect(page.locator('select#placement-forecast-1308')).toHaveValue('before')
        await expect(page.locator('select#placement-forecast-7701')).toHaveValue('after')
      }
      await expect(recipient).toHaveValue('')
      await chooseFirst()
      await subject.press('End')
      await expect(subject).toHaveValue('forecast')
      await search.fill('Orchard 02')
      await expect(recipient).toHaveValue('')
      await expect(form.locator('ol')).toHaveCount(0)
      await expect(year).toHaveValue('disabled')
      await expect(chooser).toHaveValue('')
      await recipient.press('ArrowDown')
      await expect(recipient).toHaveValue('7802')
      await expect(form.locator('ol li')).toHaveCount(1)
      await expect(form.locator('ol')).toContainText(french ? 'Rapport du jardin révisé · Version 2' : 'Revised garden report · Revision 2')
      await chooser.press('End')
      await expect(chooser).not.toHaveValue('')
      await search.fill('Orchard')
      await recipient.press('Home')
      await expect(recipient).toHaveValue('')
      await expect(chooser).toHaveValue('')
      await chooseFirst()
      await expect(subject).toHaveValue('agreement')
      await form.locator('ol').first().getByRole('button', { name: (french ? 'Retirer · ' : 'Remove · ') + title[locale] }).press('Enter')
      await chooser.selectOption(duplicate.formId)
      await activate(form.getByRole('button', { name: french ? 'Ajouter une version de formulaire' : 'Add form revision', exact: true }))
      await review()
      const pinLabel = title[locale] + (french ? ' · Version 1 · ' : ' · Revision 1 · ')
      await expect(dialog.locator('ol').first()).toContainText(pinLabel + routeRecordId('form', duplicate.formId))
      await expect(dialog.locator('ul').last()).toContainText(pinLabel + routeRecordId('form', ordinary.formId))
      await expect(dialog.getByRole('heading', { name: french ? 'Éléments retirés' : 'Removed selections' })).toBeVisible()
      await expect(dialog).toContainText((french ? 'Entente' : 'Agreement') + ' · ' + title[locale])
      await page.keyboard.press('Escape')
      await expect(publish).toBeFocused()
      await expect(form.locator('ol').first().locator('li')).toHaveCount(2)
      expect(await history()).toEqual(initial)
      await search.fill('Orchard')
      await recipient.press('ArrowDown')
      await expect(recipient).toHaveValue('7802')
      await expect(form.locator('ol')).toContainText(french ? 'Rapport du jardin révisé · Version 2' : 'Revised garden report · Revision 2')
      await recipient.press('End')
      await expect(form.locator('ol')).toHaveCount(0)
      await chooseFirst()
      await cadence.press('Home')
      await review()
      await expect(dialog).toContainText(french ? 'Mensuelle' : 'Monthly')
      await expect(dialog).not.toContainText(french ? 'Éléments retirés' : 'Removed selections')
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(french ? 375 : 1280)
      await withRejectedPublicationCommit(admin, async () => {
        const failed = page.waitForResponse(response => response.url() === endpoint)
        await activate(dialog.getByRole('button', { name: publishName, exact: true }))
        expect((await failed).status()).toBe(500)
      })
      const interrupted = await history()
      expect(interrupted).toHaveLength(3)
      const publicationId = interrupted[2]!.payload.publicationId
      const checked = page.waitForResponse(response => response.url() === endpoint + '/' + publicationId)
      await activate(page.getByRole('button', { name: french ? 'Vérifier la publication' : 'Check publication' }))
      expect((await checked).status()).toBe(503)
      await activate(page.getByRole('button', { name: french ? 'Réessayer la publication' : 'Retry publication' }))
      await expect(page.getByText(french ? 'Publication effectuée dans le Portail.' : 'Published in Portal.', { exact: true })).toBeVisible()
      const saved = await history()
      expect(saved).toEqual(interrupted)
      expect((await admin.query(
        "SELECT target_id FROM admin_access_audit WHERE agency_id=$1 AND action='publication.record' AND target_id=$2",
        [agencyId, publicationId],
      )).rows).toEqual([{ target_id: publicationId }])
      expect(saved.slice(0, 2)).toEqual(initial)
      expect(saved[2]).toMatchObject({
        organization_id: '7801',
        request: { expectedHead: '7710', financialWorkflows: [{ subject: 'forecast', cadence: 'monthly', fiscalYearId: '501' }] },
        payload: { bundles: [first[0], { subject: 'forecast', forms: [progress, {
          formId: 'agreement-forecast', definition: { questions: expect.arrayContaining([
            expect.objectContaining({ type: 'forecast', config: expect.objectContaining({ cadence: 'monthly' }) }),
          ]) },
        }, ordinary] }] },
      })
      await page.reload()
      await expect(recipient).toHaveValue('')
      await search.fill('Orchard 01')
      await recipient.press('ArrowDown')
      await expect(cadence).toHaveValue('monthly')
      await review()
      const competing = await page.request.post(endpoint, {
        headers: { origin }, data: { ...saved[2]?.request, expectedHead: saved[2]?.payload.publicationId, publicationId: french ? '7713' : '7712', bundles: second },
      })
      expect(competing.ok()).toBe(true)
      const changed = await history()
      const conflict = page.waitForResponse(response => response.url() === endpoint)
      await activate(dialog.getByRole('button', { name: publishName, exact: true }))
      expect((await conflict).status()).toBe(409)
      await expect(page.getByRole('button', { name: french ? 'Réessayer la publication' : 'Retry publication' })).toHaveCount(0)
      await page.getByRole('button', { name: french ? 'Recharger les fiches' : 'Reload records' }).press('Enter')
      await expect(recipient).toHaveValue('')
      await recipient.press('ArrowDown')
      await expect(form.locator('ol').first()).toContainText(french ? 'Rapport du jardin révisé · Version 2' : 'Revised garden report · Revision 2')
      await review()
      await dialog.getByRole('button', { name: french ? 'Annuler' : 'Cancel', exact: true }).press('Enter')
      await expect(publish).toBeFocused()
      await db.query('INSERT INTO business.contexts (agency_id,revision,context_id,context) VALUES ($1,2,$2,business.pin_agreement($1,$2,$3::jsonb))',
        [agencyId, contextId, { ...context, financial: context.financial.map(entry => ({ ...entry, fiscalYearId: '503' })) }])
      await page.reload()
      await search.fill('Orchard 01')
      await recipient.press('ArrowDown')
      await expect(year).toHaveValue('')
      await expect(year.locator('option:checked')).toContainText('2026-04')
      const ordinaryName = french ? 'Publier l’ensemble' : 'Publish bundle'
      await activate(form.getByRole('button', { name: ordinaryName, exact: true }))
      await expect(dialog).toContainText(french ? 'Le budget publié est indisponible' : 'The published budget is unavailable')
      await expect(dialog.getByRole('button', { name: ordinaryName, exact: true })).toBeDisabled()
      await page.keyboard.press('Escape')
      await year.press('End')
      await expect(year).toHaveValue('503')
      await expect(page.locator('select#placement-forecast-1308')).toHaveValue('before')
      await expect(cadence).toHaveValue('monthly')
      await review()
      await expect(dialog).toContainText(routeRecordId('fiscalYear', '501'))
      await expect(dialog).toContainText(routeRecordId('fiscalYear', '503'))
      await page.keyboard.press('Escape')
      await year.press('Home')
      await expect(year).toHaveValue('disabled')
      await activate(form.getByRole('button', { name: ordinaryName, exact: true }))
      await expect(dialog).toContainText((french ? 'Prévision' : 'Forecast') + ' · 2026-04')
      await expect(dialog).toContainText((french ? 'Prévision' : 'Forecast') + ' · ' + title[locale])
      await expect(dialog.getByRole('button', { name: ordinaryName, exact: true })).toBeEnabled()
      await page.keyboard.press('Escape')
      await form.locator('ol').getByRole('button', { name: /^(Remove|Retirer) · / }).press('Enter')
      await activate(form.getByRole('button', { name: ordinaryName, exact: true }))
      await expect(dialog).toContainText(french ? 'Formulaire distribué' : 'Distributed form')
      await expect(dialog.getByRole('heading', { name: french ? 'Éléments retirés' : 'Removed selections' })).toBeVisible()
      await activate(dialog.getByRole('button', { name: ordinaryName, exact: true }))
      await expect(page.getByText(french ? 'Publication effectuée dans le Portail.' : 'Published in Portal.', { exact: true })).toBeVisible()
      const removed = await history()
      expect(removed.slice(0, -1)).toEqual(changed)
      expect(removed.at(-1)?.payload).toMatchObject({ bundles: [{ subject: 'agreement', forms: [other] }] })
      await page.reload()
      await search.fill('Orchard 01')
      await recipient.press('ArrowDown')
      await expect(form.locator('ol')).toHaveCount(0)
      await expect(year).toHaveValue('disabled')
      await expect(form.getByRole('button', { name: ordinaryName, exact: true })).toBeDisabled()
      await search.fill('Orchard 02')
      await recipient.press('ArrowDown')
      await expect(recipient).toHaveValue('7802')
      await activate(form.getByRole('button', { name: ordinaryName, exact: true }))
      await page.route(endpoint, async route => {
        const request = route.request().postDataJSON()
        const { publicationId: id, organizationId, contextRevision } = z.object({
          publicationId: z.string(), organizationId: z.string(), contextRevision: z.number(),
        }).parse(request)
        await db.query(`INSERT INTO business.publications (agency_id,id,organization_id,context_id,request,payload)
          VALUES ($1,$2,$3,$4,$5,$6)`, [agencyId, id, organizationId, contextId, request,
          { formatVersion: 1, agencyId, publicationId: id, contextKind: 'agreement', contextRevision, bundles: second }])
        await route.continue()
      }, { times: 1 })
      const missing = page.waitForResponse(endpoint)
      await activate(dialog.getByRole('button', { name: ordinaryName, exact: true }))
      const denied = await missing
      expect(denied.status()).toBe(503)
      expect.soft((await denied.json()).data.code).toBe('PUBLICATION_AUDIT_REVIEW_REQUIRED')
      await expect(page.locator('gcds-error-message')).toContainText(french ? 'Communiquez avec un administrateur' : 'Contact an administrator')
      await expect(page.getByRole('button', { name: french ? 'Réessayer la publication' : 'Retry publication' })).toHaveCount(0)
      await page.getByRole('link', { name: french ? 'Retour aux formulaires de l’entente' : 'Back to agreement forms' }).press('Enter')
      await expect(page).toHaveURL(url => url.searchParams.get('section') === 'forms')
      const unresolved = await history()
      expect(unresolved).toHaveLength(removed.length + 1)
      expect(unresolved.slice(0, -1)).toEqual(removed)
      expect((await admin.query('SELECT 1 FROM admin_access_audit WHERE agency_id=$1 AND target_id=$2',
        [agencyId, unresolved.at(-1)?.payload.publicationId])).rowCount).toBe(0)
      expect(errors).toEqual([])
    } finally {
      await db.query('DELETE FROM business.publications WHERE agency_id=$1 AND context_id=$2', [agencyId, contextId])
      await db.query('DELETE FROM business.contexts WHERE agency_id=$1 AND context_id=$2', [agencyId, contextId])
      await db.query('DELETE FROM business.funding_records WHERE agency_id=$1 AND id=$2', [agencyId, contextId])
      await db.query('DELETE FROM business.forms WHERE agency_id=$1 AND form_id IN ($2,$3,$4)', [agencyId, ordinary.formId, other.formId, duplicate.formId])
      await db.query('DELETE FROM portal_organization WHERE id IN (SELECT (7800+i)::text FROM generate_series(1,26) AS i)')
      await Promise.all([db.end(), admin.end()])
    }
  })
}
