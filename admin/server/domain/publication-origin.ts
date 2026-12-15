export type PublicationEvent = {
  id: string
  actor_id: string | null
  request_id: string | null
  occurred_at: string
}

export function publicationOrigin(events: PublicationEvent[], expectedCount: number) {
  const first = events[0]
  if (!first?.actor_id || !first.request_id || events.length !== expectedCount) return
  if (new Set(events.map(event => event.id)).size !== expectedCount) return
  if (events.some(event => event.actor_id !== first.actor_id || event.request_id !== first.request_id)) return
  return { actorId: first.actor_id, requestId: first.request_id, occurredAt: first.occurred_at }
}
