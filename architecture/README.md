# Architecture

- Administration (`admin/`) and Portal (`portal/`) are independently built Nuxt 4 and Vue 3 Bun apps. Each app has one PostgreSQL-backed server runtime.
- Portal implementation follows the approved [Portal scope](portal-scope.md). The [Administration scope](admin-scope.md) owns the approved Admin journey, routes, and delivery status.
- The [app boundaries](app-boundaries.md) describe API versioning, database and runtime ownership. The fresh GCS connector uses the public SDK and scoped Admin integration API.

## Reading guide

- [Delivery status](delivery-status.md): historical checks, browser coverage, and pending Admin verification.
- [App boundaries](app-boundaries.md): ownership, runtime and deployment.
- [API errors](api-errors.md) covers the portable GCS-compatible payload, client decoding and backport integration.
- [Portal scope](portal-scope.md): approved journeys, delivery stages, and exclusions.
- [Administration scope](admin-scope.md): approved agency setup, delegation, forms, organization links, and routes.
- [Administration funding](admin-funding.md) covers the catalogue, agreement context, source records, and local edits.
- [Shared packages](shared-packages.md) covers the Git pin, build access, and reusable lint rules.
- [Forms package](../packages/portal-portail-forms/README.md) documents the reusable builder, renderer, JSON utilities and Vue integration.
- [Administration forms](admin-forms.md): local form configuration, versions, previews, and supported field types.
- [Organization form publishing proposal](organization-form-publication.md) records the requested journey and the policy decisions needed for enforcement.
- [Administration form designer proposals](admin-form-designer-proposals.md) records simulation decisions, test scenarios, and deferred items.
- [Administration state](admin-state.md): agency and access state, organization links, and app-local persistence.
- [Portal permissions](portal-permissions.md): membership, grants, and subject visibility.
- [Portal forms](portal-forms.md): survey provenance, configurable financial fields, and validation.
- [Portal lifecycle and state](portal-state.md): submission history, outcomes, snapshots, and storage recovery.
- [Portal navigation](portal-navigation.md): route ownership, organization context and entry.
- [Verification](verification.md): configured commands and required browser journeys.
- [Arena synthesis](arena-synthesis.md): signed-in UX selection, grafts, rejected patterns, and acceptance limits.
- [UI conventions](ui-conventions.md): composition, navigation, forms, localization, verification.
- [Repository README](../README.md): install, run, verify, generate.
- [Agent guide](../AGENTS.md): scope, workflow, mandatory architecture upkeep.

## Production

- [Production runtime](production-runtime.md) owns server setup, database roles, migrations, and commands.
- [Production audit](audit.md) owns evidence capture, audience and log-reader journeys.
- [Implementation plan](implementation-plan.md) covers the two databases, Admin integration API, fresh GCS-SSC extension, delivery phases, documentation and lint gates.
- [Editable architecture diagram](implementation-diagram.html) shows data ownership and exchange. Export review edits as JSON to share them.
- [Research evidence](implementation-evidence.md) records the T3 coverage, legacy designs and current GCS financial contracts.
- [GCS-SSC integration flow](gcs-integration-flow.md) owns first enablement, recovery, verified linking, native imports, and Intake review.
- [ADR 0001](adr-0001-gcs-sync-and-identity.md) records current-state reconciliation and verified identity ownership.
- [ADR 0002](adr-0002-funding-intake-lifecycle.md) records the Intake lifecycle and reusable review workspace.
- [Deferred work](../deferred.md) tracks the next GCS host capabilities and remaining form designer parity features.
- [ADR 0003](adr-0003-portal-ui-and-shared-composition.md) records the approved Portal baseline, shared SFCs, and seeded dev journeys.
- [ADR 0004](adr-0004-record-identifiers.md) records PostgreSQL allocation and browser-only Sqid presentation.
- [ADR 0005](adr-0005-unified-portal-submission.md) records the shared final submission endpoint and where Portal will enforce cross-form prerequisites.
- [ADR 0006](adr-0006-shared-kysely-audit-runtime.md) defines the shared Kysely audit driver and adoption checks for GCS-SSC, Admin, and Portal.
- [ADR 0007](adr-0007-common-authorization.md) defines the common grant evaluator and adoption checks.
