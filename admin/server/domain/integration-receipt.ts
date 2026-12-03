import { z } from 'zod'
import { cursor, id, revision } from './http'

export const nativeId = z.string().regex(/^[1-9][0-9]{0,18}$/).pipe(cursor)
export const reason = z.string().trim().min(1).max(255)
const outcome = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('staged'), reason }),
  z.strictObject({ status: z.literal('blocked'), reason }),
  z.strictObject({ status: z.literal('imported'), kind: z.enum(['claim', 'forecast', 'intake']), nativeId }),
])
export const receiptSchema = z.strictObject({ sequence: cursor, revision, linkId: id, linkRevision: revision, itemId: id, outcome })
