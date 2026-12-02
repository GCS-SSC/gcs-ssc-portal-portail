import { z } from 'zod'

export const organizationsApi = '/api/organizations'
export const organizationSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  role: z.enum(['owner', 'member']),
})
export type ApplicantOrganization = z.infer<typeof organizationSchema>
export const organizationsSchema = z.array(organizationSchema)

export function organizationApi(organizationId: string) {
  return `${organizationsApi}/${encodeURIComponent(organizationId)}`
}
