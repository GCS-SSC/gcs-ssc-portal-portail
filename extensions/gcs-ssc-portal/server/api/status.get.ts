import { defineGcsExtensionRouteHandler } from '@gcs-ssc/extensions/server'
import { capabilities, DELIVERY_TABLE, nativeId, readConnections } from '../config.ts'
import { extensionDb } from '../database.ts'

export default defineGcsExtensionRouteHandler(async context => {
  const agencyId = nativeId.parse(context.params.agencyId)
  const connections = readConnections()
    .filter(connection => connection.hostAgencyId === agencyId)
    .map(({ agencyId, connectionId }) => ({ agencyId, connectionId }))
  const deliveries = await extensionDb(context.db).selectFrom(DELIVERY_TABLE)
    .select(['connection_id', 'sequence', 'item_id', 'outcome', 'acknowledged_at', 'last_error'])
    .where('agency_id', '=', agencyId)
    .orderBy('sequence', 'desc')
    .orderBy('item_id')
    .limit(50)
    .execute()

  return { capabilities, connections, deliveries: deliveries.map(row => ({ ...row, sequence: String(row.sequence) })) }
})
