import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { routeRecordId } from 'portal-portail-record-ids'
import { z } from 'zod'
import { opportunityInformationSchema } from '../../../shared/opportunitySetup'
import { pageUrl } from './page-url'

const { TEST_ADMIN_ORIGIN: admin, TEST_PORTAL_ORIGIN: portal, DEMO_PASSWORD: password } = process.env
if (!admin || !portal || !password) throw new Error('Run with bun run test:e2e')

const agency = admin + '/v1/business/agencies/1301'
const organization = portal + '/v1/business/organizations/1305'
const identity = z.object({ id: z.string() })
const version = z.object({ revision: z.number() })
const source = z.array(z.object({ id: z.string(), context: z.object({ information: opportunityInformationSchema.optional() }) }))

async function write(page: Page, method: 'POST' | 'PUT', url: string, data: object, status = 200): Promise<unknown> {
  const response = await page.request.fetch(url, { method, data, headers: { origin: new URL(url).origin, accept: 'application/json' } })
  expect(response.status(), method + ' ' + url + ' ' + response.statusText()).toBe(status)
  return response.json()
}

export async function newOpportunity(page: Page, applicant: Page) {
  await write(page, 'POST', admin + '/v1/auth/sign-in/email', { email: 'demo-admin@example.test', password })
  await write(applicant, 'POST', portal + '/v1/auth/sign-in/email', { email: 'demo-applicant@example.test', password })
  const allocate = async () => identity.parse(await write(page, 'POST', agency + '/record-ids', {})).id
  const id = await allocate()
  const publicationId = await allocate()
  const collection = agency + '/opportunities'
  const template = source.parse(await (await page.request.get(collection)).json()).find(entry => entry.id === '1312')
  if (!template?.context.information) throw new Error('Missing seeded bilingual listing')
  const { funder, ...details } = template.context.information
  const title = { en: 'Workshop intake ' + id, fr: 'Réception des ateliers ' + id }
  await write(page, 'PUT', collection, {
    id, title, expectedRevision: 0, businessReference: 'OPS-' + id, supportEmail: 'operations@example.test',
    information: { ...details, funderId: funder?.id }, streamIds: ['1307'],
    window: { opensAt: '2020-01-01T00:00:00Z', closesAt: '2100-01-01T00:00:00Z' },
  })
  const setup = collection + '/' + id + '/application'
  const opportunity = routeRecordId('opportunity', id)
  const agencyRef = routeRecordId('agency', '1301')
  const overview = pageUrl(admin + '/opportunities?' + new URLSearchParams({ agency: agencyRef, opportunity }))
  const workspace = pageUrl(portal + '/funding/' + opportunity + '/apply?' + new URLSearchParams({
    agency: agencyRef, organization: routeRecordId('organization', '1305'),
  }), 'fr')
  async function publish(forms: { formId: string; revision: number }[], expectedRevision: number, commandId = publicationId) {
    const release = version.parse(await write(page, 'PUT', setup, {
      forms, action: 'publish', expectedRevision, contextRevision: 1, acknowledged: true,
    }))
    await write(page, 'POST', agency + '/publications', {
      publicationId: commandId, organizationId: '1305', contextId: id, contextRevision: 1, applicationRevision: release.revision,
      bundles: [{ subject: 'application', forms }],
    })
  }
  const endpoint = organization + '/opportunities/' + id
  async function reviewForms(forms: { formId: string; answers: Record<string, string> }[]) {
    const drafts = endpoint + '/drafts'
    const draft = identity.parse(await write(applicant, 'POST', drafts, {}))
    const path = drafts + '/' + draft.id
    const saved = version.parse(await write(applicant, 'PUT', path, {
      expectedRevision: 0, publicationId, forms,
      applicationChecks: {
        eligible: true, legalName: 'Workshop Society ' + id, organizationType: 'Non-profit',
        registeredAddress: '12 Example Street, Ottawa', confirmed: true, amountCents: 250000, spendingLocation: 'Ottawa',
      },
    }))
    const expectedRevision = saved.revision
    const { reviewToken } = z.object({ reviewToken: z.string() }).parse(
      await write(applicant, 'POST', path + '/review', { expectedRevision }),
    )
    const submit = organization + '/submissions/' + draft.id + '?contextId=' + id + '&subject=application'
    return {
      draft: routeRecordId('draft', draft.id),
      submit: (status = 200) => write(applicant, 'POST', submit, { expectedRevision, reviewToken }, status),
    }
  }
  return { id, title, overview, workspace, setup, publicationId, allocate, publish, collection, reviewForms, endpoint }
}

export async function publishedOpportunity(page: Page, applicant: Page) {
  const { id, title, overview, workspace, setup, allocate, publish, collection, reviewForms, endpoint } = await newOpportunity(page, applicant)
  const forms = [{ formId: '1308', revision: 1 }]
  const selection = version.parse(await write(page, 'PUT', setup, {
    forms, action: 'save', expectedRevision: 0, contextRevision: 1, acknowledged: false,
  }))
  await publish(forms, selection.revision)
  async function reopen() {
    const paused = version.parse(await (await page.request.get(setup)).json())
    await publish(forms, paused.revision, await allocate())
  }
  const review = (answer: string) => reviewForms([{ formId: '1308', answers: { update: answer } }])
  return { id, title, overview, workspace, review, reopen, reports: collection + '/' + id + '/reports', endpoint }
}
