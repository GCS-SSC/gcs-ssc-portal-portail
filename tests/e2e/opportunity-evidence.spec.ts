import { addFormField, applicationQuestionSchema } from '@gcs-ssc-portal-portail/forms'
import { expect, test } from '@playwright/test'
import { displayRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { opportunityLink } from './helpers/admin-opportunity'
import { monitor, monitorWrites, questionnaires } from './helpers/application-rehearsal'
import { newOpportunity } from './helpers/opportunity-operations'

test('R2 • review the submitted bilingual forms after the library changes', async ({ page, browser }) => {
  const applicant = await browser.newPage()
  try {
    const { overview, setup, publish, allocate, reviewForms } = await newOpportunity(page, applicant)
    const [proposal, delivery] = questionnaires()
    if (!proposal || !delivery) throw new Error('Expected two application forms')
    delivery.questions.push(applicationQuestionSchema.parse({
      id: 'annex', label: { en: 'Attach annex', fr: 'Joignez l’annexe' },
      required: false, type: 'upload', accept: ['.pdf'], maxFiles: 1, maxBytes: 1024,
    }))
    delivery.pages[0]!.questionIds.push('annex')
    const { definition } = addFormField({ definition: proposal, type: 'repeat', nextQuestionSequence: 1 })
    const headers = { origin: new URL(setup).origin }
    const formPath = headers.origin + '/v1/business/agencies/1301/forms/'
    const forms = []
    for (const form of [definition, delivery]) {
      const formId = await allocate()
      await expect(await page.request.put(formPath + formId, { headers, data: { expectedRevision: 0, definition: form } })).toBeOK()
      forms.push({ formId, revision: 1 })
    }
    await expect(await page.request.put(setup, {
      headers, data: { action: 'save', forms, expectedRevision: 0, contextRevision: 1, acknowledged: false },
    })).toBeOK()
    await publish(forms, 1)
    const reviewed = await reviewForms([
      { formId: forms[0]!.formId, answers: {
        project: 'Book bus', renew: 'no', need: 'Serve remote communities',
        q_1: JSON.stringify([{ id: 'r_z', value: '' }, { id: 'r_a', value: '' }]),
        'q_2@r_z': 'First stop', 'q_2@r_a': 'Last stop',
      } },
      { formId: forms[1]!.formId, answers: {
        base: 'east', areas: JSON.stringify(['east', 'west']), start: '2027-02-28',
        plan: JSON.stringify([{ id: 'attachment-1', name: 'route.pdf', type: 'application/pdf', size: 321 }]),
        annex: JSON.stringify([{ id: 'attachment-1', name: 'route.pdf', type: 'application/octet-stream', size: 247 }]),
      } },
    ])
    const { submissionId } = z.object({ submissionId: z.string() }).parse(await reviewed.submit())
    await expect(await page.request.put(formPath + forms[0]!.formId, {
      headers, data: { expectedRevision: 1, definition: { ...definition, title: { en: 'New edition', fr: 'Nouvelle édition' } } },
    })).toBeOK()
    const errors = monitor(page)
    const writes = monitorWrites(page)
    await page.goto(overview + '&section=submissions#evidence')
    const report = page.locator('section.report')
    const reference = displayRecordId('submission', submissionId)
    await opportunityLink(report, 'View application ' + reference).press('Enter')
    await expect(report.getByRole('heading', { name: 'Submitted application', exact: true })).toBeFocused()
    expect(new URL(page.url()).hash).toBe('#evidence')
    const answers = report.locator('.survey-answer dd')
    await expect(answers).toHaveText(['Book bus', 'No', 'Serve remote communities', 'First stop', 'Last stop', 'East', 'West, East', '2027-02-28'])
    await expect(report.getByRole('heading', { level: 2 })).toHaveText(['Submitted application', /Proposal.*Revision 1/, /Delivery.*Revision 1/])
    await expect(report.getByText('Entry name (entry 2)')).toBeVisible()
    await expect(report.getByText('CAD 2,500.00')).toBeVisible()
    const uploads = report.locator('.survey-attachments')
    await expect(uploads.filter({ hasText: 'Attach plan' })).toContainText('route.pdf · 321 bytes · application/pdf')
    await expect(uploads.filter({ hasText: 'Attach annex' })).toContainText('route.pdf · 247 bytes · application/octet-stream')
    for (const form of forms) await expect(report.getByRole('heading').filter({ hasText: displayRecordId('form', form.formId) })).toBeVisible()
    await expect(report).not.toContainText('New edition')
    await page.setViewportSize({ width: 375, height: 812 })
    await page.locator('gcds-lang-toggle').getByRole('link').press('Enter')
    await expect(report.getByText('Nom de l’entrée (entrée 1)')).toBeVisible()
    await page.reload()
    await expect(report.getByRole('heading', { level: 2 })).toHaveText(['Demande soumise', /Proposition.*Révision 1/, /Réalisation.*Révision 1/])
    await expect(answers).toHaveText(['Book bus', 'Non', 'Serve remote communities', 'First stop', 'Last stop', 'Est', 'Ouest, Est', '2027-02-28'])
    await expect(report.getByText('2 500,00 CAD')).toBeVisible()
    await expect(uploads.filter({ hasText: 'Joignez le plan' })).toContainText('route.pdf · 321 octets · application/pdf')
    await expect(uploads.filter({ hasText: 'Joignez l’annexe' })).toContainText('route.pdf · 247 octets · application/octet-stream')
    await expect(report).not.toContainText(/Nouvelle édition|q_2@|r_z|attachment-1|\["east"/)
    await expect(report.locator('input,textarea,select,[download]')).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await opportunityLink(report, 'Retour aux demandes soumises').press('Enter')
    await expect(opportunityLink(report, 'Voir la demande ' + reference)).toBeFocused()
    expect(new URL(page.url()).hash).toBe('#evidence')
    expect(writes).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await applicant.close()
  }
})
