# Administration scope

The approved Administration demo adds agency setup, delegated access, funding, and Portal setup to the form development and organization linking approved on 2026-11-11. The [Portal scope](portal-scope.md) continues to govern the independent Portal app.

## Approved journey

Build the Admin journey using the Portal's demo pattern: a simulated persona enters the app, completes tasks in a selected context, and can inspect the journey in a preview. Admin owns its shell, routes, fixtures, state, and static artifact.

- Each funding organization is a tenant. The root persona creates funding organizations and delegates agency administration across tenants. Agency administrators manage staff within their own agency. Persona and agency changes update the available tasks and records. These controls simulate delegation with fictional identities.
- The manual agency journey starts with bilingual program names and descriptions, then bilingual streams. Configure stream cost categories, line items, and outcomes before setting up agreements. Each agreement has its own costs, subsections, line items, and activities linked to stream outcomes. Create opportunities under the stream, design opportunity forms, then add forms to bilingual agreement-form sections.
- For an extension agency, Admin reads a simulated upstream catalogue, opportunities, and agreements. The upstream records remain read-only in the demo.
- In either pathway, an agency administrator can design forms for a funding opportunity or add forms to locally authored sections for an agreement's stream. Each section has its own English and French names.
- Portal setup captures agency configuration locally. The Admin journey preview shows the resulting experience using Admin-owned data and controls. Publication is simulated, and the independent Portal reads its own fixtures and storage.
- Forms retain stable identities, English and French authored content, local drafts, immutable published revisions, and preview. The simulated designer also supports structured fields, pages and branching, JSON transfer, one active editor, and local respondent settings. See [Administration forms](admin-forms.md). Claim and Forecast are configurable field types. If a bundle or template is exposed, it assigns one subject to an ordered list of pinned revisions. The field type never determines the subject.
- Organizations retains explicit link, change, and unlink actions between distinct Portal and internal GCS organization identities. Selection is unsaved until confirmation. A Portal organization may have one GCS target, and several Portal organizations may share that target. Committed links reveal fictional read-only GCS context.
- Persist saved demo changes within Admin. **Reset demo** restores the seeded agencies, access, and demo records. Unavailable or corrupt storage has a visible recovery path. See [Administration state](admin-state.md).

## Admin routes

| Route | Task |
| --- | --- |
| `/` | Choose a demo person and sign in to Administration. |
| `/workspace` | Enter the Admin journey and see the active persona, agency, and available tasks. |
| `/access` | Inspect and manage simulated delegation at the appropriate tenant or agency scope. |
| `/funding` | Set up manual funding and agreement context, or inspect the read-only upstream catalogue, opportunities, and agreements. |
| `/portal-setup` | Edit a manual agency's bilingual Portal profile or review the extension-provided profile. |
| `/forms?opportunity=<id>` | Open forms for the selected opportunity with its context preserved. |
| `/forms?stream=<id>` | Name bilingual sections for the stream and add its agreement forms. |
| `/forms/:id` | Configure, preview, import and export form definitions, simulate editing handoff, and publish local revisions. |
| `/organizations` | Find Portal organizations and manage explicit links to internal GCS organizations in the seeded manual agency. |
| `/preview/journey` | Preview the Admin-owned journey. |

Admin serves these paths at its own origin root. Use the [UI conventions](ui-conventions.md) for the shell and feedback. Preserve record and opportunity context across language changes. Direct entry, invalid or inaccessible context, reload, and Back/Forward need built-static proof.

## Integration boundary

The sibling `gcs-ssc` is a future extension or API integration point. The static demo uses app-owned fixtures and browser state, with static file hosting as its only runtime dependency. Production service contracts, authorization, identity mapping, and reconciliation are separate design work. Reviewer controls, approval engines, payment actions, credential administration, and live publication are outside the static demo. [App boundaries](app-boundaries.md) owns the integration boundary.

## Delivery status

The static Admin app implements the routes and demo journeys above. [Delivery evidence](delivery-status.md) records the automated and browser coverage for this build.

