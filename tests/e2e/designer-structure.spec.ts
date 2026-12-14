import { expect, test } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN, DEMO_PASSWORD } = process.env
const city = 'Ville où se dérouleront les principales activités du projet'
test.use({ viewport: { width: 375, height: 812 } })
test.skip(!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD, 'Run with the seeded PostgreSQL browser harness.')

test.beforeEach(async ({ page }) => {
  if (!TEST_ADMIN_ORIGIN || !DEMO_PASSWORD) throw new Error('Missing browser fixture')
  const login = await page.request.post(TEST_ADMIN_ORIGIN + '/v1/auth/sign-in/email', {
    headers: { origin: TEST_ADMIN_ORIGIN }, data: { email: 'demo-admin@example.test', password: DEMO_PASSWORD },
  })
  await expect(login).toBeOK()
  const query = new URLSearchParams({ agency: routeRecordId('agency', '1301'), record: routeRecordId('record', '1304'), section: 'forms' })
  await page.goto(pageUrl(TEST_ADMIN_ORIGIN + '/funding?' + query, 'fr'))
  await page.getByRole('link', { name: 'Publier des formulaires', exact: true }).press('Enter')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Créer un formulaire').press('Enter')
  await page.locator('input#forms-title-en').clear()
  await page.locator('input#forms-title-fr').fill('Projet')
  await button('Ajouter une section').press('Enter')
  await page.locator('input#section-en').fill('Location')
  await page.locator('input#section-fr').fill('Lieu')
  for (const [en, fr] of [['City', city], ['District', 'Quartier']] as const) {
    await button('Ajouter une question').press('Enter')
    await page.locator('input#prompt-en').fill(en)
    await page.locator('input#prompt-fr').fill(fr)
    await page.locator('input#optional-yes').press('Space')
    await button('Enregistrer et continuer').press('Enter')
    await page.locator('input#answer-text').press('Space')
    await button('Enregistrer et continuer').press('Enter')
  }
  await button('Visibilité et validation').last().press('Enter')
  await page.locator('select#question-add-rule').selectOption('required')
  await expect(page.locator('select#question-rule-0-source option:checked')).toContainText(city)
})

test('placement and group order preserve required rule sources while the form title is unfinished', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const done = button('Enregistrer et revenir')
  await done.press('Enter')
  await button('Groupes de questions, branches et fins').press('Enter')
  await button('Ajouter un groupe').press('Enter')
  const question = page.locator('select#designer-placement-question')
  const destination = page.locator('select#designer-placement-destination')
  const blocked = page.getByText(/Ce changement rendrait invalide/)
  const moveButton = button('Déplacer la question')
  async function move(label: string, group: string) {
    await question.selectOption({ label })
    await destination.selectOption({ label: 'Lieu / ' + group })
    await expect(moveButton).toBeEnabled()
    await moveButton.press('Enter')
  }
  await move(city, 'Nouveau groupe')
  await expect(blocked).toBeVisible()
  await expect(question.locator('option:checked')).toHaveText(city)
  await move('Quartier', 'Nouveau groupe')
  await expect(page.locator('#designer-placement-heading')).toBeFocused()
  await button('Ajouter un groupe').press('Enter')
  await page.locator('input#designer-group-title-fr').fill('Municipalité')
  await move(city, 'Municipalité')
  await expect(blocked).toBeVisible()
  await expect(question.locator('option:checked')).toHaveText(city)
  await expect(page.getByText('Emplacement actuel · Lieu', { exact: true })).toBeVisible()
  await button('Monter le groupe').press('Enter')
  await expect(blocked).toBeHidden()
  await moveButton.press('Enter')
  await expect(page.locator('#designer-placement-heading')).toBeFocused()
  await button('Descendre le groupe').press('Enter')
  await expect(blocked).toBeVisible()
  await done.press('Enter')
  await expect(page.locator('input#forms-title-en')).toHaveValue('')
})

test('nested French conditions show the full selected text at 375px', async ({ page }) => {
  const rule = page.locator('#designer-rule-0')
  const add = rule.getByRole('button', { name: 'Ajouter un groupe de conditions' })
  await add.press('Enter')
  await add.first().press('Enter')
  const nested = rule.locator('fieldset fieldset fieldset')
  await expect(nested.locator('select')).toHaveCount(3)
  await nested.getByRole('combobox', { name: 'Opérateur' }).selectOption('notAnswered')
  await page.evaluate(() => document.fonts.ready)
  const clipped = await nested.locator('select').evaluateAll(controls => controls.flatMap(control => {
    const style = getComputedStyle(control)
    const text = document.createElement('div')
    text.textContent = control.querySelector('option:checked')?.textContent ?? ''
    text.style.font = style.font
    text.style.overflowWrap = 'anywhere'
    text.style.width = control.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 'px'
    document.body.append(text)
    const height = text.offsetHeight
    text.remove()
    const available = control.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)
    return height > available + 1 ? [control.id] : []
  }))
  expect(clipped).toEqual([])
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
})
