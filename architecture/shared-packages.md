# Shared packages

The public [GCS-SSC/gcs-packages repository](https://github.com/GCS-SSC/gcs-packages) owns the reusable packages. Portal pins a commit at `packages/`. The package manifests define the workspace interface. Both apps declare `gcs-common-api-errors`, `gcs-common-audit`, `gcs-common-authorization`, `@gcs-ssc-portal-portail/forms`, and `portal-portail-record-ids`. The root workspace declares `gcs-common-lint` for ESLint and uses forms and record IDs for verification. The extension remains an independent consumer of the public GCS SDK.

The extraction includes every workspace found under `packages/` at Portal commit `0cb12ba`. Portal has no repository-wide license. The shared repository retains the forms vendor's MIT notice and provenance. [Shared workspace inventory](../packages/README.md)

## Publication versioning workspace

The [publication package](../workspaces/publication/README.md) lives in the Portal repository and builds without a GCS-SSC checkout. It extracts the host's canonical JSON hashing and its decision to reuse or append a version. Host and Portal adapters own authorization, transactions, referenced versions, and storage. The package is ready for a host adapter and has no runtime caller yet.

`gcs-common-audit` exports a Kysely dialect wrapper under `/kysely`. The extraction takes its transaction lifecycle, statement instrumentation and evidence queue from GCS-SSC at commit `397623aced811c3b057cdf28205430ea28679c98`. The package generates UUID query and transaction IDs. The wrapper preserves caller-supplied actor and request IDs. The host access schema stores event IDs as UUIDs and its correlation fields as text. The persistence regression uses the host table definition from that revision. [Shared driver adoption](adr-0006-shared-kysely-audit-runtime.md)

The common authorization workspace exports grant evaluation and hierarchical scope coverage from its root entry point. The hierarchy comes from the GCS-SSC authorization package at `ee14d9149b12d81541a44d0c21caee4b0e1060c7`. The declarative service integration restricts the root entry point to the Admin and Portal access adapters. App and browser consumers import their role and scope contracts from the workspace’s [shared authorization modules](../shared/auth/). Those modules retain the [license notice](../shared/auth/LICENSE) from their original source. [Common authorization decision](adr-0007-common-authorization.md)

## Build from a pinned checkout

Build jobs need Git access to Portal. Git fetches the public submodule anonymously. Initialize the submodule before running `bun install --frozen-lockfile` at the checkout root. Build each app from that checkout and publish its own `.output` directory. [Production build commands](production-runtime.md#build-and-start)

GitHub Actions uses its built-in read-only token to check out Portal and fetches the public submodule during recursive checkout. The workflow discards checkout credentials before executing project scripts.

Publish changes to the shared repository before pinning them here. Check out the published commit in `packages/`, run `bun install` to update the consumer lockfile if dependencies changed, and commit the gitlink and any lockfile changes together. An ordinary `git submodule update --init --recursive` restores the recorded version.

## Lint policy

Portal and Admin use the shared rules through their flat config and supply the paths, import aliases, and authorization policy. New reusable rule implementations and their mechanics tests belong in the shared ESLint plugin. The apps keep their route maps, exceptions, and resolved-config tests. [Plugin options](../packages/gcs-common-lint/README.md)

| Check | Portal usage and GCS-SSC applicability |
| --- | --- |
| Comment inventory and baseline | The same parser-based scanner and baseline design exist in both repositories. Portal consumes the shared scanner now. GCS-SSC could adopt it in development tooling with its own source roots and baseline. Preserve coverage for any vendor directories that GCS-SSC owns. |
| Required authorization | `gcs/require-authorization-guard` checks the owning imported guard, the actual request event, and ordering before protected work. Admin and Portal select their guards for exact versioned routes and verify the Better Auth catch-alls separately. The app policy permits only known request parameter parsing, the origin check, and setting the no-store header before authorization. |
| Browser secrets | Portal checks Vue, browser code and inline public Nuxt config. GCS-SSC has related public-build checks. All 683 checked JS, TS, and Vue files under the host's `app/` passed with its login flag `VITE_GCS_DEMO` explicitly allowlisted. The rule can run alongside the host's build checks. |
| Direct authorization calls | Portal permits raw calls only in its policy package and app adapters. GCS-SSC uses direct authorization in its API, so this rule would only fit areas where it requires wrappers. |
| TypeScript comments | Both use TypeScript ESLint's `ban-ts-comment` with different options. Keep those settings with each repo. |
| Import, identifier and UI policy | Portal owns its app and workspace boundaries, Sqid links, retired routes, approved GC Design composition, currency controls, route versioning, and exact Better Auth catch-alls. GCS-SSC owns its toast, i18n, database and other host conventions. |

GCS-SSC was inspected as a read-only reference at `dfabb759419f7e882595a431b049bb488dc6f3f4`. Its public installation and build still need to run without private tooling. Any later adoption of private checks belongs in its development tooling.
