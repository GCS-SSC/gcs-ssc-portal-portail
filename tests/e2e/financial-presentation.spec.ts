import { pageUrl } from './helpers/page-url'
import { expect, test } from '@playwright/test'
import { routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { Pool } from 'pg'

const { TEST_PORTAL_ORIGIN: origin, TEST_ADMIN_ORIGIN: adminOrigin, ADMIN_MIGRATION_DATABASE_URL: adminUrl,
  PORTAL_MIGRATION_DATABASE_URL: databaseUrl, DEMO_PASSWORD: password } = process.env

test('Claim and Forecast use financial tables and inline editors with live drafts', async ({ page, browser }) => {
  if (!origin || !adminOrigin || !adminUrl || new URL(adminUrl).pathname !== '/gcs_admin_demo' || !databaseUrl || !password || new URL(databaseUrl).pathname !== '/gcs_portal_demo') {
    throw new Error('Requires the disposable PostgreSQL browser harness')
  }
  const browserErrors: string[] = []
  page.on('pageerror', error => browserErrors.push(error.message))
  const agencyId = '1301'
  const agreementId = 'financial-browser-agreement'
  const db = new Pool({ connectionString: databaseUrl })
  const config = {
    currency: 'CAD', agreementValue: '500.00', alreadyClaimed: '0.00', asOf: '2026-04-01T00:00:00Z',
    periodStart: '2026-04',
    categories: [{
      id: 'community', label: { en: 'Community', fr: 'Communauté' }, subsections: [
        { id: 'materials', label: { en: 'Materials', fr: 'Matériel' }, allocatedAmount: '500.00', alreadyClaimed: '0.00' },
      ],
    }],
  }
  const adminDb = new Pool({ connectionString: adminUrl })
  const title = { en: 'Financial agreement', fr: 'Entente financière' }
  const linkId = 'financial-browser-link'
  try {
    const context = { kind: 'agreement', title, streamId: '1307', opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
      proponentIds: ['1306'], financial: [{ fiscalYearId: '501', balance: config, lines: [
        { categoryId: 'community', subsectionId: 'materials', budgetLineItemId: '502' },
      ] }],
    }
    await adminDb.query(`UPDATE business.manual_funding SET revision=revision+1,records=records || $2::jsonb WHERE agency_id=$1`,
      [agencyId, JSON.stringify([{ id: agreementId, title, kind: 'agreement', parentId: '1307', amountCents: null }])])
    await adminDb.query("INSERT INTO business.contexts VALUES ($1,'manual',1,$2,$3)", [agencyId, agreementId, JSON.stringify(context)])
    await adminDb.query("INSERT INTO business.links VALUES ($1,$2,1,$3,'1305','1306',NULL,true)", [agencyId, linkId, agreementId])
    await db.query(`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
      VALUES ('1305', '1311', $1, 'agreement', $2, 'claim', 'manager'),
        ('1305', '1311', $1, 'agreement', $2, 'forecast', 'manager')`, [agencyId, agreementId])
  } finally {
    await Promise.all([db.end(), adminDb.end()])
  }

  const admin = await browser.newPage()
  try {
    await admin.goto(pageUrl(adminOrigin + '/'))
    await admin.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
    await admin.locator('gcds-input input[type=password]').fill(password)
    await admin.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(admin).toHaveURL(/home/)
    await admin.goto(pageUrl(adminOrigin + '/forms?' + new URLSearchParams({
      agency: routeRecordId('agency', agencyId), context: routeRecordId('context', agreementId), view: 'publish',
    })))
    await admin.locator('gcds-select #publication-link').selectOption(linkId)
    await admin.locator('gcds-select #publication-year-claim').selectOption('501')
    await admin.locator('gcds-select #publication-year-forecast').selectOption('501')
    await admin.getByRole('combobox', { name: 'Forecast cadence' }).selectOption('quarterly')
    await admin.locator('gcds-select #publication-subject').selectOption('forecast')
    await admin.locator('gcds-select #publication-form').selectOption('1308')
    await admin.getByRole('button', { name: 'Add questionnaire' }).click()
    await admin.getByRole('button', { name: 'Publish financial workflows', exact: true }).click()
    const dialog = admin.getByRole('dialog', { name: 'Publish these financial workflows?' })
    await expect(dialog).toContainText('2026-04')
    await admin.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await admin.getByRole('button', { name: 'Publish financial workflows', exact: true }).click()
    await dialog.getByRole('button', { name: 'Publish financial workflows', exact: true }).click()
    await expect(admin.getByText('Publication delivered to Portal.', { exact: true }).first()).toBeVisible()
    await admin.reload()
    await admin.locator('gcds-select #publication-link').selectOption(linkId)
    await expect(admin.locator('gcds-select #publication-year-claim')).toHaveValue('501')
    await expect(admin.locator('gcds-select #publication-year-forecast')).toHaveValue('501')
    await expect(admin.getByRole('combobox', { name: 'Forecast cadence' })).toHaveValue('quarterly')
    await admin.getByRole('button', { name: 'Create form', exact: true }).click()
    const fieldTypes = admin.getByRole('combobox', { name: 'Type of field to add' })
    await expect(fieldTypes.getByRole('option', { name: 'Claim field' })).toHaveCount(1)
    await expect(fieldTypes.getByRole('option', { name: 'Forecast field' })).toHaveCount(1)
  } finally {
    await admin.close()
  }

  await page.goto(pageUrl(origin + '/?mode=signin'))
  await page.locator('#applicant-email').fill('demo-applicant@example.test')
  await page.locator('#applicant-password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  const agreement = origin + '/agreements/' + routeRecordId('agreement', agreementId)
  const scope = '?' + new URLSearchParams({
    organization: routeRecordId('organization', '1305'), agency: routeRecordId('agency', agencyId),
  })
  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.goto(pageUrl(agreement + '/claims' + scope))
  await expect(page.locator('gcds-side-nav')).toBeVisible()
  await page.getByRole('button', { name: 'Start a claim' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Claim', exact: true })).toBeVisible()
  await expect(page.locator('gcds-breadcrumbs').getByRole('link', { name: 'Financial agreement' })).toBeVisible()
  await expect(page.locator('main').getByRole('link', { name: 'Financial agreement', exact: true })).toHaveAttribute('href', /\/en\/agreements\/[^/?]+\?/)
  await expect(page.locator('gcds-side-nav')).toHaveCount(0)
  await expect(page.getByText('Project delivery · Manager', { exact: true })).toBeVisible()
  await expect(page.getByText('Step 2 of 2', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Reporting period', exact: true })).toBeVisible()
  await expect(page.getByText('No expenses added yet.', { exact: true })).toBeVisible()
  await expect(page.getByText(/Captured budget/)).toContainText('500.00')
  await expect(page.getByRole('heading', { name: 'Supporting documents', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Review report', exact: true })).toBeDisabled()
  await page.screenshot({ path: test.info().outputPath('claim-blank.png'), fullPage: true })
  await page.getByRole('button', { name: 'Previous: progress', exact: true }).press('Enter')
  await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeFocused()
  await page.getByRole('textbox', { name: 'Describe progress this period' }).fill('Completed the workshop.')
  await page.getByRole('button', { name: 'Next: claim', exact: true }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Claim', exact: true })).toBeFocused()
  await page.locator('gcds-file-uploader input[type=file]').setInputFiles({
    name: 'workshop-receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('Fictional receipt'),
  })
  await expect(page.getByText('workshop-receipt.pdf', { exact: false }).first()).toBeVisible()
  const claimForm = await page.locator('main form').boundingBox()
  expect(claimForm?.width).toBe(1140)
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByRole('combobox', { name: 'Category', exact: false }).selectOption('community')
  await expect(page.getByRole('combobox', { name: 'Subsection', exact: false })).toHaveValue('materials')
  await page.getByRole('textbox', { name: 'Description' }).fill('Workshop materials')
  const amount = page.getByRole('textbox', { name: 'Amount (CAD)', exact: true })
  await amount.fill('12.50')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('workshop-receipt.pdf', { exact: false }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Previous: progress', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Describe progress this period' })).toHaveValue('Completed the workshop.')
  await page.getByRole('button', { name: 'Next: claim', exact: true }).click()
  const expense = page.getByRole('row').filter({ hasText: 'Workshop materials' })
  await expect(expense).toContainText('12.50')
  await expect(page.getByRole('columnheader', { name: 'Subsection / line item' })).toBeVisible()
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const filter = page.getByRole('dialog', { name: 'Filter results' })
  await filter.getByRole('textbox', { name: 'Keyword' }).fill('materials')
  await filter.getByRole('combobox', { name: 'Category', exact: true }).selectOption('Community')
  await filter.getByRole('button', { name: 'Apply filters', exact: true }).click()
  await expect(expense).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters', exact: true }).click()
  await expect(amount).toBeHidden()
  await page.getByRole('button', { name: 'Edit', exact: true }).press('Enter')
  await expect(amount).toBeVisible()
  await amount.clear()
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(amount).toBeHidden()
  await page.getByRole('button', { name: 'Review report', exact: true }).click()
  await expect(page.getByText('Review your answers and the current financial limits before submitting.', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: /Amount \(CAD\)/ }).press('Enter')
  await expect(amount).toBeFocused()
  await amount.fill('12.50')
  await page.getByRole('button', { name: 'Review report', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Review your answers', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Edit answers', exact: true }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Claim', exact: true })).toBeFocused()

  const claimUrl = new URL(page.url())
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(pageUrl(agreement + '/claims' + scope + '&draft=' + claimUrl.searchParams.get('draft') + '&lang=fr'))
  await expect(page.locator('gcds-side-nav')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Période de déclaration', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.getByRole('button', { name: 'Vérifier le rapport', exact: true }).click()
  await page.getByRole('button', { name: 'Soumettre', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('workshop-receipt.pdf', { exact: false })).toBeVisible()

  await page.goto(pageUrl(agreement + '/claims' + scope + '&lang=fr'))
  await page.getByRole('button', { name: 'Commencer une demande de remboursement', exact: true }).click()
  const cancel = page.getByRole('button', { name: 'Annuler le brouillon', exact: true })
  page.once('dialog', dialog => dialog.dismiss())
  await cancel.click()
  await expect(cancel).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await cancel.click()
  await expect(page.getByText('Brouillon annulé', { exact: true }).last()).toBeVisible()

  await page.setViewportSize({ width: 1440, height: 1100 })
  await page.goto(pageUrl(agreement + '/forecasts' + scope))
  await expect(page.locator('gcds-side-nav')).toBeVisible()
  await page.getByRole('button', { name: 'Start a forecast', exact: true }).click()
  await expect(page.locator('gcds-side-nav')).toHaveCount(0)
  await expect(page.getByText('Planning and outlook · Manager', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Expected expenditures', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Attachments', exact: true })).toBeVisible()
  await expect(page.locator('gcds-breadcrumbs').getByRole('link', { name: 'Financial agreement' })).toBeVisible()
  expect((await page.locator('main form').boundingBox())?.width).toBe(1140)
  await page.screenshot({ path: test.info().outputPath('forecast-blank.png'), fullPage: true })

  const forecastDraft = new URL(page.url()).searchParams.get('draft')
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(pageUrl(agreement + '/forecasts' + scope + '&draft=' + forecastDraft + '&lang=fr'))
  await expect(page.locator('gcds-side-nav')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Dépenses prévues', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Pièces jointes', exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'T1', exact: true })).toBeVisible()
  await expect(page.locator('main').getByRole('link', { name: 'Entente financière', exact: true })).toHaveAttribute('href', /\/fr\/ententes\/[^/?]+\?/)
  await expect(page.getByRole('columnheader', { name: 'Sous-section / poste' })).toBeVisible()
  await expect(page.getByText('Étape 1 sur 2', { exact: true })).toBeVisible()
  const continueForecast = page.getByRole('button', { name: 'Enregistrer et continuer', exact: true })
  await continueForecast.press('Enter')
  await expect(page.getByRole('link', { name: /Montants prévus.*Renseignez/ })).toBeVisible()
  await page.getByRole('button', { name: /^T1 ·/ }).click()
  await page.getByRole('button', { name: 'Modifier', exact: true }).click()
  await page.getByRole('textbox', { name: /avril/ }).fill('25,00')
  await continueForecast.press('Enter')
  await expect(page.getByText('Brouillon enregistré.', { exact: true })).toBeVisible()
  const correction = page.getByRole('link', { name: /juillet.*2026/ }).first()
  await correction.press('Enter')
  await expect(page.getByRole('textbox', { name: /juillet.*2026/ })).toBeFocused()

  for (const [index, month] of ['avril', 'juillet', 'octobre', 'janvier'].entries()) {
    await page.getByRole('button', { name: new RegExp('^T' + (index + 1) + ' ·') }).click()
    await page.getByRole('button', { name: 'Modifier', exact: true }).click()
    await page.getByRole('textbox', { name: new RegExp(month) }).fill(index === 0 ? '25,00' : '0')
  }
  await page.locator('gcds-file-uploader input[type=file]').setInputFiles({
    name: 'forecast-plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('Fictional plan'),
  })
  await continueForecast.press('Enter')
  await expect(page.getByText('Étape 2 sur 2', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Détails du projet', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Précédent : prévisions', exact: true }).click()
  await page.reload()
  await expect(page.getByText('Étape 1 sur 2', { exact: true })).toBeVisible()
  await expect(page.getByRole('row').filter({ hasText: 'Matériel' })).toContainText('25,00')
  await expect(page.getByText('forecast-plan.pdf', { exact: false }).first()).toBeVisible()
  await continueForecast.click()
  await page.getByRole('textbox', { name: 'État d’avancement' }).fill('Projet prêt.')
  await page.getByRole('button', { name: 'Enregistrer et vérifier', exact: true }).click()
  await page.getByRole('button', { name: 'Soumettre', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
  await page.reload()
  await expect(page.getByText('forecast-plan.pdf', { exact: false })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await page.goto(pageUrl(agreement + '/claims' + scope))
  await page.getByRole('button', { name: 'Start a claim' }).click()
  await expect(page.getByRole('heading', { name: 'Reporting period' })).toBeVisible()
  const oldClaim = page.url()
  const projected = new Pool({ connectionString: adminUrl })
  try {
    const fields = [
      { id: '51', target: 'claim', beforeEntity: true, en: 'Claim opening details', fr: 'Détails initiaux' },
      { id: '52', target: 'claim', beforeEntity: false, en: 'Claim closing details', fr: 'Détails finaux' },
      { id: '53', target: 'forecast', beforeEntity: true, en: 'Forecast assumptions', fr: 'Hypothèses de prévision' },
      { id: '54', target: 'forecast', beforeEntity: false, en: 'Forecast notes', fr: 'Notes de prévision' },
    ].map(({ id, target, beforeEntity, en, fr }) => {
      const title = { en, fr }
      return { target, title, nativeDefinition: { id }, definition: {
        fieldId: id, kind: 'text', required: true, order: 0, multiple: false, presentation: 'single_line',
        discriminator: false, minimum: null, maximum: null, decimalPlaces: null, structure: null, options: [],
        section: { id, title, order: 0, beforeEntity },
      } }
    })
    await projected.query(`INSERT INTO business.contexts
      SELECT agency_id, source_id, 2, context_id, context || jsonb_build_object('financialFields', $3::jsonb)
      FROM business.contexts WHERE agency_id=$1 AND source_id='manual' AND revision=1 AND context_id=$2`,
    [agencyId, agreementId, JSON.stringify(fields)])
  } finally {
    await projected.end()
  }

  const publisher = await browser.newPage()
  try {
    await publisher.goto(pageUrl(adminOrigin + '/'))
    await publisher.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
    await publisher.locator('gcds-input input[type=password]').fill(password)
    await publisher.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(publisher).toHaveURL(/home/)
    await publisher.goto(pageUrl(adminOrigin + '/forms?' + new URLSearchParams({
      agency: routeRecordId('agency', agencyId), context: routeRecordId('context', agreementId), view: 'publish',
    })))
    await publisher.locator('gcds-select #publication-link').selectOption(linkId)
    await publisher.locator('gcds-select #publication-subject').selectOption('claim')
    await publisher.locator('gcds-select #publication-form').selectOption('1308')
    await publisher.getByRole('button', { name: 'Add questionnaire' }).click()
    await publisher.locator('gcds-select #placement-claim-1308').selectOption('before')
    await publisher.locator('gcds-select #placement-forecast-1308').selectOption('before')
    const publish = publisher.getByRole('button', { name: 'Publish financial workflows', exact: true })
    await publish.click()
    const [delivery] = await Promise.all([
      publisher.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/v1/business/agencies/' + agencyId + '/publications'),
      publisher.getByRole('dialog').getByRole('button', { name: 'Publish financial workflows', exact: true }).click(),
    ])
    expect(delivery.ok()).toBe(true)
    expect(await delivery.json()).toMatchObject({ status: 'published' })
    await expect(publisher.getByText('Publication delivered to Portal.', { exact: true }).first()).toBeVisible()
    await publisher.reload()
    await publisher.locator('gcds-select #publication-link').selectOption(linkId)
    await expect(publisher.locator('gcds-select #placement-claim-1308')).toHaveValue('before')
    await expect(publisher.locator('gcds-select #placement-forecast-1308')).toHaveValue('before')
  } finally {
    await publisher.close()
  }

  await page.goto(oldClaim)
  await expect(page.getByRole('heading', { name: 'Reporting period' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Claim opening details' })).toHaveCount(0)
  await page.goto(pageUrl(agreement + '/claims' + scope))
  await page.getByRole('button', { name: 'Start a claim' }).click()
  const opening = page.getByRole('textbox', { name: 'Claim opening details' })
  await opening.fill('Applicant’s saved details')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
  await page.reload()
  await expect(opening).toHaveValue('Applicant’s saved details')
  await page.getByRole('button', { name: 'Next', exact: true }).press('Enter')
  await expect(page.getByRole('textbox', { name: 'Progress update' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Progress update' }).fill('Manual Claim section.')
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await page.getByRole('button', { name: 'Next: claim', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Reporting period', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Next', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Claim closing details' })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Forecast notes' })).toHaveCount(0)

  await page.goto(pageUrl(agreement + '/forecasts' + scope + '&lang=fr'))
  await page.getByRole('button', { name: 'Commencer une prévision' }).click()
  const forecastAssumptions = page.getByRole('textbox', { name: 'Hypothèses de prévision' })
  await expect(forecastAssumptions).toBeVisible()
  await continueForecast.click()
  await expect(page.getByRole('link', { name: /Hypothèses de prévision/ })).toBeVisible()
  await forecastAssumptions.fill('Hypothèses enregistrées.')
  await continueForecast.click()
  const manualForecastField = page.getByRole('textbox', { name: 'État d’avancement' })
  await expect(manualForecastField).toBeVisible()
  await manualForecastField.fill('Section de prévision manuelle.')
  await continueForecast.click()
  await expect(page.getByRole('heading', { name: 'Dépenses prévues', exact: true })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  expect(browserErrors).toEqual([])
})
