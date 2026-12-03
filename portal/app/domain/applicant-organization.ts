import { z } from 'zod'

export const organizationsApi = '/v1/organizations'
export const organizationSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  role: z.enum(['owner', 'member']),
})
export type ApplicantOrganization = z.infer<typeof organizationSchema>
export const organizationsSchema = z.array(organizationSchema)
export const membershipSchema = z.object({
  id: z.string(),
  name: z.string(),
  role: organizationSchema.shape.role,
})
export const subjectGrantRole = z.enum(['viewer', 'contributor', 'manager'])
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
