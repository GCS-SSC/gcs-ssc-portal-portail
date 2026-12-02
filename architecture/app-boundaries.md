# App boundaries and runtime

## Apps

- `admin/` and `portal/` each own their Nuxt config, Vue entry point, dev port, generated types, and `.output/public/` artifact.
- Each starts at `/` on its own origin; no implied route prefix, cross-app imports/calls, or shared application state. Both apps discover presentation-only Vue SFCs from `shared/components/`. The shared directory has no stores, fixtures, or app-to-app imports. Both apps import the browser-safe [forms package](../packages/forms/README.md) for survey definitions, authoring and rendering.
- The root `vue` and `vue-router` development dependencies support Nuxt's workspace type-check tooling. They add no shared domain code or runtime calls between apps.

## Production runtime

- Admin owns business configuration and connects to the Admin database and scoped Portal publication and export roles. Portal owns organization and applicant records and connects only to the Portal database. Each server uses its own Better Auth session.
- The fresh GCS extension uses the scoped Admin API and the public SDK. See the [implementation plan](implementation-plan.md), [runtime setup](production-runtime.md), and [deferred host capabilities](../deferred.md).

## Static demo runtime and state

- Both apps use `ssr: false` and `nuxt generate`. The root build generates both sites. Visitors need only static hosting; Nuxt generation runs at build time.
- Portal scope is approved for local account, organization, agreement, funding, and submission journeys. The [Administration scope](admin-scope.md) owns the Admin journey, agency setup paths, delegation, and delivery status. No application server routes, databases, auth services, or integrations.
- [Portal navigation](portal-navigation.md) owns Portal route and direct-entry rules. The [Administration scope](admin-scope.md) owns the Admin routes. Dynamic routes require explicit generation entries or a static-host SPA fallback.
- Fixtures and persistence are app-owned. Portal Funding persists application drafts and submitted snapshots in browser storage with explicit reset and recovery. See [Portal state](portal-state.md). Administration uses its own persistence keys, Reset demo, and storage recovery. See [Administration state](admin-state.md).
- Demo navigation and role selection simulate access. Production routes enforce their own policies through the authorization workspace.

## Demo agency setup

- Manual agencies own their local funding setup, agreements, and context. Extension agencies use read-only simulated upstream catalogue and agreement records. Extension opportunities are read-only. Admin owns their form design. The fixtures also provide read-only internal organizations, claims, and forecasts for linked context.
- Portal organization IDs and internal GCS organization IDs identify distinct records. An explicit local link displays the committed upstream context. Admin and Portal each read their own fixtures and browser storage.
- Static demo builds make no calls to the sibling or upstream systems. Fixtures simulate reads, and local persistence stores demo changes.

## Record identifiers in the UI

Use the shared record-ID package for displayed IDs and browser routes. Both surfaces use a single uppercase entity prefix followed by a hyphen and an uppercase Sqid body, such as `C-<sqid>` for claims and `F-<sqid>` for forecasts. The body uses the alphabet `ACDEFHJKMNPQRTUVWXY34679` with a five-character minimum. Sequential numeric IDs start short and grow as needed. String IDs are reversible and may need longer bodies. Decode using the expected entity kind. Previous browser formats are retired.

Decode at the browser route boundary before resolving records. Keep database identities, API and extension payloads, invitation tokens, revision numbers, and business reference labels in their existing formats. Sqids provide a presentation format. The owning authorization guards still control record access.

Use small numeric IDs for seeded records in both demo modes so the displayed Sqid bodies start at five characters. Form field keys and workflow state names serve their authored contracts. Browser demos start with fresh storage for this seed revision. Provision fresh PostgreSQL demo databases to load the revised fixtures.

The `local/record-id-presentation` rule checks direct destinations in Vue `to` and `href` attributes and calls to `navigateTo`, `router.push`, and `router.replace`. It checks recognizable record paths and query keys in strings, template strings, and concatenations. Inline route objects receive the same path check. Their inline query fields use the codec's query-key list, including `section` when the path is explicitly `/forms`. The rule also checks inline params for the known agreement, form, funding, and organization detail route names. Explicit record fields accept a direct `routeRecordId` call with the matching literal kind or an empty value.

The rule covers direct syntax. Aliases, dynamic computed keys, spreads, separately constructed objects, and runtime values need behavior tests. The visible-ID check covers bare named fields in Vue text interpolation.

The Sqid codec packs text in six-byte chunks. A leading sentinel in each chunk preserves zero bytes and the final chunk length. Decoding checks the expected entity and re-encodes the result to reject alternate representations.
