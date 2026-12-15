import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { Pool } from 'pg'
import { routeRecordId } from 'portal-portail-record-ids'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, PORTAL_MIGRATION_DATABASE_URL: databaseUrl, DEMO_PASSWORD: password } = process.env
const agency = routeRecordId('agency', '1301')
const opportunity = routeRecordId('opportunity', '1312')
const agreement = routeRecordId('context', '1304')
const locales = ['en', 'fr'] as const

function portalDatabase() {
  if (!databaseUrl || new URL(databaseUrl).pathname !== '/gcs_portal_demo') throw new Error('Use the disposable browser database')
  return new Pool({ connectionString: databaseUrl })
}

async function signIn(page: Page, locale: 'en' | 'fr') {
  if (!origin || !password) throw new Error('Run with bun run test:e2e')
  await page.setViewportSize({ width: locale === 'fr' ? 320 : 375, height: 812 })
  await page.goto(pageUrl(origin + '/', locale))
  await page.locator('gcds-input input[type=email]').fill('demo-admin@example.test')
  await page.locator('gcds-input input[type=password]').fill(password)
  await page.getByRole('button', { name: locale === 'fr' ? 'Se connecter' : 'Sign in', exact: true }).press('Enter')
  await expect(page).toHaveURL(/home|accueil/)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') errors.push(request.url())
  })
  page.on('request', request => {
    if (request.method() !== 'GET') errors.push(request.method() + ' ' + request.url())
  })
  return errors
}

test.describe('Publication recipient search', () => {
  let db: Pool
  test.beforeAll(async () => {
    db = portalDatabase()
    await db.query(`INSERT INTO portal_organization (id, name)
      SELECT (978000+i)::text, 'Local Arts Society ' || i FROM generate_series(1,26) AS i`)
  })
  test.afterAll(async () => {
    await db.query('DELETE FROM portal_organization WHERE id IN (SELECT (978000+i)::text FROM generate_series(1,26) AS i)')
    await db.end()
  })

  for (const locale of locales) for (const record of ['agreement', 'opportunity']) {
    test(record + ' keeps Enter local in ' + locale, async ({ page }) => {
      const errors = await signIn(page, locale)
      const french = locale === 'fr'
      const isAgreement = record === 'agreement'
      const path = isAgreement ? '/forms?' + new URLSearchParams({ agency, context: agreement, view: 'publish' })
        : '/opportunities?' + new URLSearchParams({ agency, opportunity, section: 'publish' })
      await page.goto(pageUrl(origin + path, locale))
      const search = page.locator('input#publication-search')
      const recipient = page.locator('select#publication-organization')
      const action = isAgreement ? (french ? 'Publier l’ensemble' : 'Publish bundle') : (french ? 'Confirmer et publier' : 'Confirm and publish')
      const publish = page.getByRole('button', { name: action, exact: true })
      await search.fill('No matching organization')
      await expect.soft(recipient).toBeDisabled()
      await search.fill('Community Access Society')
      await expect(recipient).toBeEnabled()
      await search.press('Tab')
      await expect(recipient).toBeFocused()
      await recipient.press('ArrowDown')
      await expect(recipient).toHaveValue('1305')
      await expect(publish).toBeEnabled()
      await recipient.press('Shift+Tab')
      await expect(search).toBeFocused()
      const focus = await search.evaluateHandle(input => {
        const state = { lost: false }
        input.addEventListener('blur', () => { state.lost = true }, { once: true })
        return state
      })
      await search.press('Enter')
      expect(await focus.jsonValue()).toEqual({ lost: false })
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(search).toBeFocused()
      await expect(recipient).toHaveValue('1305')
      await expect(page).toHaveURL(pageUrl(origin + path, locale))
      expect(errors).toEqual([])
      if (isAgreement) {
        await publish.press('Enter')
        await expect(page.getByRole('dialog')).toContainText('Community Access Society')
        await page.keyboard.press('Escape')
        await expect(publish).toBeFocused()
      } else {
        await page.getByRole('button', { name: french ? 'Annuler' : 'Cancel', exact: true }).press('Enter')
        await expect(page.locator('nav.funding-tabs [aria-current="page"]')).toBeFocused()
      }
      expect(errors).toEqual([])
    })
  }
})

