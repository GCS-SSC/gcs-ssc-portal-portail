import { expect, test } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { opportunityLink } from './helpers/admin-opportunity'
import { answerFundingQuestions, authorFundingQuestions, checkAnswerTypes } from './helpers/funding-questions'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env
const agencyId = '1301'
const eligibility = { en: 'Only local libraries qualify.', fr: 'Seules les bibliothèques locales sont admissibles.' }
const prompt = { en: 'Attach a budget', fr: 'Joignez un budget' }
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name, exact: true })

function monitor(page: Page) {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.method() + ' ' + request.url())
  })
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  return errors
}

async function openApplication(page: Page) {
  if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/?lang=en'))
  await page.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
  await page.locator('gcds-input input[type=password]').fill(DEMO_PASSWORD)
  await button(page, 'Sign in').click()
  await expect(page).toHaveURL(/\/home/)
  const path = TEST_ADMIN_ORIGIN + '/v1/business/agencies/' + agencyId
  const headers = { origin: TEST_ADMIN_ORIGIN }
  const allocation = await page.request.post(path + '/record-ids', { headers, data: {} })
  await expect(allocation).toBeOK()
  const { id } = z.object({ id: z.string().regex(/^[1-9]\d*$/) }).parse(await allocation.json())
  const businessReference = 'LIB-' + nanoid(8)
  const title = { en: 'Library grants ' + businessReference, fr: 'Subventions aux bibliothèques ' + businessReference }
  const saved = await page.request.put(path + '/opportunities', {
    headers,
    data: {
      id, expectedRevision: 0, title, businessReference, supportEmail: 'libraries@example.test',
      streamIds: ['1307'], information: { eligibility, minimumCents: 100, maximumCents: 50000 },
    },
  })
  await expect(saved).toBeOK()
  const query = new URLSearchParams({
    agency: routeRecordId('agency', agencyId), opportunity: routeRecordId('opportunity', id), section: 'application',
  })
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/opportunities?' + query))
  await expect(page.getByText('No questionnaires selected.', { exact: true })).toBeVisible()
  return title
}

async function addDocument(page: Page) {
  await button(page, 'Add a new question').click()
  await expect(page.getByRole('heading', { name: 'Financials — Question' })).toBeFocused()
  const advance = button(page, 'Save and continue')
  await advance.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Enter the question in both languages' })).toBeVisible()
  await page.locator('input#prompt-en').fill(prompt.en)
  await page.locator('input#prompt-fr').fill(prompt.fr)
  await page.locator('input#optional-yes').press('Space')
  await advance.click()
  await expect(page.getByRole('heading', { name: 'Financials — Answer type' })).toBeFocused()
  await page.locator('input#answer-upload').press('Space')
  await expect(page.locator('.example .survey-page')).toContainText(prompt.en)
  await advance.click()
  await expect(page.getByText(/Only file metadata is saved/)).toContainText('.pdf')
  await button(page, 'Back').click()
  await expect(page.locator('input#answer-upload')).toBeChecked()
  await advance.click()
  await advance.click()
}

async function checkWidth(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
}

