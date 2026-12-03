import { pageUrl } from './helpers/page-url'
import { expect, test } from '@playwright/test'
import { routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import { Pool } from 'pg'

const { TEST_PORTAL_ORIGIN: origin, PORTAL_MIGRATION_DATABASE_URL: databaseUrl, DEMO_PASSWORD: password } = process.env

test('Claim and Forecast use financial tables and inline editors with live drafts', async ({ page }) => {
  if (!origin || !databaseUrl || !password || new URL(databaseUrl).pathname !== '/gcs_portal_demo') {
    throw new Error('Requires the disposable PostgreSQL browser harness')
  }
  const agencyId = 'financial-browser-fixture'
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
  try {
    const bundles = ['claim', 'forecast'].map(subject => {
      const title = { en: subject === 'claim' ? 'Expense report' : 'Forecast report',
        fr: subject === 'claim' ? 'Rapport de dépenses' : 'Rapport de prévisions' }
      const definition = designerSurveySchema.parse({
        schemaVersion: 6, title, attachments: { enabled: false },
        questions: [{ id: 'financial', type: subject, label: title, required: true, config }],
        pages: [{ id: 'amounts', title, questionIds: ['financial'], groups: [], branches: [] }],
      })
      return { subject, forms: [{ formId: subject + '-report', revision: 1, definition }] }
    })
    const publication = {
      formatVersion: 1, agencyId, publicationId: 'financial-browser-publication', contextRevision: 1, bundles,
      link: { id: 'financial-browser-link', revision: 1, contextId: agreementId, organizationId: '1305',
        proponentId: '1306', connectionId: null, active: true },
      context: { kind: 'agreement', title: { en: 'Financial agreement', fr: 'Entente financière' },
        streamId: 'financial-stream', opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z',
        proponentIds: ['1306'], financial: [] },
    }
    await db.query(`INSERT INTO business.publications (agency_id, id, sequence, organization_id, context_id, payload)
      VALUES ($1, $2, 1, '1305', $3, $4)`, [agencyId, publication.publicationId, agreementId, JSON.stringify(publication)])
    await db.query(`INSERT INTO portal_subject_grant (organization_id, user_id, agency_id, kind, record_id, subject, role)
      VALUES ('1305', '1311', $1, 'agreement', $2, 'claim', 'manager'),
        ('1305', '1311', $1, 'agreement', $2, 'forecast', 'manager')`, [agencyId, agreementId])
  } finally {
    await db.end()
  }

  await page.goto(pageUrl(origin + '/'))
  await page.locator('#applicant-email').fill('demo-applicant@example.test')
  await page.locator('#applicant-password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/(?:home|accueil)/)
  const agreement = origin + '/agreements/' + routeRecordId('agreement', agreementId)
  const scope = '?' + new URLSearchParams({
    organization: routeRecordId('organization', '1305'), agency: routeRecordId('agency', agencyId),
  })
  await page.goto(pageUrl(agreement + '/claims' + scope))
  await page.getByRole('button', { name: 'Start a draft' }).click()
  await page.getByRole('button', { name: 'Add expense' }).click()
  await page.getByRole('combobox', { name: 'Budget combination' }).selectOption('community:materials')
  await page.getByRole('textbox', { name: 'Expense description' }).fill('Workshop materials')
  const amount = page.getByRole('textbox', { name: 'Amount (CAD)', exact: true })
  await amount.fill('12.50')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved.', { exact: true })).toBeVisible()
  await page.reload()
  const expense = page.getByRole('row').filter({ hasText: 'Workshop materials' })
  await expect(expense).toContainText('12.50')
  await page.getByRole('button', { name: 'Filter', exact: true }).click()
  const filter = page.getByRole('dialog', { name: 'Filter by column' })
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
  await page.getByRole('button', { name: 'Review', exact: true }).click()
  await page.getByRole('link', { name: /Amount \(CAD\)/ }).press('Enter')
  await expect(amount).toBeFocused()

  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(pageUrl(agreement + '/forecasts' + scope + '&lang=fr'))
  await page.getByRole('button', { name: 'Commencer un brouillon' }).click()
  await expect(page.getByRole('columnheader', { name: 'Trimestre 1', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Trimestre 2', exact: true }).click()
  await expect(page.getByRole('row').filter({ hasText: 'Matériel' })).toBeVisible()
  await page.getByRole('button', { name: 'Modifier', exact: true }).click()
  await expect(page.getByRole('textbox', { name: /juillet 2026/ })).toBeVisible()
  await expect(page.getByRole('textbox', { name: /avril 2026/ })).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})
