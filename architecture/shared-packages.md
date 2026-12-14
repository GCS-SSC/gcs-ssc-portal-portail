# Shared packages

The public [GCS-SSC/gcs-packages repository](https://github.com/GCS-SSC/gcs-packages) owns the reusable packages. Portal pins a commit at `packages/`. The package manifests define the workspace interface. Both apps declare `gcs-common-api-errors`, `gcs-common-audit`, `gcs-common-authorization`, `@gcs-ssc-portal-portail/forms`, and `portal-portail-record-ids`. The root workspace declares `gcs-common-lint` for ESLint and uses forms and record IDs for verification.

The extraction includes every workspace found under `packages/` at Portal commit `0cb12ba`. Portal has no repository-wide license. The shared repository retains the forms vendor's MIT notice and provenance. [Shared workspace inventory](../packages/README.md)

## Publication versioning workspace

The [publication package](../workspaces/publication/README.md) lives in the Portal repository and provides canonical JSON hashing and a decision to reuse or append a version. The caller owns authorization, transactions, referenced versions and storage. It has no runtime caller yet.

`gcs-common-audit` exports a Kysely dialect wrapper under `/kysely`. The extraction takes its transaction lifecycle, statement instrumentation and evidence queue from GCS-SSC at commit `397623aced811c3b057cdf28205430ea28679c98`. The package generates UUID query and transaction IDs. The wrapper preserves caller-supplied actor and request IDs. [Shared driver adoption](adr-0006-shared-kysely-audit-runtime.md)

The common authorization workspace exports grant evaluation and hierarchical scope coverage from its root entry point. The hierarchy comes from the GCS-SSC authorization package at `ee14d9149b12d81541a44d0c21caee4b0e1060c7`. The declarative service integration restricts the root entry point to the Admin and Portal access adapters. App and browser consumers import their role and scope contracts from the workspace’s [shared authorization modules](../shared/auth/). Those modules retain the [license notice](../shared/auth/LICENSE) from their original source. [Common authorization decision](adr-0007-common-authorization.md)

The root workspace pins Zod 4.6.7 directly so schemas under `shared/` can resolve it. Admin and Portal each declare the same runtime dependency for their independent builds.

## Build from a pinned checkout

Build jobs need Git access to Portal. Git fetches the public submodule anonymously. Initialize the submodule before running `bun install --frozen-lockfile` at the checkout root. Build each app from that checkout and publish its own `.output` directory. [Production build commands](production-runtime.md#build-and-start)

GitHub Actions uses its built-in read-only token to check out Portal and fetches the public submodule during recursive checkout. The workflow discards checkout credentials before executing project scripts.

Publish changes to the shared repository before pinning them here. Check out the published commit in `packages/`, run `bun install` to update the consumer lockfile if dependencies changed, and commit the gitlink and any lockfile changes together. An ordinary `git submodule update --init --recursive` restores the recorded version.

## Lint policy

Portal and Admin use the shared rules through their flat config and supply the paths, import aliases, and authorization policy. New reusable rule implementations and their mechanics tests belong in the shared ESLint plugin. The apps keep their route maps, exceptions, and resolved-config tests. [Plugin options](../packages/gcs-common-lint/README.md)

## Forms package acceptance

The requested package boundary excludes all Vue UI from `@gcs-ssc-portal-portail/forms`. Starting with the package alone, a TypeScript consumer can use the schema, builder operations, resolver, validation, JSON and money utilities with Zod. The [boundary test](../tests/unit/forms-package.test.ts) rejects Vue files, additional dependencies and imports outside package source other than Zod, including Vue, GCDS and host modules.

Admin and Portal import Vue components directly from [shared form components](../shared/forms/components/). The [shared UI modules](../shared/forms/) supply interface copy, entry and designer layouts, error focus, preview feedback and respondent presentation. Admin owns the question wizard and section outline. Moving the UI leaves routes, actions, saved definitions, answers and exits unchanged. The [Admin authoring](admin-forms.md#shared-builder-acceptance-cases) and [Portal respondent](portal-forms.md#respondent-acceptance-cases) journeys cover the assembled screens.

The captured `@stakeholder/survey` grant fields were split between [budget calculations](../packages/portal-portail-forms/src/vendor/grant-totals.ts) and [field descriptions](../shared/forms/vendor/grant-fields.ts). The [original capture hashes](../packages/portal-portail-forms/src/source-provenance.json) record the upstream file before the split. Both the [package](../packages/portal-portail-forms/src/vendor/LICENSE) and [shared UI](../shared/forms/vendor/LICENSE) retain the MIT notice.
