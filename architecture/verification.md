# Verification

- The Portal Vite dev server accepts forwarded hostnames. Use `bun run dev:portal --public --port 3002` to listen on the forwarded port.
- The Admin Vite dev server accepts changing forwarded hostnames in development. Use `bun run dev:admin --public --port <port>` with the assigned forwarded port.

Administration and the Portal rebuild are active. Historical Portal commands and checks remain below with their verification requirements.

## Current commands
- Open the Funding section of the journey map and follow its example paths and state links. Check that preview saves and submissions leave existing application records intact and that closed or denied states expose no editable controls.

- Visually inspect changed interfaces in the rendered Portal at desktop and narrow widths. Check the full text of selected options, labels, and actions in both languages.

- On generated Portal, open both pages from the Funding submenu in English and French. Check keyboard operation and the current section on desktop and mobile. Verify that typing or clearing the keyword updates results immediately. Exercise filters, sort, detail sections and the return link. Start an application, trigger review errors, use correction links, save and reload a draft, then review and submit it. Reopen submitted answers from history, check closed access, then exercise storage recovery and Reset demo.
- Use `bun run --cwd portal test` for Funding fixtures and survey behavior. The historical Portal GCDS check and static-host scripts below are no longer present. Serve `portal/.output/public/` directly with a static file host.

- Open the Claim and Forecast withdrawal confirmations by direct URL and from the receipt. Verify that the dialog opens, Escape returns to the receipt, and confirmation displays the withdrawn status.

- Open Notifications from the top navigation. Verify that the badge matches the list and that sending a simulated reply removes only its request. Check both languages and narrow navigation.

- On generated Portal, open Forecasts from the agreement sidebar and the journey map. Exercise quarterly amounts, correction focus, project details, read-only access, resuming drafts with saved budget options, messages, revision, and withdrawal. Verify that the journey map retains agreement and language, links to Claim and Forecast states, and fits at 320px.

- On generated Portal, enter Claims from each seeded agreement and by direct URL. Exercise the floating selector, draft steps and review, read-only cases, request save/send/correction, cancel and confirm withdrawal, revision editing and comparison. Verify edited values, focus, locale switching, and 320px layout.

- On generated Portal, open each seeded agreement from the list and by direct URL. Exercise the seven Agreement detail previews, Work and Profile navigation, and simulated dialogs in English and French. Check keyboard focus, 320px layout, and the independent list preview.

- On generated Portal, exercise all four Agreements list preview options, direct preview links, return to the list from an unknown agreement link, Clear search, and the map link on Home and the absence of page-specific state choices there. Check locale preservation, keyboard selection, and that preview context does not change the demo identity on other pages.

- Portal type check and static generation use `bun run --cwd portal typecheck` and `bun run build:portal`. Serve `portal/.output/public/` on a static file host to exercise the English and French sign-in, unknown alias, keyboard submission, sign-out, and reset. Verify direct entry to Home and Agreements, filtering by title and reference, the empty result, and opening an agreement overview in both languages.

- Administration type check: `bun run --cwd admin typecheck`.
- Administration behavior tests: `bun run --cwd admin test`.
- Administration GCDS component contract check: `bun run --cwd admin check:gcds`.
- Administration static generation: `bun run --cwd admin build`.
- Run `bun run --cwd portal lint:currency` to check recognizable editable amount bindings and currency labels in Portal and shared Vue templates. The Portal test command also runs the check. Ordinary numeric and percentage fields remain separate. No general lint script is configured. Nuxt preview alone does not prove that a deployment works without an application server.

The GCDS check scans Admin and shared SFCs. It validates static component tags, custom event names, and literal enum values against installed metadata, accepting kebab attributes and camel properties. Dynamic components, event bindings, and enum bindings are counted as unverified. Only expanded, unescaped string unions are checked; aliases, mixed or numeric types, other props, and handler behavior remain unchecked. Built-static browser checks remain required.

- A coordinated common phase freezes both apps' source and the shared dependency/install epoch before the configured checks. Source guards and output copies are separate evidence; a passing command alone does not bind an artifact to source.
- The existing six-command continuation phase does not include Administration's additional behavior/component checks or copy its output. Coordinate and report those app-owned commands and Administration output proof separately when run.
- Later app-only corrections use their own frozen source, configured checks, copied output, and native proof. A newer Administration artifact does not replace an older Admin artifact already pinned inside Portal review. Report independent app acceptance and Portal panel results against their respective artifact identities; a common compiled pass does not merge those acceptance epochs.

