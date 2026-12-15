import { createHash } from 'node:crypto'
import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import { sql } from 'kysely'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import { distributionRecipient, distributionReview } from '../../app/domain/otherFormDistribution'
import type { distributionSelection } from '../../app/domain/otherFormDistribution'
import { portalPublicationReader } from '../database/portal'
import { fail, id } from './http'
import { selectOtherFormAudience } from './other-form-audience'
import { category } from './publication'

const candidate = distributionRecipient.omit({ recordId: true }).extend({
  contextId: id,
  publicationId: id, streamId: id, programId: id.nullable(), ordinary: z.boolean(),
})

type PublicationChoices = {
  'business.forms': { agency_id: string; form_id: string; revision: number; definition: unknown }
  'business.other_form_categories': { agency_id: string; id: string; title: unknown }
}

export async function resolveDistribution(db: PoolClient, agencyId: string, selection: z.infer<typeof distributionSelection>) {
  const { form, categoryId, audience, maxRuns } = selection
  const reader = portalPublicationReader().withTables<PublicationChoices>()
  const source = reader.selectFrom('business.forms').select('definition')
    .where('agency_id', '=', agencyId).where('form_id', '=', form.formId).where('revision', '=', form.revision).compile()
  const saved = await db.query<{ definition: unknown }>(source.sql, [...source.parameters])
  const definition = designerSurveySchema.parse(saved.rows[0]?.definition ?? fail(404, 'Form revision not found'))
  if (definition.questions.some(question => question.type === 'claim' || question.type === 'forecast'))
    fail(422, 'Financial fields require a financial subject')
  const group = categoryId && reader.selectFrom('business.other_form_categories').select(['id', 'title'])
    .where('agency_id', '=', agencyId).where('id', '=', categoryId).compile()
  const selectedCategory = group
    ? category.parse((await db.query(group.sql, [...group.parameters])).rows[0] ?? fail(404, 'Category not found'))
    : undefined
  const query = sql`WITH contexts AS (
      SELECT DISTINCT ON (context_id) context_id, context
      FROM business.resolved_contexts WHERE agency_id=${agencyId}
      ORDER BY context_id, revision DESC
    ), heads AS (
      SELECT DISTINCT ON (context_id, organization_id) id, context_id, organization_id, payload
      FROM business.publications WHERE agency_id=${agencyId}
      ORDER BY context_id, organization_id, sequence DESC
    ), funding AS (
      SELECT DISTINCT ON (id) id, record
      FROM business.funding_records WHERE agency_id=${agencyId} AND record->>'kind' IN ('agreement','stream')
      ORDER BY id, revision DESC
    )
    SELECT c.context_id AS "contextId", a.record->'title' AS title, c.context->>'agreementNumber' AS number,
      c.context->>'streamId' AS "streamId", COALESCE(c.context #>> '{program,id}', s.record->>'parentId') AS "programId",
      h.id AS "publicationId", h.organization_id AS "organizationId", o.name AS "organizationName",
      EXISTS (SELECT 1 FROM jsonb_array_elements(h.payload->'bundles') b,
        jsonb_array_elements(b->'forms') f WHERE b->>'subject'='agreement'
        AND f->>'formId'=${form.formId} AND NOT (f ? 'otherForm')) AS ordinary
    FROM heads h JOIN contexts c USING (context_id)
    JOIN business.publication_organizations o ON o.id=h.organization_id
    JOIN funding a ON a.id=c.context_id AND a.record->>'kind'='agreement'
    LEFT JOIN funding s ON s.id=c.context->>'streamId' AND s.record->>'kind'='stream'
    WHERE h.payload->>'contextKind'='agreement' AND NOT (h.payload @> '{"retired":true}')
    ORDER BY h.context_id, h.organization_id`.compile(reader)
  const { rows } = await db.query(query.sql, [...query.parameters])
  const targets = selectOtherFormAudience(z.array(candidate).parse(rows), audience)
  if (!targets?.length) fail(422, 'Select published agreements with unambiguous identifiers')
  if (targets.some(item => item.ordinary)) fail(422, 'An agreement already uses this questionnaire as an ordinary form', { code: 'AGREEMENT_FORM_IN_USE' })
  const reviewToken = createHash('sha256').update(JSON.stringify([agencyId, selection, targets])).digest('hex')
  const recipients = targets.map(({ contextId, title, number, organizationId, organizationName }) =>
    ({ recordId: contextId, title, number, organizationId, organizationName }))
  const review = distributionReview.parse({ reviewToken, recipients })
  return { review, targets, form: { ...form, definition, otherForm: { maxRuns, category: selectedCategory } } }
}
