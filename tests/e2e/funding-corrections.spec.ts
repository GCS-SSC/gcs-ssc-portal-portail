import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { nanoid } from 'nanoid'
import { routeRecordId } from 'portal-portail-record-ids'
import { pageUrl } from './helpers/page-url'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD: password } = process.env
const headers = { origin: origin ?? '' }

async function setup(root: APIRequestContext, page: Page) {
  if (!origin || !password) throw new Error('Requires the disposable PostgreSQL browser harness')
  const signIn = async (client: APIRequestContext, email: string) => {
    expect(await client.post(origin + '/v1/auth/sign-in/email', { headers, data: { email, password } })).toBeOK()
  }
  await signIn(root, 'demo-admin@example.test')
  const create = async (path: string, data: object) => {
    const result = await root.post(origin + path, { headers, data })
    expect(result).toBeOK()
    const { id } = await result.json()
    expect(id).toMatch(/^\d+$/)
    return String(id)
  }
  const agencyId = await create('/v1/access/agencies', {
    name: { en: 'Bridge agency', fr: 'Agence des ponts' }, acronym: 'BA', source: 'manual',
  })
  const email = 'bridge-' + nanoid() + '@example.test'
  const userId = await create('/v1/access/accounts', { name: 'Bridge staff', email, password })
  const grant = async (role: 'editor' | 'viewer' | null) => {
    expect(await root.put(origin + '/v1/access/grants', { headers, data: { agencyId, userId, role } })).toBeOK()
  }
  await grant('editor')
  await signIn(page.request, email)
  const path = '/v1/business/agencies/' + agencyId
  const catalogue = origin + path + '/catalogue'
  const record = async (kind: string, parentId: string | null, en: string, fr: string) => ({
    id: await create(path + '/record-ids', {}), kind, parentId, title: { en, fr }, amountCents: null,
  })
  const program = { ...await record('program', null, 'Bridges', 'Ponts'), description: { en: 'Repair', fr: 'Réparation' } }
  const stream = await record('stream', program.id, 'Local', 'Local')
  const other = await record('stream', program.id, 'Regional', 'Régional')
  const agreement = await record('agreement', stream.id, 'River', 'Rivière')
  const second = await record('agreement', stream.id, 'Lake', 'Lac')
  const parents = [program, stream, other, agreement, second]
  const outcome = await record('outcome', stream.id, 'Access', 'Accès')
  const alternate = await record('outcome', stream.id, 'Safety', 'Sécurité')
  const foreign = await record('outcome', other.id, 'Transit', 'Transport')
  const activity = { ...await record('activity', agreement.id, 'Survey', 'Étude'), outcomeId: outcome.id }
  const records = [...parents, outcome, alternate, foreign, activity]
  const write = (client: APIRequestContext, expectedRevision: number, items: typeof records) =>
    client.put(catalogue, { headers, data: { expectedRevision, records: items } })
  expect(await write(root, 0, parents)).toBeOK()
  expect(await write(root, 1, records)).toBeOK()
  const address = (item: { parentId: string | null }, section: string, lang: 'en' | 'fr') => {
    if (!item.parentId) throw new Error('A parent workspace is required')
    return pageUrl(origin + '/funding?' + new URLSearchParams({
      agency: routeRecordId('agency', agencyId), record: routeRecordId('record', item.parentId), section,
    }), lang)
  }
  const read = async () => (await root.get(catalogue)).json()
  return { address, read, write, grant, catalogue, record, records, parents, second, outcome, alternate, foreign, activity }
}