## Administration static-host checks

- Generate Administration with `bun run --cwd admin build`.
- From the repository root, run `bun admin/scripts/serve-static.ts` to serve only generated files at `http://127.0.0.1:4174`, with `200.html` as the application-route fallback.
- Run `bun admin/scripts/check-static.ts` separately. It checks seeded form/organization entries, assets, browser-created route fallback, missing assets and rejected application writes.
- `ADMIN_STATIC_PORT` changes the server port; set the checker's `ADMIN_STATIC_ORIGIN` to the matching origin. Keep both apps' outputs and host proof independent.

## Admin journey checks

- Run the configured checks for both apps independently. Serve each generated output on its own static host.
- Open `/`, choose a demo person, and verify sign-in opens `/workspace`. Check sign-out and signed-out entry to a workspace route. Visit each route directly. Exercise reload, Back/Forward, and missing or inaccessible stream and opportunity contexts.
- Switch between the simulated root and agency administrators. Verify account grants and revocations, staff management, and the active tenant's records and actions.
- Complete manual funding setup, including agreements and related context. In the extension agency, inspect the read-only catalogue, opportunities, and agreements, then create a bilingual form section for the agreement's stream and author its forms. Author a separate form for an existing opportunity.
- Exercise Portal setup, the opportunity-scoped forms entry, organization link changes, and the Admin-owned journey preview. Confirm that publication and setup leave the separate Portal demo independent.
- Reload to check saved records and access. Exercise Reset, corrupt storage, and denied storage. Verify both languages where implemented, narrow layouts, keyboard and focus, console errors, and failed requests. Confirm that demo operations use local state and static assets.

## Designed forms

