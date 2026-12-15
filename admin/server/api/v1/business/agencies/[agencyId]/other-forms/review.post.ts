import { defineEventHandler, setResponseHeader } from 'h3'
import { distributionSelection } from '../../../../../../../app/domain/otherFormDistribution'
import { requireAdminAccess } from '../../../../../../auth/access'
import { requireSameOrigin } from '../../../../../../auth/request'
import { agencyTransaction } from '../../../../../../database/portal'
import { body, param } from '../../../../../../domain/http'
import { resolveDistribution } from '../../../../../../domain/other-form-review'

export default defineEventHandler(async event => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  requireSameOrigin(event)
  const agencyId = param(event, 'agencyId')
  await requireAdminAccess(event, { action: 'write', agencyId })
  const selection = await body(event, distributionSelection)
  return agencyTransaction(event, agencyId, async db => (await resolveDistribution(db, agencyId, selection)).review)
})
