import { z } from 'zod'
import { agencyBusinessPath } from '~/domain/production'

const allocation = z.object({ id: z.string().regex(/^[1-9][0-9]*$/) })

export async function allocateAdminRecordId(agencyId: string) {
  const { id } = await adminRequest(agencyBusinessPath(agencyId) + '/record-ids', allocation, { method: 'POST', body: {} })
  return id
}
