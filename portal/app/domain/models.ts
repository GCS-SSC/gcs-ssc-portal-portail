import { z } from 'zod'
import { surveySchema, answersSchema } from '../survey/index'

const instantSchema = z.iso.datetime({ offset: true })
const calendarDateSchema = z.iso.date()
const committedAmountSchema = z.string().regex(/^\d+(?:\.\d{1,2})?$/)

export const bilingualSchema = z.object({ en: z.string(), fr: z.string() }).strict()
export const levelSchema = z.enum(['viewer', 'contributor', 'manager'])
export const statusSchema = z.enum(['draft', 'submitted', 'under-review', 'information-requested', 'completed', 'withdrawn'])
export const contextSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('agreement'), agreementId: z.string() }).strict(),
  z.object({ kind: z.literal('application'), opportunityId: z.string() }).strict(),
])
export const organizationSchema = z.object({ id: z.string(), name: bilingualSchema, registrationNumber: z.string(), address: z.string() }).strict()
const personNameSchema = z.string().trim().min(1).refine(name => !name.includes('@'), 'Use a fictional name, not an email address')
export const personSchema = z.object({ id: z.string().regex(/^person-[a-z0-9-]+$/), name: personNameSchema }).strict()
export const membershipSchema = z.object({ id: z.string(), organizationId: z.string(), personId: z.string(), role: z.enum(['owner', 'admin', 'member']) }).strict()
export const grantSchema = z.object({ id: z.string(), organizationId: z.string(), personId: z.string(), subjectId: z.string(), level: levelSchema, scope: z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('application') }).strict(), z.object({ kind: z.literal('agreement'), agreementId: z.string() }).strict(),
]) }).strict()
export const subjectSchema = z.object({ id: z.string(), label: bilingualSchema }).strict()
export const agreementSchema = z.object({ id: z.string(), organizationId: z.string(), title: bilingualSchema, reference: z.string(), description: bilingualSchema, value: committedAmountSchema, paid: committedAmountSchema, subjectIds: z.array(z.string()), templateIds: z.array(z.string()) }).strict()
export const opportunitySchema = z.object({ id: z.string(), title: bilingualSchema, description: bilingualSchema, requirements: z.array(bilingualSchema), deadline: calendarDateSchema, closed: z.boolean(), subjectId: z.string(), templateId: z.string(), amount: committedAmountSchema }).strict()
export const formDefinitionSchema = z.object({ id: z.string(), title: bilingualSchema, definition: surveySchema }).strict()
export const templateSchema = z.object({ id: z.string(), title: bilingualSchema, subjectId: z.string(), forms: z.array(formDefinitionSchema).min(1) }).strict()
export const attachmentSchema = z.object({ id: z.string(), formId: z.string(), name: z.string(), size: z.number().int().nonnegative(), type: z.string() }).strict()
export const eventSchema = z.object({ id: z.string(), at: instantSchema, status: statusSchema, actorId: z.string(), note: bilingualSchema }).strict()
export const responseSchema = z.object({ id: z.string(), text: z.string(), sentAt: instantSchema, actorId: z.string() }).strict()
export const requestSchema = z.object({ id: z.string(), message: bilingualSchema, requestedAt: instantSchema, responseDraft: z.string(), responses: z.array(responseSchema) }).strict()
export const outcomeSchema = z.object({ label: bilingualSchema, classification: z.enum(['successful', 'unsuccessful', 'undecided']) }).strict()
const bundleAnswersSchema = z.record(z.string(), answersSchema)
export const snapshotSchema = z.object({ forms: z.array(formDefinitionSchema), answers: bundleAnswersSchema, attachments: z.array(attachmentSchema), at: instantSchema }).strict()
export const bundleSchema = z.object({ id: z.string(), organizationId: z.string(), subjectId: z.string(), context: contextSchema, title: bilingualSchema, status: statusSchema, forms: z.array(formDefinitionSchema).min(1), answers: bundleAnswersSchema, attachments: z.array(attachmentSchema), history: z.array(eventSchema), requests: z.array(requestSchema), outcome: outcomeSchema.nullable(), submitted: snapshotSchema.nullable(), createdAt: instantSchema, updatedAt: instantSchema }).strict().superRefine((bundle, ctx) => {
  if (bundle.status !== 'draft' && !bundle.submitted) ctx.addIssue({ code: 'custom', message: 'Submitted history requires a snapshot' })
  if (bundle.status === 'draft' && bundle.submitted) ctx.addIssue({ code: 'custom', message: 'A draft cannot have a submission snapshot' })
})
export const invitationSchema = z.object({ id: z.string(), organizationId: z.string(), name: personNameSchema, role: z.enum(['owner', 'admin', 'member']), status: z.enum(['pending', 'accepted']), personId: z.string() }).strict()
export const demoStateSchema = z.object({ version: z.literal(2), activeOrganizationId: z.string().nullable(), activePersonId: z.string().nullable(), locale: z.enum(['en', 'fr']), organizations: z.array(organizationSchema).min(1), people: z.array(personSchema).min(1), memberships: z.array(membershipSchema), grants: z.array(grantSchema), invitations: z.array(invitationSchema), subjects: z.array(subjectSchema), agreements: z.array(agreementSchema), opportunities: z.array(opportunitySchema), templates: z.array(templateSchema), bundles: z.array(bundleSchema), nextId: z.number().int().positive() }).strict().superRefine((state, ctx) => {
  const hasOrg = (id: string) => state.organizations.some(org => org.id === id)
  const hasPerson = (id: string) => state.people.some(person => person.id === id)
  const hasSubject = (id: string) => state.subjects.some(subject => subject.id === id)
  const fail = (message: string) => ctx.addIssue({ code: 'custom', message })
  for (const collection of [state.organizations, state.people, state.memberships, state.grants, state.invitations, state.subjects, state.agreements, state.opportunities, state.templates, state.bundles]) {
    if (new Set(collection.map(item => item.id)).size !== collection.length) fail('Duplicate identifiers')
  }
  if (state.activeOrganizationId !== null && !hasOrg(state.activeOrganizationId) || state.activePersonId !== null && !hasPerson(state.activePersonId)) fail('Unknown active context')
  if (state.activeOrganizationId !== null && !state.memberships.some(m => m.organizationId === state.activeOrganizationId && m.personId === state.activePersonId)) fail('Active organization requires current membership')
  for (const membership of state.memberships) if (!hasOrg(membership.organizationId) || !hasPerson(membership.personId)) fail('Unknown membership reference')
  for (const invitation of state.invitations) if (!hasOrg(invitation.organizationId) || !hasPerson(invitation.personId)) fail('Unknown invitation recipient')
  for (const grant of state.grants) {
    if (!hasOrg(grant.organizationId) || !hasPerson(grant.personId) || !hasSubject(grant.subjectId)) fail('Unknown grant reference')
    if (!state.memberships.some(m => m.organizationId === grant.organizationId && m.personId === grant.personId)) fail('Grant requires membership')
    const scope = grant.scope
    if (scope.kind === 'agreement' && !state.agreements.some(a => a.id === scope.agreementId && a.organizationId === grant.organizationId && a.subjectIds.includes(grant.subjectId))) fail('Invalid agreement grant scope')
  }
  for (const agreement of state.agreements) if (!hasOrg(agreement.organizationId) || agreement.subjectIds.some(id => !hasSubject(id))) fail('Unknown agreement context')
  for (const bundle of state.bundles) {
    if (!hasOrg(bundle.organizationId) || !hasSubject(bundle.subjectId)) fail('Unknown bundle context')
    const context = bundle.context
    if (context.kind === 'agreement' && !state.agreements.some(a => a.id === context.agreementId && a.organizationId === bundle.organizationId && a.subjectIds.includes(bundle.subjectId))) fail('Invalid agreement bundle context')
    if (context.kind === 'application' && !state.opportunities.some(o => o.id === context.opportunityId && o.subjectId === bundle.subjectId)) fail('Invalid application bundle context')
    const ids = bundle.forms.map(form => form.id)
    if (new Set(ids).size !== ids.length || Object.keys(bundle.answers).some(id => !ids.includes(id)) || bundle.attachments.some(a => !ids.includes(a.formId))) fail('Invalid bundle form reference')
  }
})
export type Locale = 'en' | 'fr'
export type Bilingual = z.infer<typeof bilingualSchema>
export type Level = z.infer<typeof levelSchema>
export type Status = z.infer<typeof statusSchema>
export type BundleContext = z.infer<typeof contextSchema>
export type Organization = z.infer<typeof organizationSchema>
export type Person = z.infer<typeof personSchema>
export type Membership = z.infer<typeof membershipSchema>
export type Grant = z.infer<typeof grantSchema>
export type Subject = z.infer<typeof subjectSchema>
export type Agreement = z.infer<typeof agreementSchema>
export type Opportunity = z.infer<typeof opportunitySchema>
export type FormDefinition = z.infer<typeof formDefinitionSchema>
export type BundleTemplate = z.infer<typeof templateSchema>
export type Attachment = z.infer<typeof attachmentSchema>
export type LifecycleEvent = z.infer<typeof eventSchema>
export type InformationRequest = z.infer<typeof requestSchema>
export type Outcome = z.infer<typeof outcomeSchema>
export type SubmissionSnapshot = z.infer<typeof snapshotSchema>
export type Bundle = z.infer<typeof bundleSchema>
export type Invitation = z.infer<typeof invitationSchema>
export type DemoState = z.infer<typeof demoStateSchema>
export type Context = BundleContext