### Workspace and journey map

- The [Admin shell](../admin/app/layouts/default.vue) displays the signed-in demo person in the footer demo strip. Sign-out follows the discard guard before clearing the persona. Signed-out workspace entries lead to the person picker. Direct workspace links work within the signed-in tab.
- Root navigation offers Workspace, Access, and Journey map. Agency navigation also offers Portal setup, Funding, and Forms. Organizations appears only for the seeded manual agency. The [workspace](../admin/app/pages/workspace.vue) names the active role and, at agency scope, the agency and its source. Reset returns to the workspace and restores the starting context through the shared demo reset.
- The [journey map](../admin/app/pages/preview/journey.vue) shows root setup, manual and extension pathways, and simulated Portal outcomes. Links follow the active role and source. Both paths include Portal setup, agreement streams with bilingual form sections, and the separate opportunity application form path. The map uses ordered lists and CSS connectors because GCDS has no branching journey component.
- [Prerender configuration](../admin/nuxt.config.ts) registers the new top-level Admin paths, including Portal setup, the journey map, and the seeded extension form details. The shell and map are available in English and French.

### Prior Admin evidence

- The prior Admin build had app-owned Nuxt source for its GCDS shell, form library/editor/preview, organization linking, local persistence, and recovery. [Administration forms](admin-forms.md) and [Administration state](admin-state.md) record the implemented source contracts and limits.
- Source-bound behavior tests, GCDS contract checks, Nuxt type checking, static generation, and static-host checks have passed independently for both apps. The later Administration editor correction has its own compiled/static proof and accepted native journeys on its copied build; it does not replace the historical Admin artifact included in Portal review.
- Corrected native focus/cancellation and retained Administration journeys are accepted within the observed coverage. Warm Enter follows Save-induced summary focus; fresh-cold Enter uses public summary-focus setup before real Tab/Enter. Modified activations retain native href handling. Actual BFCache restoration and a Ctrl+Enter popup were not observed. Synthetic lifecycle probes and unchanged-source historical carryover remain separately labelled; acceptance is not a general readiness guarantee or full assistive-technology audit.
- The earlier temporary browser prototype is historical evidence. Its monthly-only Forecast limit does not describe the current Admin-owned runtime.

### Prior navigation and shell

The following describes the earlier Admin build and its source contracts.

- Administration owns its [Nuxt configuration](../admin/nuxt.config.ts), [default layout](../admin/app/layouts/default.vue), routes, fixtures, models, state, localization, component registration, and static output. Its origin starts at `/`; the `admin/` directory imposes no `/admin` URL prefix.
- The prior build redirected `/` to `/forms`. `/forms` supports search and local form creation; `/forms/:id` owns configuration, draft saves, publication history, and preview. `/organizations` supports search and link-state filtering; `/organizations/:id` owns link/change/unlink and committed read-only GCS context. Missing records have recovery destinations.
- The header exposes Forms and Organizations. [Locale handling](../admin/app/composables/useLocale.ts) reads `?lang=en|fr`, defaults to English, and preserves other query/hash data. Pages are keyed by pathname, so header-language changes retain the mounted record and unsaved work. Preview has a separate content-language choice.
- The client-only configuration lists seeded detail paths for generation. The static helper supplies `200.html` for browser-created application paths. Generated direct entry, reload, Back/Forward, mobile navigation, and focus still require built-artifact verification.
- The shell uses official GCDS 1.7.0 with local styles/fonts and public component APIs. Native dialogs implement task confirmation. Visible copy labels fictional records and local saves, publications, and links; there is no real sign-in or business-access grant.
- [Demo coordination](../admin/app/composables/useAdminDemo.ts) owns dirty-path confirmation, native-exit protection, Reset demo, and the reset generation. Feature stores retain their own domain state and handle storage recovery.

## Verification

[Verification](verification.md) owns the commands and browser checks for this scope. [Delivery status](delivery-status.md) records results and their limits.
