import { z } from 'zod'
import type { InjectionKey } from 'vue'
import { membershipRoles, portalRoles } from '../../../shared/auth/portal'

export const organizationsApi = '/v1/organizations'
export const organizationSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  role: z.enum(membershipRoles),
})
export type ApplicantOrganization = z.infer<typeof organizationSchema>
export const organizationsSchema = z.array(organizationSchema)
export const applicantOrganizations: InjectionKey<ReturnType<typeof useApplicantResource<ApplicantOrganization[]>>> =
  Symbol('Applicant organizations')

export function peopleSection(value: unknown) {
  return value === 'people' || value === 'invitations' || value === 'transfer' || value === 'register' ? value : 'profile'
}
export const membershipSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: organizationSchema.shape.role,
})
export const subjectGrantRole = z.enum(portalRoles)
export const organizationDetailSchema = organizationSchema.extend({
  members: z.array(membershipSchema),
  grants: z.array(z.object({
    userId: z.string(), agencyId: z.string(), recordId: z.string(),
    kind: z.enum(['agreement', 'opportunity']), subject: z.string(), role: subjectGrantRole,
  })),
})

export function organizationApi(organizationId: string) {
  return `${organizationsApi}/${encodeURIComponent(organizationId)}`
}