test('catalogue corrections enforce agency, parent, outcome and revision boundaries', async ({ page, request }) => {
  const { read, write, grant, records, parents, second, outcome, alternate, foreign, activity, address } = await setup(request, page)
  const editor = page.request
  const corrected = { ...activity, title: { en: 'Inspection', fr: 'Inspection' }, outcomeId: alternate.id }
  const update = [...parents, outcome, alternate, foreign, corrected]
  for (const outcomeId of [foreign.id, second.id, 'missing', '']) {
    const invalid = { ...activity, outcomeId }
    expect((await write(editor, 2, [...parents, outcome, alternate, foreign, invalid])).status()).toBe(400)
  }
  const moved = { ...alternate, parentId: foreign.parentId }
  expect((await write(editor, 2, [...parents, outcome, moved, foreign, activity])).status()).toBe(409)
  expect((await write(editor, 2, [...parents, outcome, alternate, foreign, { ...activity, parentId: second.id }])).status()).toBe(409)
  expect((await write(editor, 2, [...parents, outcome, alternate, foreign])).status()).toBe(409)
  expect((await write(editor, 2, [...parents, outcome, foreign, activity])).status()).toBe(409)
  expect(await read()).toEqual({ revision: 2, records })
  expect(await write(editor, 2, update)).toBeOK()
  expect(await write(editor, 2, update)).toBeOK()
  expect((await write(editor, 2, records)).status()).toBe(409)
  await grant('viewer')
  for (const [item, section] of [[outcome, 'outcomes'], [corrected, 'activities']] as const) {
    await page.goto(address(item, section, 'en'))
    await expect(page.getByRole('link', { name: item.title.en, exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /^(Edit|Add) record/ })).toHaveCount(0)
    await expect(page.getByRole('columnheader', { name: 'Actions' })).toHaveCount(0)
  }
  expect((await write(editor, 3, records)).status()).toBe(403)
  await grant(null)
  expect((await write(editor, 3, records)).status()).toBe(403)
  expect(await read()).toEqual({ revision: 3, records: update })
})

