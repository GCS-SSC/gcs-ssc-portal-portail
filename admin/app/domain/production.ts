import { z } from 'zod'
import { fundingFields, opportunityInformation as editableInformation, opportunityWindow } from './agencyFunding'
import { adminRoles, agencySources, integrationOperations } from '../../../shared/auth/admin'
import { designerSurveySchema, financialConfigSchema } from '@gcs-ssc-portal-portail/forms'

export const productionId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
export const productionRevision = z.number().int().positive().max(2147483647)
export const bilingualName = z.object({ en: z.string().trim().min(1).max(255), fr: z.string().trim().min(1).max(255) })
export const agencyRole = z.enum(adminRoles)

const contextFields = {
  title: bilingualName, streamId: productionId, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  proponentIds: z.array(productionId),
  program: z.object({ id: productionId, title: bilingualName }).optional(),
  streamTitle: bilingualName.optional(),
}
const opportunityOption = z.object({ id: productionId, title: bilingualName })
const opportunityInformation = z.object({
  summary: bilingualName.optional(),
  applicants: z.array(opportunityOption).max(50).optional(),
  regions: z.array(opportunityOption).max(50).optional(),
  funder: opportunityOption.optional(),
  maximumCents: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  objectives: z.array(bilingualName).max(50).optional(),
  support: bilingualName.optional(),
}).optional()
const opportunityContext = z.object({
  kind: z.literal('opportunity'), title: bilingualName, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  proponentIds: z.array(productionId), streams: z.array(opportunityOption).min(1), information: opportunityInformation,
})
export const sharedOpportunity = z.object({
  id: productionId, revision: productionRevision,
  context: opportunityContext.partial({ opensAt: true, closesAt: true }).refine(value =>
    value.opensAt === undefined && value.closesAt === undefined || opportunityWindow.safeParse({
      opensAt: value.opensAt, closesAt: value.closesAt,
    }).success),
})
export const sharedOpportunities = z.array(sharedOpportunity)
export const sharedOpportunityWrite = z.strictObject({
  id: productionId, expectedRevision: z.number().int().min(0).max(2147483647), title: fundingFields.shape.title,
  streamIds: z.array(productionId).min(1).refine(ids => new Set(ids).size === ids.length),
  window: opportunityWindow.optional(), information: editableInformation.optional(),
})
export const businessContext = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('agreement'), ...contextFields, agreementNumber: z.string().trim().min(1).max(128).optional(), financial: z.array(z.object({
    fiscalYearId: z.string(), balance: financialConfigSchema,
    lines: z.array(z.object({ categoryId: productionId, subsectionId: productionId, lineItemId: productionId.optional(), budgetLineItemId: z.string() })),
  })).default([]) }),
  opportunityContext,
]).refine(value => Date.parse(value.opensAt) < Date.parse(value.closesAt) && (value.kind !== 'agreement' || value.proponentIds.length > 0))

export const formRevision = z.object({ formId: productionId, revision: productionRevision, definition: designerSurveySchema })
export const linkRevision = z.object({
  id: productionId, revision: productionRevision, contextId: productionId,
  organizationId: productionId, proponentId: productionId, active: z.boolean(),
})
export const contextRevision = z.object({
  contextId: productionId, revision: productionRevision, context: businessContext,
})
export const publicationSubject = z.enum(['agreement', 'claim', 'forecast', 'application'])
export type FormRevision = z.infer<typeof formRevision>
export type LinkRevision = z.infer<typeof linkRevision>
export type ContextRevision = z.infer<typeof contextRevision>

export function agencyBusinessPath(agencyId: string) {
  return `/v1/business/agencies/${encodeURIComponent(agencyId)}`
}

export const portalOrganization = z.object({ id: productionId, name: z.string() })
export const staffAccount = z.object({ id: z.string(), name: z.string(), email: z.email() })
export const integrationOperation = z.enum(integrationOperations)
const keyMetadata = z.object({
  id: productionId, agencyId: productionId, connectionId: productionId,
  operations: z.array(integrationOperation), issuedAt: z.string(),
})
export const issuedKey = keyMetadata.extend({ token: z.string().min(1) })
export const adminAccess = z.object({
  accounts: z.array(staffAccount.extend({ isRoot: z.boolean() })),
  grants: z.array(z.object({ agencyId: productionId, userId: z.string(), role: agencyRole })),
  keys: z.array(keyMetadata.extend({ revokedAt: z.string().nullable() })),
})
export const agencyEntry = z.object({ id: productionId, acronym: z.string().trim().min(1).max(24), name: bilingualName, source: z.enum(agencySources), role: agencyRole.nullable() })
export const adminProfile = z.object({ isRoot: z.boolean(), agencies: z.array(agencyEntry) })
export type AgencyEntry = z.infer<typeof agencyEntry>
export type StaffAccess = z.infer<typeof adminAccess>
export type PortalOrganization = z.infer<typeof portalOrganization>

export const publicationStatus = z.object({
  publicationId: productionId, sequence: productionRevision, status: z.literal('published'),
})
export type PublicationSubject = z.infer<typeof publicationSubject>
export type PublicationStatus = z.infer<typeof publicationStatus>
export type PublicationCommand = {
  publicationId: string; linkId: string; linkRevision: number; contextRevision: number
  bundles: { subject: 'agreement' | 'application'; forms: Pick<FormRevision, 'formId' | 'revision'>[] }[]
  financialWorkflows?: {
    subject: 'claim' | 'forecast'; fiscalYearId: string; cadence: 'monthly' | 'quarterly'
    questions: (Pick<FormRevision, 'formId' | 'revision'> & { beforeAmounts?: boolean })[]
  }[]
}

export const publicationEntry = z.object({
  publicationId: productionId, sequence: productionRevision, publishedAt: z.iso.datetime({ offset: true }),
  payload: z.object({
    link: linkRevision, contextRevision: productionRevision,
    bundles: z.array(z.object({ subject: publicationSubject, forms: z.array(formRevision) })),
  }),
})
export type PublicationEntry = z.infer<typeof publicationEntry>

export const agencyRecords = z.object({
  contexts: z.array(contextRevision),
  hasMoreContexts: z.boolean(),
  selectedContext: contextRevision.nullable(),
  forms: z.array(formRevision),
  links: z.array(linkRevision),
  organizations: z.array(portalOrganization),
  publications: z.array(publicationEntry),
})
export type AgencyRecords = z.infer<typeof agencyRecords>

export const otherFormCategory = z.object({ id: productionId, title: bilingualName })
