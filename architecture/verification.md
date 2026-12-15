# Verification

- Run `bun run dev --app admin --port 3003 --public` to open the actual Admin runtime on a forwarded port. Use `--app portal` for Portal.
- Initialize the pinned [shared package checkout](shared-packages.md) and run `bun install --frozen-lockfile` from the root.
- Run `bun run lint:rules` for the shared rule fixtures and the Portal flat-config tests. The shared repository runs its own package tests on main and pull requests.
- Run `bun run typecheck`, `bun run test`, `bun run lint` and `bun run build` for both Nuxt apps.
- Use the built servers for English and French, narrow layouts, keyboard focus, direct entry, and error recovery checks.

## Development launcher

The developer starts at the repository root or an app workspace. Test both `--app` selections, root and workspace defaults, an explicit port, `--public`, and an explicit host. The selected server must answer HTTP on the chosen address. On each managed local start, both PostgreSQL databases migrate and load demo fixtures before Nuxt starts. Stop both apps before using `--clean` from either launcher. The launcher archives the managed PostgreSQL container, creates and migrates both databases, and clears the selected app’s Nuxt cache. The archived container retains the previous databases and the independent access log stays in place. If a runtime or migration database URL is configured, `--clean` exits before contacting Docker. `--clear` exits with a pointer to `--clean`. Invalid app or port values exit before launching a server. Stopping the launcher stops its Nuxt child.

