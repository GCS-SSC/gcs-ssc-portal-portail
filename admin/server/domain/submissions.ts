import type { H3Event } from 'h3'
import { sql } from 'kysely'
import { receiptDetail, receiptSummary, statusChange } from '../../app/domain/receiptReview'
import { requireSameOrigin } from '../auth/request'
import { agencyTransaction, portalPublicationReader } from '../database/portal'
import { body, fail } from './http'

const summary = sql`
  s.id, s.revision, s.subject, s.organization_id AS "organizationId", o.name AS "organizationName",
  s.context_id AS "contextId", e.payload->'context'->'title' AS "contextTitle",
  e.payload->>'submittedAt' AS "submittedAt", jsonb_array_length(e.payload->'items') AS "itemCount",
  e.payload->'items'->0->'definition'->'title' AS "firstTitle",
  l.status, l."submissionState", l."requestsPending", l.terminal`

const receipts = sql`
  FROM business.submissions s
  JOIN business.submission_lifecycle l ON l.id=s.id
  JOIN business.publication_organizations o ON o.id=s.organization_id
  JOIN business.submission_evidence e ON e.submission_id=s.id AND e.revision=s.revision`

export async function listSubmissions(agencyId: string, page: number) {
  const { rows } = await sql`SELECT ${summary} ${receipts}
    WHERE s.agency_id=${agencyId} ORDER BY e.sequence DESC LIMIT 101 OFFSET ${page * 100}`
    .execute(portalPublicationReader())
  return { submissions: receiptSummary.array().parse(rows.slice(0, 100)), hasMoreSubmissions: rows.length > 100 }
}

export function readSubmission(event: H3Event, { agencyId, submissionId, revision }: {
  agencyId: string; submissionId: string; revision: number
}) {
  return agencyTransaction(event, agencyId, async portal => {
    const query = sql`SELECT ${summary}, s.sequence, e.payload->'items' AS items,
      e.payload->'applicationChecks' AS "applicationChecks", e.payload->'eligibility' AS eligibility
      ${receipts} WHERE s.agency_id=${agencyId} AND s.id=${submissionId} AND s.revision=${revision}`
      .compile(portalPublicationReader())
    const { rows } = await portal.query(query.sql, [...query.parameters])
    if (!rows.length) fail(404, 'Submission revision not found')
    return receiptDetail.parse(rows[0])
  })
}

export async function setSubmissionStatus(event: H3Event, agencyId: string) {
  requireSameOrigin(event)
  const input = await body(event, statusChange)
  return agencyTransaction(event, agencyId, async portal => {
    const update = sql`UPDATE business.submissions SET business_status=${input.status}
      WHERE agency_id=${agencyId} AND id=${input.submissionId} AND revision=${input.revision}
        AND sequence=${input.expectedSequence} AND submission_state='submitted'
        AND business_status IS NOT DISTINCT FROM ${input.expectedStatus}::jsonb`
      .compile(portalPublicationReader())
    const result = await portal.query(update.sql, [...update.parameters])
    if (!result.rowCount) fail(409, 'Submission changed')
    return input
  })
}
