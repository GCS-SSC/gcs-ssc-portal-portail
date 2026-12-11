# Verification

- Run `bun run dev --app admin --port 3003 --clean --public` to open the actual Admin runtime on a forwarded port. Use `--app portal` for Portal. The launcher keeps database state intact when clearing caches.
- Initialize the pinned [shared package checkout](shared-packages.md) and run `bun install --frozen-lockfile` from the root.
- Run `bun run lint:rules` for the shared rule fixtures and the Portal flat-config tests. The shared repository runs its own package tests on main and pull requests.
- Run `bun run typecheck`, `bun run test`, `bun run lint` and `bun run build` for both Nuxt apps.
- For the host extension, use the public SDK and run the [package contract](../extensions/gcs-ssc-portal/README.md) for its types and tests.
- Use the built servers for English and French, narrow layouts, keyboard focus, direct entry, and error recovery checks.

## Development launcher

The developer starts at the repository root or an app workspace. Test both `--app` selections, root and workspace defaults, an explicit port, `--public`, and an explicit host. The selected server must answer HTTP on the chosen address. With `--clean`, the selected app regenerates its Nuxt cache. Invalid app or port values exit before launching a server. Stopping the launcher stops its Nuxt child. The extension runs through the host and has its own package verification.

Start Portal with `bun run dev --app portal --port 3004 --seed`. Run `TEST_PORTAL_DEV_ORIGIN=http://localhost:3004 bun x playwright test dev-personas.spec.ts` to verify the local picker and seeded permissions. The test creates and cancels a fictional draft. [Journey contract](portal-navigation.md#seeded-development-sign-in)

Start Administration with `bun run dev --app admin --port 3003 --seed`. Run `TEST_ADMIN_DEV_ORIGIN=http://localhost:3003 bun x playwright test admin-dev-personas.spec.ts` to verify the local picker, agency grants and write denial. [Journey contract](admin-scope.md#seeded-development-sign-in)

The Community Access Agency fixture includes four bilingual programs and seven streams with four-character prefixed browser IDs. Reseeding a local development database appends missing fixture records by ID and preserves existing catalogue edits.

## Production runtime

- Follow [production runtime](production-runtime.md) to apply both baselines to disposable databases and build the independent server artifacts.
- Check owner and tenant authorization, revoked keys, cross-database credential denials, and replay of publication and submission. Verify GCS SDK capabilities by installed version. Record which flows used the current host and which used a future contract test adapter.

## Concurrent verification runs

- Build both servers before starting the harness. Each process reads `admin/.output` and `portal/.output` from the checkout. Finish builds before starting tests and keep those outputs stable until the tests finish. Run one Nuxt build at a time per app in a checkout.
- The production API and browser commands each start disposable PostgreSQL instances. Set distinct `TEST_ADMIN_PORT` and `TEST_PORTAL_PORT` values for each concurrent run on the same host. Defaults are 3181 and 3180. The harness waits for both launched processes to announce their listeners and pass the session probe.
- Each `bun run test:e2e` invocation prints its own directory under `test-results`. To run a single spec, use `bun run test:e2e seeded-journey.spec.ts`. For simultaneous coverage runs, pass a distinct `--coverage.reportsDirectory` to each run. The default `coverage/` directory is shared in a checkout.

## Automated journey gates

- Run `bun run test:coverage` for the Admin and Portal domain modules, the shared form builder, JSON, money and preview logic, record IDs, the common authorization evaluator, and the workspace authorization contracts. The gate requires 80% for lines, statements, functions and branches across that scope, with the same floors enforced separately for Admin domains, Portal domains, shared forms, record IDs, common authorization, and the workspace authorization contracts. Server routes, Vue components and the SDK extension are outside this coverage report.
- Run `bunx vitest run packages/gcs-common-audit/tests/kysely-outcomes.test.ts` for the shared Kysely driver against PGlite. Set `AUDIT_TEST_POSTGRES_URL` to a disposable PostgreSQL database to exercise both dialects. The suite reads committed fixture rows and verifies access evidence after successful, rolled-back, and unconfirmed transactions. See [ADR 0006](adr-0006-shared-kysely-audit-runtime.md).
- Run `bun run test:production` against both production builds and disposable PostgreSQL for role boundaries, transactions, retry behavior, and cross-app data. This suite checks the `/v1/` endpoints and verifies that retired API URLs no longer dispatch or redirect. Run `bun run test:e2e` after `bun x playwright install chromium` to exercise the same built apps in a real browser. CI runs both commands with lint and coverage.
- When adding a journey test, prove observable state at each meaningful exit. Assert the permission or validation result, the persisted record and its revision where relevant, and the next action available to the user. Use stable role and label locators, fresh fixtures, and real services at integration boundaries.

The initial traceability pass scanned the 221 threads listed for this workspace and the 260 listed GCS-SSC top-level threads. The table records the requirements that apply to this implementation. Unlisted archives and GCS-SSC delegated child threads were outside the census.

| Journey and source | Automated evidence | Remaining coverage |
| --- | --- | --- |
| Connected Claim and Forecast Stream fields and pinned submissions | The financial presentation browser case publishes mapped sections, checks the placement around Amounts, resumes an older draft after republishing, and exercises French validation at 320px. Admin and Portal tests cover assignment order, required fields and stable structured answer mapping. GCS materialization checks connector receipt after a live requiredness change. | Full-stack connected receipt depends on a running configured GCS host. |
| Account access and seeded agreement submission. [Portal and Admin Implementation Plan](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/10f66817-cccb-4b57-99c0-d665e211fff1) | Browser sign-in, bad-password recovery, Admin publication cancellation and confirmation with Portal revision readback, English and French screens, 320px draft save and resume, required-field denial, review focus and receipt reload. The invitation browser test confirms membership grants no agreement access. PostgreSQL also checks direct invitations are account-bound and single-use, role boundaries, publication and immutable evidence. | Browser coverage for Admin form authoring and applicant ownership transfer. |
| Form logic and funding entry. [Portal Form Designer Feature Gaps](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/7a19de6f-5d84-4bdf-bf8e-26e72d9dbf5f) [Build Funding Application Journey](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/6e6efcb1-ef41-420c-b0a2-43e49dea9b7c) | Unit tests cover branching, nested conditional rules, early exits, repeat identities, date access, and JSON transfer. PostgreSQL covers funded-opportunity submission and retirement. | Browser coverage for designer JSON transfer, opportunity eligibility and branching, and each configured field type. |
| Portal Intake acknowledgment and applicant receipt. [Integration acceptance](gcs-integration-flow.md#acceptance-and-verification) | PostgreSQL covers a multi-form export, staging and blocking, scoped denial, replay, both committed native references, and same-Intake revision. The built applicant journey checks the reference in English and French after history navigation and reload, and checks a pending receipt at 320px. | The PostgreSQL test supplies the Intake ID and seeds application return pickup. Native creation and applicant return pickup require separate host and Portal journeys. |
| Synced submission badge and private shared Intake status. [Integration acceptance](gcs-integration-flow.md#synced-submission-badge-acceptance) | Disposable PostgreSQL checks acknowledgment-only scope, cross-connection and agency isolation, concurrent replay, stale identities and revisions, get-after-write recovery, clear, correction, link revocation and audit evidence. Built applicant journeys verify that the agency caption accompanies the badge in the list and receipt in English and French at 320px, with a separately visible lifecycle and no caption on records without a badge, plus an agency-shared Intake with null status. | Connector delivery runs in the host suite. |
| Financial review, replies and returns. [Submission Review Workflow Design](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/b7debcbb-d298-4079-acfa-7a8f54943acb) [Refine Claim and Forecast Returns](t3-thread://v2/04368736-a954-4023-bd37-4fdf366baed8/f1e29865-2060-4afc-876b-37192ca55fb8) | Unit tests assert exact and localized amounts and follow-up schemas. PostgreSQL checks quarterly normalization, balance re-review, return pickup, replies, and correction replay. | Live native receipt and file transfer need the [deferred host capabilities](../deferred.md). Financial browser journeys still need automation. |

- The production audit harness provisions a separate access instance and checks both writer and reader boundaries, request correlation across Admin and Portal, allowlisted fields, rollbacks and denied readers. Run `bun run test:e2e audit.spec.ts` for the Admin GC Design log journey.
- The production API harness verifies that a failed publication leaves the prior revision readable, a later revision stays current after an older job is retried, and changed publication and receipt replays conflict. It checks export list and exact detail access across connections, read-only key permissions, reply replay, and return withdrawal before pickup.
- Production API gaps include manual funding authoring through publication, stale or closed opportunity entry, an older pending job overtaken by a newer publication, monthly Forecast submission, Claim correction, and reply after request closure. Host-side financial checks and attachment transfer depend on the [deferred host capabilities](../deferred.md).

- For a signed-in applicant opening a retired or wrong-entity record URL, show an unavailable notice without selecting another record. A current prefixed URL must still open the intended record.
- Verify prefixed Sqid links reopen the same record and reject the retired ID formats. Check route parameters, record query values, language switches and receipt reload. The two former journey-map routes and links are absent.

## Seeded server verification
`bun run test:e2e catalogue-scale.spec.ts` checks a disposable agency with 1,000 contexts across 100 stream IDs and 520 additional organizations. It verifies subsequent pages, bilingual search, direct context reload and lookup beyond the former candidate cutoff.

The browser harness provisions and migrates disposable PostgreSQL databases, seeds a root Admin and Portal organization with a published agreement, and tests the actual server builds. Normal migrations apply schemas only.

## Source comment gate

`bun run comments:inventory` parses owned Admin and Portal code, shared code, workspace packages, extension server code, and tooling under `scripts/`. The inventory includes script, Vue, CSS, and JSON comments. `bun run lint:comments` rejects new or changed prose and stale baseline entries. The shipped baseline is empty. Externally maintained vendor source, standalone SQL migrations, shell files, and SQL comments embedded in strings sit outside this parser gate.

Other forms coverage includes audience validation in Admin unit tests, scoped publication, capacity reservations and status changes in the disposable PostgreSQL runtime suite, and the bilingual Admin-to-Portal journey in the browser suite. The browser case exercises the category and direct-link navigation, keyboard activation, mobile draft reload, cancellation, availability below and at a multi-run limit, unlimited runs, and receipt readback.

Local reseeding adds fictional Communications and Revisions examples to submitted manual-agency Claims and Forecasts on Community access agreement and Mobile Access Hubs Pilot. It keeps existing receipts and adds each event once. These manual records have no linked GCS target, so the examples exercise listing, filtering, and receipt navigation.
