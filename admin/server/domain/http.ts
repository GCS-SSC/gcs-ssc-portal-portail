import { throwApiError as fail, validationDetails } from '@gcs-ssc-portal-portail/api-errors/h3'
import { getHeader, getRouterParam } from 'h3'
import type { H3Event } from 'h3'
import { z } from 'zod'
import { isDeepStrictEqual } from 'node:util'

export const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/)
export const revision = z.number().int().positive().max(2147483647)
export const sequence = z.number().int().nonnegative().max(2147483647)
export const cursor = z.string().regex(/^(0|[1-9][0-9]{0,18})$/)
  .pipe(z.string().refine(value => BigInt(value) <= 9223372036854775807n))

export { fail }

export function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (!result.success) fail(400, 'Invalid request', {
    code: 'VALIDATION_FAILED',
    translation: { key: 'apiErrors.validation.failed' },
    details: validationDetails(result.error.issues.map(({ path, code }) => ({ path, code }))),
  })
  return result.data
}

export function param(event: H3Event, name: string) {
  return parse(id, getRouterParam(event, name))
}

function validText(value: unknown): boolean {
  if (typeof value === 'string') return !value.includes('\u0000') && !/\p{Surrogate}/u.test(value)
  return value === null || typeof value !== 'object'
    || Object.entries(value).every(([key, item]) => validText(key) && validText(item))
}

export async function body<S extends z.ZodType>(event: H3Event, schema: S): Promise<z.output<S>> {
  const limit = 4 * 1024 * 1024
  if (Number(getHeader(event, 'content-length')) > limit) fail(413, 'Payload exceeds limit')
  const request = event.node.req
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    if (!Buffer.isBuffer(chunk)) fail(400, 'Invalid body stream')
    bytes += chunk.byteLength
    if (bytes > limit) {
      request.resume()
      fail(413, 'Payload exceeds limit')
    }
    chunks.push(chunk)
  }
  let input: unknown
  try {
    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes)))
  } catch {
    fail(400, 'Invalid JSON body')
  }
  if (!validText(input)) fail(400, 'Invalid text character')
  return parse(schema, input)
}

export function exact(stored: unknown, requested: unknown): void {
  if (!isDeepStrictEqual(stored, requested)) fail(409, 'Replay payload differs')
}
