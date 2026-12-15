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
