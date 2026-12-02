# Production runtime

Admin and Portal build standalone Nuxt server artifacts. Keep their origins, session secrets, cookies, database credentials and migrations separate. Each browser uses the API on its own origin. Static demos build and run independently. Both server runtimes connect Better Auth and identity list queries through Kysely’s PostgreSQL dialect. Existing business transactions still share the app-owned PostgreSQL pool and retain their SQL and authorization semantics.

## Build and start

| Target | Development | Build | Output |
| --- | --- | --- | --- |
| Admin demo | `bun run dev:admin` | `bun run build:admin` | `admin/.output/public/` |
| Portal demo | `bun run dev:portal` | `bun run build:portal` | `portal/.output/public/` |
| Admin server | `bun run dev:admin:server` | `bun run build:admin:server` | `admin/.output-server/server/index.mjs` |
| Portal server | `bun run dev:portal:server` | `bun run build:portal:server` | `portal/.output-server/server/index.mjs` |

Run the server entrypoints with Node.js 24. Assign separate `NITRO_PORT` values for local use. Use HTTPS and the exact externally reachable origins for production. Server mode includes the protected API routes. Static generation selects an empty server directory.

| Variable | Owner and purpose |
| --- | --- |
| `ADMIN_DATABASE_URL` | Admin server login for its auth, agency and configuration database |
| `ADMIN_PORTAL_DATABASE_URL` | Admin server login for the restricted Portal publisher and export reader |
| `ADMIN_AUTH_URL`, `ADMIN_AUTH_SECRET` | Exact Admin origin and independent random Better Auth secret of at least 32 characters |
| `PORTAL_DATABASE_URL` | Portal server login for its auth, applicant data and evidence database |
| `PORTAL_AUTH_URL`, `PORTAL_AUTH_SECRET` | Exact Portal origin and independent random Better Auth secret of at least 32 characters |
| `ADMIN_MIGRATION_DATABASE_URL`, `PORTAL_MIGRATION_DATABASE_URL` | Migration-only URLs, each restricted to the corresponding schema owner |

The Portal deployment receives only the Portal runtime and auth variables. Keep migration credentials out of both server deployments. For failed startups or requests, inspect the server logs and the configured origin and database. Keep secrets out of logs and publishable artifacts.

## Database setup

1. Provision two empty PostgreSQL databases. Create separate owning migration roles and application logins. Remove default public connections when the databases share a cluster.
2. Create the `portal_publisher` group role and grant it to the dedicated Admin Portal login. Keep that login outside the Portal runtime role. The Portal baseline grants publication and export permissions to the group.
3. Run `bun run migrate:admin` and `bun run migrate:portal` with the corresponding migration URLs. The Kysely PostgreSQL runner applies auth before business schema, preserves the existing migration ledger, records the checked-in file hashes, and reports drift. Start fresh for this clean cutover.
4. Grant each application login only the access required by its server. The disposable test SQL under `scripts/testing/` demonstrates the independent logins, narrow cross-database role and restricted root assignment. Use managed secrets for real deployments.
5. At the database provisioning boundary, run `bun admin/server/auth/provision-root.ts` with `ADMIN_DATABASE_URL` set to the owning Admin database role. Supply a protected JSON object with `name`, `email` and `password` on standard input. The operation creates the Better Auth credential and the single root assignment in one transaction.
6. Sign in as root. Create Admin users, assign agency access and issue the selected agency connection key. Copy the one-time key to the agency administrator through an approved secret channel.

The GCS extension uses the Admin integration API. The SDK host prerequisites and follow-up scope are in [deferred work](../deferred.md). Keep private attachment storage and file transfer outside any acceptance claim until their production policy and implementation are approved.

## Publication recovery

Admin commits each publication with its pinned definitions and mapping. The delivery worker retries pending write jobs after a Portal database failure. The publication history shows delivered, pending, and superseded jobs.

A connected source refresh queues updates to existing publications while preserving the approved form revisions. A retired source or a changed organization link queues withdrawal of the active context. Republishing after an explicit link change requires the new mapping. Submitted evidence remains readable by its authorized organization.

## Production journeys

- Admin staff set up a bilingual manual funding catalogue and link agreement or opportunity records to a Portal organization. The production form designer pins the exact revisions published with that link. GCS-connected agencies receive their catalogue context through the extension.
- Portal organization owners deliver one-time invitation links privately and assign subject grants. Members follow their organization's agreement and opportunity links to saved drafts, review, and submitted receipts.
- Financial receipts show answers and follow-ups for the selected record. Notifications show pending questions and returns to applicants who can act. A returned submission accepts a correction after the GCS pickup is confirmed. [Deferred work](../deferred.md#gcs-ssc-host-and-sdk) records the host capabilities needed for live exchange.

## Verification

Use `bun run lint`, `bun run typecheck`, `bun run typecheck:server` and `bun run test`. Build both modes for each affected app. Check production behavior on two fresh databases, including root provisioning, Portal signup, tenant denials, scoped publication credentials and immutable evidence. After building both servers, run `bun run test:production` to start disposable PostgreSQL and test the independent server entrypoints. The [verification guide](verification.md) owns the static demo checks.

## PostgreSQL demo

`bun run demo:postgres` launches the server builds with a disposable Docker PostgreSQL instance, separate Admin and Portal databases, and the production-style runtime grants. The launcher explicitly enables the demo-only seed migration. It refuses to seed a database whose name differs from `gcs_admin_demo` or `gcs_portal_demo`. Normal migrations leave demo data out.

The seed creates a manual agency, a root account, a Portal owner with the matching agreement authority, and one bilingual agreement and published report. The seed runs once per database. Each new launch creates empty databases and generates a password unless `DEMO_PASSWORD` is supplied. The servers listen on loopback. Set `TEST_ADMIN_PORT` and `TEST_PORTAL_PORT` to override 3181 and 3180. Use `DEMO_VERIFY_ONLY=1 bun run demo:postgres` to verify sign-in, draft, review, and submission and shut down automatically. The seeded scenario does not require a GCS host.

### Persistent seeded databases

1. Provision databases and roles as in production bootstrap steps 1 and 2. Name the persistent databases `gcs_admin_demo` and `gcs_portal_demo`. Use separate migration owners and runtime logins for each database.
2. Supply both migration URLs and a strong password through `DEMO_PASSWORD`. Run `bun run seed:postgres` from a trusted administration shell. The command applies both the normal migrations and the demo seed, replacing bootstrap steps 3 and 5 for this instance. The migration ledger makes retry safe and keeps existing demo edits. A retry does not change the account passwords.
3. Apply the corresponding runtime grants. Start each server build with its own runtime URL, origin, and auth secret. Admin also needs the restricted publisher URL for the Portal database. Use the actual HTTPS origins when deploying.
4. Sign in with the seeded accounts listed in the repository README. These are regular authenticated accounts. Admin can edit and publish forms, and Portal submissions persist in PostgreSQL across app restarts.

The seeded Admin account has root authority. The seed is intended for a dedicated instance with fictional data. The standard migration commands are the entry point for environments using real applicant data.

PostgreSQL JSONB rejects NUL and lone surrogate code units. Both apps check text before persistence. Portal permits incomplete drafts while pruning inactive answers. Hidden or blank financial fields stay in submission evidence without becoming financial delivery items. The host integration must enforce agency service authority inside the native write transaction.
