# API error handling

## Runtime flow

- Admin and Portal authorize and validate at the owning HTTP boundary. Shared H3 helpers attach an error body under `data` with a stable `code`, a safe fallback `message`, optional translation metadata and field details. Field paths use dot notation with zero-based indexes. Request validation publishes field paths and codes without copying values from a rejected payload.
- Browser clients decode direct H3 errors, nested fetch response errors, and status-only failures through the same package. Admin maps them to localized inline errors and retry actions. Portal resource views collapse forbidden and missing records into the same unavailable state. Draft and submission workflows keep their existing review, validation and conflict recovery.
- An anonymous user receives 401 on a protected route. A signed-in user outside the authorized scope receives 403. A malformed form or review request receives 400 and field details without writing data. A rejected review receives 422 and answer paths. Retrying uses the owning journey’s existing controls.
- Better Auth owns authentication endpoint payloads. Routes outside the shared error helpers can produce status-only failures, which the client decoder supports. Unhandled exceptions remain H3 server errors. The UI keeps an app-owned fallback for an unrecognized payload.

## GCS-SSC adoption

The workspace package `@gcs-ssc-portal-portail/api-errors` implements the GCS-SSC error shape. The main entry exposes schemas, fetch decoding, and presentation with an injected translator. The `/h3` entry adapts that shape to H3 v1. Neither entry imports an app, a translation catalogue, a toast component, or an authorization policy.

GCS-SSC can adopt the package in its workspace and retain its event-scoped translator, messages, and Vue error UI. Its server wrapper can pass the translated fallback and metadata to `throwApiError`. Its toast or page resource composables can consume `presentApiError` or `readApiError` and resolve their own translation keys. GCS-SSC’s PostgreSQL constraint mapping remains in the host. The sibling checkout is a reference for this contract.

Verify the package decoder with `bun run test` and HTTP responses with `bun run test:production`. The production harness asserts authorization codes and invalid request field paths for both built apps.
