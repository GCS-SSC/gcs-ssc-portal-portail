import { routeRecordId } from '@gcs-ssc-portal-portail/record-ids'
import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const { TEST_ADMIN_ORIGIN: adminOrigin, TEST_PORTAL_ORIGIN: portalOrigin, DEMO_PASSWORD: password } = process.env
if (!adminOrigin || !portalOrigin || !password) throw new Error('Run this suite with bun run test:e2e')

async function signIn(page: Page, origin: string, email: string, language: 'en' | 'fr', password: string) {
  await page.goto(origin + '/?lang=' + language)
  await page.locator('gcds-input input[type=email]').fill(email)
  await page.locator('gcds-input input[type=password]').fill(password)
  await page.getByRole('button', { name: language === 'fr' ? 'Se connecter' : 'Sign in', exact: true }).click()
}

test('Admin root enters its agency workspace', async ({ page }) => {
  await page.goto(adminOrigin + '/')
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Demo persona' })).toHaveCount(0)
  await signIn(page, adminOrigin, 'demo-admin@example.test', 'en', password)
  await expect(page.getByRole('heading', { level: 1, name: /workspace/i })).toBeVisible()
  await expect(page.getByText('Community Access Agency', { exact: true }).first()).toBeVisible()
})

test('Admin cancels and confirms publication of an exact revision', async ({ page, browser }) => {
  await signIn(page, adminOrigin, 'demo-admin@example.test', 'en', password)
  await expect(page).toHaveURL(/workspace/)
  await page.goto(adminOrigin + '/forms?' + new URLSearchParams({ agency: routeRecordId('agency', '1301'), context: routeRecordId('context', '1304') }))
  await expect(page).toHaveURL(url => ['agency', 'context'].every(key =>
    /^[GX]-[ACDEFHJKMNPQRTUVWXY34679]{5}$/.test(url.searchParams.get(key) ?? '')))
  await page.locator('gcds-select #publication-link').selectOption('1303')
  await page.locator('gcds-select #publication-form').selectOption('1308')
  await page.getByRole('button', { name: 'Add form revision', exact: true }).click()
  const publish = page.getByRole('button', { name: 'Publish bundle', exact: true })
  await publish.click()
  const dialog = page.getByRole('dialog', { name: 'Publish these form revisions?' })
  await expect(dialog).toContainText('Project progress report · Revision 1')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(publish).toBeFocused()
  await publish.click()
  await dialog.getByRole('button', { name: 'Publish bundle', exact: true }).click()
  await expect(page.getByText('Publication delivered to Portal.', { exact: true }).first()).toBeVisible()

  const portal = await browser.newPage()
  try {
    await signIn(portal, portalOrigin, 'demo-applicant@example.test', 'en', password)
    await expect(portal).toHaveURL(/\/home/)
    const response = await portal.request.get(portalOrigin +
      '/v1/business/organizations/1305/agreements/1304/subjects/agreement/publication')
    expect(response.ok()).toBe(true)
    const publication = await response.json()
    expect(publication.publicationId).not.toBe('1302')
    expect(publication.bundles[0].forms[0]).toMatchObject({ formId: '1308', revision: 1 })
  } finally {
    await portal.close()
  }
})

test('Portal rejects bad credentials and permits a retry', async ({ page }) => {
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'en', 'incorrect-password')
  await expect(page.getByRole('combobox', { name: 'Demo persona' })).toHaveCount(0)
  await expect(page.getByRole('alert').filter({ hasText: 'Sign-in failed' })).toBeVisible()
  const field = page.locator('gcds-input input[type=password]')
  await field.fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(/\/home/)
  await expect(page.getByText('Community Access Society', { exact: true }).first()).toBeVisible()
})

