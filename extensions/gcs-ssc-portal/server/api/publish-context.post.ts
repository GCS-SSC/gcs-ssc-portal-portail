import { createGcsExtensionUserError, defineGcsExtensionRouteHandler } from '@gcs-ssc/extensions/server'
import { z } from 'zod'
import { adminClient } from '../admin-client.ts'
import { nativeId, readConnections, revision, sourceId } from '../config.ts'
import { extensionDb } from '../database.ts'

const command = z.strictObject({ connectionId: sourceId, batchId: sourceId, sourceRevision: revision })
const title = z.string().trim().min(1).max(255)
const time = z.iso.time()

function utcInstant(rawDate: string, rawTime: string) {
  const date = z.iso.date().parse(rawDate)
  const clock = time.parse(rawTime)
  return new Date(`${date}T${clock}Z`).toISOString()
}

export default defineGcsExtensionRouteHandler(async context => {
  const input = command.safeParse(await context.readBody())
  if (!input.success) throw createGcsExtensionUserError({ statusCode: 400, code: 'PORTAL_INVALID_BATCH', message: { en: 'Enter a valid batch identifier and revision.', fr: 'Saisissez un identifiant et une révision de lot valides.' } })

  const { connectionId, batchId, sourceRevision } = input.data
  const agencyId = nativeId.parse(context.params.agencyId)
  const opportunityId = nativeId.parse(context.params.opportunityId)
  const connection = readConnections().find(candidate =>
    candidate.connectionId === connectionId && candidate.hostAgencyId === agencyId
    && candidate.opportunityId === opportunityId)

  if (!connection || context.entity?.agencyId !== agencyId || context.entity?.ownerId !== opportunityId) {
    throw createGcsExtensionUserError({ statusCode: 404, code: 'PORTAL_OPPORTUNITY_CONNECTION_UNAVAILABLE', message: { en: 'No dedicated connection is configured for this opportunity.', fr: 'Aucune connexion dédiée n’est configurée pour cette possibilité de financement.' } })
  }

  const authorization = context.writeAuthorization
  const project = authorization?.projectFundingOpportunity
  if (!authorization || !project) {
    throw createGcsExtensionUserError({ statusCode: 501, code: 'PORTAL_OPPORTUNITY_PROJECTION_UNAVAILABLE', message: { en: 'Opportunity projection is unavailable in this GCS host.', fr: 'La projection de possibilités de financement est indisponible dans cet hôte GCS.' } })
  }
  const projection = await extensionDb(context.db).transaction().execute(async trx => {
    await authorization.lockAuthState(trx)
    return project(trx, opportunityId)
  })
  if (!projection?.active || projection.agency.id !== agencyId || projection.opportunityId !== opportunityId) {
    throw createGcsExtensionUserError({ statusCode: 409, code: 'PORTAL_OPPORTUNITY_NOT_EXPORTABLE', message: { en: 'Select an active opportunity in this agency.', fr: 'Sélectionnez une possibilité de financement active dans cet organisme.' } })
  }

  const id = `opportunity-${opportunityId}`
  const response = await adminClient(connection).pushContext({
    batchId, sourceRevision, contexts: [{
      id,
      context: {
        kind: 'opportunity',
        title: { en: title.parse(projection.nameEn), fr: title.parse(projection.nameFr) },
        streamId: nativeId.parse(projection.stream.id),
        program: { id: nativeId.parse(projection.program.id), title: { en: title.parse(projection.program.nameEn), fr: title.parse(projection.program.nameFr) } },
        streamTitle: { en: title.parse(projection.stream.nameEn), fr: title.parse(projection.stream.nameFr) },
        opensAt: utcInstant(projection.startDate, projection.startTime),
        closesAt: utcInstant(projection.endDate, projection.endTime),
        proponentIds: []
      }
    }]
  })
  const confirmation = z.object({ batchId: z.literal(batchId), sourceRevision: z.literal(sourceRevision) }).parse(response)
  return { ...confirmation, contextId: id }
})
