import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD: password } = process.env
const agency = routeRecordId('agency', '1301')
const opportunity = routeRecordId('opportunity', '1312')
const toggle = (page: Page) => page.locator('gcds-lang-toggle').getByRole('link')
const menu = (page: Page) => page.getByRole('button', { name: 'Menu', exact: true })

async function signIn(page: Page) {
  if (!password) throw new Error('Run with the seeded PostgreSQL browser harness')
  await page.locator('#login-email').fill('demo-admin@example.test')
  await page.locator('#login-password').fill(password)
  await page.locator('main form').getByRole('button', { name: /^(Sign in|Se connecter)$/ }).press('Enter')
  await expect(page.getByRole('link', { name: 'CAA', exact: true })).toBeVisible()
}

test.use({ viewport: { width: 375, height: 812 } })
test.beforeEach(async ({ page }) => {
  if (!origin) throw new Error('Run with the seeded PostgreSQL browser harness')
  await page.goto(origin + '/en')
  await signIn(page)
})

test('language links and keyboard switches keep invalid references invalid', async ({ page }) => {
  const error = page.locator('main gcds-error-message')
  for (const [english, french, query] of [
    ['/en/access', '/fr/acces', '?view=keys&agency=1301'],
    ['/en/funding', '/fr/financement', '?agency=' + opportunity],
    ['/en/configuration/agency', '/fr/configuration/organisme', '?agency=' + agency + '&agency=' + agency],
  ]) {
    await page.goto(origin + english + query)
    await expect(error).toBeVisible()
    await expect(toggle(page)).toHaveAttribute('href', french + query)
    await toggle(page).press('Enter')
    await expect(page).toHaveURL(origin + french + query)
    await expect(error).toBeVisible()
    await expect(page.locator('.funding-agency-switch, #access-connection')).toHaveCount(0)
    await page.reload()
    await expect(error).toBeVisible()
    await expect(toggle(page)).toHaveAttribute('href', english + query)
    await toggle(page).press('Enter')
    await expect(page).toHaveURL(origin + english + query)
    await expect(error).toBeVisible()
  }
  await page.getByRole('link', { name: 'Choose an agency on Home' }).press('Enter')
  await expect(page.getByRole('link', { name: 'CAA', exact: true })).toBeVisible()
  await page.goBack()
  await expect(error).toBeVisible()
})

test('header and breadcrumb links keep supplied references when returning to a parent', async ({ page }) => {
  for (const scope of ['1301', opportunity, agency + '&agency=' + agency]) {
    await page.goto(origin + '/en/funding?agency=' + scope)
    await expect(page.locator('main gcds-error-message')).toBeVisible()
    await menu(page).press('Enter')
    const access = page.locator('.compact-admin-nav').getByRole('link', { name: 'Access', exact: true })
    await expect(access).toHaveAttribute('href', '/en/access?agency=' + scope)
    await access.press('Enter')
    await expect(page).toHaveURL(origin + '/en/access?agency=' + scope)
    await expect(page.locator('.funding-agency-switch')).toHaveCount(0)
  }
  const context = 'agency=' + agency + '&context=1304'
  await page.goto(origin + '/fr/formulaires/1308?' + context)
  await expect(page.locator('main gcds-error-message')).toBeVisible()
  await expect(toggle(page)).toHaveAttribute('href', '/en/forms/1308?' + context)
  const parent = page.locator('gcds-breadcrumbs').getByRole('link', { name: 'Formulaires' })
  await expect(parent).toHaveAttribute('href', '/fr/formulaires?view=publish&' + context)
  await parent.press('Enter')
  await expect(page).toHaveURL(origin + '/fr/formulaires?view=publish&' + context)
  await expect(page.locator('main gcds-error-message')).toBeVisible()
})

