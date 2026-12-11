# ADR 0004. Allocate record IDs in PostgreSQL and format browser references with Sqids

Accepted 2026-12-03.

## Context

The approved UI uses short, prefixed references. UUID-backed records and raw identifiers in category paths, catalogue query filters, receipts, and audit details broke that convention.

## Decision

Generate app-owned record IDs with the owning PostgreSQL sequence. Use Nano ID for opaque command and locally generated schema keys. Use UUIDs for generated audit event and correlation IDs. Use the shared record-ID codec for visible record references and user-facing browser URLs, including path segments and query parameters. Numeric references start with four characters after the entity prefix and grow as needed. Reject URLs with raw identifiers or the wrong prefix at the route boundary.

Keep imported source keys, immutable submission evidence, foreign keys, and authenticated API contracts in their owning formats. Use explicit labels for authored business references such as agreement numbers. Keep counters and revisions distinct from record identifiers. Existing small numeric references from the previous padding policy may require a new URL.

## Verification

Lint checks direct Vue interpolations, link destinations, and independent ID generation. It rejects mismatched literal codec kinds for recognized fields and checks claim and forecast prefixes against the destination route. Dynamic kinds and ambiguous record types still require route tests. It cannot trace every alias, bound prop, dynamically assembled query, JSON object, or API payload. For a change to a record type, trace its creation, UI rendering, URL encoding and decoding, scope checks, and reload behavior. Add coverage for both a canonical link and a raw or wrong-kind link. For database fixtures, verify the same path on PostgreSQL using the configured roles. See [app boundaries](app-boundaries.md#record-identifiers-in-the-ui) and [verification](verification.md).