async function rehearse(page: Page, title: typeof eligibility) {
  await expect(page.getByRole('button', { name: /ODT/ })).toHaveCount(0)
  await expect(page.locator('select#preview-language')).toHaveCount(0)
  await button(page, 'Preview application').click()
  const language = page.locator('select#preview-language')
  const next = button(page, 'Continue')
  const yes = page.locator('input#preview-eligible-yes')
  await expect(page.getByText(eligibility.en, { exact: true })).toBeVisible()
  await next.press('Enter')
  await expect(yes).toBeFocused()
  await page.locator('input#preview-eligible-no').press('Space')
  await next.click()
  await expect(page.getByText('You cannot apply because you do not meet the eligibility criteria.')).toBeVisible()
  await expect(next).toHaveCount(0)
  await button(page, 'Change answer').click()
  await yes.press('Space')
  await next.click()
  await expect(page.getByRole('heading', { name: 'Required checks' })).toBeFocused()
  const checks = {
    legalName: 'Sample Library', organizationType: 'Charity', registeredAddress: '1 Fictional Lane',
    spendingLocation: 'Ottawa', amountCents: '501',
  }
  for (const [key, value] of Object.entries(checks)) await page.locator('input#preview-' + key).fill(value)
  await page.locator('input#preview-confirmed-yes').press('Space')
  await next.click()
  const amount = page.locator('input#preview-amountCents')
  await expect(amount).toBeFocused()
  await amount.fill('250')
  await next.click()
  await expect(page.getByText(prompt.en, { exact: false }).first()).toBeVisible()
  await page.locator('gcds-file-uploader input[type=file]').setInputFiles({
    name: 'budget.txt', mimeType: 'text/plain', buffer: Buffer.from('Fictional budget'),
  })
  await expect(page.getByText(/Some files were skipped/)).toBeVisible()
  const project = page.locator('.survey-page gcds-input input[id^="q_"]')
  await project.fill('library '.repeat(301).trim())
  await next.click()
  await expect(page.locator('.local-error-index')).toBeVisible()
  await expect(page.locator('.local-error-index h3')).toBeFocused()
  const answer = 'library '.repeat(300).trim()
  await project.fill(answer)
  await expect(page.locator('.application-preview')).toContainText('Application revision 4 · Listing revision 1')
  await expect(page.getByRole('button', { name: /ODT/ })).toHaveCount(0)
  await language.selectOption('fr')
  await expect(page.getByRole('heading', { name: title.fr })).toBeVisible()
  await expect(page.getByText(prompt.fr, { exact: false }).first()).toBeVisible()
  await expect(project).toHaveValue(answer)
  await checkWidth(page)
  await button(page, 'Continuer').click()
  await expect(page.getByRole('heading', { name: 'Vérifiez vos réponses' })).toBeFocused()
  await expect(page.getByText(checks.legalName, { exact: true })).toBeVisible()
  await expect(page.locator('.application-preview')).toContainText('Révision de la demande 4 · Révision de l’annonce 1')
  await expect(page.getByRole('button', { name: /ODT/ })).toHaveCount(0)
  await button(page, 'Recommencer l’aperçu').click()
  await expect(page.getByText(eligibility.fr, { exact: true })).toBeVisible()
  await expect(yes).not.toBeChecked()
  await yes.press('Space')
  await button(page, 'Continuer').click()
  await expect(page.locator('input#preview-legalName')).toHaveValue('')
  await button(page, 'Retour à la création de la demande').click()
}

async function editSections(page: Page) {
  const editor = page.locator('.form-builder')
  const add = button(editor, 'Add a new section')
  const done = button(editor, 'Save and go back')
  const rename = async (en: string, fr: string) => {
    await page.locator('input#section-en').fill(en)
    await page.locator('input#section-fr').fill(fr)
  }
  await add.click()
  await rename('Temporary', 'Temporaire')
  await done.click()
  await add.click()
  await rename('Financials', 'Finances')
  await button(editor, 'Add a new question').click()
  await page.locator('input#prompt-en').fill('Project name')
  await page.locator('input#prompt-fr').fill('Nom du projet')
  await page.locator('input#optional-no').press('Space')
  await button(editor, 'Save and continue').click()
  await page.locator('input#answer-text').press('Space')
  await button(editor, 'Save and continue').click()
  await addDocument(page)
  const upload = editor.getByRole('listitem').filter({ hasText: prompt.en })
  await expect(upload).toContainText('Document upload · Optional')
  await expect(button(upload, 'Down')).toBeDisabled()
  await button(upload, 'Up').press('Enter')
  await expect(editor.getByRole('status')).toContainText('Attach a budget — Moved to position 1')
  await expect(button(upload, 'Up')).toBeDisabled()
  await rename('Project costs', 'Coûts du projet')
  await done.click()
  const costs = editor.locator('section').filter({ hasText: 'Project costs' })
  await expect(button(costs, 'Down')).toBeDisabled()
  await button(costs, 'Up').press('Enter')
  await expect(editor.getByRole('status')).toContainText('Project costs — Moved to position 3')
  await expect(costs.getByRole('heading')).toHaveText('3. Project costs')
  await expect(button(costs, 'Up')).toBeDisabled()
  const temporary = editor.locator('section').filter({ hasText: '4. Temporary' })
  await button(temporary, 'Edit section').click()
  const remove = button(editor, 'Delete section')
  await remove.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Delete section — Temporary' })
  await button(dialog, 'Cancel').click()
  await expect(remove).toBeFocused()
  await expect(temporary).toBeVisible()
  await remove.press('Enter')
  await button(dialog, 'Confirm deletion').click()
  await expect(temporary).toHaveCount(0)
  await expect(costs.getByRole('listitem')).toHaveText([/Attach a budget/, /Project name/])
  await button(editor, 'Save application').click()
}

