import { auditActor, auditRequestId } from '@gcs-ssc-portal-portail/audit'
import { createAccessSink, createAuditedPool } from '@gcs-ssc-portal-portail/audit/pg'
import { useEvent } from 'nitropack/runtime'
import type { PoolConfig } from 'pg'

const responses = new WeakMap<object, { closed: boolean }>()
let sink: ReturnType<typeof createAccessSink> | undefined

function request() {
  let event
  try {
    event = useEvent()
  } catch {
    return undefined
  }
  let response = responses.get(event)
  if (!response) {
    const token = { closed: event.node.res.writableFinished || event.node.res.destroyed }
    event.node.res.once('close', () => { token.closed = true })
    responses.set(event, token)
    response = token
  }
  return { response, id: auditRequestId(event), actorId: auditActor(event) }
}

export function businessPool(config: PoolConfig, target: 'admin' | 'portal' = 'admin') {
  const url = process.env.ADMIN_ACCESS_LOG_DATABASE_URL
  if (url) sink ??= createAccessSink(url)
  return createAuditedPool(config, { source: 'admin', target, request, sink })
}

export async function closeAccessLog() {
  await sink?.close()
}
