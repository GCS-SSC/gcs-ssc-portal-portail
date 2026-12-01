# Architecture

- Administration (`admin/`) and Portal (`portal/`) are independent static Nuxt 4 and Vue 3 Bun apps. The Portal rebuild includes simulated sign-in, Home, Agreements, Funding applications, Claim and Forecast workspace mockups, and a preview journey map. The Portal contracts below retain the approved scope and prior implementation details.
- Portal implementation follows the approved [Portal scope](portal-scope.md). The later [Administration scope](admin-scope.md) approves form development and explicit links between Portal organizations and internal GCS organizations, with read-only simulated GCS records. That document owns current delivery status.
- Sibling server implementations and product specifications are outside this demo's scope.

## Reading guide

- [Delivery status](delivery-status.md): last verified checks, partial latest browser coverage, and work stopped at wrap-up.
- [App boundaries](app-boundaries.md): ownership, static runtime, demo state.
- [Portal scope](portal-scope.md): approved journeys, delivery stages, and exclusions.
- [Administration scope](admin-scope.md): later approved form-development and organization-linking scope, with delivery status kept explicit.
- [Administration forms](admin-forms.md): local form configuration, versions, previews, and supported field types.
- [Administration state](admin-state.md): explicit organization links, read-only GCS fixtures, and app-local persistence.
- [Portal permissions](portal-permissions.md): membership, grants, and subject visibility.
- [Portal forms](portal-forms.md): survey provenance, configurable financial fields, and validation.
- [Portal lifecycle and state](portal-state.md): submission history, outcomes, snapshots, and storage recovery.
- [Portal navigation](portal-navigation.md): route ownership, organization context, and static entry.
- [Verification](verification.md): configured commands and required browser journeys.
- [Arena synthesis](arena-synthesis.md): signed-in UX selection, grafts, rejected patterns, and acceptance limits.
- [UI conventions](ui-conventions.md): composition, navigation, forms, localization, verification.
- [Repository README](../README.md): install, run, verify, generate.
- [Agent guide](../AGENTS.md): scope, workflow, mandatory architecture upkeep.