test('an internally generated key link keeps its agency and unsaved connection across languages', async ({ page }) => {
  await page.goto(origin + '/en/access')
  const keys = page.getByRole('link', { name: 'API keys · Community Access Agency' })
  const query = '?view=keys&agency=' + agency
  await expect(keys).toHaveAttribute('href', '/en/access' + query)
  await keys.press('Enter')
  const input = page.locator('#access-connection')
  await input.fill('90001')
  for (const path of ['/fr/acces', '/en/access']) {
    await toggle(page).press('Enter')
    await expect(page).toHaveURL(origin + path + query)
    await expect(input).toHaveValue('90001')
    await expect(page.locator('#access-key-agency')).toHaveCount(0)
  }
  const warning = page.waitForEvent('dialog', { timeout: 5000 }).then(async dialog => {
    await dialog.accept()
    return dialog.type()
  })
  await page.reload()
  expect(await warning).toBe('beforeunload')
  await expect(input).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Community Access Agency' })).toBeVisible()
})

test('opportunity return links preserve raw and repeated filters', async ({ page }) => {
  const query = '?agency=' + agency + '&stream=1307&context&context=' + routeRecordId('context', '1304')
  await page.goto(origin + '/en/opportunities' + query + '&opportunity=1312')
  await expect(page.getByText('This opportunity is unavailable.')).toBeVisible()
  await toggle(page).press('Enter')
  await expect(page.getByText('Cet appel de propositions est inaccessible.')).toBeVisible()
  await expect(page).toHaveURL(origin + '/fr/appels-de-propositions' + query + '&opportunity=1312')
  const back = page.getByRole('link', { name: 'Retour aux appels de propositions' })
  await back.press('Enter')
  await expect(page).toHaveURL(url => url.searchParams.get('stream') === '1307'
    && url.searchParams.getAll('context').length === 2 && !url.searchParams.has('opportunity'))
})

test('same-path menu selections close the disclosure and focus the destination', async ({ page }) => {
  for (const [path, selection, label] of [
    ['/en/funding', '', 'Funding catalogue'],
    ['/fr/appels-de-propositions', '&opportunity=' + opportunity, 'Appels de propositions'],
  ]) {
    const list = origin + path + '?agency=' + agency
    await page.goto(list + selection)
    await expect(page.locator(selection ? '.funding-tabs' : '.funding-tasks')).toBeVisible()
    for (let attempt = 0; attempt < 2; attempt++) {
      await menu(page).press('Enter')
      const link = page.locator('.compact-admin-nav').getByRole('link', { name: label, exact: true })
      await link.press('Enter')
      await expect(page).toHaveURL(list + (selection ? '' : '&view=catalogue'))
      await expect(menu(page)).toHaveAttribute('aria-expanded', 'false')
      await expect(page.locator(selection ? '#catalogue-search' : '#funding-folder-search')).toBeVisible()
      await expect(page.getByRole('main')).toBeFocused()
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
      await expect(page.getByRole('heading', { name: label, level: 1 })).toBeVisible()
    }
    await page.goBack()
    await expect(page).toHaveURL(list + selection)
  }
})

