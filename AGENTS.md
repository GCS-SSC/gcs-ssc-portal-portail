# Agent guide

## Scope and boundaries

- Administration in `admin/` and Portal in `portal/` are independent Nuxt 4 and Vue 3 Bun workspaces. Each owns its routes, server code, shell, fixtures and deployments. Keep cross-app access at the documented database boundary.
- Production Admin connects to the Admin database and the restricted Portal database role. Portal connects only to the Portal database. Route identity through Better Auth and use the shared authorization package before protected business reads or writes. Read the [production implementation plan](architecture/implementation-plan.md) for ownership, authorization, publication and receipt contracts.
- The fresh extension uses the public GCS SDK and the scoped Admin integration API. Keep the sibling host unchanged and use [deferred work](deferred.md) for missing host capabilities. Keep builds independent of sibling checkouts and private tooling.
- Run Admin and Portal against their configured PostgreSQL databases. Keep fictional fixtures in verification and follow the [production runtime contract](architecture/production-runtime.md).
- Preserve immutable submitted definitions, answers and attachment metadata. Claim and Forecast remain configurable field types within forms.

## Workflow and documentation

- Treat every change, including API and database changes, as a clean break until the user explicitly requests compatibility. Update all callers, fixtures, tests, and documentation to the current contract. Remove replaced paths and formats instead of adding compatibility shims, fallbacks, or redirects.

- Read [architecture/README.md](architecture/README.md), task-relevant contracts, source, and package scripts before changes; recheck docs against the final result.
- Update `architecture/` in the same change as boundaries, routes, navigation, shared code, state, fixtures, UI conventions, dependencies, or verification commands. Maintain its index; distinguish implemented behavior from proposals.
- Source proves implementation, not requirement approval. Report gaps against approved requirements rather than rewriting requirements to match code.
- Repair verified stale guidance and links; consolidate duplicates while preserving unique current contracts. Use compact bullets and keep detailed rules in their owning document.
- Preserve unrelated work. Commit, publish, or push only when asked. Keep review-only work read-only unless fixes are requested; invoke CodeRabbit only on explicit request.
- Read root/app `package.json` for commands. Exclude dependencies, outputs, caches, reports, secrets, and local environment files from authored source.
- Read [Coding standards](CODING_STANDARDS.md) before implementation. Put an enforceable invariant in lint, schema constraints, or an executable check, and keep its explanation with the owning architecture contract.

## UI and engineering

- For feature implementation or review, follow [UI conventions](architecture/ui-conventions.md): establish the reference or approved intent, shell, record identity, actions, dialogs, and feedback first.
- Preserve the approved `gcs-ssc-portal` login reference, including its top bar and spacing. Use locally adapted assets and components; keep sibling apps as development references.
- Consult the [GCDS catalogue](https://design-system.canada.ca/en/components/) and component usage/design/code guidance. Use official components; verify installed-version support and document gaps before custom controls.
- Keep separate app shells; reuse existing patterns. Preserve responsive layouts, semantic landmarks, keyboard access, visible labels/focus, and accessible validation/required indicators.
- Plan English/French UI; match catalog keys/placeholders and separate interface translations from multilingual fixtures.
- Cover relevant empty, error, validation, and success states; reset record-dependent state when identity changes.
- Use Composition API, `<script setup lang="ts">`, small typed functions/composables, `import type`, and named options/discriminated modes. Avoid unsafe casts, shadowing, and speculative abstractions.

## Regression checks

| Change | Required check or decision |
| --- | --- |
| Portal layout or interaction, shared catalogue, sign-in, breadcrumbs, organization selector | Read [ADR 0003](architecture/adr-0003-portal-ui-and-shared-composition.md). Preserve the approved reference. Run composition lint and compare affected assembled screens in a real browser. |
| Dev launcher, persona picker, fixture or authorization changes | Run both seeded dev persona journeys and the relevant built-app journey from [Verification](architecture/verification.md). Confirm the selected personas can reach the intended seeded records and respect scope. |
| Record creation, browser URL, receipt, or audit detail | Read [ADR 0004](architecture/adr-0004-record-identifiers.md). Verify PostgreSQL allocation, shared Sqid formatting, direct entry, reload, and rejection of raw or wrong-kind routes. |

## Test requirements

- Derive tests from explicit requirements in the task instructions whenever possible. Cover observable outcomes at the unit, integration, and end-to-end layers where each applies, and record any gaps.
- Add automated tests for every new feature and a new automated regression case for every bug fix. For a fix, demonstrate that the case fails on the buggy behavior and passes with the fix. Report both results before delivery.
- When you identify a new or changed user story, journey, entry point, or exit, add its acceptance cases before implementation. Record the requirement source, actor, starting state, entry route, transitions, persisted result, and every reachable exit in the owning architecture contract.
- Add unit tests for decisions and input boundaries, integration tests for API, authorization, database and cross-app effects, and browser E2E tests for user-visible paths. Test success, invalid or denied access, cancellation or alternate exits, and recovery or retry where reachable. Exercise direct entry, reload/resume, keyboard and focus, narrow layouts, and supported languages where the journey exposes them. Record why a layer or case cannot apply.
- Run the relevant suites and the four-metric coverage gate. Preserve existing coverage scope and floors. Verify that tests observe outcomes and catch a representative failure. Follow [journey verification](architecture/verification.md#automated-journey-gates).

## Verification and delivery

- Keep source free of prose comments. Put decisions in the owning architecture contract and keep functional tool directives and required attribution. Use the [delete-comment workflow](.agents/skills/delete-comment/SKILL.md) for comment audits.

- Implementation/config changes: build and serve each affected app independently. Exercise routes with disposable PostgreSQL and the configured runtime roles. See [verification](architecture/verification.md).
- Changed journeys: exercise the built app's controls and recovery paths, keyboard/focus, narrow layouts, and both languages when implemented. Inspect console errors and failed requests; add meaningful behavior tests as interactions appear.
- Documentation-only changes: check references and consistency; no app rebuild required. Do not claim unconfigured checks exist.
- Before delivery, review app separation, accessibility, fictional data, architecture accuracy, and scope. Report changes, verification, and skipped/unavailable checks.
