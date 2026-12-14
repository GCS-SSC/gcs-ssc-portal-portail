# Coding standards

Use the [agent guide](AGENTS.md) for repository workflow and the [architecture index](architecture/README.md) for the owning contracts. Check the relevant code and tests against the approved contract before changing behavior.

## Workspace and runtime ownership

- Admin and Portal own their routes, server modules, shells, fixtures, and builds. Publish through the restricted Portal database role. Import workspace packages through their exported entry points. Keep builds independent of sibling checkouts. [App boundaries](architecture/app-boundaries.md)
- Keep shared presentation helpers and browser-safe authorization contracts in root `shared/`. Import Vue form controls and presentation helpers explicitly from [shared forms](shared/forms/). Use the [forms package](packages/portal-portail-forms/README.md) for schemas, builder operations, resolution, validation and JSON utilities. Keep it independent of Vue, GCDS and app code. Keep state, fixtures, and credentials with their owners.
- Read credentials in server code and use the documented database roles. Browser code uses public configuration and client SDK entry points. Keep infrastructure secrets, connection strings, authorization policy, and server-only packages out of client imports and serialized config. Keep secrets, credential-bearing request data, and submission answers out of logs. [Production runtime](architecture/production-runtime.md)

## Authorization and API boundaries

- Call the owning guard from the exported `defineEventHandler` callback. Await it at the top level of the callback and pass its event before any protected operation or successful response. Resolve the trusted resource scope before the guard if the guard needs it. Keep preliminary lookups limited to identifying the scope and handle denial through an error.
- Use `requireAdminAccess` for Admin business routes, `requirePortalAccess` for Portal business routes, and `requireIntegrationAccess` for Admin’s `GET /v1/integration/connection` with `connection:read`. Import the named guard from the app's `server/auth/access.ts`. Pass the exact agency, organization, subject, or integration operation required by the policy. UI visibility and supplied record IDs are inputs to the workflow. The server resolves scope and enforces access.
- Use `gcs-common-authorization` for generic rule evaluation from the app access adapters. Keep role types, allowed actions, and scope normalization in `shared/auth/`. Keep identity, resource loading, H3 responses, and database transaction orchestration in the owning app.
- Place API handlers under `server/api/v1/` to serve them at `/v1/`. Delegate only the two exact `server/api/v1/auth/[...auth].ts` routes to Better Auth. A new public or delegated endpoint needs a reviewed, exact path and its own passing and failing fixtures.
- Parse external data at the boundary into typed values. Reuse existing Zod schemas, keep draft and submission contracts explicit, and return stable field paths for localized errors. Validate lifecycle prerequisites and recheck authority inside sensitive write transactions. Test scope, denial, revocation, and retries with actual requests. [Production implementation plan](architecture/implementation-plan.md)

## TypeScript and Vue

- Use Composition API and `<script setup lang="ts">`. Prefer small typed helpers, `import type`, and named options for operations with multiple inputs. Model distinct cases with discriminated unions and handle every variant. Narrow `unknown` at the boundary and derive types from the owning schema. Keep promises awaited, returned, or explicitly handled.
- Keep shells and layout structure in the owning Vue files. Use props and slots for intentional differences. Reset record-dependent state when its identity changes. Keep stale reads or saves from updating a replacement editor. Preserve committed writes if a refresh fails and retry the read separately.
- Follow the approved screen reference and reuse established GCDS composition, hierarchy, spacing, and controls. Check installed component props, events, and focus behavior. Keep explicit labels and focus, align required indicators with validation, and localize errors, feedback, and dialog controls. Verify both languages and narrow layouts when changing rendered behavior. [UI conventions](architecture/ui-conventions.md), [GCDS component catalogue](https://design-system.canada.ca/en/components/)
- Keep English and French catalog keys and placeholders paired. Keep authored bilingual data, stable identifiers, and interface strings separate. Preserve blanks, deliberate clears, `false`, and `0` through control state and serialization.

## Data and money

- Use Kysely with the PostgreSQL dialect for new database queries. Keep schema types with the app that owns the tables. Scope raw SQL to PostgreSQL-specific operations or migrations that need it. Bind values, preserve transaction and advisory lock semantics, and keep migration ledger checksum validation for the current schema.
- Keep browser test fixtures separate from normal migrations. Use fictional identities and hash fixture passwords with Better Auth. Exercise the fixtures with the configured runtime roles. [Verification](architecture/verification.md#seeded-server-verification)

- Put schema changes and migrations in the owning app. Verify constraints, role grants, and rollback where they affect the change. Scope persisted writes to the authorized resource and preserve idempotency for retries. Keep submitted form definitions, answers, and attachment metadata as immutable snapshots.
- Keep authoritative money in exact minor units or exact decimals with explicit currency. Preserve blank and invalid draft values until validation. Format amounts by locale. Test zero, precision, round trips, and rejected conversions.

## Lint and verification

Run `bun run lint` for both apps and root tooling. Run `bun run lint:rules` to check standalone shared rule fixtures and examples against the root flat config with the parser selected for each source file. [Shared lint policy](architecture/shared-packages.md#lint-policy)

| Check | Invariant | Example failure |
| --- | --- | --- |
| `local/record-id-presentation`, `no-restricted-imports` | UI routes use their app URL helper, visible named record fields use the shared codec, and the retired journey map stays out of app routes and prerender configuration. | A raw `/agreements/raw-id` link, a bare receipt ID, or a UI import of `sqids`. |
| `lint:comments` | Keep prose decisions in the owning architecture contract. The parser-based ratchet accepts functional directives and approved attribution. | Adding a prose comment to a Vue template, script, or CSS file. |
| `local/workspace-boundaries` | Imports stay within their app, use package entry points, and respect browser and policy ownership. | Portal imports Admin source, a Vue component loads `pg`, or a route imports `createAuthorizationService`. |
| `local/no-direct-authorize` | Raw `authorize()` calls stay in the policy package and app access adapters. | A route calls `policy.authorize()`. |
| `gcs/require-authorization-guard` | A route awaits its owning imported guard with its own event before protected work. Only known request parsing, the origin check, and the no-store header may precede it. The exact Better Auth delegates forward the current request. | The handler reads protected records before its guard or awaits the guard only inside a conditional. |
| `local/no-server-secrets`, `no-restricted-globals` | Browser settings use explicit public config. Sensitive names and reads stay out of inline `runtimeConfig.public`. | Vue reads `process.env.ADMIN_AUTH_SECRET`, or Nuxt sets a public `databaseUrl` key. |
| TypeScript and core ESLint rules | Production server and UI code use explicit types and strict comparisons. | A new handler opts out of typed parsing with `any`, suppresses a type error, or imports a type as a value. |
| `local/no-raw-tables` | Admin, Portal and shared UI use [WorkspaceTable](architecture/ui-conventions.md#shared-tables). | A view renders `<table>` or `<gcds-table>` directly. |
| `check:gcds`, Portal `lint:currency` | The apps use supported GCDS tags, events, and static enum attributes. Portal uses the shared currency control for recognizable editable money fields. | A template uses an unknown GCDS element, or Portal binds an amount to a generic input. |

Lint checks statically recognizable paths, config reads, and handler structure. It cannot establish transaction scope, the confidentiality of a value returned by an API, or the content of a deployed browser bundle. Match verification to the change and run the affected app's type check, server build, and behavior tests. Exercise authorization denials with disposable PostgreSQL and the configured runtime roles. Test visible flow, focus, and recovery using the built app. Report checks that could not run. [Verification](architecture/verification.md)