async function publish(page: Page) {
  const review = button(page, 'Review application')
  await expect(review).toBeDisabled()
  const checks = page.locator('section').filter({ has: page.getByRole('heading', { name: '2. Required checks' }) })
  await button(checks, 'View').click()
  await page.getByRole('checkbox', { name: /I understand what applicants must provide/ }).press('Space')
  await button(page, 'Save and return to application').click()
  await expect(review).toBeEnabled()
  await review.click()
  await expect(page.getByRole('heading', { name: 'Review application' })).toBeFocused()
  for (const text of Object.values(eligibility)) await expect(page.getByText(text, { exact: true })).toBeVisible()
  await expect(page.getByRole('main').getByRole('heading', { level: 3 })).toHaveText([
    '1. Eligibility', '2. Required checks', /Library proposal .* Revision 1/,
  ])
  await button(page, 'Cancel').click()
  await expect(button(page, 'Create a new form')).toBeVisible()
  await review.click()
  await button(page, 'Confirm').click()
  const published = page.getByText('Form published, listing not live', { exact: true })
  await expect(published).toBeVisible()
  await page.reload()
  await expect(published).toBeVisible()
  await expect(button(page, 'Create a new form')).toHaveCount(0)
  await expect(button(page, 'Edit')).toHaveCount(0)
  await button(page, 'Return to listing').click()
  await expect(page).toHaveURL(url => url.searchParams.get('section') === 'listing')
  await expect(page.getByRole('heading', { name: 'Listing checklist' })).toBeVisible()
}

async function previewReleasedApplication(page: Page, title: typeof eligibility) {
  await opportunityLink(page, 'Preview listing').click()
  await button(page, 'Preview in French').click()
  const frenchListing = button(page, 'Demande de financement')
  await frenchListing.click()
  const language = page.locator('select#preview-language')
  await expect(language).toHaveValue('fr')
  await expect(page.getByRole('heading', { name: title.fr })).toBeVisible()
  await expect(page.getByText(eligibility.fr, { exact: true })).toBeVisible()
  await button(page, 'Retour à la création de la demande').click()
  await expect(page.getByRole('heading', { name: 'Preview listing', exact: true })).toBeVisible()
  await expect(frenchListing).toBeVisible()
  await expect(button(page, 'Prévisualiser en anglais')).toBeVisible()
  await frenchListing.click()
  await language.selectOption('en')
  await button(page, 'Return to application builder').click()
  await expect(button(page, 'Funding application')).toBeVisible()
  await expect(button(page, 'Preview in French')).toBeVisible()
}

