# Portal and Administration production implementation plan

**Approved direction, updated 2026-12-03.** This document records the production contracts and delivery order. The [app boundaries](app-boundaries.md) also describe the preserved static demo. The [editable architecture diagram](implementation-diagram.html) shows the integration. The [GCS-SSC integration flow](gcs-integration-flow.md) owns initial and recovery sync, verified links, and Funding Intake.

## Direction

- Admin and Portal remain independent Nuxt apps and deployment units. Admin server code connects to both databases. Portal server code connects only to the Portal database. Each browser calls its own server.
- A fresh GCS-SSC extension uses the public host SDK and calls the Admin integration API. It sends approved GCS context and pulls Portal submissions into GCS. GCS owns native casework, authorization and financial lifecycle.
- Admin owns agency setup, delegated staff access, Portal publication, form configuration and organization linking. For extension agencies, synchronized records supply read-only GCS context. Manual agencies own their source data.
- Portal retains its approved login, GCDS screens, bilingual journeys, organization switching and subject access. An organization owner or administrator receives business access through an explicit grant. A bundle has one assigned subject and an ordered list of pinned form revisions. Claim and Forecast are configurable fields within forms.
- Portal owns applicant drafts and submitted evidence. The import receipt confirms delivery to GCS. Business approval and payment remain GCS workflow events.

The root Admin creates funding-agency tenants and delegates their administrators. An agency administrator manages staff within their own agency. The manual setup path creates bilingual programs and streams, then cost categories, line items and outcomes. It adds agreement budgets, subsections, line items and activities tied to outcomes, plus opportunities and agreement form sections. The extension setup path receives the corresponding read-only catalogue from GCS and uses the same local authoring and publication interfaces.

## Data ownership and access

Use separate logical databases, runtime credentials and migration commands. PostgreSQL is the proposed default. Physical placement and hosting are review decisions.

| Owner | Records | Runtime access |
| --- | --- | --- |
| Admin database | Agencies, staff access, manual and imported catalogues, source identities, organization links, form drafts and immutable revisions, publication commands, connection metadata, import receipts and audit | Admin reads and writes. |
| Portal database | Published opportunity and agreement context, immutable publications, applicant identity and membership, grants, drafts, submitted definition/answer/attachment snapshots, follow-up history and export rows | Admin publishes with a restricted publisher role and reads exports and allowlisted organization-link candidates with a scoped reader. Portal reads publications and owns applicant records and export writes. |
| GCS-SSC host | Native agencies, programs, streams, proponents, agreements, budgets, claims, forecasts and casework lifecycle | GCS host and public SDK capabilities. Exchange with Admin uses the integration API. |
| Private attachment storage | File bytes and integrity metadata | Portal owns upload and access. Admin exposes authorized downloads for the submitted snapshot through the integration API. |

Use opaque API identifiers. Namespace external IDs by connection and entity type. Verify agency and agreement participation before publishing or importing. Keep organization linking explicit even when names, agreement numbers or other attributes match. Allow multiple Portal organizations to share a GCS proponent where approved by the agency. Preserve the submitted identity mapping and source revisions in evidence. Send conflicts to review when a link changes before import.

Resolve resource ownership and authorize the operation server-side. Recheck authority under the transaction for sensitive writes. Bind each integration credential to an agency connection and allowed operations. Store secrets server-side. Audit roles, mappings, publication and integration outcomes. Keep credentials and answer bodies out of logs.

Run Admin database migrations and Portal database migrations as separate jobs. The Portal schema owns foreign keys between publications, grants, drafts and exports. Use stable references across databases and reconcile publication and import receipts after partial failure. An Admin outage pauses publishing and extension exchange. Portal continues with the last valid publication and records new submissions in its own database while that publication remains open.

## Data exchange

### Publish context to Portal

