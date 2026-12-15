import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { z } from 'zod'
import { requireAdminAccess } from '../../../../../../auth/access'
import { param, parse, revision } from '../../../../../../domain/http'
import { readSubmission } from '../../../../../../domain/submissions'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  const submissionId = param(event, 'submissionId')
  const query = parse(z.strictObject({ revision: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(revision) }), getQuery(event))
  return readSubmission(event, { agencyId, submissionId, revision: query.revision })
})
