import type { H3Event } from 'h3'
import { sql } from 'kysely'
import type { Pool, PoolClient } from 'pg'
import { designerSurveySchema } from '@gcs-ssc-portal-portail/forms'
import { questionnaireReady } from '../../app/domain/applicationBuilder'
import { applicationSetupCommand, type ApplicationSetup } from '../../app/domain/applicationSetup'
import { sharedOpportunity } from '../../app/domain/production'
import { auditAdminAccess } from '../auth/accounts'
import { getAuthDb, getAuthRuntime } from '../auth/runtime'
import { agencyTransaction, portalPublicationReader, portalPublisher } from '../database/portal'
import { body, exact, fail } from './http'
import { nextSetup } from './application-release'
import { applicationHead, displaySetup } from './application-store'
import { pauseApplication } from './authoring'
import { verifyBudgetStreams } from './budget-streams'

async function opportunity(db: Pick<Pool | PoolClient, 'query'>, agencyId: string, opportunityId: string) {
  const query = sql`SELECT id, revision, context FROM business.resolved_opportunities
    WHERE agency_id=${agencyId} AND id=${opportunityId} ORDER BY revision DESC LIMIT 1`.compile(portalPublicationReader())
  const { rows } = await db.query(query.sql, [...query.parameters])
  if (!rows.length) fail(404, 'Opportunity not found')
  return sharedOpportunity.parse(rows[0])
}

function setupResponse(admin: Pick<Pool | PoolClient, 'query'>, setup: ApplicationSetup) {
  return displaySetup(setup, async ids => {
    const query = sql`SELECT id, name FROM "user" WHERE id = ANY(${ids}::text[])`.compile(getAuthRuntime().identityDb)
    const { rows } = await admin.query<{ id: string; name: string }>(query.sql, [...query.parameters])
    return rows
  })
}

export async function readApplicationSetup(agencyId: string, opportunityId: string) {
  await opportunity(portalPublisher(), agencyId, opportunityId)
  const admin = getAuthDb()
  const { setup } = await applicationHead(admin, agencyId, opportunityId)
  return setupResponse(admin, setup)
}

export async function saveApplicationSetup(event: H3Event, agencyId: string, opportunityId: string) {
  const input = await body(event, applicationSetupCommand)
  return agencyTransaction(event, agencyId, async (portal, admin, actor) => {
    const { setup, command } = await applicationHead(admin, agencyId, opportunityId)
    if (setup.revision === input.expectedRevision + 1 && setup.updatedBy === actor.userId) {
      exact(command, input)
      return setupResponse(admin, setup)
    }
    const source = await opportunity(portal, agencyId, opportunityId)
    if (source.revision !== input.contextRevision) fail(409, 'Opportunity revision changed')
    const next = nextSetup(setup, input, {
      actor: actor.userId, now: new Date().toISOString(), eligibility: source.context.information?.eligibility,
    })
    if (next.workingDefinition) await verifyBudgetStreams(next.workingDefinition.definition, { agencyId, admin, portal })
    for (const pin of next.forms) {
      const query = sql`SELECT definition FROM business.forms WHERE agency_id=${agencyId}
        AND form_id=${pin.formId} AND revision=${pin.revision}`.compile(portalPublicationReader())
      const { rows } = await portal.query<{ definition: unknown }>(query.sql, [...query.parameters])
      if (!rows[0]) fail(404, 'Form revision not found')
      const parsed = designerSurveySchema.safeParse(rows[0].definition)
      if (!parsed.success || !questionnaireReady(parsed.data)) fail(422, 'Invalid application questionnaire')
    }
    if (input.action === 'unpublish') await pauseApplication(portal, {
      agencyId, opportunityId, revision: setup.revision, organizationId: input.organizationId, publicationId: input.publicationId,
    })
    const insert = sql`INSERT INTO business.application_setups (agency_id, opportunity_id, revision, setup, command)
      VALUES (${agencyId}, ${opportunityId}, ${next.revision}, ${JSON.stringify(next)}::jsonb,
        ${JSON.stringify(input)}::jsonb)`.compile(getAuthRuntime().identityDb)
    await admin.query(insert.sql, [...insert.parameters])
    await auditAdminAccess(admin, {
      actorId: actor.userId, action: 'application.' + input.action, targetId: opportunityId, agencyId,
    })
    return setupResponse(admin, next)
  })
}
