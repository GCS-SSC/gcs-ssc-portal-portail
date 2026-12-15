import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'

const { TEST_ADMIN_ORIGIN: origin, DEMO_PASSWORD } = process.env
const idResponse = z.object({ id: z.string().regex(/^[1-9]\d*$/) })
export const catalogueRecords = z.array(z.looseObject({ id: z.string(), title: z.object({ en: z.string(), fr: z.string() }) }))
const fundingCatalogue = z.object({ revision: z.number(), records: catalogueRecords })

export async function agency(page: Page) {
  if (!origin || !DEMO_PASSWORD) throw new Error('Missing PostgreSQL test environment')
  const headers = { origin }
  await expect(await page.request.post(origin + '/v1/auth/sign-in/email', {
    headers, data: { email: 'demo-admin@example.test', password: DEMO_PASSWORD },
  })).toBeOK()
  const created = await page.request.post(origin + '/v1/access/agencies', {
    headers, data: { name: { en: 'Fictional Housing Agency', fr: 'Agence fictive du logement' }, acronym: 'FHA', source: 'manual' },
  })
  await expect(created).toBeOK()
  const { id } = idResponse.parse(await created.json())
  const api = origin + '/v1/business/agencies/' + id
  const catalogue = api + '/catalogue'
  const funding = origin + '/funding?agency=' + routeRecordId('agency', id)
  async function read() {
    const response = await page.request.get(catalogue)
    await expect(response).toBeOK()
    return fundingCatalogue.parse(await response.json())
  }
  async function allocate() {
    const response = await page.request.post(api + '/record-ids', { headers, data: {} })
    await expect(response).toBeOK()
    return idResponse.parse(await response.json()).id
  }
  return { agencyId: id, api, catalogue, funding, read, allocate, headers }
}

export async function agreementCatalogue(page: Page) {
  const workspace = await agency(page)
  const { allocate, catalogue, api, headers, funding } = workspace
  const program = await allocate()
  const stream = await allocate()
  const agreement = await allocate()
  const title = { en: 'Home repairs', fr: 'Réparations' }
  const records = [
    { id: program, kind: 'program', parentId: null, title, description: title, amountCents: null },
    { id: stream, kind: 'stream', parentId: program, title, amountCents: null },
    { id: agreement, kind: 'agreement', parentId: stream, title, amountCents: null },
  ]
  await expect(await page.request.put(catalogue, { headers, data: { expectedRevision: 0, records } })).toBeOK()
  const year = { year: 2028, label: '2028–29', periodStart: '2028-04' }
  await expect(await page.request.post(api + '/fiscal-years', { headers, data: year })).toBeOK()
  const budgetUrl = funding + '&record=' + routeRecordId('record', agreement) + '&section=budget'
  const costsUrl = funding + '&record=' + routeRecordId('record', stream) + '&section=cost-categories'
  return { ...workspace, stream, agreement, records, budgetUrl, costsUrl, year }
}