for (const [lang, width] of [['en', 1280], ['fr', 1280], ['en', 320], ['fr', 320]] as const) {
  const fr = lang === 'fr'
  test('correct outcomes and activities in the parent tables in ' + lang + ' at ' + width, async ({ page, request }) => {
    const { address, read, outcome, alternate, activity, catalogue } = await setup(request, page)
    await page.setViewportSize({ width, height: 850 })
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('requestfailed', req => errors.push(req.url() + ' ' + req.failure()?.errorText))
    page.on('console', message => {
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource:')) errors.push(message.text())
    })
    page.on('response', response => {
      if (response.status() >= 400 && !(response.status() === 404 && response.request().isNavigationRequest())
        && !(response.url() === catalogue && response.status() === 503)) errors.push(response.url())
    })
    const dialog = page.getByRole('dialog')
    const english = dialog.getByRole('textbox', { name: fr ? 'Titre anglais' : 'English title' })
    const french = dialog.getByRole('textbox', { name: fr ? 'Titre français' : 'French title' })
    const select = dialog.getByRole('combobox', { name: fr ? 'Résultat du volet' : 'Stream outcome' })
    const save = dialog.getByRole('button', { name: fr ? 'Enregistrer le dossier' : 'Save record' })
    const edit = (name: string) => page.getByRole('button', { name: (fr ? 'Modifier le dossier · ' : 'Edit record · ') + name, exact: true })
    const cancel = dialog.getByRole('button', { name: fr ? 'Annuler' : 'Cancel' })
    const discard = dialog.getByRole('button', { name: fr ? 'Abandonner les modifications' : 'Discard changes', exact: true })
    const renamed = { en: 'Local access', fr: 'Accès local' }
    for (const [item, section, title] of [
      [outcome, 'outcomes', renamed],
      [activity, 'activities', { en: 'Local survey', fr: 'Étude locale' }],
    ] as const) {
      const isActivity = section === 'activities'
      const url = address(item, section, lang)
      expect((await page.goto(url))?.status()).toBe(200)
      const current = item.title[lang]
      const action = edit(current)
      await expect(page.getByRole('link', { name: current, exact: true })).toBeVisible()
      await expect(action).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      await page.getByRole('button', { name: fr ? 'Filtrer et trier' : 'Filter and sort' }).press('Enter')
      await dialog.getByRole('searchbox').fill(current)
      await dialog.getByRole('button', { name: fr ? 'Appliquer' : 'Apply' }).press('Enter')
      await action.press('Enter')
      await expect(english).toBeFocused()
      expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true)
      await expect(english).toHaveValue(item.title.en)
      await expect(french).toHaveValue(item.title.fr)
      await page.keyboard.press('Escape')
      await expect(action).toBeFocused()
      await action.press('Enter')
      await english.fill('Discard this')
      await cancel.press('Enter')
      await expect(discard).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(english).toHaveValue('Discard this')
      await page.keyboard.press('Escape')
      await discard.press('Enter')
      await expect(action).toBeFocused()
      const before = await read()
      expect(before.revision).toBe(isActivity ? 3 : 2)
      await action.press('Enter')
      await expect(english).toHaveValue(item.title.en)
      await french.fill(' ')
      await save.press('Enter')
      await expect(french).toBeFocused()
      await expect(dialog.getByText(fr ? /Saisissez un titre/ : /Enter a title/)).toBeVisible()
      await english.fill(title.en)
      await french.fill(title.fr)
      if (isActivity) {
        await expect(select).toHaveValue(outcome.id)
        await expect(select.locator('option:checked')).toHaveText(renamed[lang])
        await expect(select.locator('option')).toHaveCount(3)
        await select.selectOption(alternate.id)
      }
      await page.route(catalogue, async route => {
        if (route.request().method() !== 'PUT') return route.continue()
        if (!isActivity) expect(await route.fetch()).toBeOK()
        await route.fulfill({ status: 503 })
      })
      await save.press('Enter')
      await expect(dialog.getByText(fr ? /Impossible de terminer/ : /The request could not/)).toBeVisible()
      await page.unroute(catalogue)
      await expect(english).toHaveValue(title.en)
      if (isActivity) {
        await expect(select).toHaveValue(alternate.id)
        expect(await read()).toEqual(before)
      } else expect((await read()).revision).toBe(before.revision + 1)
      await save.press('Enter')
      await expect(dialog).toBeHidden()
      await expect(page.getByRole('status').filter({ hasText: fr ? 'Dossier de financement enregistré.' : 'Funding record saved.' })).toBeVisible()
      await expect(edit(title[lang])).toBeFocused()
      await expect(page.getByTitle(fr ? 'Cliquer pour enlever le filtre' : 'Click to remove filter')).toBeVisible()
      await expect(page).toHaveURL(url)
      const saved = await read()
      expect(saved.revision).toBe(before.revision + 1)
      expect(saved.records).toEqual(before.records.map((row: { id: string }) => row.id === item.id
        ? { ...row, title, ...(isActivity ? { outcomeId: alternate.id } : {}) } : row))
      await page.reload()
      await edit(title[lang]).press('Enter')
      await expect(english).toHaveValue(title.en)
      await expect(french).toHaveValue(title.fr)
      if (isActivity) await expect(select).toHaveValue(alternate.id)
      await cancel.press('Enter')
      await expect(edit(title[lang])).toBeFocused()
      const link = page.getByRole('link', { name: title[lang], exact: true })
      const detail = page.waitForResponse(response => response.request().isNavigationRequest())
      await link.press('Enter')
      expect((await detail).status()).toBe(404)
      const missing = page.getByRole('heading', { name: fr ? '404 — Page introuvable' : '404 — Page not found' })
      await expect(missing).toBeVisible()
      expect((await page.reload())?.status()).toBe(404)
      await expect(missing).toBeVisible()
      await page.goBack()
      await expect(page).toHaveURL(url)
      await expect(edit(title[lang])).toBeVisible()
    }
    expect(errors).toEqual([])
  })
}

