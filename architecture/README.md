# Architecture

- Administration (`admin/`) and Portal (`portal/`) are independently built Nuxt 4 and Vue 3 Bun apps. The existing static demos keep their own fixtures, journeys and verification. The production implementation adds separately built server runtimes.
- Portal implementation follows the approved [Portal scope](portal-scope.md). The [Administration scope](admin-scope.md) owns the approved Admin journey, routes, and delivery status.
- The [app boundaries](app-boundaries.md) describe database and runtime ownership. The fresh GCS connector uses the public SDK and scoped Admin integration API.

## Reading guide

- [Delivery status](delivery-status.md): historical checks, browser coverage, and pending Admin verification.
- [App boundaries](app-boundaries.md): ownership, static runtime, demo state.
- [Portal scope](portal-scope.md): approved journeys, delivery stages, and exclusions.
- [Administration scope](admin-scope.md): approved agency setup, delegation, forms, organization links, and routes.
- [Administration funding](admin-funding.md) covers the catalogue, agreement context, source records, and local edits.
- [Forms package](../packages/forms/README.md) documents the reusable builder, renderer, JSON utilities and Vue integration.
- [Administration forms](admin-forms.md): local form configuration, versions, previews, and supported field types.
- [Administration form designer proposals](admin-form-designer-proposals.md) records simulation decisions, test scenarios, and deferred items.
- [Administration state](admin-state.md): agency and access state, organization links, and app-local persistence.
- [Portal permissions](portal-permissions.md): membership, grants, and subject visibility.
- [Portal forms](portal-forms.md): survey provenance, configurable financial fields, and validation.
- [Portal lifecycle and state](portal-state.md): submission history, outcomes, snapshots, and storage recovery.
- [Portal navigation](portal-navigation.md): route ownership, organization context, and static entry.
- [Verification](verification.md): configured commands and required browser journeys.
- [Arena synthesis](arena-synthesis.md): signed-in UX selection, grafts, rejected patterns, and acceptance limits.
- [UI conventions](ui-conventions.md): composition, navigation, forms, localization, verification.
- [Repository README](../README.md): install, run, verify, generate.
- [Agent guide](../AGENTS.md): scope, workflow, mandatory architecture upkeep.

## Production

- [Production runtime](production-runtime.md) owns server setup, database roles, migrations, and commands.
- [Implementation plan](implementation-plan.md) covers the two databases, Admin integration API, fresh GCS-SSC extension, delivery phases, documentation and lint gates.
- [Editable architecture diagram](implementation-diagram.html) shows data ownership and exchange. Export review edits as JSON to share them.
- [Research evidence](implementation-evidence.md) records the T3 coverage, legacy designs and current GCS financial contracts.
- [Deferred work](../deferred.md) tracks the next GCS host capabilities and remaining form designer parity features.
