# Delivery status archive

This page records checks against retired static builds. All references to fixtures, generated pages, browser storage, pending checks and “latest” results below refer to those builds. For the current manual apps, see the [implementation plan](implementation-plan.md), [PostgreSQL runtime](production-runtime.md) and [verification commands and journeys](verification.md).

## Simulated form designer and respondent journeys

- Admin and Portal passed independent Nuxt type checks, configured tests, and static generation. Admin passed its GCDS and static-host checks.
- On generated Admin files, Chromium covered page, section, and subsection editing, placing an upload in a repeat, compound branching, validation rules, bilingual preview, JSON transfer and reload, organization type persistence, editor handoff, and corrupt-storage recovery. Checks included keyboard activation, French, and a 390px viewport.
- On generated Portal files, Chromium covered funding and agreement form entry, page validation, resume after reload, audience restrictions, closed and upcoming forms, early exits, conditional sections, localized input, nested upload metadata, attestation, review, confirmation, corrupt-storage recovery, and receipt snapshots. The browser journeys ran at 390px and recorded no console errors or failed resources.
- [Designer test scenarios](admin-form-designer-proposals.md#try-the-simulation) identify the fixtures. The dedicated financial submission journeys were outside this browser run.

## Admin workflow and shared design update

- Admin sign-in, program and stream setup, agreement context, opportunity forms, and bilingual stream sections were exercised on the generated static app. The browser check covered activity-to-outcome links and reload, both sign-in languages, the French journey at 320px, and the demo persona in the footer.
- Both generated sign-in screens use the shared form, menu, and account action. Chromium compared computed fonts and horizontal alignment at 1280px and 320px, and vertical alignment at 1280px. Both apps passed type checking, tests, and static generation.

The Portal rebuild implements bilingual simulated sign-in, Home, and Agreements, including agreement search and separate Agreement Work and Profile mock views with access and empty-state previews. Home and Agreements use fictional page data. The selected sign-in identity stays in memory. The previous Portal journeys and checks are recorded below for reference.

## Administration tenant demo verification

The [Administration scope](admin-scope.md) adds tenant and agency delegation, manual and extension setup, funding, Portal setup, and bilingual agreement-stream form sections.

- Both apps passed configured tests, independent Nuxt type checks, and static generation. Admin passed 64 tests, the GCDS component contract check, and 355 static-host assertions. Portal passed its two configured tests and the currency lint within its test command.
- Chromium on the generated Admin artifact covered agency creation, delegation and revocation, staff creation, tenant isolation, manual Portal profile validation and reload, and dismissed dirty persona switching. It covered manual funding from program through agreement budget line item, exact cents, and Back/Forward. It also covered read-only extension context, local opportunity form creation, bilingual agreement-stream section and form creation, reload, locale switching, and direct section return focus.
- Admin coverage included French routes at 320px, corrupt access recovery, denied Portal-profile saves, Reset demo, and access to the existing manual organization detail. The primary run recorded no browser errors, failed requests, external requests, or application API requests. Existing form designer variants and the full organization link journey were outside this browser pass.
- Portal's generated static artifact passed direct-entry smoke checks for sign-in, Agreements, and the French journey map. Portal source was unchanged. The results below retain their original scope.

## Funding mockup

- The Portal Funding catalogue and seeded details link to a schema-v6 application editor, draft save, review, simulated receipt and read-only history. Saved funding applications persist in the browser and belong to the current demo person. Closed calls block new applications.
- The browser check ran against the generated files. It covered English search, filtering, sorting, details, keyboard correction, calculated text, date and repeat input, attachment metadata, save and reload, submission, closed history, and French structured fields, recovery and reset at 320–375px. It recorded no console errors or failed resource loads.
- Claim and Forecast remain configurable renderer fields. Their controls were outside this Funding browser run.

Last historical configured-check verification: 2026-11-13. Earlier browser evidence retains the limits below.

## Repository publication checks

The initial private-repository publication check reran all eight configured commands: tests, GCDS checks, typechecks, and static generation independently for both apps. Portal passed 156 tests; Administration passed 51. Static file hosts passed Portal's 128 checks and Administration's 178 checks. The selected circle logo matched its source, public asset, generated asset, and HTTP response bytes.

This publication pass did not repeat the full browser journeys. The browser-coverage limits below remain in effect. Generated output, `dist` symlinks, dependencies, local audit/report files, caches, and environment files are excluded from the repository.

## Official logo update

The official Portal logo and favicon now use the GCDS red palette. The original blue logo is retained as a named public variant. Both apps passed typechecks and static generation for this asset change; their static-host scripts passed 128 Portal checks and 178 Administration checks. Both logo variants matched source, public, generated, and HTTP bytes. A built-static browser check confirmed the default favicon href, successful SVG parsing and image decoding for both variants, and no failed resources or console entries during that targeted check. Full application journeys were not rerun for this asset change.

## Previously implemented scope

- Portal and Administration are independent static Nuxt/Vue apps with app-owned state, fixtures, runtimes, and output.
- Portal implements bilingual organization access, agreements, funding, configurable forms, drafts, submission history, and follow-up workflows.
- Administration implements local form development, versions and preview, plus explicit Portal/internal-GCS organization links with read-only fictional upstream context.
- Sign-in, permissions, saves, publication, and submissions remain simulations. Persistence has app-owned reset/recovery; attachments retain metadata only. No application API, database connection, or cross-app synchronization was added.
- The accepted Portal SVG is installed; source, generated/copy artifacts, and static HTTP response bytes matched exactly.

## Last configured verification

- All eight configured commands passed against the last frozen application source: both apps' behavior tests, GCDS contract checks, typechecks, and static generation.
- Portal: 156 tests and 1,152 expectation calls. Administration: 51 tests and 224 expectation calls. No test failures were reported.
- Copied static-host checks passed: Portal 128 checks; Administration 178. These cover static routes/assets/fallbacks and rejected writes, not complete browser journeys.
- The initial failed typecheck and subsequent corrected pass remain separate evidence. This documentation closure did not rerun application checks.

## Latest Portal browser coverage

- The final targeted refinement has partial browser proof, stopped before full acceptance or a new review rating.
- It records 130 positive assertion events and one preserved false raw-restoration assertion. The original Claim row omitted `lineItemId`; normal selection/restoration saved `lineItemId:""`, so original raw bytes were not restored. No normalization or result rewrite was made.
- Claim correction names, wrapping, target sizes, pointer/keyboard recovery, and ordinary correction clearing were exercised in English and French. The first Project Add created Contact 2 and focused its native Fieldset; its save was checked.
- Eighteen of nineteen attempted diagnostic windows were complete. The terminal window was incomplete; no global zero-error or zero-request claim follows.
- Twenty frames passed their recorded strict checks, but only two were serially viewed. The remaining images received no new raster audit.
- These are bounded proof events, not independent human journeys, a task-success rate, or full-current native acceptance.

## Not run before wrap-up

- Final-refinement Project maximum/removal and further Save, Enter, reload, and read-only cases.
- Forecast layout and residual-error cases.
- Unseeded harness native controls, conditional behavior, default handling, continuation/recovery, and cancellation/timing cases. Prepared fixtures and harness builds do not prove these journeys.
- Remaining image inspection and a new final-refinement reviewer round.

## Earlier acceptance and retained limits

- Earlier qualified Portal C02 and Administration B03 acceptance remains tied to those source/artifact copies. It does not establish acceptance of the latest Portal refinement or the newly generated compile-only Administration copy.
- Administration's assisted cold Enter, native-default, BFCache/popup, synthetic/historical, and AT qualifications remain in [Administration scope](admin-scope.md).
- The installed GCDS native-title locale limit remains in [UI conventions](ui-conventions.md#language-and-finance). Screen-reader speech and all-browser behavior were not fully audited.
- [Verification](verification.md) retains the complete requirements. [Portal scope](portal-scope.md) and [Administration scope](admin-scope.md) retain the approved boundaries; unfinished verification is not removed from them.
