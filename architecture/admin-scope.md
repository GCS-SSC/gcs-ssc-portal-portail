# Administration scope

## Seeded development sign-in

- A signed-out developer opens Administration at `/` and uses the bilingual GC Design Select above the existing credentials. The picker stages the root administrator, agency administrator, editor, or viewer. Sign in creates a Better Auth session and opens the Home agency picker. Sign out returns to sign-in.
- The three staff accounts have grants on Community Access Agency. The viewer can read the catalogue. Both the editor and agency administrator can change agency records under the current server policy. Staff provisioning and grant management require root access.
- Editing credentials returns to manual entry. A failed sign-in keeps the form and focuses the error. Selecting a persona again restores the seeded credentials. Reload restores the root prefill. Production sign-in uses manual credentials.
- Verify role-scoped reads and denials, retry, sign-out, and French keyboard selection on a narrow viewport. Existing authorization unit tests own the underlying policy.

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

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
| `/home` | Choose an authorized funding agency. |
| `/access` | Inspect and manage simulated delegation at the appropriate tenant or agency scope. |
| `/funding` | Set up manual funding and agreement context, or inspect the read-only upstream catalogue, opportunities, and agreements. |
| `/portal-setup` | Edit a manual agency's bilingual Portal profile or review the extension-provided profile. |
| `/forms?opportunity=<id>` | Open forms for the selected opportunity with its context preserved. |
| `/forms?stream=<id>` | Name bilingual sections for the stream and add its agreement forms. |
| `/forms/:id` | Configure, preview, import and export form definitions, simulate editing handoff, and publish local revisions. |
| `/organizations` | Find Portal organizations and manage explicit links to internal GCS organizations in the seeded manual agency. |

Admin serves these paths at its own origin root. Use the [UI conventions](ui-conventions.md) for the shell and feedback. Preserve record and opportunity context across language changes. Direct entry, invalid or inaccessible context, reload, and Back/Forward need built-static proof.

## Integration boundary

The sibling `gcs-ssc` is a future extension or API integration point. The static demo uses app-owned fixtures and browser state, with static file hosting as its only runtime dependency. Production service contracts, authorization, identity mapping, and reconciliation are separate design work. Reviewer controls, approval engines, payment actions, credential administration, and live publication are outside the static demo. [App boundaries](app-boundaries.md) owns the integration boundary.

## Delivery status

The static Admin app implements the routes and demo journeys above. [Delivery evidence](delivery-status.md) records the automated and browser coverage for this build.

### Workspace

- The Admin shell displays the signed-in demo person in the footer demo strip. Sign-out follows the discard guard before clearing the persona. Signed-out workspace entries lead to the person picker. Direct workspace links work within the signed-in tab.
- Root navigation offers Workspace and Access. Agency navigation also offers Portal setup, Funding, and Forms. Organizations appears only for the seeded manual agency. The [Home page](../admin/app/pages/home.vue) names the active role and, at agency scope, the agency and its source. Reset returns to the workspace and restores the starting context through the shared demo reset.
- [Prerender configuration](../admin/nuxt.config.ts) registers the new top-level Admin paths, including Portal setup and seeded extension form details. The shell is available in English and French.

### Prior Admin evidence

- The prior Admin build had app-owned Nuxt source for its GCDS shell, form library/editor/preview, organization linking, local persistence, and recovery. [Administration forms](admin-forms.md) and [Administration state](admin-state.md) record the implemented source contracts and limits.
- Source-bound behavior tests, GCDS contract checks, Nuxt type checking, static generation, and static-host checks have passed independently for both apps. The later Administration editor correction has its own compiled/static proof and accepted native journeys on its copied build; it does not replace the historical Admin artifact included in Portal review.
- Corrected native focus/cancellation and retained Administration journeys are accepted within the observed coverage. Warm Enter follows Save-induced summary focus; fresh-cold Enter uses public summary-focus setup before real Tab/Enter. Modified activations retain native href handling. Actual BFCache restoration and a Ctrl+Enter popup were not observed. Synthetic lifecycle probes and unchanged-source historical carryover remain separately labelled; acceptance is not a general readiness guarantee or full assistive-technology audit.
- The earlier temporary browser prototype is historical evidence. Its monthly-only Forecast limit does not describe the current Admin-owned runtime.