test('choosing the current page with an equivalent encoded agency closes the compact menu', async ({ page }) => {
  await page.goto(origin + '/en/opportunities?agency=' + agency.replace(/^G/, '%47'))
  await expect(page.locator('#catalogue-search')).toBeVisible()
  await menu(page).press('Enter')
  await page.locator('.compact-admin-nav').getByRole('link', { name: 'Opportunities', exact: true }).press('Enter')
  await expect(menu(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('main')).toBeFocused()
  await expect(page).toHaveURL(url => url.searchParams.get('agency') === agency)
})

test('narrow agency actions stay separated and the catalogue has a bounded focus outline', async ({ page }) => {
  await page.goto(origin + '/fr/acces')
  const row = page.locator('.access-records li').filter({ hasText: agency })
  await expect(row.getByRole('link')).toHaveCount(3)
  await page.evaluate(() => document.fonts.ready)
  const actions = await row.getByRole('link').evaluateAll(links => links.map(link => link.getBoundingClientRect().toJSON()))
  for (const [index, action] of actions.entries()) {
    expect(action.height).toBeGreaterThanOrEqual(44)
    if (index) expect.soft(action.top).toBeGreaterThan(actions[index - 1].bottom)
  }
  await page.goto(origin + '/fr/financement?agency=' + agency + '&view=catalogue')
  await expect(page.locator('#funding-folder-search')).toBeVisible()
  await expect(page.locator('article.funding')).not.toBeFocused()
})

test('published application actions retain the original footer spacing in both languages', async ({ page }) => {
  for (const [path, width] of [['/en/opportunities', 1366], ['/fr/appels-de-propositions', 375]] as const) {
    await page.setViewportSize({ width, height: 810 })
    await page.goto(origin + path + '?agency=' + agency + '&opportunity=' + opportunity + '&section=application')
    const pause = page.getByRole('button', { name: / · Community Access Society$/ }).last()
    await expect(pause).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const last = await pause.boundingBox()
    const footer = await page.locator('gcds-footer').boundingBox()
    if (!last || !footer) throw new Error('Expected a visible publication action and footer')
    const spacing = await page.locator('.demo-main').evaluate(main => parseFloat(getComputedStyle(main).paddingBottom))
    expect.soft(Math.abs(footer.y - last.y - last.height - spacing)).toBeLessThanOrEqual(3)
  }
})

test('a failed sign-out can be retried or superseded by a new verified sign-in', async ({ page }) => {
  const signOut = page.getByRole('button', { name: /^(Sign out|Se déconnecter)$/ })
  const alert = page.getByRole('alert').filter({ hasText: /Sign-out failed|La déconnexion a échoué/ })
  for (const recovery of ['retry', 'sign in']) {
    await page.route('**/v1/auth/sign-out', route => route.fulfill({ status: 503 }), { times: 1 })
    await menu(page).press('Enter')
    await signOut.press('Enter')
    await expect(alert).toBeVisible()
    if (recovery === 'retry') {
      const response = page.waitForResponse('**/v1/auth/sign-out')
      await signOut.press('Enter')
      expect((await response).ok()).toBe(true)
      await expect(alert).toHaveCount(0)
      expect(await (await page.request.get(origin + '/v1/auth/get-session')).json()).toBeNull()
      await toggle(page).press('Enter')
      await expect(page).toHaveURL(origin + '/fr')
      await signIn(page)
    } else {
      await page.locator('main form').getByRole('button', { name: 'Se connecter' }).press('Enter')
      await expect(page.locator('main form [role="alert"][tabindex]')).toBeFocused()
      await expect(alert).toBeVisible()
      await signIn(page)
      await expect(page).toHaveURL(origin + '/fr/accueil')
      await expect(alert).toHaveCount(0)
      await expect(page.locator('main').getByRole('button', { name: 'Se déconnecter' })).toHaveCount(0)
      expect(await (await page.request.get(origin + '/v1/access/me')).json()).toMatchObject({ isRoot: true })
    }
  }
})

test('sign-in and sign-out cannot overlap during recovery', async ({ page }) => {
  const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
  const signInButton = page.locator('main form').getByRole('button', { name: 'Sign in', exact: true })
  const failure = Promise.withResolvers<void>()
  await page.route('**/v1/auth/sign-out', async route => {
    await failure.promise
    await route.fulfill({ status: 503 })
  }, { times: 1 })
  await menu(page).press('Enter')
  await signOut.press('Enter')
  try {
    await expect(signInButton).toBeDisabled()
  } finally {
    failure.resolve()
  }
  await expect(signInButton).toBeEnabled()
  await expect(signOut).toBeVisible()
  const resume = Promise.withResolvers<void>()
  await page.route('**/v1/auth/sign-in/email', async route => {
    await resume.promise
    await route.continue()
  }, { times: 1 })
  await page.locator('#login-email').fill('demo-admin@example.test')
  await page.locator('#login-password').fill('incorrect-password')
  await signInButton.press('Enter')
  try {
    await expect(signOut).toBeDisabled()
  } finally {
    resume.resolve()
  }
  await expect(page.locator('main form [role="alert"][tabindex]')).toBeFocused()
  await expect(signOut).toBeEnabled()
})

for (const endpoint of ['auth/get-session', 'access/me']) {
  test('a failed ' + endpoint + ' read keeps the sign-out retry until verification succeeds', async ({ page }) => {
    if (!password) throw new Error('Missing seeded credentials')
    const signOut = page.getByRole('button', { name: 'Sign out', exact: true })
    await page.route('**/v1/auth/sign-out', route => route.fulfill({ status: 503 }), { times: 1 })
    await menu(page).press('Enter')
    await signOut.press('Enter')
    const failed = page.getByRole('alert').filter({ hasText: /Sign-out failed/ })
    await expect(failed).toBeVisible()
    await page.route('**/v1/' + endpoint, route => route.fulfill({ status: 503, json: {} }), { times: 1 })
    await page.locator('#login-email').fill('demo-admin@example.test')
    await page.locator('#login-password').fill(password)
    await page.locator('main form').getByRole('button', { name: 'Sign in' }).press('Enter')
    await expect(page.locator('main form [role="alert"][tabindex]')).toBeFocused()
    await expect(failed).toBeVisible()
    await expect(signOut).toBeEnabled()
    await signIn(page)
    await expect(failed).toHaveCount(0)
    await expect(page.locator('main').getByRole('button', { name: 'Sign out' })).toHaveCount(0)
  })
}

for (const task of ['stream', 'form']) {
  test('language change keeps discard protection for the ' + task + ' editor', async ({ page }) => {
    const isForm = task === 'form'
    const path = isForm
      ? '/forms/' + routeRecordId('form', '1308') + '?agency=' + agency + '&context=' + routeRecordId('context', '1304')
      : '/funding?agency=' + agency + '&record=' + routeRecordId('record', '1307')
    const changes: string[] = []
    page.on('request', request => {
      if (request.method() !== 'GET') changes.push(request.method() + ' ' + request.url())
    })
    await page.goto(origin + '/en' + path)
    const title = page.locator(isForm ? 'input#forms-title-en' : 'input#funding-title-en')
    await expect(title).toBeVisible()
    const original = await title.inputValue()
    await title.fill('Draft after translation')
    await toggle(page).press('Enter')
    await expect(page).toHaveURL(/\/fr\//)
    await expect(title).toHaveValue('Draft after translation')
    const exit = isForm ? page.locator('gcds-breadcrumbs').getByRole('link', { name: 'Formulaires', exact: true })
      : page.getByRole('link', { name: 'Ententes', exact: true })
    await exit.press('Enter')
    const prompt = page.getByRole('dialog')
    await expect(prompt).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(exit).toBeFocused()
    await expect(title).toHaveValue('Draft after translation')
    await exit.press('Enter')
    await prompt.getByRole('button', { name: 'Abandonner les modifications' }).press('Enter')
    await expect(page).toHaveURL(url => isForm
      ? url.pathname === '/fr/formulaires' && url.searchParams.get('view') === 'publish'
      : url.searchParams.get('section') === 'agreements')
    await expect(title).toHaveCount(0)
    await page.goBack()
    await expect(title).toHaveValue(original)
    expect(changes).toEqual([])
    expect(await page.pageErrors()).toEqual([])
  })
}

test('the agency reference stays on one line when the French type wraps', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto(origin + '/fr/acces?view=edit-agency&agency=' + agency)
  const label = page.locator('form.production-form p').filter({ hasText: agency })
  await expect(label).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  const lines = await label.evaluate((element, value) => {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const offset = text.textContent?.indexOf(value) ?? -1
      if (offset < 0) continue
      const range = document.createRange()
      range.setStart(text, offset)
      range.setEnd(text, offset + value.length)
      return range.getClientRects().length
    }
    return 0
  }, agency)
  expect(lines).toBe(1)
})

test('a newly visible opportunity result already links to the current search', async ({ page }) => {
  await page.goto(origin + '/fr/appels-de-propositions?agency=' + agency + '&q=absent-phrase')
  const search = page.locator('input#catalogue-search')
  const result = page.getByRole('link', { name: 'Financement de projets communautaires', exact: true })
  await expect(search).toHaveValue('absent-phrase')
  await expect(result).toHaveCount(0)
  const first = await page.evaluateHandle(() => {
    const state = { href: '' }
    const observer = new MutationObserver(() => {
      const link = document.querySelector<HTMLAnchorElement>('[data-result] h3 a')
      if (!link) return
      state.href = link.href
      observer.disconnect()
    })
    observer.observe(document.body, { subtree: true, childList: true })
    return state
  })
  await search.fill('caa-1312')
  await expect(result).toBeVisible()
  expect(new URL((await first.jsonValue()).href).searchParams.get('q')).toBe('caa-1312')
  await result.press('Enter')
  await page.getByRole('link', { name: 'Retour aux appels de propositions' }).press('Enter')
  await expect(result).toBeFocused()
  await expect(search).toHaveValue('caa-1312')
})
