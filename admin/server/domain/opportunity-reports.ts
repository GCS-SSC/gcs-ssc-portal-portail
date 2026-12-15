import type { H3Event } from 'h3'
import { sql } from 'kysely'
import { z } from 'zod'
import { activity, reportDetail, reportEntry, reportPageNumber } from '../../app/domain/opportunityReports'
import { auditAdminAccess } from '../auth/accounts'
import { agencyTransaction, portalPublicationReader } from '../database/portal'
import { fail } from './http'
import { reportCsv, reportExport } from './report-csv'

export const pageQuery = z.strictObject({ page: reportPageNumber })
export const exportRequest = z.strictObject({ kind: z.enum(['answers', 'checks']) })
type Request = { kind: 'list'; page: number } | { kind: 'record'; submissionId: string } | z.infer<typeof exportRequest>

export async function opportunityActivity(agencyId: string, opportunityId: string) {
  const result = await sql`SELECT * FROM business.application_activity
    WHERE agency_id=${agencyId} AND context_id=${opportunityId}`.execute(portalPublicationReader())
  if (!result.rows.length) fail(404, 'Opportunity not found')
  return activity.parse(result.rows[0])
}

export function readReport(event: H3Event, agencyId: string, opportunityId: string, request: Request) {
  return agencyTransaction(event, agencyId, async (portal, admin, actor) => {
    const reader = portalPublicationReader()
    const scope = sql`SELECT 1 FROM business.opportunities WHERE agency_id=${agencyId} AND id=${opportunityId} LIMIT 1`.compile(reader)
    if (!(await portal.query(scope.sql, [...scope.parameters])).rowCount) fail(404, 'Opportunity not found')
    const items = request.kind === 'checks' ? sql`'[]'::jsonb` : sql`e.payload->'items'`
    const checks = request.kind === 'answers' ? sql`NULL::jsonb` : sql`e.payload->'applicationChecks'`
    const query = sql`SELECT s.id, s.organization_id AS "organizationId", s.revision, s.submission_state AS state,
      s.business_status AS status, e.payload->>'submittedAt' AS "submittedAt",
      e.payload->>'publicationId' AS "publicationId", e.payload->'contextRevision' AS "contextRevision",
      e.payload->'applicationRevision' AS "applicationRevision"
      ${request.kind === 'list' ? sql`` : sql`, ${items} AS items, ${checks} AS "applicationChecks"`}
      FROM business.submissions s JOIN business.submission_evidence e ON e.submission_id=s.id AND e.revision=s.revision
      WHERE s.subject='application' AND s.agency_id=${agencyId} AND s.context_id=${opportunityId}
      ${request.kind === 'record' ? sql`AND s.id=${request.submissionId}` : sql``}
      ORDER BY e.sequence DESC
      ${request.kind === 'list' ? sql`LIMIT 21 OFFSET ${(request.page - 1) * 20}` : sql``}`.compile(reader)
    const { rows } = await portal.query(query.sql, [...query.parameters])
    if (request.kind === 'list') return { entries: reportEntry.array().parse(rows.slice(0, 20)), more: rows.length > 20 }
    if (!rows.length) fail(404, 'No submissions found')
    const records = rows.map(row => ({ ...row, applicationChecks: row.applicationChecks ?? undefined }))
    if (request.kind === 'record') return reportDetail.parse(records[0])
    const csv = reportCsv(reportExport.array().parse(records), request.kind)
    await auditAdminAccess(admin, {
      actorId: actor.userId, agencyId, targetId: opportunityId, action: 'application.export.' + request.kind,
    })
    return csv
  })
}
