import { randomBytes, randomUUID } from 'node:crypto'
import { createError, defineEventHandler, readValidatedBody, setHeader, setResponseStatus } from 'h3'
import { integrationOperations } from '@gcs-ssc-portal-portail/authorization'
import { z } from 'zod'
import { integrationTokenHash, requireAdminAccess } from '../../../../auth/access'
import { auditAdminAccess } from '../../../../auth/accounts'
import { agencyIdSchema } from '../../../../auth/agencies'
import type { AgencySource } from '../../../../auth/agencies'
import { requireSameOrigin, withAuthTransaction } from '../../../../auth/request'

const bodySchema = z.strictObject({
  agencyId: agencyIdSchema,
  connectionId: agencyIdSchema,
  operations: z.array(z.enum(integrationOperations)).min(1).max(integrationOperations.length)
})

export default defineEventHandler(async (event) => {
  requireSameOrigin(event)
  await requireAdminAccess(event, { action: 'manage-access' })
  const { agencyId, connectionId, operations } = await readValidatedBody(event, bodySchema.parse)
  if (new Set(operations).size !== operations.length) {
    throw createError({ statusCode: 400, statusMessage: 'Duplicate operations' })
  }

  const id = randomUUID()
  const token = `gcs_${randomBytes(32).toString('base64url')}`
  const key = await withAuthTransaction(async (db) => {
    const actor = await requireAdminAccess(event, { action: 'manage-access' }, db)
    const agency = await db.query<{ source: AgencySource }>('SELECT source FROM admin_agency WHERE id = $1', [agencyId])
    if (!agency.rows[0]) throw createError({ statusCode: 404, statusMessage: 'Agency not found' })
    if (agency.rows[0].source !== 'extension') {
      throw createError({ statusCode: 409, statusMessage: 'Only extension agencies can receive keys' })
    }
    await db.query(
      'INSERT INTO agency_integration_connection (id, agency_id) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
      [connectionId, agencyId]
    )
    const connection = await db.query(
      'SELECT id FROM agency_integration_connection WHERE id = $1 AND agency_id = $2 FOR KEY SHARE',
      [connectionId, agencyId]
    )
    if (!connection.rowCount) {
      throw createError({ statusCode: 409, statusMessage: 'Connection already belongs to another agency' })
    }
    const { rows } = await db.query<{ issuedAt: Date }>(
      `INSERT INTO agency_integration_key (id, agency_id, connection_id, token_hash, operations)
       VALUES ($1, $2, $3, $4, $5) RETURNING issued_at AS "issuedAt"`,
      [id, agencyId, connectionId, integrationTokenHash(token), operations]
    )
    await auditAdminAccess(db, { actorId: actor.userId, action: 'key.issue', targetId: id, agencyId })
    return { id, agencyId, connectionId, operations, issuedAt: rows[0]?.issuedAt, token }
  })
  setHeader(event, 'Cache-Control', 'no-store')
  setResponseStatus(event, 201)
  return key
})
