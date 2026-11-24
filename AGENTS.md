# Agent guide

## Scope and boundaries

- Static GCS–SSC UX demo. Administration in `admin/` and Portal in `portal/` are independent Nuxt 4 and Vue 3 Bun workspaces. The Portal rebuild includes simulated sign-in, Home, and Agreements mockups.
- Each app owns its config, shell, routes, components, state, fixtures, and static output. No cross-app imports or calls; directory names do not impose URL prefixes.
- Use deterministic, fictional, app-owned fixtures and local reactive state. Label simulated sign-in, permissions, saves, and submissions. Browser persistence requires an explicit UX need and a reset path.
- Generate static sites; no server routes, APIs, databases, authentication services, or external integrations during this phase.
- Siblings provide references, not requirements or runtime dependencies. Keep docs local; avoid sibling symlinks and private tooling. Add a browser-safe shared workspace only for behavior both apps actually need.
- The foundation and Portal UX plan are approved. Implement the Portal journeys in [Portal scope](architecture/portal-scope.md). The later approved [Administration scope](architecture/admin-scope.md) adds form development and explicit links between Portal organizations and internal GCS organizations; its owning document records delivery status.
- Persist demo changes in each app's own local state with **Reset demo** and storage recovery. Keep submitted form definitions, answers, and attachment metadata as snapshots. Simulate upstream GCS organizations, agreements, claims, and forecasts with app-owned read-only fixtures; add no connector or database access. Claim and Forecast remain configurable field types, never dedicated forms or editors.

## Workflow and documentation

- Read [architecture/README.md](architecture/README.md), task-relevant contracts, source, and package scripts before changes; recheck docs against the final result.
- Update `architecture/` in the same change as boundaries, routes, navigation, shared code, state, fixtures, UI conventions, dependencies, or verification commands. Maintain its index; distinguish implemented behavior from proposals.
- Source proves implementation, not requirement approval. Report gaps against approved requirements rather than rewriting requirements to match code.
- Repair verified stale guidance and links; consolidate duplicates while preserving unique current contracts. Use compact bullets and keep detailed rules in their owning document.
- Preserve unrelated work. Commit, publish, or push only when asked. Keep review-only work read-only unless fixes are requested; invoke CodeRabbit only on explicit request.
- Read root/app `package.json` for commands. Exclude dependencies, outputs, caches, reports, secrets, and local environment files from authored source.

## UI and engineering

- For feature implementation or review, follow [UI conventions](architecture/ui-conventions.md): establish the reference or approved intent, shell, record identity, actions, dialogs, and feedback first.
- Preserve the approved `gcs-ssc-portal` login reference, including its top bar and spacing. Use locally adapted assets and components; keep sibling apps as development references.
- Consult the [GCDS catalogue](https://design-system.canada.ca/en/components/) and component usage/design/code guidance. Use official components; verify installed-version support and document gaps before custom controls.
- Keep separate app shells; reuse existing patterns. Preserve responsive layouts, semantic landmarks, keyboard access, visible labels/focus, and accessible validation/required indicators.
- Plan English/French UI; match catalog keys/placeholders and separate interface translations from multilingual fixtures.
- Cover relevant empty, error, validation, and success states; reset record-dependent state when identity changes.
- Use Composition API, `<script setup lang="ts">`, small typed functions/composables, `import type`, and named options/discriminated modes. Avoid unsafe casts, shadowing, and speculative abstractions.

## Verification and delivery

- Implementation/config changes: run configured type checks and static generation independently for each active app; confirm output works on a static host without an application server/API.
- Changed journeys: exercise the built app's controls and recovery paths, keyboard/focus, narrow layouts, and both languages when implemented. Inspect console errors and failed requests; add meaningful behavior tests as interactions appear.
- Documentation-only changes: check references and consistency; no app rebuild required. Do not claim unconfigured checks exist.
- Before delivery, review app separation, accessibility, fictional data, architecture accuracy, and scope. Report changes, verification, and skipped/unavailable checks.
