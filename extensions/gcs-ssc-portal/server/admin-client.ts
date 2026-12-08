import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import type { Connection } from './config.ts'
import { nativeId, revision, sourceId, sequence } from './config.ts'
import { exportEntry, scopedEntry, scopedPage } from './exchange.ts'
import type { Outcome, ProjectedFollowUp } from './host-capabilities.ts'

export class AdminResponseError extends Error {
  constructor(readonly status: number) {
    super(`Admin integration API returned HTTP ${status}.`)
  }
}

class AdminResponseTooLargeError extends Error {}

async function readJson(response: Response): Promise<unknown> {
  const limit = 64 * 1024 * 1024
  if (!response.body) throw new Error('Admin integration API returned an empty response.')
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let bytes = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > limit) throw new AdminResponseTooLargeError('Admin integration response exceeded the size limit.')
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally {
    await reader.cancel()
  }
}

interface Receipt {
  sequence: string
  revision: number
  linkId: string
  linkRevision: number
  itemId: string
  outcome: Outcome
}

const nativeLinkFence = z.strictObject({
  revision, sequence: z.number().int().nonnegative().max(2147483647), linkId: sourceId, linkRevision: revision,
  nativeId, nativeSubmissionId: nativeId,
})
type NativeLinkFence = z.infer<typeof nativeLinkFence> & { commandId: string }
type NativeFollowUp = NativeLinkFence & (
  { action: 'record-linked' }
  | { action: 'status-changed', status: {
    label: { en: string; fr: string }
    colour: 'neutral' | 'blue' | 'green' | 'amber' | 'red'
    terminal: boolean
  } }
  | { action: 'return-confirmed', returnId: string, nativeRevision: number }
  | Omit<ProjectedFollowUp, 'eventId'>
)

export function adminClient(connection: Connection) {
  async function request(path: string, body?: unknown): Promise<unknown> {
    const url = new URL(`/v1/integration/${path}`, connection.origin)
    const headers = {
      Accept: 'application/json',
      Authorization: `Bearer ${connection.token}`
    }
    const response = await fetch(url, {
      ...(body === undefined
        ? { method: 'GET', headers }
        : { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000)
    })
    if (!response.ok) {
      await response.body?.cancel()
      throw new AdminResponseError(response.status)
    }
    return readJson(response)
  }

  return {
    async submissions(after: string) {
      const query = new URLSearchParams({ after: sequence.parse(after), limit: '10' })
      try {
        return scopedPage(await request(`submissions?${query}`), connection, after)
      } catch (error) {
        if (!(error instanceof AdminResponseTooLargeError)) throw error
        query.set('limit', '1')
        return scopedPage(await request(`submissions?${query}`), connection, after)
      }
    },
    async submission(id: string, exportSequence: string) {
      const query = new URLSearchParams({ sequence: sequence.parse(exportSequence) })
      const path = `submissions/${sourceId.parse(id)}?${query}`
      const entry = scopedEntry(exportEntry.parse(await request(path)), connection)
      if (entry.sequence !== exportSequence || entry.submissionId !== id) {
        throw new Error('Admin returned a different export.')
      }
      return entry
    },
    async acknowledge(id: string, receipt: Receipt) {
      const response = await request(`submissions/${sourceId.parse(id)}/receipts`, receipt)
      if (!isDeepStrictEqual(response, receipt)) throw new Error('Admin returned a different acknowledgment.')
    },
    async followUpFence(id: string) {
      return nativeLinkFence.extend({ commandIds: z.array(sourceId) })
        .parse(await request(`submissions/${sourceId.parse(id)}/follow-ups`))
    },
    async projectFollowUp(id: string, command: NativeFollowUp) {
      const response = await request(`submissions/${sourceId.parse(id)}/follow-ups`, command)
      z.object({ revision: z.literal(command.revision), sequence: z.literal(command.sequence + 1) }).parse(response)
    },
    pushContext: (batch: unknown) => request('context-batches', batch)
  }
}