test('AP-1, AP-4–6, PB-1 · build, rehearse and release an application before its listing', async ({ page }) => {
  test.skip(!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
  test.setTimeout(120_000)
  const errors = monitor(page)
  const title = await openApplication(page)
  const create = button(page, 'Create a new form')
  await create.focus()
  await page.keyboard.press('Enter')
  await page.locator('input#application-title-en').fill('Library proposal')
  await expect(create).toBeDisabled()
  await page.locator('input#application-title-fr').fill('Projet de bibliothèque')
  await create.click()
  await editSections(page)
  const commit = button(page, 'Save revision to library and use it')
  await expect(commit).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Unfinished questionnaire · Library proposal' })).toBeVisible()
  await expect(button(page, 'Edit question')).toHaveCount(0)
  await expect(button(page, 'Edit')).toHaveCount(0)
  const editor = page.locator('.form-builder')
  await expect(editor.getByRole('heading')).toHaveText(['3. Project costs'])
  await expect(editor.getByRole('listitem')).toHaveText([/Attach a budget.*Optional/, /Project name.*Required/])
  await expect(editor.getByRole('listitem').getByRole('button')).toHaveCount(0)
  await commit.click()
  const revision = page.getByRole('heading', { name: /Library proposal .* Revision 1/ })
  await expect(revision).toBeVisible()
  const label = await revision.innerText()
  await expect(button(page, 'Add a new section')).toBeVisible()
  await expect(editor.getByRole('listitem').getByRole('button')).toHaveCount(0)
  await button(page, 'Edit section').press('Enter')
  await expect(page.locator('input#section-en')).toHaveValue('Project costs')
  const upload = editor.getByRole('listitem').filter({ hasText: prompt.en })
  await button(upload, 'Edit question').press('Enter')
  await expect(page.locator('input#prompt-en')).toHaveValue(prompt.en)
  await button(editor, 'Cancel').click()
  await expect(button(upload, 'Edit question')).toBeFocused()
  await button(editor, 'Cancel').click()
  await expect(button(page, 'Edit section')).toBeFocused()
  await expect(editor.getByRole('listitem').getByRole('button')).toHaveCount(0)
  await button(page, 'Remove').click()
  await expect(page.getByText('No questionnaires selected.', { exact: true })).toBeVisible()
  await page.locator('select#application-library').selectOption({ label })
  await button(page, 'Add form').click()
  await expect(revision).toBeVisible()
  await page.setViewportSize({ width: 375, height: 812 })
  await checkWidth(page)
  await rehearse(page, title)
  await publish(page)
  await previewReleasedApplication(page, title)
  expect(errors).toEqual([])
})

const cityError = { en: 'Enter at least four characters.', fr: 'Entrez au moins quatre caractères.' }
const exitMessage = { en: 'Ottawa is already covered.', fr: 'Ottawa est déjà desservie.' }

async function designServiceArea(page: Page) {
  const create = button(page, 'Create a new form')
  await create.press('Enter')
  await page.locator('input#application-title-en').fill('Library services')
  await page.locator('input#application-title-fr').fill('Services de bibliothèque')
  await create.click()
  const editor = page.locator('.form-builder')
  const done = button(editor, 'Save and go back')
  async function section(en: string, fr: string) {
    await button(editor, 'Add a new section').press('Enter')
    await page.locator('input#section-en').fill(en)
    await page.locator('input#section-fr').fill(fr)
  }
  async function question(en: string, fr: string, kind: 'text' | 'attestation') {
    await button(editor, 'Add a new question').press('Enter')
    await page.locator('input#prompt-en').fill(en)
    await page.locator('input#prompt-fr').fill(fr)
    await page.locator('input#optional-no').press('Space')
    const advance = button(editor, 'Save and continue')
    await advance.press('Enter')
    await checkAnswerTypes(editor)
    await page.locator('input#answer-' + kind).press('Space')
    await advance.press('Enter')
  }
  await section('Service area', 'Zone de service')
  await question('City served', 'Ville desservie', 'text')
  await button(editor, 'Visibility and validation').press('Enter')
  await expect(editor.getByRole('heading', { name: 'City served' })).toBeFocused()
  await editor.locator('select#question-add-rule').selectOption('length')
  await editor.locator('input#question-rule-0-min').fill('4')
  await editor.locator('textarea#question-rule-0-message-en').fill(cityError.en)
  await done.press('Enter')
  await expect(editor.locator('gcds-error-summary')).toBeFocused()
  await editor.getByRole('link', { name: /Enter the validation message in both languages/ }).press('Enter')
  await expect(editor.locator('textarea#question-rule-0-message-fr')).toBeFocused()
  await editor.locator('textarea#question-rule-0-message-fr').fill(cityError.fr)
  await done.press('Enter')
  await authorFundingQuestions(editor)
  await button(editor, 'Question groups, branches and exits').press('Enter')
  await button(editor, 'Add branch').press('Enter')
  await editor.locator('select#designer-branch-0-operator-0').selectOption('equals')
  await editor.locator('input#designer-branch-0-value').fill('Ottawa')
  await editor.locator('select#designer-branch-0-destination').selectOption('@exit')
  for (const lang of ['en', 'fr'] as const) await editor.locator('input#designer-branch-0-message-' + lang).fill(exitMessage[lang])
  await checkWidth(page)
  await done.press('Enter')
  await section('Coverage', 'Couverture')
  await question('New service', 'Nouveau service', 'attestation')
  const settings = button(editor, 'Visibility and validation')
  await settings.press('Enter')
  await button(editor, 'Add condition').press('Enter')
  await expect(editor.locator('select#forms-condition-operator-0')).toHaveValue('answered')
  await done.press('Enter')
  await expect(settings).toBeFocused()
  await done.press('Enter')
  await button(editor, 'Form messages').press('Enter')
  await page.locator('textarea#designer-intro-en').fill('Tell us about your community.')
  await page.locator('textarea#designer-intro-fr').fill('Parlez-nous de votre collectivité.')
  await button(editor, 'Save application').click()
  const commit = button(page, 'Save revision to library and use it')
  await expect(commit).toBeVisible()
  await page.reload()
  await button(editor, 'Form settings').press('Enter')
  await button(editor, 'Form messages').press('Enter')
  await expect(page.locator('textarea#designer-intro-fr')).toHaveValue('Parlez-nous de votre collectivité.')
  await button(editor, 'Cancel').press('Enter')
  await commit.press('Enter')
  const revision = page.getByRole('heading', { name: /Library services .* Revision 1/ })
  await expect(revision).toBeVisible()
  await page.reload()
  await expect(revision).toBeVisible()
}

async function previewServiceArea(page: Page) {
  await button(page, 'Preview application').press('Enter')
  const next = button(page, 'Continue')
  await page.locator('input#preview-eligible-yes').press('Space')
  await next.click()
  const checks = {
    legalName: 'Sample Library', organizationType: 'Charity', registeredAddress: '1 Fictional Lane',
    spendingLocation: 'Ottawa', amountCents: '2500',
  }
  for (const [key, value] of Object.entries(checks)) await page.locator('input#preview-' + key).fill(value)
  await page.locator('input#preview-confirmed-yes').press('Space')
  await next.click()
  await expect(page.locator('.application-preview')).toContainText('Tell us about your community.')
  const city = page.getByRole('textbox', { name: /City served/ })
  await answerFundingQuestions(page, 'en')
  await city.fill('Ott')
  await next.press('Enter')
  await expect(page.locator('.local-error-index')).toContainText(cityError.en)
  await city.fill('Ottawa')
  await next.press('Enter')
  await expect(page.locator('.application-preview')).toContainText(exitMessage.en)
  await expect(page.locator('.application-preview')).not.toContainText('New service')
  await page.locator('select#preview-language').selectOption('fr')
  await expect(page.locator('.application-preview')).toContainText(exitMessage.fr)
  await checkWidth(page)
  await button(page, 'Retour à la création de la demande').click()
}

async function answerServiceArea(page: Page, workspace: string) {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto(workspace)
  const main = page.getByRole('main')
  await main.getByRole('radio').first().press('Space')
  await button(main, 'Continuer').press('Enter')
  await main.locator('#organizationType').fill('Coopérative')
  await main.locator('#registeredAddress').fill('12 rue Exemple')
  await main.getByRole('checkbox', { name: /Je confirme que/ }).press('Space')
  await main.locator('#requested-amount').fill('2500')
  await main.locator('#spending-location').fill('Gatineau')
  const city = main.getByRole('textbox', { name: /Ville desservie/ })
  await answerFundingQuestions(page, 'fr')
  const confirm = main.getByRole('checkbox', { name: /Nouveau service/ })
  await expect(confirm).toHaveCount(0)
  await city.fill('Gatineau')
  await expect(confirm).toBeVisible()
  await city.fill('Ottawa')
  await expect(confirm).toHaveCount(0)
  await city.fill('Gat')
  const email = main.locator('.survey-page input[type=email]')
  await email.fill('incorrect')
  const participants = main.getByRole('textbox', { name: /Participants/ })
  await participants.fill('eleven')
  await expect(confirm).toBeVisible()
  await confirm.press('Space')
  const review = button(main, 'Vérifier')
  const rejected = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/review'))
  await review.press('Enter')
  const response = await rejected
  expect(response.status()).toBe(422)
  await expect(main).toContainText(cityError.fr)
  await expect(main).toContainText('Saisissez une adresse courriel')
  await expect(main).toContainText('Saisissez un nombre')
  await participants.fill('0')
  await email.fill('library@example.test')
  await city.fill('Gatineau')
  await button(main, 'Enregistrer le brouillon').press('Enter')
  await expect(main.getByText('Brouillon enregistré.')).toBeVisible()
  await page.reload()
  await expect(city).toHaveValue('Gatineau')
  await expect(confirm).toBeChecked()
  await expect(email).toHaveValue('library@example.test')
  await expect(main.locator('.survey-cells input')).toHaveValue('12')
  await expect(main.getByRole('checkbox', { name: 'Accès amélioré' })).toBeChecked()
  await expect(main).toContainText('Coût total 150,00 CAD')
  await checkWidth(page)
  await review.press('Enter')
  await expect(button(main, 'Soumettre')).toBeVisible()
  await expect(main.locator('.survey-answer dd')).toHaveText(['Gatineau', 'library@example.test', '0', 'Nombre : 0', 'Confirmé'])
  for (const answer of ['Heures', 'Workshop', 'Accès amélioré', 'Bibliothèque', 'Fonctionnement / Loyer', 'Workshop rental']) {
    await expect(main).toContainText(answer)
  }
  return response.url()
}

test('opportunity designer keeps catalogue, branching and business rules across revisions', async ({ page, browser }) => {
  test.skip(!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')
  test.setTimeout(120_000)
  const { newOpportunity } = await import('./helpers/opportunity-operations')
  const applicant = await browser.newPage()
  const errors = monitor(page)
  const applicantErrors = monitor(applicant)
  try {
    const opportunity = await newOpportunity(page, applicant)
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(opportunity.overview + '&section=application')
    await designServiceArea(page)
    await previewServiceArea(page)
    const current = await page.request.get(opportunity.setup)
    await expect(current).toBeOK()
    const { forms, revision } = z.object({
      revision: z.number(), forms: z.array(z.object({ formId: z.string(), revision: z.literal(1) })).length(1),
    }).parse(await current.json())
    await opportunity.publish(forms, revision)
    const rejected = await answerServiceArea(applicant, opportunity.workspace)
    expect(errors).toEqual([])
    expect(applicantErrors).toEqual(['422 ' + rejected, expect.stringContaining('status of 422')])
  } finally {
    await applicant.close()
  }
})
