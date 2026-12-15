# App boundaries and runtime

## Apps

- `admin/` and `portal/` each own their Nuxt config, Vue entry point, dev port, generated types, and `.output/public/` artifact.
- Each starts at `/` on its own origin; no implied route prefix, cross-app imports/calls, or shared application state. Both apps discover Vue SFCs from `shared/components/` and import browser-safe authorization contracts from `shared/auth/`. The shared directory has no stores, fixtures, or app-to-app imports. Both apps import the browser-safe [forms package](../packages/portal-portail-forms/README.md) for definitions and validation. They import [form controls and presentation helpers](../shared/forms/) explicitly.
- The root `vue` and `vue-router` development dependencies support Nuxt's workspace type-check tooling. They add no shared domain code or runtime calls between apps.

The [shared package checkout](shared-packages.md) supplies runtime libraries to both apps. The apps own their integrations with those libraries.

## Production runtime

- Admin stores staff identities, agency administration and funding setup in the Admin database. The restricted Portal role lets Admin manage shared business records directly in Portal. [Data ownership](implementation-plan.md#data-ownership-and-access) lists the tables and grants. Portal uses only its own business database. Each server uses its own Better Auth session.
- Both apps can write to the independent Access Log database. Admin root users read both apps’ audit evidence through Admin, using a dedicated read-only Portal credential. See [Production audit](audit.md).
- Admin reads and edits agency opportunities at `/v1/business/agencies/:agencyId/opportunities`. GET requires read access and returns each latest agency revision, including unpublished work. PUT requires write access and checks the expected revision. Send the [funding agency ID](admin-funding.md#funding-agency-selection) in `information.funderId`. Responses resolve the pinned bilingual name and ID in `information.funder`. Portal organization access depends on an active publication and subject grants. See [Admin opportunities](admin-funding.md#workspace-opportunities).
- Under that collection, `/:opportunityId/application` supports GET for readers and PUT for writers. The [release and pause protocol](implementation-plan.md#opportunity-intake) keeps setup in Admin and intake in Portal.
- Under `/:opportunityId/reports`, agency readers can GET aggregate activity. Agency write access is required for GET `/submissions`, GET `/submissions/:submissionId` and POST `/export` (answers or checks CSV). Admin audits exports and reads the latest submitted revision for each application. Portal grants `portal_publisher` access to the [activity view](../portal/server/database/migrations/012_application_reports.sql) without exposing raw activation rows or draft answers.
- The shared organization directory lives in Portal. The authenticated Admin agency read returns IDs and names for publication on a selected record. `POST /v1/business/agencies/:agencyId/publications` requires `organizationId`, `contextId`, `contextRevision`, the publication ID and reviewed form selections. [Agreement publication](admin-forms.md#agreement-recipient-acceptance) also requires `expectedHead`, the reviewed publication ID or null for a new recipient. Opportunities require the released application revision. The latest publication per recipient determines the audience. Pause checks the selected organization and publication ID. Portal follow-ups and corrections require the current publication ID along with submission revision and sequence. [Publication contract](implementation-plan.md#publish-context-to-portal)
- Agency writers [review complete receipts](admin-forms.md#review-a-complete-receipt) under `/v1/business/agencies/:agencyId`. GET `/other-forms` pages summaries. GET `/submissions/:submissionId?revision=N` returns the selected current revision and follow-up sequence. POST `/submissions/status` requires the reviewed revision, sequence and nullable prior status.
- Staff author funding records in Admin. No external system supplies business data. See the [implementation plan](implementation-plan.md) and [runtime setup](production-runtime.md).

## HTTP API v1

Admin and Portal keep their API handlers under `server/api/v1/` and mount them at `/v1/<endpoint>` on each app's own origin. Better Auth uses `/v1/auth` in both apps. Clients can send `Accept: application/json` to request JSON errors. The authorization lint enforces handler placement and the exact Better Auth delegation. See the [API error contract](api-errors.md) for the shared package and recovery boundaries.

| Actor and starting state | Entry and transition | Result and exits |
| --- | --- | --- |
| Admin staff or Portal applicant on the owning app, with or without a session | The browser uses `/v1/auth` for session and account actions, then calls the owning `/v1/` business API. | Existing authentication, authorization, validation, and persistence contracts apply. Reload and retry use the same versioned endpoints. |
| Caller with a Bearer key issued by Admin | `GET /v1/integration/connection` checks `connection:read`, the only key operation. | Returns only `agencyId`, `connectionId` and bilingual `agencyName` with `Cache-Control: no-store`. Missing, invalid or revoked credentials fail. No business access or writes. |
| Caller still using a retired API URL | Request an old unversioned route or the old integration URL. | No API handler, API redirect, or database write. A retired GET can reach the ordinary SPA fallback. |

Root lists key metadata through `GET /v1/access`, issues through `POST /v1/access/keys` and revokes through `DELETE /v1/access/keys/:keyId`. A connection belongs to one agency. Reusing it for another conflicts. Only issuance returns the secret. Admin stores its hash.

The cutover uses fresh databases according to the [production runtime contract](production-runtime.md).

## Development and verification

Both apps run the same Nuxt server routes in development and in builds. The shared launcher selects a workspace. Each app has its own environment and database permissions. Fictional fixtures belong to managed development and verification. [Runtime setup](production-runtime.md)

## Bilingual page URLs

- Both apps register English and French page routes from the shared page-locale module. The first segment selects the language. French routes translate the page segments and preserve record Sqids. Root entry defaults to English. The versioned APIs keep their existing paths.
- A signed-in user can switch languages on a record or a filtered catalogue. The new URL preserves the record, query filters and fragment. Verify direct entry and reload in both languages. Changing language within the same record retains unsaved form work. Navigation to another record keeps the discard guard.
- Build links with the owning app’s locale helper. Decode record IDs against the canonical path before applying data access. Lint checks direct page links for the locale prefix and checks ID kinds on translated record paths.

## Record identifiers in the UI

Use the shared record-ID package for displayed IDs and browser routes. Both surfaces use a single uppercase entity prefix followed by a hyphen and an uppercase Sqid body, such as `C-<sqid>` for claims and `F-<sqid>` for forecasts. The body uses the alphabet `ACDEFHJKMNPQRTUVWXY34679` with a four-character minimum. PostgreSQL allocates new app-owned record IDs as decimal numbers. Sqids start at four characters and grow as needed. String IDs are reversible and may need longer bodies. Decode using the expected entity kind. Previous browser formats are retired.

Encode IDs in visible text, route segments and query filters. Decode at the browser route boundary before resolving records. Program folders and form categories use their own prefixes, and the audit detail view formats known identity fields before rendering. Business reference numbers and opaque request and invitation tokens retain their defined formats. Form revisions, event counts, and workflow state remain ordinary values. Auth sessions, foreign keys, export cursors and integration identifiers stay in their owning data contracts. Keep database identities, API payloads, invitation tokens, revision numbers, and business reference labels in their existing formats. Sqids provide a presentation format. The owning authorization guards still control record access.

Use small numeric IDs in PostgreSQL test fixtures so the displayed Sqid bodies start at four characters. Use Nano ID for opaque command keys and locally generated schema keys. Applicants and administrators can follow a new record link and reload it under the same authorization scope. Submitted evidence keeps its original identity and revisions.

The `local/record-id-presentation` rule checks direct destinations in Vue `to` and `href` attributes and calls to `navigateTo`, `router.push`, and `router.replace`. It checks recognizable record paths and query keys in strings, template strings, and concatenations. Inline route objects receive the same path check. Their inline query fields use the codec's query-key list, including `section` when the path is explicitly `/forms`. The rule also checks inline params for the known agreement, form, funding, and organization detail route names. Explicit record fields accept a direct `routeRecordId` call with the matching literal kind or an empty value.

The rule covers direct syntax. Aliases, dynamic computed keys, spreads, separately constructed objects, and runtime values need behavior tests. The visible-ID check covers bare named fields in Vue text interpolation.

The Sqid codec packs text in six-byte chunks. A leading sentinel in each chunk preserves zero bytes and the final chunk length. Decoding checks the expected entity and re-encodes the result to reject alternate representations.
