import { createHash } from 'node:crypto'

export type PublicationJson = string | number | boolean | null | PublicationJson[] | { [key: string]: PublicationJson }

export function canonicalizePublicationDefinition(definition: PublicationJson): PublicationJson {
  if (Array.isArray(definition)) return definition.map(canonicalizePublicationDefinition)
  if (definition === null || typeof definition !== 'object') return definition
  return Object.fromEntries(
    Object.entries(definition)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => [key, canonicalizePublicationDefinition(value)]),
  )
}

function hashCanonicalDefinition(definition: PublicationJson) {
  return createHash('sha256').update(JSON.stringify(definition)).digest('hex')
}

export function hashPublicationDefinition(definition: PublicationJson) {
  return hashCanonicalDefinition(canonicalizePublicationDefinition(definition))
}

export type PublicationHead =
  | { state: 'draft' }
  | { state: 'published'; version: number; hash: string }
  | { state: 'retired' }

export function planPublication(head: PublicationHead, workingDefinition: PublicationJson) {
  if (head.state === 'retired') return { kind: 'retired' } as const
  const definition = canonicalizePublicationDefinition(workingDefinition)
  const hash = hashCanonicalDefinition(definition)
  if (head.state === 'published' && head.hash === hash)
    return { kind: 'reuse', version: head.version } as const
  const version = head.state === 'published' ? head.version + 1 : 1
  return { kind: 'append', version, definition, hash } as const
}
