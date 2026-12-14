import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

export const answerTypes = [
  'Short answer', 'Long answer', 'Email address', 'Number', 'Date', 'Yes/No',
  'Single choice (automatic)', 'Radio buttons', 'Dropdown', 'Multi-select list', 'Checkboxes',
  'Currency', 'Address', 'Contact', 'Attestation', 'Repeating group', 'Document upload',
  'Table', 'Activities', 'Budget', 'Calculated text',
]

export async function checkAnswerTypes(editor: Locator) {
  const types = editor.locator('gcds-radios[name="answer-type"]')
  await expect(types.getByRole('radio')).toHaveCount(answerTypes.length)
  for (const name of answerTypes) await expect(types.getByRole('radio', { name, exact: true })).toBeVisible()
}

const prompts = [
  ['Email address', 'Project email', 'Courriel du projet'],
  ['Number', 'Participants', 'Participants'],
  ['Calculated text', 'Attendance', 'Participation'],
  ['Table', 'Workshops', 'Ateliers'],
  ['Activities', 'Project plan', 'Plan du projet'],
  ['Budget', 'Project costs', 'Coûts du projet'],
] as const

export async function authorFundingQuestions(editor: Locator) {
  const advance = editor.getByRole('button', { name: 'Save and continue', exact: true })
  async function grantLabels(key: string, english: string, french: string) {
    await editor.locator('input#grant-' + key + '-1-en').fill(english)
    await editor.locator('input#grant-' + key + '-1-fr').fill(french)
  }
  for (const [type, english, french] of prompts) {
    await editor.getByRole('button', { name: 'Add a new question' }).press('Enter')
    await editor.locator('input#prompt-en').fill(english)
    await editor.locator('input#prompt-fr').fill(french)
    await editor.locator('input#optional-no').press('Space')
    await advance.press('Enter')
    await editor.getByRole('radio', { name: type, exact: true }).press('Space')
    await advance.press('Enter')
    if (type === 'Calculated text') {
      await editor.getByRole('textbox', { name: /Text before answer 1 — English/ }).fill('Total: ')
      await editor.getByRole('textbox', { name: /Text before answer 1 — French/ }).fill('Nombre : ')
      await editor.getByRole('combobox', { name: /Earlier answer 1/ }).selectOption({ label: 'Participants' })
      await advance.press('Enter')
    }
    if (type === 'Table') {
      await editor.getByRole('textbox', { name: /Column 1 — English/ }).fill('Hours')
      await advance.press('Enter')
      await expect(editor.getByRole('alert').first()).toBeVisible()
      await editor.getByRole('textbox', { name: /Column 1 — French/ }).fill('Heures')
      await editor.getByRole('combobox', { name: /Column type 1/ }).selectOption('number')
      await editor.getByRole('combobox', { name: /Totals/ }).selectOption('both')
      await advance.press('Enter')
    }
    if (type === 'Activities') {
      await editor.getByRole('button', { name: 'Add outcome' }).click()
      await grantLabels('outcomes', 'Improved access', 'Accès amélioré')
      await editor.getByRole('button', { name: 'Add responsible party' }).click()
      await grantLabels('responsibleParties', 'Library', 'Bibliothèque')
      await advance.press('Enter')
    }
    if (type === 'Budget') {
      await editor.getByRole('radio', { name: 'Enter manually', exact: true }).press('Space')
      await grantLabels('fiscalYears', 'Year one', 'Première année')
      await grantLabels('categories', 'Operations', 'Fonctionnement')
      await grantLabels('costItems', 'Rent', 'Loyer')
      await advance.press('Enter')
    }
    await expect(editor.getByText(english, { exact: true }).first()).toBeVisible()
  }
}

export async function answerFundingQuestions(page: Page, language: 'en' | 'fr') {
  const french = language === 'fr'
  const survey = page.locator('.survey-page').filter({ has: page.locator('input[type=email]') })
  const press = (name: string) => survey.getByRole('button', { name, exact: true }).press('Enter')
  await survey.locator('input[type=email]').fill('library@example.test')
  const number = survey.getByRole('textbox', { name: /Participants/ })
  await number.fill('23')
  await expect(survey.locator('.survey-answer dd')).toHaveText(french ? 'Nombre : 23' : 'Total: 23')
  await number.fill('0')
  await expect(survey.locator('.survey-answer dd')).toHaveText(french ? 'Nombre : 0' : 'Total: 0')
  const addRow = french ? 'Ajouter une ligne' : 'Add row'
  await press(addRow)
  await survey.locator('.survey-cells input').fill('12')
  await press(addRow)
  await press(french ? 'Retirer la ligne 2' : 'Remove row 2')
  await expect(survey).toContainText(french ? 'Total de la ligne 12' : 'Row total 12')
  await press(french ? 'Ajouter une activité' : 'Add an activity')
  const fields = survey.locator('.grant-fields')
  await fields.locator('input[id*="-name."]').fill('Workshop')
  await fields.locator('textarea[id*="-description."]').fill('Train volunteers')
  await fields.locator('textarea[id*="-expectedResults."]').fill('Longer opening hours')
  for (const [key, day] of [['startDate', '10'], ['endDate', '12']]) {
    const date = fields.locator('gcds-date-input[name$="-' + key + '"]')
    await date.locator('input#year').fill('2028')
    await date.locator('select#month').selectOption({ index: 2 })
    await date.locator('input#day').fill(day)
  }
  await survey.getByRole('checkbox', { name: french ? 'Accès amélioré' : 'Improved access' }).press('Space')
  await survey.getByRole('checkbox', { name: french ? 'Bibliothèque' : 'Library' }).press('Space')
  await press(french ? 'Ajouter un coût' : 'Add a cost')
  await fields.locator('select[id$="-fiscalYearId"]').selectOption({ label: french ? 'Première année' : 'Year one' })
  await fields.locator('select[id$="-costItemId"]').selectOption({ label: french ? 'Fonctionnement / Loyer' : 'Operations / Rent' })
  await fields.locator('input[id$="-subsection"]').fill('Room')
  await fields.locator('textarea[id$="-description"]').fill('Workshop rental')
  await fields.locator('input[id$="-totalCost"]').fill('150')
  await fields.locator('input[id$="-programFunding"]').fill('100')
  await expect(survey).toContainText(french ? 'Coût total 150,00 CAD' : 'Total cost CAD 150.00')
}
