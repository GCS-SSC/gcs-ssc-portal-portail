import { z } from 'zod'

export const EXTENSION_KEY = 'gcs-ssc-portal'
export const DELIVERY_TABLE = 'extensions.gcs_ssc_portal_delivery'
export const EXPORT_TABLE = 'extensions.gcs_ssc_portal_export'
export const nativeId = z.string().regex(/^[1-9]\d{0,18}$/).refine(value => BigInt(value) <= 9223372036854775807n)
export const sourceId = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
export const revision = z.number().int().min(1).max(2147483647)
export const sequence = z.string().regex(/^(0|[1-9]\d{0,18})$/)
  .refine(value => BigInt(value) <= 9223372036854775807n)

const secureOrigin = z.url().refine(value => {
  const url = new URL(value)
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  return (url.protocol === 'https:' || (loopback && url.protocol === 'http:'))
    && url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash
}, 'Use an HTTPS origin or a loopback HTTP origin.')

const connectionSchema = z.object({
  hostAgencyId: nativeId,
  agencyId: sourceId,
  connectionId: sourceId,
  origin: secureOrigin,
  opportunityId: nativeId.optional(),
  token: z.string().regex(/^gcs_[a-zA-Z0-9_-]{43}$/)
}).strict()

export type Connection = z.infer<typeof connectionSchema>

export function readConnections(): Connection[] {
  const raw = process.env.GCS_SSC_PORTAL_CONNECTIONS
  if (!raw) return []
  try {
    const input: unknown = JSON.parse(raw)
    const connections = z.array(connectionSchema).parse(input)
    const scopes = new Set(connections.map(connection => connection.connectionId))
    if (scopes.size !== connections.length) throw new Error('Duplicate connection.')
    return connections
  } catch {
    throw new Error('Invalid GCS_SSC_PORTAL_CONNECTIONS configuration.')
  }
}

export const capabilities = {
  context: 'scoped-opportunity-projection-only',
  claim: 'staged-agreement-submission-sdk-required',
  forecast: 'staged-agreement-submission-sdk-required',
  agreementSubmissionReceipt: 'unsupported-sdk',
  revision: 'staged-only',
  pickup: 'staged-only',
  requestReply: 'staged-only',
  generalAgreement: 'staged-only',
  fundingApplication: 'staged-for-future-intake'
}
