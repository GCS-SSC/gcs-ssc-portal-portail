import { inheritTransactionAttribution } from '@gcs-ssc-portal-portail/audit'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { submissionStatus } from '../../app/domain/submission-status'
import { requireAdminAccess } from '../auth/access'
import { requireSameOrigin } from '../auth/request'
import { getAuthDb } from '../auth/runtime'
import { portalPublisher } from '../database/portal'
import { lock, transaction } from '../database/transaction'
import { body, fail, id, revision } from './http'

export async function setSubmissionStatus(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const input = await body(event, z.strictObject({ submissionId: id, revision, status: submissionStatus }))
  return transaction(getAuthDb(), async db => {
    await lock(db, 'agency', agencyId)
    await requireAdminAccess(event, { action: 'write', agencyId }, db)
    return transaction(portalPublisher(), async portal => {
      await inheritTransactionAttribution(db, portal)
      const result = await portal.query(`
        UPDATE business.submissions SET business_status=$4
        WHERE agency_id=$1 AND id=$2 AND revision=$3 AND submission_state='submitted'
        RETURNING id`, [agencyId, input.submissionId, input.revision, JSON.stringify(input.status)])
      if (!result.rowCount) fail(404, 'Active submission revision not found')
      return input
    })
  })
}