1. The extension reads allowed agency, stream, agreement, proponent, budget and fiscal-year data through documented host interfaces. It sends a versioned batch with its source revision and replay key. Admin validates ownership, identity relationships, freshness and allowed fields.
   Initial enablement and re-enable follow the [current-state sync contract](gcs-integration-flow.md#first-enablement-and-recovery).
2. Admin stores a normalized source revision in its own database. Agency staff link organizations and configure opportunities, bilingual form sections, subjects and revisions. Manual agencies use the same publication contract.
3. A publish command commits its immutable payload and a durable job in one Admin transaction. A worker writes the publication to the Portal database in a separate transaction keyed by tenant and publication ID. A monotonic revision prevents an old job from replacing a newer publication. Admin records success after the Portal commit or readback of the exact publication. A failed job leaves the last valid publication readable.
4. Portal checks membership, subject, publication, schedule and audience. Draft creation pins the applicable definition and financial context. Review and submit recheck permissions and publication or balance revisions. Stale context has an explicit recovery path. Submitted records resolve their own immutable evidence.

### Pull submissions into GCS

1. Portal validates answers and attachments. Its submit transaction stores the receipt, pinned definitions, answers, attachment references, source identities and durable export entry together. Withdrawal and follow-up record new events. Prior evidence stays readable.
2. The extension pulls a bounded page through the Admin API using an opaque continuation. The versioned envelope carries tenant, submission and item IDs, source identities, revisions, timestamps, answers and attachment references. The feed order observes committed rows. The importer advances its checkpoint after recording the page in its durable inbox.
3. The extension stages each item and source revision under a unique connection/submission/item/revision key. Valid Claim and Forecast items proceed automatically to the GCS Agreement Submissions receipt operation when the host exposes that capability. The first receipt creates the native draft and receipt in one host transaction. The current native route requires Agency Manager authority and the Agreement's primary assignee. Exact replays return the existing receipt. The connector retains staged evidence when the installed host lacks the SDK operation. See [deferred host capabilities](../deferred.md).
4. The extension sends an idempotent acknowledgment after the GCS commit. Admin records the GCS reference and outcome. Track transport receipt, blocked import, native record and business status separately. The scoped follow-up API accepts a status-changed command with both labels, a badge colour and terminal flag. Explicitly shared native status uses a separate revisioned display badge with an exact active link and no lifecycle effect. See [the badge API contract](gcs-integration-flow.md#synced-submission-badge-acceptance). Preserve follow-up authorship and timestamps as immutable history.

Agree on a machine-readable API contract before wiring the UI. The first contract covers context push, submission list and detail, attachment retrieval and acknowledgment. Define version negotiation, request scopes, stable errors, retryable causes and replay keys. Reusing a key with a different payload returns a conflict. Exercise interrupted publication, duplicate pull, acknowledgment loss and tenant isolation on disposable databases.

| Proposed Admin integration route | Contract to settle in Phase 0 |
| --- | --- |
| `GET /v1/integration/connection` | With a valid key that grants `submissions:read`, return its bound connection ID, Agency ID and bilingual Agency name. Missing, revoked or unauthorized keys fail before any Agency details are returned. |
| `POST /v1/integration/context-snapshots` | Stage up to 100 contexts per 4 MiB page. Finalize after all numbered pages arrive. An incomplete or conflicting snapshot leaves current publication active. The endpoint uses the same agency-scoped write grant and atomically records the complete batch and its publication work. |
| `POST /v1/integration/context-batches` | Supply source revision, replay key and bounded typed records. Return the accepted revision and per-record validation errors. Define explicit source retirement and keep the last valid publication active. |
| `GET /v1/integration/submissions` | Read a page of immutable exports for the authenticated connection. Return a continuation and stable submission/item/revision keys. Support replay after importer restart without losing commits. |
| `GET /v1/integration/submissions/:id` | Return the scoped evidence for an exact revision. Resolve attachment access from that same revision and connection. |
| `GET /v1/integration/submissions/:id/attachments/:attachmentId` | Authorize access to an attachment in the exact returned snapshot. Supply a bounded download and integrity metadata under the agreed retention policy. |
| `POST /v1/integration/submissions/:id/receipts` | Record the item revision, delivery or import outcome, and native reference when one exists. Return the stored receipt on exact retry. |

The first implementation uses app-owned `server/api/v1/`, `server/domain/` and `server/database/` modules. Keep scope resolution and transport at the boundary. Place publication orchestration in Admin and final applicant submission in Portal. Every final applicant submission uses the [shared Portal endpoint](adr-0005-unified-portal-submission.md). Use a small versioned schema module where both apps genuinely consume the same publication shape. The extension consumes the published API contract and the public GCS SDK from its own package. Each runtime validates on entry.

### Claim and Forecast contracts

| Concern | First implementation contract |
| --- | --- |
| Identity | Carry agency/connection, stream, agreement, submitting proponent, stable fiscal year and budget-line IDs, plus separate Portal submission and item IDs. Check current GCS links on import and preserve submitted identities in the evidence. |
| Money and limits | Use GCS Money objects with `amount` as an integer minor-unit string and explicit uppercase `currency`. Use the host currency subdivisions. Distinguish blank, invalid and zero. Portal shows captured balances and handles re-review after changes. GCS enforces native limits in its own transaction, with cumulative Claim reservations and independent Forecast version checks. |
| Claim | Freeze reporting dates, final-for-year selection, category and line references, expense rows, and attachments. Preserve a stable source row ID through corrections, including rows sharing a budget line. One proponent submits. Eligible lines can belong to other proponents on the same agreement. GCS owns review, adjustments, approvals and payments. |
| Forecast | Preserve stable budget year, proponent, line identity and applicant cadence. Offer monthly and quarterly entry. Keep quarterly answers in the evidence and place each quarterly total in the last month of that quarter in the GCS monthly payload. The host assigns versions and consumes native monthly lines from April through March. |
| Connected definitions | Publish GCS Stream Claim and Forecast assignments independently, with stable field/section IDs, bilingual content, requiredness, options and order. Place sections with `egcs_tp_beforeentity` before Amounts and the remaining sections after. Map answers to Agency field IDs in `payload.customFields` and preserve stable table and repeat row IDs. Admin separately owns designer-authored forms and their versions. |
| Compatibility | Demo form schema v6, legacy financial export schema v2, and current GCS receipt `formatVersion: 1` have independent versions. Commit representative fixtures and explicit mappings. Pin the published Stream definitions at Portal draft start and retain them on first GCS receipt. The scoped connector receipt trusts Portal validation and accepts omitted additional answers even after Stream definitions change. Native financial and authorization checks still apply. Preserve unsupported or stale payloads in a recoverable review state. |

For designer-authored forms, carry forward the approved bilingual authoring, JSON definition import/export, pages and sections, branching and early exits, nested conditions, author-written validation errors, typed fields, uploads inside existing repeats, save/resume, audience and time windows, and one active editor. Preview and respondent entry use the same rule engine. Validate the pinned definition again at persistence boundaries. Nested repeat authoring, dynamic prompts/choices, rating and ranking, quotas, templates and retention policy remain separately scoped.

Use the GCS review states **Submitted**, **Reviewing**, **Returned**, **Proponent Editing**, and **Accepted** for the linked financial record. A correction has a new source revision and updates the same native draft. Derive the Portal's allowed actions from the current GCS state and Stream return policy. Before opening a return for edits, reserve it with a revision-checked GCS command. Staff can withdraw the return before pickup. Preserve the prior receipt and reviewer funding on retained Forecast cells. Acceptance gates the ordinary financial workflow. It does not complete it.

Keep information requests independent of returns. Scope the inbox and each reply to the linked proponent, native record and question. Share only external threads and eligible files. Keep internal notes and files private. Define separate authorized file contracts for native record attachments, request files and designer upload answers. The GCS financial receipt currently carries no dedicated attachment field.

## Delivery order

| Phase | Implementation | Acceptance evidence |
| --- | --- | --- |
| 0. Approve the contracts | Review the diagram and decide the items below. Capture fictional contract fixtures. Use a disposable SDK spike to confirm Claim and monthly Forecast draft operations and receipts. | Agreed ownership and first release scope. The spike identifies public interfaces, permissions, transaction ownership and replay behavior. |
| 1. Establish runtime and checks | Add separate Nuxt server builds alongside the demo during transition. Introduce schema/migration commands, restricted roles, validated server config, identity adapters and lint gates. | Each app starts independently on a clean checkout. Exercise role denials in disposable PostgreSQL, signed-out access, cross-tenant IDs, revoked permissions and direct URLs. Generate both demo builds while supported. |
| 2. Publish an opportunity and agreement | Persist Admin authoring and organization links. Build immutable publication, the worker and Portal read models. Accept a manual publication and an extension-shaped source batch. | Publish a bilingual opportunity and agreement to one linked organization. Test wrong audience, closed dates, failed publish, retries, ordering and historical reads. |
| 3. Submit and export a form | Connect Portal drafts, final validation, attachments, receipt, history and export feed. Ship a minimal fresh extension that durably stages one application or general agreement submission and reports delivery. | Verify Admin publication through Portal submit, GCS receipt and Admin readback. Replay submit/pull/ack, test restricted attachment access and confirm later form and link edits preserve snapshots. |
| 4. Deliver the initial GCS integration | Build current-state sync and recovery, verified organization links, Claim and Forecast receipts, and native Funding Intake with Requests, return and resubmission, and History. Use the separate host operation for Intake. Financial return pickup and external financial requests follow the initial release. | Run the [integration acceptance journeys](gcs-integration-flow.md#acceptance-and-verification), including exact money, stale limits, native record identity, and retained prior evidence. |
| 5. Pilot and cut over | Plan agency rollout. Rehearse historical migration or archive, reconcile pending submissions and document recovery. Monitor publication lag, export backlog and blocked imports. | Reconcile counts and verify sample bilingual snapshots and attachment integrity. Rehearse rollback with accepted evidence intact, and restore both databases with publication and import replay. |

Use built browser journeys to check both languages, direct entry, reload, keyboard/focus, narrow layouts, validation and recovery. Include a manual agency and an extension-backed agency. Run integration tests through real API routes and SDK dispatch. Cover source edits during review, revoked authority, failed uploads, worker restarts, duplicate imports and restoration with fictional data.

## Documentation and AGENTS.md

Mirror GCS-SSC's guide and review workflow in local files. Use the [architecture index](README.md) as the entry point. Start the documentation and enforcement in Phase 1, then amend each contract with the phase that changes its behavior.

| GCS-SSC content | Portal repository destination |
| --- | --- |
| Agent bootstrap, repo boundaries, commands, task/doc workflow and commit authorization | Keep root AGENTS.md as the entry point. Include read order, command table, ownership, generated output, preserving unrelated work and completion evidence. Put specific requirements in the owning architecture docs. |
| Agent coordination, issue tracking and domain references | Document task ownership and integration review, where accepted issues and decisions are recorded, how to locate the owning domain contract, and how agents report incomplete verification. |
| Engineering invariants and review standards | Add CODING_STANDARDS.md for shared TypeScript/Vue, validation, API, data, money, locale and test practices. Link each mechanically enforceable rule to its checker. |
| Auth, migrations, schema naming, audit, compatibility and financial precision | Add or extend architecture contracts for auth and tenant scope, both schemas and migration ownership, money, audit and retention, and API compatibility. Choose migration policy based on supported deployed data and retention requirements. |
| Extensions, tooling, deployment and verification | Write the versioned integration/publication contracts, SDK boundary, local setup, CI commands and operational runbooks. Keep verification evidence in delivery status. Keep tooling and docs local and reproducible. |
| UI reference handoff, localization and accessibility | Preserve existing UX scope and conventions. Extend acceptance for server-backed journeys and retain approved GCDS and bilingual behavior. |

### Enforce standards in CI

Maintain a rule inventory with the invariant, owner, command and example failure. Prefer existing ESLint rules, then narrowly scoped local AST rules with passing/failing fixtures for gaps. Use executable tests when the invariant depends on runtime behavior.

| Standard | Proposed enforcement |
| --- | --- |
| App and secret isolation | Restricted imports for Admin/Portal and client/server boundaries. Reject GCS internal imports and sibling workspace dependencies. Test database credential denials and check production bundles for server-only paths. |
| Typed, explicit boundaries | Shared Nuxt-compatible ESLint flat configuration with Vue and type-aware TypeScript. Require type-only imports, handled promises and recognized route authorization wrappers. Reject unsafe type escapes. Use a reviewed public/delegated marker where needed. Test runtime authorization separately. |
| Exact money and build compatibility | Generalize Portal's currency checker to both apps. Keep amount conversions in owned adapters. Test exact arithmetic and incompatible DTOs. Adopt GCS build-target syntax rules where this repo has the same target constraint. |
| Locale and component contracts | Check paired catalogue keys and placeholders, supported GCDS elements and private component access. Start with Admin's GCDS check. Test focus, keyboard and narrow bilingual journeys in browser CI. |
| Schema and persistence | Verify migration drift, foreign keys, audit ownership, versioned fixtures, production config and role permissions. Test replay, ordering, rollback and retention against disposable PostgreSQL. |

Add per-app lint, typecheck, tests and builds, plus contract checks and managed browser and database suites. Require each check when its owning phase lands. For existing issues, use a narrow, tracked baseline and keep new code subject to the rule. Each new standard gets an enforceable check wherever a reliable signal exists.

Add a root `check:docs` for local links, heading fragments and current commands. First reconcile approved Portal routes with generated pages and record any missing journeys explicitly. Use `bun install --frozen-lockfile` on clean CI jobs. Drive application checks independently and retain the artifact identity and browser failure traces. Keep server-route absence and off-origin request checks on the demo build while both modes exist.

## Approved production decisions

- Use Better Auth in both apps with independent sessions. The app guards evaluate policy through `gcs-common-authorization` and use workspace authorization contracts from `shared/auth/`. A database administrator provisions the first Admin root. Root creates Admin accounts, assigns access, and issues agency integration API keys for staff configuring the extension. Portal users register, create organizations, and invite members. Organization owners assign subject grants.
- General forms submit against agreements only. The extension retains these submissions as evidence. A GCS view for general forms is deferred. Funding application forms attach to opportunities. For connected agencies, the opportunity comes from GCS. The initial release imports those applications through the [Funding Intake contract](gcs-integration-flow.md#import-native-casework).
- Start the production databases from clean baselines. There are no legacy records to migrate. Connect an existing GCS agency and sync source context through the extension. Admin publishes the relevant context to Portal.
- Launch connected financial entry with Claims and both monthly and quarterly Forecasts. Require review again when a balance change affects a submission. GCS enforces final limits. Include returns and external information requests in the contract. [Deferred work](../deferred.md) lists the capabilities required from a later GCS-SSC host release.

## Evidence

The [research evidence](implementation-evidence.md) records conversation links, sibling contracts and differences that need an explicit decision.

### Connected financial field acceptance

- The requester approved Stream field placement and trusted connector receipt. An applicant opens a connected agreement’s Claim or Forecast draft. Each workflow uses its own assignments, and its sections and fields follow GCS order around Amounts.
- The applicant can save and resume, review, submit, cancel, or correct a returned submission. Validation uses the draft publication. Submission preserves the definitions, Agency field IDs, and structured row IDs. Unknown or invalid values in Portal inputs prevent submission.
- An authorized connector can retry a receipt or deliver a correction after a Stream edit. Missing additional answers do not block receipt. GCS persists the reviewed evidence and continues enforcing agreement, proponent, budget, monetary, and receipt identity checks.
