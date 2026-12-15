import { opportunityDetailsSchema, opportunityIdentity, opportunityInformationSchema } from '../../../shared/opportunitySetup'
import { z } from 'zod'
import { agencyInputSchema } from '../../shared/agency'
import { fundingFields, opportunityWindow } from './agencyFunding'
import { adminRoles, integrationOperations } from '../../../shared/auth/admin'
import { designerSurveySchema, financialConfigSchema } from '@gcs-ssc-portal-portail/forms'

export const productionId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
export const productionRevision = z.number().int().positive().max(2147483647)
export const bilingualName = z.object({ en: z.string().trim().min(1).max(255), fr: z.string().trim().min(1).max(255) })
export const agreementNumber = z.string().trim().min(1).max(128).regex(/^[^\r\n]+$/)
export const agencyRole = z.enum(adminRoles)

const contextFields = {
  title: bilingualName, streamId: productionId, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  program: z.object({ id: productionId, title: bilingualName }).optional(),
  streamTitle: bilingualName.optional(),
}

type ContextTimes = { opensAt: string; closesAt: string }

function contextTimesOrdered(times: ContextTimes) {
  return Date.parse(times.opensAt) < Date.parse(times.closesAt)
}

export function invalidContextTime(times: ContextTimes) {
  const opensAt = times.opensAt.trim()
  const closesAt = times.closesAt.trim()
  if (!contextFields.opensAt.safeParse(opensAt).success) return 'opensAt'
  if (!contextFields.closesAt.safeParse(closesAt).success || !contextTimesOrdered({ opensAt, closesAt })) return 'closesAt'
}

const opportunityOption = z.object({ id: productionId, title: bilingualName })
const opportunityContext = z.object({
  ...opportunityIdentity, kind: z.literal('opportunity'), title: bilingualName, opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
  streams: z.array(opportunityOption).min(1), information: opportunityInformationSchema.optional(),
})
export const sharedOpportunity = z.object({
  updatedAt: z.iso.datetime().optional(), updatedBy: z.string().optional(),
  id: productionId, revision: productionRevision,
  context: opportunityContext.partial({ opensAt: true, closesAt: true }).refine(value =>
    value.opensAt === undefined && value.closesAt === undefined || opportunityWindow.safeParse({
      opensAt: value.opensAt, closesAt: value.closesAt,
    }).success),
})
export const sharedOpportunities = z.array(sharedOpportunity)
export const sharedOpportunityWrite = z.strictObject({
  ...opportunityIdentity,
  id: productionId, expectedRevision: z.number().int().min(0).max(2147483647), title: fundingFields.shape.title,
  streamIds: z.array(productionId).min(1).refine(ids => new Set(ids).size === ids.length),
  window: opportunityWindow.optional(),
  information: opportunityDetailsSchema.safeExtend({ funderId: productionId.optional() }).optional(),
})
export const financialYear = z.object({
  fiscalYearId: z.string(), balance: financialConfigSchema,
  lines: z.array(z.object({ categoryId: productionId, subsectionId: productionId, lineItemId: productionId.optional(), budgetLineItemId: z.string() })),
})

export const businessContext = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('agreement'), ...contextFields, agreementNumber: agreementNumber.optional(), financial: z.array(financialYear).default([]) }),
  opportunityContext,
]).refine(contextTimesOrdered)

export const formRevision = z.object({ formId: productionId, revision: productionRevision, definition: designerSurveySchema })
export const contextRevision = z.object({
  contextId: productionId, revision: productionRevision, context: businessContext,
})
export const publicationSubject = z.enum(['agreement', 'claim', 'forecast', 'application'])
export type FormRevision = z.infer<typeof formRevision>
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
export const agencyEntry = z.object({ id: productionId, ...agencyInputSchema.shape, role: agencyRole.nullable() })
export const adminProfile = z.object({ isRoot: z.boolean(), agencies: z.array(agencyEntry) })
export type AgencyEntry = z.infer<typeof agencyEntry>
export type StaffAccess = z.infer<typeof adminAccess>
export type PortalOrganization = z.infer<typeof portalOrganization>

export const publicationStatus = z.object({
  publicationId: productionId, sequence: productionRevision, status: z.literal('published'),
})
export type PublicationSubject = z.infer<typeof publicationSubject>
export type PublicationStatus = z.infer<typeof publicationStatus>
type PublicationTarget = {
  publicationId: string; contextId: string; organizationId: string; contextRevision: number
}
type PublicationBundle<Subject extends 'agreement' | 'application'> = {
  subject: Subject; forms: Pick<FormRevision, 'formId' | 'revision'>[]
}
export type AgreementPublicationCommand = PublicationTarget & {
  expectedHead: string | null
  bundles: PublicationBundle<'agreement'>[]
  financialWorkflows?: {
    subject: 'claim' | 'forecast'; fiscalYearId: string; cadence: 'monthly' | 'quarterly'
    questions: (Pick<FormRevision, 'formId' | 'revision'> & { beforeAmounts?: boolean })[]
  }[]
}

export type OpportunityPublicationCommand = PublicationTarget & {
  applicationRevision: number
  bundles: PublicationBundle<'application'>[]
}

export const otherFormCategory = z.object({ id: productionId, title: bilingualName })
const publishedForm = formRevision.extend({
  otherForm: z.object({ maxRuns: productionRevision.nullable(), category: otherFormCategory.optional() }).optional(),
})
export const publicationEntry = z.object({
  pausedPublicationId: productionId.nullish(),
  publicationId: productionId, sequence: productionRevision, publishedAt: z.iso.datetime({ offset: true }),
  payload: z.object({
    context: z.object({
      opensAt: z.iso.datetime(), closesAt: z.iso.datetime(),
      financial: z.array(z.object({
        fiscalYearId: productionId, balance: z.object({ periodStart: financialConfigSchema.shape.periodStart, currency: financialConfigSchema.shape.currency }),
      })).optional(),
    }),
    intakePaused: z.boolean().optional(), applicationRevision: productionRevision.optional(),
    contextId: productionId, organizationId: productionId, retired: z.boolean().optional(), contextRevision: productionRevision,
    bundles: z.array(z.object({ subject: publicationSubject, forms: z.array(publishedForm) })),
  }),
})
export type PublicationEntry = z.infer<typeof publicationEntry>

export function currentPublications(entries: PublicationEntry[], contextId: string) {
  const recipients = new Map<string, PublicationEntry>()
  for (const entry of entries) {
    if (entry.payload.contextId !== contextId) continue
    const id = entry.payload.organizationId
    if ((recipients.get(id)?.sequence ?? 0) < entry.sequence) recipients.set(id, entry)
  }
  return [...recipients.values()].filter(entry => !entry.payload.retired)
}

export const agencyRecords = z.object({
  contexts: z.array(contextRevision),
  hasMoreContexts: z.boolean(),
  selectedContext: contextRevision.nullable(),
  forms: z.array(formRevision),
  pinnedForms: z.array(formRevision).optional(),
  workingSuccessor: formRevision.optional(),
  organizations: z.array(portalOrganization),
  publications: z.array(publicationEntry),
})
export type AgencyRecords = z.infer<typeof agencyRecords>