test('reload a conflicting outcome and keep its filter when the correction no longer matches', async ({ request, page }) => {
  const { address, records, outcome, write, read } = await setup(request, page)
  await page.goto(address(outcome, 'outcomes', 'en'))
  const dialog = page.getByRole('dialog')
  const english = dialog.getByRole('textbox', { name: 'English title' })
  const save = dialog.getByRole('button', { name: 'Save record' })
  await page.getByRole('button', { name: 'Filter and sort' }).press('Enter')
  await dialog.getByRole('searchbox').fill('Acc')
  await dialog.getByRole('button', { name: 'Apply' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: 'Filter: Acc', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Filter and sort' }).click()
  await dialog.getByRole('searchbox').fill('Access')
  await dialog.getByRole('button', { name: 'Apply' }).press('Enter')
  await page.getByRole('button', { name: 'Edit record · Access' }).press('Enter')
  await english.fill('Draft')
  const concurrent = records.map(item => item.id === outcome.id ? { ...outcome, title: { en: 'New access', fr: 'Nouvel accès' } } : item)
  expect(await write(request, 2, concurrent)).toBeOK()
  await save.press('Enter')
  await expect(dialog.getByRole('alert')).toContainText('reload the catalogue')
  await expect(english).toHaveValue('Draft')
  await page.keyboard.press('Escape')
  await dialog.getByRole('button', { name: 'Discard changes' }).press('Enter')
  await page.getByRole('button', { name: 'Reload catalogue' }).press('Enter')
  await expect(page.getByTitle('Click to remove filter')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Filter: Access', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Edit record · New access' }).press('Enter')
  await expect(english).toHaveValue('New access')
  await english.fill('More crossings')
  await save.press('Enter')
  await expect(page.getByRole('heading', { name: 'No results match your filter' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Outcomes' })).toBeFocused()
  await page.getByRole('button', { name: 'Clear filter' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Edit record · More crossings' })).toBeVisible()
  expect(await read()).toEqual({ revision: 4, records: concurrent.map(item => item.id === outcome.id
    ? { ...item, title: { en: 'More crossings', fr: 'Nouvel accès' } } : item) })
})

test('a correction keeps the sorted second page and focuses the renamed row', async ({ request, page }) => {
  const { address, records, record, outcome, write } = await setup(request, page)
  const extra = await Promise.all(Array.from({ length: 12 }, (_, i) =>
    record('outcome', outcome.parentId, 'Zone ' + (i + 10), 'Secteur ' + (i + 10))))
  expect(await write(request, 2, [...records, ...extra])).toBeOK()
  await page.goto(address(outcome, 'outcomes', 'en'))
  const name = page.getByRole('columnheader', { name: 'Name' })
  await name.getByRole('button').press('Enter')
  await expect(name).toHaveAttribute('aria-sort', 'ascending')
  await page.getByRole('link', { name: /Next/ }).press('Enter')
  await page.getByRole('button', { name: 'Edit record · Zone 20' }).press('Enter')
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'English title' }).fill('Zone 22')
  await dialog.getByRole('button', { name: 'Save record' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect(page.getByText('Showing 11 to 14 of 14 rows')).toBeVisible()
  await expect(name).toHaveAttribute('aria-sort', 'ascending')
  await expect(page.getByRole('button', { name: 'Edit record · Zone 22' })).toBeFocused()
  await page.getByRole('button', { name: 'Filter and sort' }).press('Enter')
  await dialog.getByRole('searchbox').fill('Zone')
  await dialog.getByRole('button', { name: 'Apply' }).press('Enter')
  await page.getByRole('link', { name: /Next/ }).press('Enter')
  for (const number of [22, 21]) {
    await page.getByRole('button', { name: 'Edit record · Zone ' + number }).press('Enter')
    await dialog.getByRole('textbox', { name: 'English title' }).fill('District ' + number)
    await dialog.getByRole('button', { name: 'Save record' }).press('Enter')
    await expect(page.getByRole('heading', { name: 'Outcomes' })).toBeFocused()
  }
  await expect(page.getByRole('button', { name: 'Edit record · Zone 10' })).toBeVisible()
})
