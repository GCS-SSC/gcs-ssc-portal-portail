import { defineEventHandler, setResponseHeader } from 'h3'
import { requirePortalAccess } from '../../../../../auth/access'
import { getAuthDb } from '../../../../../auth/runtime'
import { param } from '../../../../../domain/http'

type PendingNotice = {
  id: string
  submissionId: string
  agencyId: string
  agreementId: string
  subject: 'claim' | 'forecast'
  action: 'return-offered' | 'return-confirmed' | 'information-requested'
  message: string | null
  createdAt: Date
}

export default defineEventHandler(async event => {
  const organizationId = param(event, 'organizationId')
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requirePortalAccess(event, { action: 'member', organizationId })
  const { rows } = await getAuthDb().query<PendingNotice>(
    `WITH latest AS (
       SELECT DISTINCT ON (s.id, coalesce('return:' || (f.payload->>'returnId'), 'request:' || (f.payload->>'requestId')))
         s.id AS "submissionId", s.agency_id AS "agencyId", s.context_id AS "agreementId", s.subject,
         f.sequence, f.payload->>'action' AS action, f.payload->>'message' AS message, f.created_at AS "createdAt"
       FROM business.submissions s
       JOIN business.submission_lifecycle l ON l.id=s.id AND NOT l.terminal
       JOIN business.follow_ups f ON f.submission_id=s.id AND f.revision=s.revision
       JOIN LATERAL (
         SELECT payload->'link' AS link FROM business.resolved_publications p
         WHERE p.agency_id=s.agency_id AND p.organization_id=s.organization_id AND p.context_id=s.context_id
         ORDER BY p.sequence DESC LIMIT 1
       ) p ON p.link->>'active'='true' AND p.link->>'id'=s.link_id AND p.link->>'revision'=s.link_revision::text
       WHERE s.organization_id=$1 AND s.subject IN ('claim','forecast')
         AND (f.payload ? 'returnId' OR f.payload ? 'requestId')
       ORDER BY s.id, coalesce('return:' || (f.payload->>'returnId'), 'request:' || (f.payload->>'requestId')), f.sequence DESC
     )
     SELECT *, "submissionId" || ':' || sequence AS id FROM latest
     WHERE action IN ('return-offered','return-confirmed','information-requested')
     ORDER BY "createdAt" DESC, "submissionId", sequence DESC`, [organizationId],
  )

  const result: PendingNotice[] = []
  for (const row of rows) {
    try {
      await requirePortalAccess(event, { action: 'submit', organizationId, subject: {
        kind: 'agreement', id: row.agreementId, agencyId: row.agencyId, subject: row.subject,
      } })
      result.push(row)
      if (result.length >= 100) break
    } catch (error) {
      if (!(error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 403)) throw error
    }
  }
  return result
})
