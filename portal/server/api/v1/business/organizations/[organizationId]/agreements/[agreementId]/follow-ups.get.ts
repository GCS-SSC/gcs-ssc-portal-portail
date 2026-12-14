import { defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { requirePortalAccess } from '../../../../../../../auth/access'
import { getAuthDb } from '../../../../../../../auth/runtime'
import { id, param, parse } from '../../../../../../../domain/http'

export default defineEventHandler(async event => {
  const organizationId = param(event, 'organizationId')
  const agreementId = param(event, 'agreementId')
  const agencyId = parse(id, getQuery(event).agency)
  const agreement = { kind: 'agreement' as const, id: agreementId, agencyId }
  setResponseHeader(event, 'Cache-Control', 'no-store')
  await requirePortalAccess(event, { action: 'view', organizationId, subject: { ...agreement, subject: 'agreement' } })
  const readable: string[] = []
  const manageable: string[] = []
  for (const subject of ['claim', 'forecast'] as const) {
    try {
      const access = await requirePortalAccess(event, { action: 'view', organizationId, subject: { ...agreement, subject } })
      readable.push(subject)
      if ('subjectRole' in access && access.subjectRole === 'manager') manageable.push(subject)
    } catch (error) {
      if (!(error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 403)) throw error
    }
  }
  const { rows } = await getAuthDb().query(
    `WITH events AS (
      SELECT s.id AS "submissionId", s.subject, f.revision, f.sequence, f.created_at AS date,
        f.payload->>'message' AS message, f.payload->>'action' AS action,
        f.payload->>'threadId' AS "threadId", f.payload->>'requestId' AS request,
        f.payload->>'returnId' AS "returnId",
        (f.revision=s.revision AND NOT l.terminal AND EXISTS (
          SELECT 1 FROM LATERAL (
            SELECT payload->'link' AS link FROM business.resolved_publications
            WHERE agency_id=s.agency_id AND organization_id=s.organization_id AND context_id=s.context_id
            ORDER BY sequence DESC LIMIT 1
          ) p WHERE p.link->>'active'='true' AND p.link->>'id'=s.link_id AND p.link->>'revision'=s.link_revision::text
        )) AS active
      FROM business.submissions s
      JOIN business.submission_lifecycle l ON l.id=s.id
      JOIN business.follow_ups f ON f.submission_id=s.id
      WHERE s.organization_id=$1 AND s.context_id=$2 AND s.agency_id=$3 AND s.subject=ANY($4::text[])
        AND (f.payload ? 'threadId' OR f.payload ? 'returnId')
    ), threads AS (
      SELECT "submissionId", subject, revision, "threadId" AS "followUpId", max(date) AS date,
        (array_agg(message ORDER BY sequence) FILTER (WHERE action='information-requested'))[1] AS message
      FROM events WHERE "threadId" IS NOT NULL GROUP BY "submissionId", subject, revision, "threadId"
    ), requests AS (
      SELECT DISTINCT ON ("submissionId", revision, "threadId", request) *
      FROM events WHERE "threadId" IS NOT NULL
      ORDER BY "submissionId", revision, "threadId", request, sequence DESC
    ), returns AS (
      SELECT "submissionId", subject, revision, "returnId" AS "followUpId",
        min(date) FILTER (WHERE action='return-offered') AS date,
        (array_agg(message ORDER BY sequence) FILTER (WHERE action='return-offered'))[1] AS message,
        (array_agg(action ORDER BY sequence DESC))[1] AS action
      FROM events WHERE "returnId" IS NOT NULL AND active AND subject=ANY($5::text[])
      GROUP BY "submissionId", subject, revision, "returnId"
    )
    SELECT 'communications' AS kind, t.*, CASE WHEN EXISTS (
      SELECT 1 FROM requests r WHERE r."submissionId"=t."submissionId" AND r.revision=t.revision
        AND r."threadId"=t."followUpId" AND r.active AND r.action='information-requested'
    ) THEN 'pending' ELSE 'resolved' END AS status
    FROM threads t WHERE message IS NOT NULL
    UNION ALL
    SELECT 'revisions', "submissionId", subject, revision, "followUpId", date, message,
      CASE action WHEN 'return-offered' THEN 'offered' WHEN 'return-confirmed' THEN 'confirmed' ELSE 'pickup' END
    FROM returns WHERE date IS NOT NULL AND action IN ('return-offered','return-confirmed','return-pickup')
    ORDER BY date DESC, "submissionId", "followUpId"`,
    [organizationId, agreementId, agencyId, readable, manageable],
  )
  return rows
})
