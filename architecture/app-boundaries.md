# App boundaries and static runtime

## Apps

- `admin/` and `portal/` each own their Nuxt config, Vue entry point, dev port, generated types, and `.output/public/` artifact.
- Each starts at `/` on its own origin; no implied route prefix, cross-app imports/calls, or shared application state. Both apps discover presentation-only Vue SFCs from `shared/components/`. The shared directory has no stores, fixtures, or app-to-app imports. Shared survey SFCs resolve the consuming app’s survey helpers through its Nuxt aliases.
- The root `vue` and `vue-router` development dependencies support Nuxt's workspace type-check tooling. They add no shared domain code or runtime calls between apps.

## Runtime and state

- Both apps use `ssr: false` and `nuxt generate`. The root build generates both sites. Visitors need only static hosting; Nuxt generation runs at build time.
- Portal scope is approved for local account, organization, agreement, funding, and submission journeys. The [Administration scope](admin-scope.md) owns the Admin journey, agency setup paths, delegation, and delivery status. No application server routes, databases, auth services, or integrations.
- [Portal navigation](portal-navigation.md) owns Portal route and direct-entry rules. The [Administration scope](admin-scope.md) owns the Admin routes. Dynamic routes require explicit generation entries or a static-host SPA fallback.
- Fixtures and persistence are app-owned. Portal Funding persists application drafts and submitted snapshots in browser storage with explicit reset and recovery. See [Portal state](portal-state.md). Administration uses its own persistence keys, Reset demo, and storage recovery. See [Administration state](admin-state.md).
- Backend ownership, real access controls, integration contracts, and production hosting remain undecided. Demo navigation/role selection provides no security guarantee.

## Agency setup and future GCS integration

- Manual agencies own their local funding setup, agreements, and context. Extension agencies use read-only simulated upstream catalogue and agreement records. Extension opportunities are read-only. Admin owns their form design. The fixtures also provide read-only internal organizations, claims, and forecasts for linked context.
- Portal organization IDs and internal GCS organization IDs identify distinct records. An explicit local link displays the committed upstream context. Admin and Portal each read their own fixtures and browser storage.
- The sibling `gcs-ssc` is a future extension or API integration point. A shared GCS database is outside the approved architecture. Future service contracts, production identities and cardinality, reconciliation, and real access enforcement require separate design.
- Static demo builds make no calls to the sibling or upstream systems. Fixtures simulate reads, and local persistence stores demo changes.