Start Portal with `bun run dev --app portal --port 3004`. Run `TEST_PORTAL_DEV_ORIGIN=http://localhost:3004 bun x playwright test dev-personas.spec.ts` to verify the local picker and seeded permissions. The test creates and cancels a fictional draft. [Journey contract](portal-navigation.md#seeded-development-sign-in)

Start Administration with `bun run dev --app admin --port 3003`. Run `TEST_ADMIN_DEV_ORIGIN=http://localhost:3003 bun x playwright test admin-dev-personas.spec.ts` to verify the local picker, agency grants, the read-only [Application tab](admin-funding.md#application-tab) and write denial. [Journey contract](admin-scope.md#seeded-development-sign-in)

Use fresh disposable fixtures when upgrading to Admin migration 011. Older owner-seeded publications such as 1313 imitated a direct staff command without a corresponding staff action. Reusing those fixtures can return HTTP 503 on a publication check. Regenerate only the disposable fixture databases. Keep operational publication and audit history intact.

The [agreement publication](../tests/e2e/agreement-publication.spec.ts), [financial authoring](../tests/e2e/financial-authoring.spec.ts) and [search](../tests/e2e/admin-keyboard-search.spec.ts) journeys use compact numeric record IDs. Confirm selected organization and form references have a four-character body, including when displayed beside a matching title and revision. Use the shared codec for all assertions.

The Community Access Agency fixture includes four bilingual programs and seven streams with four-character prefixed browser IDs. Reseeding appends missing shared catalogue records by ID. Admin adds the fictional stream costs once so later launches preserve edits and deletions.

For [Budget stream selection](admin-forms.md#budget-stream-acceptance-cases), select Mobile services and Rural partnerships under Regional outreach. Expect one Outreach events category with Printing shared by both streams, Vehicle rental from Mobile services and Room rental from Rural partnerships. In French, verify Activités de sensibilisation, Impression, Location de véhicule and Location de salle. Community access starts without cost categories for empty-state checks.

Community Access Agency and Community Access Society share the Community project funding example (opportunity 1312). Its fresh demo publication links Community Access Agency (1301) as the funder and includes bilingual applicant and location details and a $50,000 maximum. The Demo Applicant sees all five filter groups, including Stream. Verify selection, reload and clearing in the Portal catalogue.

## Production runtime

- Follow [production runtime](production-runtime.md) to apply both baselines to disposable databases and build the independent server artifacts.
- Check owner and tenant authorization, revoked keys, cross-database credential denials, and replay of publication and submission. Check that a key can read only connection metadata. Exercise issuance, listing, revocation and rejection of retired operations.

## Concurrent verification runs

- Build both servers before starting the harness. Each process reads `admin/.output` and `portal/.output` from the checkout. Finish builds before starting tests and keep those outputs stable until the tests finish. Run one Nuxt build at a time per app in a checkout.
- The production API and browser commands each start disposable PostgreSQL instances. Set distinct `TEST_ADMIN_PORT` and `TEST_PORTAL_PORT` values for each concurrent run on the same host. Defaults are 3181 and 3180. The harness waits for both launched processes to announce their listeners and pass the session probe.
- Cleanup signals both servers and gives them a shared 10 seconds to flush audit events before forcing any remaining server to exit. It waits for both before stopping either PostgreSQL instance and preserves the test exit status. Successful runs print warnings for dropped access events, failed batches and shutdown losses. Failed runs print full server logs. Run `bun test ./tests/unit/production-cleanup.test.ts` to check teardown order and status handling.
- Each `bun run test:e2e` invocation prints its own directory under `test-results`. To run a single spec, use `bun run test:e2e seeded-journey.spec.ts`. For simultaneous coverage runs, pass a distinct `--coverage.reportsDirectory` to each run. The default `coverage/` directory is shared in a checkout.

## Opportunity setup checks

- [Listing storage](implementation-plan.md#edit-shared-funding) is checked by `bun run test:production`. The [role checks](../scripts/testing/check-portal-ownership.sql) inspect all listing tables, exercise invalid references, ordered children, rollback and immutable agency names, and deny writes outside the append function. The runtime suite checks actual agency grants and publication readback. Run `bun run test:e2e admin-journeys.spec.ts applicant-journeys.spec.ts portal-layouts.spec.ts` for the bilingual dropdown, publishing, filtering and reload.

Use the [acceptance matrix](funding-opportunity-setup.md#implementation-acceptance-matrix) to assess gaps. These commands identify available tests and do not establish a passing run.

- `bun run test` includes Admin navigation, listing, builder, release and reporting decisions and Portal access, checks, editor and window boundaries. Run `bun run test:coverage` for the four metrics.
- `bun run test:production` exercises [PostgreSQL cases](../scripts/testing/runtime.ts) for release replay, activation before save, pause racing submission, unaffected recipients, reopening, both receipt pins, cancellation and paged reporting. For PB-3 a deferred trigger fails Admin’s commit after Portal pauses intake. The test verifies that Admin retains the released setup, retrying the identical command restores editing without another pause row, and republishing reopens intake.
- Run `bun run test:e2e` with one spec filename to isolate a journey. The [Admin journeys](../tests/e2e/admin-journeys.spec.ts) spec checks removal of organization linking pages, selection of a recipient at publication, the [overview tabs](admin-funding.md#opportunity-overview-tabs), [audience and activity](admin-funding.md#audience-and-activity-tabs), cross-program creation and revision. [Application setup](../tests/e2e/application-setup.spec.ts) rehearses release before listing. Its opportunity designer case checks all 21 application options by name and [authors and answers the six funding question types](../tests/e2e/helpers/funding-questions.ts) through preview, publication, draft reload and review. [Application recovery](../tests/e2e/application-recovery.spec.ts) covers interrupted attachment, reload and unsaved changes on Back. [Application rehearsal](../tests/e2e/application-rehearsal.spec.ts) previews two ordered questionnaires in both languages without saving answers. [Applicant checks](../tests/e2e/applicant-checks.spec.ts) exercises ineligible exits, changed answers to eligibility, pause and incompatible reopening. [Operations](../tests/e2e/opportunity-operations.spec.ts) exercises cancellation of a pause, preserved work, report retry and exports across pages.

## Automated journey gates

- Run `bun test ./tests/unit/forms-package.test.ts` for the [forms package boundary](shared-packages.md#forms-package-acceptance). The root unit suite also runs this check.
- Run `bun run test:e2e financial-authoring.spec.ts` to [reopen financial forms](admin-forms.md#reopen-financial-forms-for-editing) from agreement Forms. Check keyboard access in English and narrow French, preview without a current budget, discarded edits, revision reload, rejected pins and publication with an eligible questionnaire.
- Run `bun run test:coverage` for the Admin and Portal domain modules, the shared form builder, JSON, money, preview and respondent presentation logic, record IDs, the common authorization evaluator, and the workspace authorization contracts. The gate requires 80% for lines, statements, functions and branches across that scope, with the same floors enforced separately for Admin domains, Portal domains, shared forms, record IDs, common authorization, and the workspace authorization contracts. Server routes and Vue components are outside this coverage report.
- Run `bunx vitest run packages/gcs-common-audit/tests/kysely-outcomes.test.ts packages/gcs-common-audit/tests/access-sink.test.ts` for the shared Kysely driver and access sink. For PostgreSQL coverage set `AUDIT_TEST_POSTGRES_URL` to a disposable PostgreSQL database using a role with `CREATE DATABASE` permission. The sink tests create and drop a separate database. The suite reads committed fixture rows and verifies access evidence after successful, rolled-back, and unconfirmed transactions. See [ADR 0006](adr-0006-shared-kysely-audit-runtime.md).
- Run `bun run test:production` against both production builds and disposable PostgreSQL for role boundaries, transactions, retry behavior, and cross-app data. This suite checks the `/v1/` endpoints and verifies that retired API URLs no longer dispatch or redirect. Run `bun run test:e2e` after `bun x playwright install chromium` to exercise the same built apps in a real browser. CI runs both commands with lint and coverage.
- When adding a journey test, prove observable state at each meaningful exit. Assert the permission or validation result, the persisted record and its revision where relevant, and the next action available to the user. Use stable role and label locators, fresh fixtures, and real services at integration boundaries.

The table retains applicable journey requirements from the earlier review. External exchanges are [deferred](../deferred.md).

| Journey and source | Automated evidence | Remaining coverage |
| --- | --- | --- |
| Account access and seeded agreement submission. [Portal and Admin Implementation Plan](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/10f66817-cccb-4b57-99c0-d665e211fff1) | Browser sign-in, bad-password recovery, Admin publication cancellation and confirmation with Portal revision readback, English and French screens, 320px draft save and resume, required-field denial, review focus and receipt reload. The [first agency test](../tests/e2e/first-agency.spec.ts) covers authoring through receipt review. The invitation browser test confirms membership grants no agreement access. PostgreSQL also checks direct invitations are account-bound and single-use, role boundaries, publication and immutable evidence. | Complete applicant ownership transfer in the browser. |
| Form logic and funding entry. [Portal Form Designer Feature Gaps](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/7a19de6f-5d84-4bdf-bf8e-26e72d9dbf5f) [Build Funding Application Journey](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/6e6efcb1-ef41-420c-b0a2-43e49dea9b7c) | Unit tests cover branching, nested conditional rules, early exits, repeat identities, date access, and JSON transfer. PostgreSQL covers funded-opportunity submission and retirement. | Verify the [two builder entries](admin-forms.md#designer-restoration-acceptance-cases) and [respondent outcomes](portal-forms.md#respondent-acceptance-cases) for every supported type, branch, default, exit and rule. |
| Financial review, replies and returns. [Submission Review Workflow Design](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/b7debcbb-d298-4079-acfa-7a8f54943acb) [Refine Claim and Forecast Returns](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/f1e29865-2060-4afc-876b-37192ca55fb8) | Unit tests assert exact and localized amounts and follow-up schemas. Verify quarterly normalization, review after balance changes and correction replay. | External delivery and file transfer are deferred. |

- The production audit harness provisions a separate access instance and checks both writer and reader boundaries, request correlation across Admin and Portal, allowlisted fields, rollbacks and denied readers. Run `bun run test:e2e audit.spec.ts` for the Admin GC Design log journey.
- [Publication recovery](audit.md#recover-a-publication-after-an-admin-commit-failure) uses a [deferred PostgreSQL trigger](../scripts/testing/publication-commit.ts) in `bun run test:production` and `bun run test:e2e agreement-publication.spec.ts`. Check both failed commits, an unavailable audit reader, replay by another writer, original attribution and one staff action across repeated checks and retries. [Seed publications](../scripts/testing/seed-publication.ts) inserted directly by the database owner have no staff replay command.
- Check transaction rollback on failed publication, retry after a lost response and rejection of stale revisions. Verify that changed submission replays conflict and original receipts remain immutable.
- The [first-agency browser journey](#first-agency-through-receipt-review) covers manual authoring through publication against the production APIs. The standalone runtime suite does not repeat that entire flow. Production API gaps include stale or closed opportunity entry, monthly Forecast submission, Claim correction, and reply after request closure.

- For a signed-in applicant opening a retired or wrong-entity record URL, show an unavailable notice without selecting another record. A current prefixed URL must still open the intended record.
- Verify prefixed Sqid links reopen the same record and reject the retired ID formats. Check route parameters, record query values, language switches and receipt reload. The two former journey-map routes and links are absent.

### First agency through receipt review

Run `bun run test:e2e first-agency.spec.ts` against both builds to verify [agency delegation](admin-scope.md#delegate-access-for-an-agency), [manual funding](admin-funding.md#production-catalogue-navigation) and [direct publication](admin-funding.md#direct-publication-to-portal-organizations) together.

- Root creates an empty manual agency in Access and assigns a new editor and viewer. The editor opens Home → agency → Funding. Reject a blank program and return focus on Escape. Verify the catalogue stays empty. Deny program edits by a viewer or an editor working outside their agency.
- Save a bilingual program, stream and agreement in order. Reload each by its record reference. Configure dates without a budget on Profile. From Forms → Publish forms, save a questionnaire with one required short-answer question. Return by breadcrumb and select Community Access Society and revision 1. Escape leaves the publication history empty. Confirm once, return to agreement forms and verify the saved revision.
- The [Portal owner](portal-permissions.md#business-grants) cannot read the publication or start a draft until granted Manager for that agreement subject. On a narrow screen in French, open the published form, answer, review and submit by keyboard. Reload the receipt. In Other forms and submissions, the editor opens the same reference, checks the answer and closes the review without changing status.

## Seeded server verification
`bun run test:e2e catalogue-scale.spec.ts` checks a disposable agency with 1,000 contexts across 100 stream IDs and 520 additional organizations. It verifies subsequent pages, bilingual search, direct context reload and publication recipient search across the Portal directory.

The browser harness provisions and migrates disposable PostgreSQL databases, seeds a root Admin and Portal organization with a published agreement, and tests the actual server builds. Normal migrations apply schemas only.

## Source comment gate

`bun run comments:inventory` parses owned Admin and Portal code, shared code, workspace packages, and tooling under `scripts/`. The inventory includes script, Vue, CSS, and JSON comments. `bun run lint:comments` rejects new or changed prose and stale baseline entries. The shipped baseline is empty. Externally maintained vendor source, standalone SQL migrations, shell files, and SQL comments embedded in strings sit outside this parser gate.

[Other forms](admin-forms.md#review-the-audience-before-distribution) covers exact agreement numbers, record references, changed recipients and publication replay. The PostgreSQL suite checks per-recipient terms, reservations and status. Run `bun run test:e2e other-forms.spec.ts` for the bilingual review, delayed response, keyboard cancellation, retry, category and direct links, mobile draft reload, limited and unlimited runs and receipt readback.

Local reseeding adds fictional Communications and Revisions examples to submitted manual-agency Claims and Forecasts on Community access agreement and Mobile Access Hubs Pilot. It keeps existing receipts and adds each event once. The examples exercise listing, filtering, and receipt navigation.