test('Owner invitation gives the new applicant organization membership only', async ({ page, browser }) => {
  const email = 'invite-' + randomUUID() + '@example.test'
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'en', password)
  await expect(page).toHaveURL(/\/home/)
  await page.goto(portalOrigin + '/people-and-profile?lang=en&section=invitations&organization=' + routeRecordId('organization', '1305'))
  await page.locator('gcds-input #invite-email').fill(email)
  await page.getByRole('button', { name: 'Create invitation link', exact: true }).click()
  const invitation = page.locator('gcds-input #invite-link')
  await expect(invitation).toBeVisible()
  const address = await invitation.inputValue()
  expect(new URL(address).hash).toMatch(/^#invitation=/)

  const member = await browser.newPage()
  try {
    await member.goto(portalOrigin + '/?lang=en&mode=signup')
    await member.locator('gcds-input #applicant-name').fill('Fictional Invitee')
    await member.locator('gcds-input #applicant-email').fill(email)
    await member.locator('gcds-input #applicant-password').fill(password)
    await member.getByRole('button', { name: 'Create an account', exact: true }).click()
    await expect(member).toHaveURL(/\/home|\/people-and-profile/)
    await member.goto(address)
    await member.getByRole('button', { name: 'Accept invitation', exact: true }).click()
    await expect(member.getByText('Community Access Society', { exact: true }).first()).toBeVisible()
    const response = await member.request.get(portalOrigin +
      '/v1/business/organizations/1305/agreements/1304/subjects/agreement/publication')
    expect(response.status()).toBe(403)
  } finally {
    await member.close()
  }
})

test('French applicant saves, resumes, reviews and reads back a submitted report on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'fr', password)
  await expect(page).toHaveURL(/\/home/)
  await page.getByRole('link', { name: 'Ententes', exact: true }).last().click()
  await page.getByRole('link', { name: 'Entente d’accès communautaire', exact: true }).click()
  await page.getByRole('button', { name: 'Autres formulaires', exact: true }).click()
  await page.locator('nav').getByRole('link', { name: 'Rapport d’avancement du projet', exact: true }).click()
  await expect(page).toHaveURL(url => /^\/agreements\/A-[ACDEFHJKMNPQRTUVWXY34679]{5}\/forms\/M-[ACDEFHJKMNPQRTUVWXY34679]{5}$/.test(url.pathname))
  await page.getByRole('button', { name: 'Commencer un brouillon', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Brouillon', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Soumettre', exact: true })).toHaveCount(0)
  await expect(page.getByText('Vérifiez vos réponses et les limites financières actuelles avant de soumettre.')).toBeVisible()
  const answer = 'La rencontre communautaire a eu lieu.'
  const field = page.locator('gcds-input input').first()
  await field.fill(answer)
  await page.getByRole('button', { name: 'Enregistrer le brouillon', exact: true }).click()
  await expect(page.getByText('Brouillon enregistré.', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Retour aux dossiers', exact: true }).click()
  await page.getByRole('link', { name: /Reprendre le brouillon/ }).click()
  await expect(field).toHaveValue(answer)
  await page.getByRole('button', { name: 'Vérifier', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Vérifier vos réponses' })).toBeFocused()
  await page.getByRole('button', { name: 'Soumettre', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Soumission reçue' })).toBeVisible()
  const receiptId = await page.locator('.receipt-id').textContent()
  expect(receiptId).toMatch(/^S-[ACDEFHJKMNPQRTUVWXY34679]{5,}$/)
  expect(new URL(page.url()).searchParams.get('submission')).toBe(receiptId)
  await page.reload()
  await expect(page.getByText(answer, { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('retired and wrong-entity record URLs show an unavailable notice', async ({ page }) => {
  await signIn(page, portalOrigin, 'demo-applicant@example.test', 'en', password)
  await expect(page).toHaveURL(/\/home/)
  for (const invalid of ['demo-agreement', '~7JHVD', routeRecordId('claim', '1304')]) {
    await page.goto(portalOrigin + '/agreements/' + invalid)
    await expect(page.getByRole('heading', { name: 'This record is unavailable' })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Community access agreement' })).toHaveCount(0)
  }
  const current = portalOrigin + '/agreements/' + routeRecordId('agreement', '1304')
  await page.goto(current + '?agency=' + routeRecordId('agency', '1301') + '&agency=' + routeRecordId('agency', '1302'))
  await expect(page.getByRole('heading', { name: 'This record is unavailable' })).toBeVisible()
  await page.goto(current)
  await expect(page.getByRole('heading', { name: 'Community access agreement' })).toBeVisible()
})