- In Admin, open **Community access project** by its seeded route. Verify adding fields, moving a field into a subsection and an upload into a repeat, editing all-or-any branches and field validation, bilingual preview and early exit, JSON import rejection and round-trip, and editor transfer across fictional personas.
- In Portal, drive the seeded designed-form paths through eligibility, branching, local save and resume, page validation, review, and receipt. Verify closed and upcoming windows, restricted organizations, and a form with save disabled. Try uploads by selecting a fictional file. Verify the receipt retains metadata and the active definition without file bytes.
- The [designer test scenarios](admin-form-designer-proposals.md#try-the-simulation) identify the fixtures. Continue to verify the dedicated Claim and Forecast journeys with their own fixtures.

## Previous Portal commands and static-host checks

- Portal type check: `bun run --cwd portal typecheck`.
- Portal GCDS component contract check: `bun run --cwd portal check:gcds`.
- Portal static generation: `bun run --cwd portal build`.
- Portal behavior tests: `bun run --cwd portal test`. The configured script uses Bun's native runner against `portal/tests/`.

- Generate Portal with `bun run --cwd portal build`.
- In one terminal, run `bun portal/scripts/serve-static.ts` from the repository root. It serves only static files at `http://127.0.0.1:4173`, with `200.html` as the application-route fallback.
- In another terminal, run `bun portal/scripts/check-static.ts`. It checks generated seed entries, referenced assets, browser-created route fallback, missing-asset responses, and rejection of application writes.
- `PORTAL_STATIC_PORT` changes the host port; set the checker's `PORTAL_STATIC_ORIGIN` to the matching origin. These scripts verify Portal only. Serve and verify Administration's independent output separately.

## Required behavior checks

- Unit tests cover permission combinations, form validation and branching, exact financial totals, monthly and quarterly fields, lifecycle transitions, independent outcomes, and persistence recovery.
- Built-static browser journeys cover registration, local invitation acceptance, organization isolation, scoped permissions, draft/resume, application and financial submission, follow-up, permitted withdrawal, and blocked withdrawal after review starts.
- Administration journeys follow [its approved scope](admin-scope.md), [forms contract](admin-forms.md), and [state contract](admin-state.md): local form development/version/preview, explicit Portal/internal-organization link/change/unlink, read-only simulated upstream records, local save/reload/Reset recovery, both languages and keyboard access.
- Inspect both languages, keyboard and focus, narrow financial layouts, read-only submitted history, reset, seeded direct entry, and browser-created record reload.
- Check serialized people and invitations after registration, invitation acceptance, and reload: IDs and names persist; addresses and derived aliases do not. Exercise same-key legacy identity migration, unchanged business snapshots, unrelated storage retention, and the explicit denied-rewrite warning.
- Switch languages with the actual header control while ordinary, financial, and response edits are unsaved. Preserve the record, organization, values, and current document.
- Press Enter in search and editable GCDS inputs. Search must not navigate or write storage; draft Enter must save once, retain raw values, and remain Draft. Inspect timestamped console entries as well as uncaught errors.
- Check French monthly review at 320px as well as 390px financial entry and history. Headings, actions, full budget labels, and amounts must fit without document overflow.
- Exercise dirty, saved, Cancel, and Confirm cases for header navigation, sign-out, Reset, and native exits. Cancellation retains the active person and edits; explicit Reset confirmation must not be contradicted by a second discard prompt. Verify mobile menu closure and visible destination focus.
- Inspect console errors and failed requests. Confirm that application operations do not call application APIs. Record expected canceled navigation separately from unexpected failures.
- Check generated HTML and SPA fallback behavior under a static file host. Serve each app's output independently.
- Pure survey tests cover feedback defaults/options/first-detail provenance, the healthy group owner, value-based financial source reconciliation, exact nested/Claim/Forecast identities, residual/aggregate fallbacks, multiple corrections on one Select, and 24 serialized blanks versus a raw empty answer. Currency presentation tests retain canonical limits, exact cents, raw drafts and snapshots; date model and rule compatibility remains covered by historical tests.
- Actual local-index journeys use Review's mounted form H3s and preserve normal Edit/Previous/Continue H2 focus. In both languages at desktop, 390px and 320px, activate specific ordinary/repeated/financial links, every blank period, and honest group/H2 fallbacks. Inspect same-tree link names, actual native focus, visible labels/errors, 44px anchor rectangles, natural clearing, native Enter and unchanged saves/snapshots.
- Label public-DOM timing/cancellation instrumentation separately from user journeys. Probe delayed/disabled/disconnected native controls, timeout, supersession, unsaved definition/answer and context/access changes, user focus departure, and synchronous focus handlers. Observe beyond the deadline for late focus/scroll/status. Instrumentation adds no production fixture or private SDK call and does not establish full AT speech or completion rates. Registered-host/root removal and semantic/context loss must cancel without fallback. Only a native-unavailable condition under still-current semantic context may use the genuine group/H2 and localized status; stale native nodes and healthy fields are never fallback targets.
- Compare the accepted logo source, public SVG, generated SVG and static HTTP response bytes in the same artifact phase. Keep independent logo-judging evidence separate from the Portal UX panel.

These are completion requirements, not a record of passed checks. Delivery reports must name executed checks and any unavailable or skipped coverage.

## Iterative UX acceptance

The signed-in [arena comparison](arena-synthesis.md) selects a design direction. Integration checks and iterative UX acceptance are separate gates.

- Freeze source and comparable English/French desktop and narrow-screen evidence before each independent review round.
- Evaluate task outcomes separately from visual scores. Required journeys and accessibility failures cannot be excused by average aesthetic scores.
- Five independent judges score typography, hierarchy, spacing and density, color and contrast, iconography, consistency and polish, clarity, and GCDS adherence. The weighted composite excludes their separate Overall score.
- Acceptance requires all automated and browser gates, at least four of five approvals, at least four scores of GCDS ≥9 and Overall ≥8, a median composite ≥85, and at least four composites ≥80. An accepting judge must not score another weighted category below 7.
- If only three judges are available, all three must approve and meet the GCDS and Overall thresholds. Reducing the panel needs an explicit availability reason.
- Later review prompts retain the original brief, prior findings, fixes, and unresolved objections. Reviews are independent but informed; do not describe later rounds as blind.
- Record concrete improvements and regressions between rounds. Do not claim these acceptance thresholds have passed until the integrated evidence establishes them.
- Keep round scores, gate results, source/build identities, and acceptance decisions in the delivery evidence report. The contracts here describe the process rather than a mutable current review status.
