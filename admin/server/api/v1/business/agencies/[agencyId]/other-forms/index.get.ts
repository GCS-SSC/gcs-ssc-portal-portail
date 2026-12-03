import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { requireAdminAccess } from '../../../../../../auth/access'
import { z } from 'zod'
import { param, parse, sequence } from '../../../../../../domain/http'
import { listOtherForms } from '../../../../../../domain/other-forms'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  const page = parse(z.coerce.number().pipe(sequence), getQuery(event).page ?? 0)
  return listOtherForms(agencyId, page)
})