### Prior navigation and shell

The following describes the earlier Admin build and its source contracts.

- Administration owns its [Nuxt configuration](../admin/nuxt.config.ts), default layout, routes, fixtures, models, state, localization, component registration, and static output. Its origin starts at `/`; the `admin/` directory imposes no `/admin` URL prefix.
- The prior build redirected `/` to `/forms`. `/forms` supports search and local form creation; `/forms/:id` owns configuration, draft saves, publication history, and preview. `/organizations` supports search and link-state filtering; `/organizations/:id` owns link/change/unlink and committed read-only GCS context. Missing records have recovery destinations.
- The header exposes Forms and Organizations. [Locale handling](../admin/app/composables/useLocale.ts) reads the `/en` or `/fr` page prefix and preserves query and fragment data. Pages are keyed by the canonical path, so switching language keeps the same record and unsaved work. Preview has a separate content-language choice.
- The client-only configuration lists seeded detail paths for generation. The static helper supplies `200.html` for browser-created application paths. Generated direct entry, reload, Back/Forward, mobile navigation, and focus still require built-artifact verification.
- The shell uses official GCDS 1.7.0 with local styles/fonts and public component APIs. Native dialogs implement task confirmation. Visible copy labels fictional records and local saves, publications, and links; there is no real sign-in or business-access grant.
- Demo coordination owns dirty-path confirmation, native-exit protection, Reset demo, and the reset generation. Feature stores retain their own domain state and handle storage recovery.

## Verification

[Verification](verification.md) owns the commands and browser checks for this scope. [Delivery status](delivery-status.md) records results and their limits.

## Production Access workspace

The request to combine current Portal conventions with the old back office establishes a record list and focused task views for root administrators.

- Enter at Access with an authenticated root session. The default Agencies view lists records and links to Create funding agency. Accounts, Agency roles, and Extension API keys are separate selections in the shared Portal work navigation.
- Section links encode the selection in the URL. Direct entry, reload, and browser history recover that selection. Unknown selections show Agencies. The current section is announced and navigation moves focus to its heading.
- Enter Create funding agency from the list, submit bilingual names and source, then see the saved agency and confirmation on the list. Invalid input or a failed write stays in the form for correction and retry. Cancel discards the draft and returns to the list. A reload starts a fresh draft.
- Accounts, role changes, and key issuance and revocation retain their existing inputs, persistence, feedback, and authorization. An extension agency’s key link opens its named workspace and preselects that agency for issuance. An invalid, raw, wrong-kind, or unavailable agency reference shows an error and a return link. A staff account created in this visit is preselected when moving to Agency roles. Non-root sessions cannot enter the workspace.
- Audit and Access Log expose local links to both existing views using the same navigation component. Existing server journeys cover persistence and authorization. Browser coverage exercises section links, direct entry, cancellation, and return from successful creation. This presentation change adds no server decisions or data contracts.

## Production agency selection

The requested Admin home replaces Workspace. After sign-in, staff land on Home and see cards for their authorized funding agencies. Opening a card takes them to that agency's Funding catalogue and sets its reference in the URL. A user with no agencies sees an empty state. Root administration stays available from the Administration menu.

Funding pages require an explicit authorized agency reference. Direct entry with a valid reference restores that agency, while missing or invalid references offer a path back to Home. The header search slot displays the selected agency’s full name on desktop and acronym on mobile in a bordered label beside a Change link to Home. Choosing a different card starts a separate agency context. The picker and header change no business data.

Each agency has a shared acronym of 1 to 24 characters and a full name in each interface language. Root administrators provide the acronym when creating an agency. The Admin profile returns it to authorized users. A migration initializes existing acronyms from the English name. The cards link on the acronym, show the localized full name below it, and label the source Manual or Extension. Cards share a height and wrap long names at narrow widths. Extension identifies the integration mode and can represent sources other than GCS.
