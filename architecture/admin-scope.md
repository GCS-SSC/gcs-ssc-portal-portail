# Administration scope

The user approved Administration form development and explicit links between Portal organizations and internal GCS organizations on 2026-11-11. This amendment adds to the original [Portal scope](portal-scope.md). It preserves that plan's approved Portal requirements.

## Delivery status

- Administration now has app-owned Nuxt source for its GCDS shell, form library/editor/preview, organization linking, local persistence, and recovery. [Administration forms](admin-forms.md) and [Administration state](admin-state.md) record the implemented source contracts and limits.
- Source-bound behavior tests, GCDS contract checks, Nuxt type checking, static generation, and static-host checks have passed independently for both apps. The later Administration editor correction has its own compiled/static proof and accepted native journeys on its copied build; it does not replace the historical Admin artifact included in Portal review.
- Corrected native focus/cancellation and retained Administration journeys are accepted within the observed coverage. Warm Enter follows Save-induced summary focus; fresh-cold Enter uses public summary-focus setup before real Tab/Enter. Modified activations retain native href handling. Actual BFCache restoration and a Ctrl+Enter popup were not observed. Synthetic lifecycle probes and unchanged-source historical carryover remain separately labelled; acceptance is not a general readiness guarantee or full assistive-technology audit.
- The earlier temporary browser prototype is historical evidence. Its monthly-only Forecast limit does not describe the current Admin-owned runtime.

## Approved journeys

- Forms supports developing custom forms with stable identities, English and French authored content, local draft work, version history, immutable published revisions, and preview. The exact supported fields and controls follow the form runtime contract.
- Claim and Forecast are configurable field types inside a custom form. They do not define separate editors, pages, navigation categories, or subjects.
- If the demo exposes scoped bundles or templates, each contains an ordered list of form revisions and one assigned subject. A field type does not infer that subject.
- Organizations supports deliberately linking a Portal organization to a distinct internal GCS organization, changing that link, and removing it. Choosing a candidate does not save a link.
- For this demo, a Portal organization has zero or one GCS target. Several Portal organizations may link to the same GCS target. This demo default does not settle production cardinality.
- Linked GCS context uses deterministic, fictional, Administration-owned organizations, agreements, claims, and forecasts. Those source records remain read-only.
- Local form edits and organization links do not change the separate Portal demo, its fixtures, its storage, or its submissions.

## Implemented navigation and shell

- Administration owns its [Nuxt configuration](../admin/nuxt.config.ts), [default layout](../admin/app/layouts/default.vue), routes, fixtures, models, state, localization, component registration, and static output. Its origin starts at `/`; the `admin/` directory imposes no `/admin` URL prefix.
- `/` redirects to `/forms`. `/forms` supports search and local form creation; `/forms/:id` owns configuration, draft saves, publication history, and preview. `/organizations` supports search and link-state filtering; `/organizations/:id` owns link/change/unlink and committed read-only GCS context. Missing records have recovery destinations.
- The header exposes Forms and Organizations. [Locale handling](../admin/app/composables/useLocale.ts) reads `?lang=en|fr`, defaults to English, and preserves other query/hash data. Pages are keyed by pathname, so header-language changes retain the mounted record and unsaved work. Preview has a separate content-language choice.
- The client-only configuration lists seeded detail paths for generation. The static helper supplies `200.html` for browser-created application paths. Generated direct entry, reload, Back/Forward, mobile navigation, and focus still require built-artifact verification.
- The shell uses official GCDS 1.7.0 with local styles/fonts and public component APIs. Native dialogs implement task confirmation. Visible copy labels fictional records and local saves, publications, and links; there is no real sign-in or business-access grant.
- [Demo coordination](../admin/app/composables/useAdminDemo.ts) owns dirty-path confirmation, native-exit protection, Reset demo, and the reset generation. Feature stores retain their own domain state and handle storage recovery.

## Exclusions

- No real GCS database, connector, authentication service, application API, server route, external integration, or cross-app import or call.
- No writes to upstream organizations, agreements, claims, or forecasts. Their appearance as fictional context does not authorize source-record management.
- No agreement or funding authoring, reviewer controls, approval engine, payment actions, credential administration, or staff-management workflow in this amendment.
- No live publication or synchronization into Portal. A published Admin revision is a simulated local record.
- Production cardinality, durable shared identities, database ownership, service contracts, reconciliation, and real authorization remain separate design work. [App boundaries](app-boundaries.md) records that future relationship.

## Intended future shared GCS database

- The intended future architecture connects Portal and Administration through a shared GCS database, with durable Portal/internal-organization links and GCS-owned upstream agreement, claim, and forecast identities.
- Future server-side services must enforce access and lifecycle rules. Browser clients never receive database credentials or direct database access.
- The demo uses read-only fictional source records and local form/link state only. It adds no connection, synchronization, schema migration, service contract, or real permission enforcement. Production cardinality and shared ownership details remain undecided.

## Configured verification and completion

- [Admin package scripts](../admin/package.json) configure `bun run --cwd admin test`, `bun run --cwd admin check:gcds`, `bun run --cwd admin typecheck`, and `bun run --cwd admin build`. The last command runs `nuxt generate`. The GCDS checker inspects static tags, events, and literal enums; dynamic bindings and browser behavior remain outside that check.
- After generation, `bun admin/scripts/serve-static.ts` serves only Admin `.output/public` at `http://127.0.0.1:4174`; run `bun admin/scripts/check-static.ts` separately. `ADMIN_STATIC_PORT` changes the host port and `ADMIN_STATIC_ORIGIN` selects the matching checker origin. These source helpers do not prove a generated artifact until executed against it.
- Keep required architecture changes with source and retain the original Portal requirement history. Run configured type checks and static generation independently for both apps; [Verification](verification.md) owns the coordinated proof requirements.
- Drive the built Administration artifact on its own static host. Cover form configuration, saved versions, preview, link/change/unlink, dirty decisions, reset/recovery, both interface and preview languages, keyboard/focus, narrow layouts, direct entry, reload, and Back/Forward.
- Inspect console errors and failed requests. Verify that form and link actions perform no application API calls and do not read or write Portal state. Report source/artifact identities, executed checks, actual limits, and skipped or unavailable coverage.
