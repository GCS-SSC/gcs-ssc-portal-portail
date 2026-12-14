import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { z } from 'zod'
import { button, completeChecks, monitor } from './helpers/application-rehearsal'

test.skip(!process.env.TEST_ADMIN_ORIGIN || !process.env.DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')

async function addStreamCosts(page: Page, opportunity: { overview: string; allocate: () => Promise<string> }) {
  const origin = new URL(opportunity.overview).origin
  const catalogue = origin + '/v1/business/agencies/1301/catalogue'
  const current = await page.request.get(catalogue)
  await expect(current).toBeOK()
  const { revision, records } = z.object({ revision: z.number(), records: z.array(z.unknown()) }).parse(await current.json())
  async function add(kind: 'streamCategory' | 'streamLineItem', parentId: string, en: string, fr: string) {
    const id = await opportunity.allocate()
    records.push({ id, kind, parentId, title: { en, fr }, amountCents: null })
    return id
  }
  const operations = await add('streamCategory', '1705', 'Operations', 'Fonctionnement')
  await add('streamLineItem', operations, 'Rent', 'Loyer')
  const shared = await add('streamCategory', '1706', 'OPERATIONS', 'FONCTIONNEMENT')
  await add('streamLineItem', shared, 'RENT', 'LOYER')
  await add('streamLineItem', shared, 'Supplies', 'Fournitures')
  const equipment = await add('streamCategory', '1706', 'Equipment', 'Matériel')
  await add('streamLineItem', equipment, 'Rent', 'Loyer')
  await expect(await page.request.put(catalogue, {
    headers: { origin }, data: { expectedRevision: revision, records },
  })).toBeOK()
}

async function designBudget(page: Page) {
  const create = button(page, 'Create a new form')
  await create.press('Enter')
  await page.locator('input#application-title-en').fill('Workshop expenses')
  await page.locator('input#application-title-fr').fill('Dépenses des ateliers')
  await create.click()
  const editor = page.locator('.form-builder')
  const advance = button(editor, 'Save and continue')
  await button(editor, 'Add a new section').press('Enter')
  await editor.locator('input#section-en').fill('Expenses')
  await editor.locator('input#section-fr').fill('Dépenses')
  await button(editor, 'Add a new question').press('Enter')
  await editor.locator('input#prompt-en').fill('Workshop costs')
  await editor.locator('input#prompt-fr').fill('Coûts des ateliers')
  await editor.locator('input#optional-no').press('Space')
  await advance.press('Enter')
  await editor.getByRole('radio', { name: 'Budget', exact: true }).press('Space')
  await advance.press('Enter')
  await expect(editor.getByRole('radio', { name: 'Use funding streams' })).toBeChecked()
  await editor.locator('input#grant-fiscalYears-1-en').fill('Year one')
  await editor.locator('input#grant-fiscalYears-1-fr').fill('Première année')
  await advance.press('Enter')
  await expect(editor).toContainText('Select at least one funding stream.')
  const empty = editor.getByRole('checkbox', { name: 'Community hubs' })
  await empty.press('Space')
  await expect(editor).toContainText('Select available streams with 1 to 200 cost items in total')
  await advance.press('Enter')
  await expect(empty).toBeChecked()
  await empty.press('Space')
  await expect(empty).not.toBeChecked()
  const preparedness = editor.getByRole('checkbox', { name: 'Emergency preparedness' })
  const recovery = editor.getByRole('checkbox', { name: 'Community recovery' })
  const rent = editor.getByText(/^rent$/i)
  await preparedness.press('Space')
  await expect(preparedness).toBeChecked()
  await expect(rent).toHaveCount(1)
  await page.keyboard.press('Tab')
  await expect(recovery).toBeFocused()
  await page.keyboard.press('Space')
  await expect(editor.getByText(/^operations$/i)).toHaveCount(1)
  await expect(rent).toHaveCount(2)
  await expect(editor.getByText('Supplies', { exact: true })).toBeVisible()
  await advance.press('Enter')
  await button(editor, 'Save and go back').press('Enter')
  await button(editor, 'Save application').click()
  await button(page, 'Save revision to library and use it').press('Enter')
  const heading = page.getByRole('heading', { name: /Workshop expenses .* Revision 1/ })
  await expect(heading).toBeVisible()
  await page.reload()
  await expect(heading).toBeVisible()
  await button(editor, 'Edit section').press('Enter')
  async function reopen() {
    await button(editor, 'Edit question').press('Enter')
    await advance.press('Enter')
    await advance.press('Enter')
    await expect(preparedness).toBeChecked()
    await expect(recovery).toBeChecked()
    await expect(rent).toHaveCount(2)
  }
  await reopen()
  await recovery.focus()
  await expect(recovery).toBeFocused()
  await page.keyboard.press('Space')
  await expect(rent).toHaveCount(1)
  await expect(editor.getByText('Supplies', { exact: true })).toHaveCount(0)
  await expect(editor.getByText('Equipment', { exact: true })).toHaveCount(0)
  const cancel = button(editor, 'Cancel')
  await cancel.press('Enter')
  await button(page.getByRole('dialog'), 'Discard changes').press('Enter')
  await expect(button(editor, 'Edit question')).toBeFocused()
  await reopen()
  await cancel.press('Enter')
  await expect(button(editor, 'Edit question')).toBeFocused()
  await cancel.press('Enter')
}

async function checkOptions(page: Page, language: 'en' | 'fr') {
  const french = language === 'fr'
  await button(page, french ? 'Ajouter un coût' : 'Add a cost').press('Enter')
  const select = page.locator('select[id$="-costItemId"]')
  const options = select.locator('option:not([value=""])')
  await expect(options).toHaveCount(3)
  const labels = french
    ? ['Matériel / Loyer', 'Fonctionnement / Loyer', 'Fonctionnement / Fournitures']
    : ['Equipment / Rent', 'Operations / Rent', 'Operations / Supplies']
  const values = new Set<string>()
  for (const label of labels) {
    await select.selectOption({ label })
    values.add(await select.inputValue())
  }
  expect(values.size).toBe(3)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

test('Budget merges agency stream costs by category across saved preview and Portal', async ({ page, browser }) => {
  test.setTimeout(90_000)
  const { newOpportunity } = await import('./helpers/opportunity-operations')
  const applicant = await browser.newPage({ viewport: { width: 375, height: 812 } })
  const errors = monitor(page)
  const applicantErrors = monitor(applicant)
  try {
    const opportunity = await newOpportunity(page, applicant)
    await page.setViewportSize({ width: 375, height: 812 })
    await addStreamCosts(page, opportunity)
    await page.goto(opportunity.overview + '&section=application')
    await designBudget(page)
    await button(page, 'Preview application').press('Enter')
    await page.locator('input#preview-eligible-yes').press('Space')
    await button(page, 'Continue').click()
    await completeChecks(page.locator('.application-preview'), '2500')
    await checkOptions(page, 'en')
    const current = await page.request.get(opportunity.setup)
    await expect(current).toBeOK()
    const { forms, revision } = z.object({
      revision: z.number(), forms: z.array(z.object({ formId: z.string(), revision: z.literal(1) })).length(1),
    }).parse(await current.json())
    await opportunity.publish(forms, revision)
    await applicant.goto(opportunity.workspace)
    const main = applicant.getByRole('main')
    await main.getByRole('radio').first().press('Space')
    await button(main, 'Continuer').press('Enter')
    await checkOptions(applicant, 'fr')
    expect(errors).toEqual([])
    expect(applicantErrors).toEqual([])
  } finally {
    await applicant.close()
  }
})