test.describe('Opportunity summary stream search', () => {
  let db: Pool
  test.beforeAll(async () => {
    db = portalDatabase()
    await db.query(`INSERT INTO business.funding_records (agency_id,id,revision,record)
      SELECT '1301', (978100+i)::text, 1, jsonb_build_object('id', (978100+i)::text, 'parentId', '1309',
        'kind', 'stream', 'amountCents', null, 'title', jsonb_build_object('en', 'Arts ' || i, 'fr', 'Arts ' || i))
      FROM generate_series(1,4) AS i`)
  })
  test.afterAll(async () => {
    await db.query(`DELETE FROM business.funding_records WHERE agency_id='1301'
      AND id IN (SELECT (978100+i)::text FROM generate_series(1,4) AS i)`)
    await db.end()
  })

  for (const locale of locales) {
    test('Enter in stream search leaves a new opportunity unvalidated in ' + locale, async ({ page }) => {
      const errors = await signIn(page, locale)
      const french = locale === 'fr'
      await page.goto(pageUrl(origin + '/opportunities?agency=' + agency, locale))
      const add = page.getByRole('button', { name: french ? 'Ajouter un appel de propositions' : 'Add opportunity', exact: true })
      await add.press('Enter')
      const dialog = page.getByRole('dialog')
      const search = dialog.locator('input#stream-search')
      await expect(dialog.locator('input#opportunity-en')).toBeFocused()
      await search.fill('Arts 1')
      await search.press('Enter')
      await expect(search).toBeFocused()
      await expect(dialog.locator('[aria-invalid="true"]')).toHaveCount(0)
      await search.press('Tab')
      await expect(dialog.getByRole('checkbox', { name: 'Arts 1', exact: true })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(add).toBeFocused()
      expect(errors).toEqual([])
    })

    test('Enter filters streams without saving in ' + locale, async ({ page }) => {
      const errors = await signIn(page, locale)
      const french = locale === 'fr'
      const url = pageUrl(origin + '/opportunities?' + new URLSearchParams({ agency, opportunity }), locale)
      await page.goto(url)
      const change = french ? 'Modifier · Nom de l’appel' : 'Change · Opportunity name'
      const opener = page.locator('gcds-button[aria-label="' + change + '"]').getByRole('button')
      await opener.press('Enter')
      const dialog = page.getByRole('dialog')
      const title = dialog.locator('input#opportunity-en')
      const search = dialog.locator('input#stream-search')
      const stream = dialog.getByRole('checkbox', { name: french ? 'Accès communautaire' : 'Community access', exact: true })
      await expect(title).toBeFocused()
      const original = await title.inputValue()
      await title.fill('Revised community projects')
      await search.fill('No matching streams')
      await expect(dialog.getByRole('checkbox')).toHaveCount(0)
      await search.press('Enter')
      await expect(search).toBeFocused()
      await expect(title).toHaveValue('Revised community projects')
      await search.fill(french ? 'Accès communautaire' : 'Community access')
      await expect(stream).toBeChecked()
      await search.press('Enter')
      await expect(search).toBeFocused()
      await search.press('Tab')
      await expect(stream).toBeFocused()
      await stream.press('Space')
      await expect(stream).not.toBeChecked()
      await stream.press('Space')
      await expect(stream).toBeChecked()
      expect(errors).toEqual([])
      await title.fill('')
      await title.press('Enter')
      await expect(title).toHaveAttribute('aria-invalid', 'true')
      await page.keyboard.press('Escape')
      await expect(opener).toBeFocused()
      await expect(page).toHaveURL(url)
      await page.reload()
      await expect(page.getByRole('heading', { level: 1, name: french ? 'Financement de projets communautaires' : original })).toBeVisible()
      await opener.press('Enter')
      await expect(title).toHaveValue(original)
      const email = dialog.locator('input#opportunity-supportEmail')
      await email.fill('invalid')
      await email.press('Enter')
      await expect(email).toHaveAttribute('aria-invalid', 'true')
      await dialog.getByRole('button', { name: french ? 'Annuler' : 'Cancel' }).press('Enter')
      await expect(opener).toBeFocused()
      expect(errors).toEqual([])
    })
  }
})
