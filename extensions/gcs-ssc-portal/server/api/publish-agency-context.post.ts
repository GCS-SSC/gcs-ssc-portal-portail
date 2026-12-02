import { createGcsExtensionUserError, defineGcsExtensionRouteHandler } from '@gcs-ssc/extensions/server'
import { z } from 'zod'
import { adminClient } from '../admin-client.ts'
import { nativeId, readConnections, revision, sourceId } from '../config.ts'
import { extensionDb } from '../database.ts'

const command = z.strictObject({ connectionId: sourceId, batchId: sourceId })

const projectedAgency = z.strictObject({
  agencyId: nativeId,
  sourceRevision: revision,
  contexts: z.array(z.strictObject({
    id: sourceId,
    context: z.looseObject({ kind: z.enum(['agreement', 'opportunity']) })
  })).max(100)
})

export default defineGcsExtensionRouteHandler(async context => {
  const input = command.safeParse(await context.readBody())
  if (!input.success) throw createGcsExtensionUserError({
    statusCode: 400, code: 'PORTAL_INVALID_AGENCY_BATCH',
    message: { en: 'Enter a valid connection and batch identifier.', fr: 'Saisissez des identifiants de connexion et de lot valides.' }
  })

  const { connectionId, batchId } = input.data
  const agencyId = nativeId.parse(context.params.agencyId)
  const connection = readConnections().find(candidate =>
    candidate.connectionId === connectionId && candidate.hostAgencyId === agencyId && !candidate.opportunityId
  )
  if (!connection || context.authorizedScope?.type !== 'agency' || context.authorizedScope.agencyId !== agencyId) {
    throw createGcsExtensionUserError({
      statusCode: 404, code: 'PORTAL_AGENCY_CONNECTION_UNAVAILABLE',
      message: { en: 'No agency connection is configured for this scope.', fr: 'Aucune connexion à un organisme n’est configurée pour cette portée.' }
    })
  }

  const authorization = context.writeAuthorization
  const project = authorization && 'projectPortalAgencyContextV1' in authorization
    ? authorization.projectPortalAgencyContextV1 : undefined
  if (!authorization || typeof project !== 'function') {
    throw createGcsExtensionUserError({
      statusCode: 501, code: 'PORTAL_AGENCY_PROJECTION_UNAVAILABLE',
      message: { en: 'Agency projection is unavailable in this GCS host.', fr: 'La projection des organismes est indisponible dans cet hôte GCS.' }
    })
  }

  const projection = await extensionDb(context.db).transaction().execute(async trx => {
    await authorization.lockAuthState(trx)
    await (authorization.authorizeCurrentScope ?? authorization.authorizeCurrentEntity)(trx)
    const snapshot: unknown = await project.call(authorization, trx, agencyId)
    return projectedAgency.parse(snapshot)
  })
  if (projection.agencyId !== agencyId) throw createGcsExtensionUserError({
    statusCode: 409, code: 'PORTAL_AGENCY_PROJECTION_SCOPE_CHANGED',
    message: { en: 'The source agency changed. Refresh and try again.', fr: 'L’organisme source a changé. Actualisez la page et réessayez.' }
  })

  const { sourceRevision, contexts } = projection
  const response = await adminClient(connection).pushContext({ batchId, sourceRevision, contexts })
  return z.strictObject({ batchId: z.literal(batchId), sourceRevision: z.literal(sourceRevision) }).parse(response)
})
