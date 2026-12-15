# Architecture

- Administration (`admin/`) and Portal (`portal/`) are independently built Nuxt 4 and Vue 3 Bun apps. Each app has one PostgreSQL-backed server runtime.
- Portal implementation follows the approved [Portal scope](portal-scope.md). The [Administration scope](admin-scope.md) owns the approved Admin journey, routes, and delivery status.
- The [app boundaries](app-boundaries.md) describe API versioning, database and runtime ownership. Admin manages shared funding directly in the Portal database through a restricted role. Only staff-specific data lives in the Admin database.

## Reading guide

- [Delivery status](delivery-status.md): historical browser checks and their limits.
- [App boundaries](app-boundaries.md): ownership, runtime and deployment.
- [API errors](api-errors.md) covers the portable GCS-compatible payload, client decoding and recovery.
- [Portal scope](portal-scope.md): approved journeys, delivery stages, and exclusions.
- [Administration scope](admin-scope.md): approved agency setup, delegation, forms and routes.
- [Admin workflow audit and delivery plan](admin-workflow-audit.md) maps staff journeys, implementation commits, rollback dependencies and outstanding policy decisions.
- [Administration funding](admin-funding.md) covers the catalogue, agreement context, [opportunity overview tabs](admin-funding.md#opportunity-overview-tabs), [funding agency selection](admin-funding.md#funding-agency-selection), and manual catalogue edits.
- [Funding opportunity and application setup](funding-opportunity-setup.md) separates [current behavior](funding-opportunity-setup.md#current-implementation) from the walkthrough, [implementation acceptance matrix](funding-opportunity-setup.md#implementation-acceptance-matrix) and [open policy decisions](funding-opportunity-setup.md#decisions-before-release).
- [Shared packages](shared-packages.md) covers the Git pin, build access, and reusable lint rules.
- [Forms package](../packages/portal-portail-forms/README.md) documents the schema, builder operations, validation and JSON utilities. [Forms package acceptance](shared-packages.md#forms-package-acceptance) separates the TypeScript package from the shared Vue UI.
- [Administration forms](admin-forms.md): [shared builder](admin-forms.md#shared-builder-acceptance-cases), [catalogue and rule acceptance cases](admin-forms.md#designer-restoration-acceptance-cases), [question types](admin-forms.md#question-type-acceptance-cases), [review regression cases](admin-forms.md#forms-review-acceptance-cases), [catalogue regressions](admin-forms.md#astra-catalogue-recheck), [calculated text templates](admin-forms.md#calculated-text-templates), versions and previews.
- [Organization form publishing proposal](organization-form-publication.md) records the requested journey and the policy decisions needed for enforcement.
- [Administration form designer proposals](admin-form-designer-proposals.md) records simulation decisions, test scenarios, and deferred items.
- [Administration state](admin-state.md): agency and access state, [direct publication](admin-funding.md#direct-publication-to-portal-organizations) and PostgreSQL persistence.
- [Portal permissions](portal-permissions.md): membership, grants, and subject visibility.
- [Portal forms](portal-forms.md): [respondent acceptance cases](portal-forms.md#respondent-acceptance-cases), configurable financial fields and validation.
- [Portal lifecycle and state](portal-state.md): drafts, immutable receipts, status and retry.
- [Portal navigation](portal-navigation.md): route ownership, organization context and entry.
- [Verification](verification.md): configured commands and required browser journeys.
- [Arena synthesis](arena-synthesis.md): signed-in UX selection, grafts, rejected patterns, and acceptance limits.
- [UI conventions](ui-conventions.md): composition, [shared tables](ui-conventions.md#shared-tables), navigation, forms, localization, verification.
- [Repository README](../README.md): install, run, build and verify.
- [Agent guide](../AGENTS.md): scope, workflow, mandatory architecture upkeep.

## Production

- [Production runtime](production-runtime.md) owns server setup, database roles, migrations, and commands.
- [Production audit](audit.md) owns evidence capture, audience and log-reader journeys.
- [Implementation plan](implementation-plan.md) covers ownership, [relational opportunity listings](implementation-plan.md#edit-shared-funding), [remaining business JSON](implementation-plan.md#business-data-stored-as-json), publication, authorization and receipts.
- [Research evidence](implementation-evidence.md) records historical requirements and superseded designs.
- [Deferred work](../deferred.md) tracks deferred exchange and form designer features.
- [ADR 0003](adr-0003-portal-ui-and-shared-composition.md) records the approved Portal baseline, shared SFCs, and seeded dev journeys.
- [ADR 0004](adr-0004-record-identifiers.md) records PostgreSQL allocation and browser-only Sqid presentation.
- [ADR 0005](adr-0005-unified-portal-submission.md) records the shared final submission endpoint and where Portal will enforce cross-form prerequisites.
- [ADR 0006](adr-0006-shared-kysely-audit-runtime.md) defines the shared Kysely audit driver and adoption checks for Admin and Portal.
- [ADR 0007](adr-0007-common-authorization.md) defines the common grant evaluator and adoption checks.
