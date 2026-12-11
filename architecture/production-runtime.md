# Production runtime

Admin and Portal build standalone Nuxt server artifacts. Keep their origins, session secrets, cookies, database credentials and migrations separate. Each browser uses the `/v1/` API on its own origin. Both server runtimes connect Better Auth and identity list queries through Kysely’s PostgreSQL dialect. Existing business transactions still share the app-owned PostgreSQL pool and retain their SQL and authorization semantics.

## Build and start

Use the full recursive checkout as the build context for both apps. Run `bun install --frozen-lockfile` from the repository root. Build the selected app separately and deploy its complete `.output` directory. If your build provider skips submodules, initialize the public packages submodule before supplying the source. [Build checkout access](shared-packages.md#build-from-a-pinned-checkout)

| Target | Development | Build | Output |
| --- | --- | --- | --- |
| Admin | `bun run dev --app admin` | `bun run --cwd admin build` | `admin/.output/server/index.mjs` |
| Portal | `bun run dev --app portal` | `bun run --cwd portal build` | `portal/.output/server/index.mjs` |

Run the server entrypoints with Node.js 24. Nitro targets Node.js 24 so the server bundles preserve native BigInt arithmetic. Set separate `NITRO_PORT` values for local use. Use HTTPS and the exact browser origins for production. For development, `--port` selects the listen port and `--public` binds to all network interfaces. Supply each app’s runtime variables through its local `.env` file or the process environment.

| Variable | Owner and purpose |
| --- | --- |
| `ADMIN_DATABASE_URL` | Admin server login for its auth, agency and configuration database |
| `ADMIN_PORTAL_DATABASE_URL` | Admin server login for the restricted Portal publisher and export reader |
| `ADMIN_AUTH_URL`, `ADMIN_AUTH_SECRET` | Exact Admin origin and independent random Better Auth secret of at least 32 characters |
| `PORTAL_DATABASE_URL` | Portal server login for its auth, applicant data and evidence database |
| `PORTAL_AUTH_URL`, `PORTAL_AUTH_SECRET` | Exact Portal origin and independent random Better Auth secret of at least 32 characters |
| `ADMIN_PORTAL_AUDIT_DATABASE_URL` | Admin-only restricted reader on the Portal change history |
| `ADMIN_ACCESS_LOG_DATABASE_URL`, `PORTAL_ACCESS_LOG_DATABASE_URL` | App-specific write credentials for the independent access database. Capture is enabled when configured. |
| `ADMIN_ACCESS_LOG_READER_DATABASE_URL` | Admin-only read credential for the access database |
| `ADMIN_MIGRATION_DATABASE_URL`, `PORTAL_MIGRATION_DATABASE_URL` | Migration-only URLs, each restricted to the corresponding schema owner |

The Portal deployment receives its runtime, auth and access writer variables. Keep migration credentials out of both server deployments. For failed startups or requests, inspect the server logs and the configured origin and database. Keep secrets out of logs and publishable artifacts.

## Database setup

1. Provision two empty PostgreSQL databases. Create separate owning migration roles and application logins. Remove default public connections when the databases share a cluster.
2. Create the `portal_publisher` group role and grant it to the dedicated Admin Portal login. Keep that login outside the Portal runtime role. The Portal baseline grants publication and export permissions to the group.
3. Run `bun run migrate:admin` and `bun run migrate:portal` with the corresponding migration URLs. The Kysely PostgreSQL runner applies auth before business schema, preserves the existing migration ledger, records the checked-in file hashes, and reports drift. Provision fresh databases for clean breaks. Use the current migrations and load any required fixtures separately.
4. Grant each application login only the access required by its server. The disposable test SQL under `scripts/testing/` demonstrates the independent logins, narrow cross-database role and restricted root assignment. Use managed secrets for real deployments. The Admin runtime needs SELECT, INSERT and DELETE on `business.context_snapshot_pages` for staged Portal publication.
5. At the database provisioning boundary, run `bun admin/server/auth/provision-root.ts` with `ADMIN_DATABASE_URL` set to the owning Admin database role. Supply a protected JSON object with `name`, `email` and `password` on standard input. The operation creates the Better Auth credential and the single root assignment in one transaction.
6. Sign in as root. Create Admin users, assign agency access and issue the selected agency connection key. Copy the one-time key to the agency administrator through an approved secret channel.

Provision access history on a separate PostgreSQL instance. Apply [the access schema](../packages/gcs-common-audit/access.sql) as its owner. Grant each writer `USAGE ON SCHEMA audit` and `INSERT ON audit.access_event`. Grant the Admin access reader only schema usage and table SELECT. In the business databases grant change-event SELECT to Admin's runtime in Admin and to the dedicated Admin audit login in Portal. Give the Portal runtime and `portal_publisher` no audit access. Provision retention according to the [audit contract](audit.md).

The GCS extension uses the Admin integration API. The SDK host prerequisites and follow-up scope are in [deferred work](../deferred.md). Keep private attachment storage and file transfer outside any acceptance claim until their production policy and implementation are approved.

## Local test accounts
Both Nuxt apps pre-bundle GC Design System, Zod and Sqids during development. Each app declares Sqids so Vite can resolve it from the app workspace.

Grant each app’s runtime role `USAGE` on its own `public.record_id_seq`. The runtime role grant scripts include public sequences. The app migrations set database defaults for generated identities and advance the sequence beyond existing local numeric records. Imported identifiers and frozen evidence retain their original keys. Provision fresh business and access-log databases for the [UUID audit schema](audit.md).
When database URLs are unset, `dev --seed` provisions PostgreSQL in the persistent local Docker container `gcs-ssc-portal-portail-dev`. Later dev launches reuse it. Managed fixtures accept the selected port on loopback and on the machine’s IPv4 addresses when publicly bound. For HTTPS proxies that use `<port>.<domain>`, set `DEV_PROXY_DOMAIN` in the root `.env.local`. The public launcher trusts the exact HTTPS origin for the selected port. Set the app’s auth URL for other custom origins. The launcher provisions a second loopback PostgreSQL container for Access Log and binds both database instances to loopback and keeps its data across dev server restarts.

The opt-in `dev --seed` flag loads fictional records into migrated loopback databases named `gcs_admin_dev` and `gcs_portal_dev`. In each database, the seed adds its persona accounts and corresponding agency grants or organization memberships and grants in one transaction. Repeat seeds refresh fixture passwords and preserve existing memberships and grants. Normal migrations create schema only. Sign-in prefill and persona pickers are available on dev listeners with the matching loopback database URL, including public dev listeners. [Seeded emails and commands](../README.md#seed-local-sign-in-accounts)

For older local seeds with the Community access agreement and no manual catalogue snapshot, reseeding adds the fictional program and stream for that agreement. The seed preserves existing catalogue snapshots.

## Publication recovery

Admin commits each publication with its pinned definitions and mapping. Opportunity snapshots can carry the bilingual information surfaced by the Portal catalogue. The current GCS SDK projection publishes programme, stream, title and dates without the full opportunity information. The delivery worker retries pending write jobs after a Portal database failure. The publication history shows delivered, pending, and superseded jobs.

A connected source refresh queues updates to existing publications while preserving the approved form revisions. A retired source or a changed organization link queues withdrawal of the active context. Republishing after an explicit link change requires the new mapping. Submitted evidence remains readable by its authorized organization.

## Production journeys

- Admin staff set up a bilingual manual funding catalogue and link agreement or opportunity records to a Portal organization. The production form designer pins the exact revisions published with that link. GCS-connected agencies receive their catalogue context through the extension.
- Portal organization owners deliver one-time invitation links privately and assign subject grants. Members follow their organization's agreement and opportunity links to saved drafts, review, and submitted receipts.
- Financial receipts show answers and follow-ups for the selected record. Notifications show pending questions and returns to applicants who can act. A returned submission accepts a correction after the GCS pickup is confirmed. [Deferred work](../deferred.md#gcs-ssc-host-and-sdk) records the host capabilities needed for live exchange.

## Verification

Run `bun run lint`, `bun run typecheck`, `bun run test` and `bun run build`. Run `bun run test:production` and `bun run test:e2e` against the built Nuxt servers. The browser harness seeds fictional records in disposable databases. [Verification](verification.md)

PostgreSQL JSONB rejects NUL and lone surrogate code units. Both apps check text before persistence. Portal permits incomplete drafts while pruning inactive answers. Hidden or blank financial fields stay in submission evidence without becoming financial delivery items. The host integration must enforce agency service authority inside the native write transaction.

Other forms distribution uses the existing Admin publication queue. Portal owns the lifecycle projection and grants the restricted publisher role access to update the business status of scoped submitted records. Status changes are revision-specific and attributed in Portal audit history.
