# ADR 0006. Share the audited Kysely runtime across GCS-SSC, Admin, and Portal

## Context

Admin and Portal use Kysely for identity queries and use PostgreSQL pool calls for existing business queries. The audit package captures those executions at the pool. GCS-SSC captures executions at the Kysely dialect and driver boundary for PostgreSQL and PGlite. Host adoption requires a single implementation exercised by all three apps.

## Decision

Put the Kysely dialect and driver wrapper, execution attribution, transaction outcome tracking, and access evidence queue in the shared audit package. The wrapper takes an underlying Kysely dialect and receives request context, ownership policy, and evidence persistence from the consumer. Each app constructs its Kysely instances through that boundary for identity and business SQL. Admin also uses it for its restricted Portal connection. Execute PostgreSQL-specific SQL through Kysely on the owning connection or transaction.

Install attribution before the statement on its leased connection. Serialize attribution and execution on that connection. Track statement outcome independently from transaction outcome. An acknowledged commit establishes committed evidence. An acknowledged rollback establishes rolled-back evidence only after an acknowledged begin and before a commit attempt. Uncertain transaction outcomes remain unresolved. Release the physical lease even after a failed rollback. Persist access evidence through the independent store after the database lease and request lifecycle permit it.

Each app owns its schema, database roles, migrations, request and standalone identities, evidence access policy, retention settings, and row ownership registrations. Admin and Portal run on PostgreSQL. GCS-SSC supplies its PostgreSQL and PGlite dialects. Adopt the shared package from its pinned revision so independent builds resolve it without a sibling checkout. Remove the pool audit wrapper once its consumers migrate.

## Adoption acceptance

| Actor and entry point | Starting state and transitions | Persisted outcome and exits |
| --- | --- | --- |
| Signed-in Admin or Portal operator enters an authorized write route | A scoped record exists. Verify identity, acquire a lease, run the transaction, commit, and reload. Exercise authorization denial and a failed write followed by retry. | A committed write has row evidence and correlated access evidence. Denial performs no protected write. A failed transaction leaves no row change. An acknowledged rollback records rolled-back access evidence. |
| Authorized Admin publisher enters the publication route | A linked Portal organization exists. Publish through the restricted Portal role, repeat the request, and exercise a denied cross-scope request. | Admin and Portal retain their respective evidence under the same request ID. Replay adds evidence only for newly committed changes. A denied request leaves business state intact. |
| Host operator or background worker enters the GCS-SSC database runtime | Run the same package revision with each host dialect. Execute attributed HTTP and explicit standalone work. Exercise rejected begin, failed rollback, and unacknowledged commit. | The driver preserves actor and request attribution, releases its lease, and keeps unresolved outcomes distinct from confirmed rollbacks. The host audit suite exercises its own ownership and reader policy. |

## Verification and delivery status

The shared package contains the extracted Kysely driver and queue. App wiring, host adoption, and the production query boundary check are pending. Before marking the migration complete, add a source boundary check that rejects direct production pool queries and transactions outside connection construction, migration tooling, and the documented evidence-store boundary. Prove it rejects a bypass. Run the built Admin and Portal journeys with disposable PostgreSQL and the configured roles, run the four-metric coverage gate, and run the host audit suite on PostgreSQL and PGlite against the same audit package revision in an isolated host checkout. Retain the existing [audit acceptance cases](audit.md#acceptance-cases).
