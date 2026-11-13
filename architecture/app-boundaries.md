# App boundaries and static runtime

## Apps

- `admin/`: internal Administration; `portal/`: external Portal. Each owns its Nuxt config, Vue entry point, dev port, generated types, and `.output/public/` artifact.
- Each starts at `/` on its own origin; no implied route prefix, cross-app imports/calls, or shared runtime package.
- The root `vue-router` development dependency supports Nuxt's workspace type-check tooling. It adds no shared domain code or runtime calls between apps.

## Runtime and state

- Both use `ssr: false` and `nuxt generate`; root build generates both sites. Visitors need only static hosting; Nuxt generation runs at build time.
- Portal scope is approved for local account, organization, agreement, funding, and submission journeys. The later [Administration scope](admin-scope.md) adds form development and Portal-organization/internal-GCS-organization linking and owns its delivery status. No application server routes, databases, auth services, or integrations.
- [Portal navigation](portal-navigation.md) owns route and direct-entry rules. Dynamic routes require explicit generation entries or a static-host SPA fallback.
- Fixtures and persistence are app-owned. Portal browser persistence supports draft/resume and local organization changes, with explicit reset and recovery in [Portal state](portal-state.md). Administration forms and organization links use their own local persistence keys, Reset demo, and corrupt/unavailable-storage recovery as recorded in [Administration state](admin-state.md).
- Backend ownership, real access controls, integration contracts, and production hosting remain undecided. Demo navigation/role selection provides no security guarantee.

## Simulated upstream GCS relationship

- The later approved Administration scope treats GCS as the upstream source of internal organizations, agreements, claims, and forecasts. This static phase represents those records as deterministic, read-only, Administration-owned fixtures. Form development and explicit links between a Portal organization and an internal GCS organization are local demo changes.
- A local organization link is a simulated association, not a connection, synchronization job, or grant of business access. Neither app imports or calls the other, reads its browser storage, or changes upstream agreement, claim, or forecast records.
- Claim and Forecast remain configurable field types inside custom forms. Read-only upstream claim and forecast records do not create separate form editors or field-type-based navigation.

## Future GCS database relationship

- The intended future architecture connects Portal and Administration through a shared GCS database. Portal organization IDs and internal GCS organization IDs remain distinct, joined by an explicit durable relation. GCS owns upstream internal organization, agreement, claim, and forecast records.
- Production cardinality, shared identities, and ownership for memberships, grants, opportunities, form definitions, and submission history still require design.
- Future server-side services must enforce permissions and lifecycle rules before reading or changing that database. Browser clients must never receive database credentials or direct database access.
- This phase defines browser-safe domain models only. It adds no database connector, extension, HTTP interface, migration, or synchronization process. The production schema and service contracts require separate design and approval.
