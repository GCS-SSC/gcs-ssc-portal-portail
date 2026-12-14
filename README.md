# GCS-SSC Administration and Portal

Administration and Portal are independent Nuxt apps. Staff use Admin to manage shared funding records directly in the Portal database. The Admin database stores staff access, agency settings and funding configuration. [Publication](architecture/implementation-plan.md#publish-context-to-portal) selects the revisions available to applicants. Agency API keys only [check connection metadata](architecture/app-boundaries.md#http-api-v1).

## Develop locally

Use a Git credential with access to this repository. The [GCS-SSC/gcs-packages submodule](https://github.com/GCS-SSC/gcs-packages) can be cloned anonymously. Clone recursively, then install from the root with Bun 1.3.13 or later and Node.js 24.

```bash
git clone --recurse-submodules https://github.com/GCS-SSC/gcs-ssc-portal-portail.git
cd gcs-ssc-portal-portail
bun install --frozen-lockfile
```

In an existing checkout, run `git submodule update --init --recursive` after switching revisions. [Shared package and build access](architecture/shared-packages.md#build-from-a-pinned-checkout)

Provision the databases, apply migrations, and configure Better Auth for each app. Use the origin you will open in your browser, including the port. [Database and environment setup](architecture/production-runtime.md)

```bash
bun run dev --app admin --port 3003 --public
bun run dev --app portal --port 3004 --public
```

Run each app in its own terminal. `--public` binds to all network interfaces. Managed local PostgreSQL migrations run on every launch. Stop both apps before using `--clean` to start with fresh demo databases. The launcher keeps the old database container as a backup. [Development launcher](architecture/verification.md#development-launcher) Without `--app`, the root command selects Admin. Admin defaults to port 3001 and Portal to 3000, both on loopback.

You can also run the same launcher from an app workspace.

```bash
bun run --cwd admin dev --host 0.0.0.0 --public --port 3003
```

## Seed local sign-in accounts
With Docker running, `bun run dev --app admin --port 3003` provisions, migrates and seeds both local databases automatically when database URLs are unset. A later Portal dev launch reuses the same container. For a custom hostname or proxy, set the app’s auth URL to the exact browser origin. For manually configured databases, use the workflow below.

The manual schema baselines require fresh databases. The managed launcher uses the isolated `gcs-ssc-portal-portail-manual-dev` container. For custom setup, use empty local PostgreSQL databases named `gcs_admin_dev` and `gcs_portal_dev`. Configure both migration URLs, run `bun run migrate:admin` and `bun run migrate:portal`. To load demo fixtures into those databases, run `bun scripts/testing/seed-browser.ts --local` before starting either app.

| App | Email | Password |
| --- | --- | --- |
| Admin root | `demo-admin@example.test` | `gcs-local-dev-password` |
| Admin agency administrator | `demo-agency-admin@example.test` | `gcs-local-dev-password` |
| Admin agency editor | `demo-agency-editor@example.test` | `gcs-local-dev-password` |
| Admin agency viewer | `demo-agency-viewer@example.test` | `gcs-local-dev-password` |
| Portal organization owner | `demo-applicant@example.test` | `gcs-local-dev-password` |
| Portal contributor | `demo-contributor@example.test` | `gcs-local-dev-password` |
| Portal read-only member | `demo-viewer@example.test` | `gcs-local-dev-password` |

A repeat seed restores the shared password for these accounts. For a regular environment, provision the root account with your chosen email and password. [Root provisioning](architecture/production-runtime.md#database-setup)

The seed publishes a bilingual agreement and progress report from Community Access Agency directly to Community Access Society in Portal. The report is a form the Portal owner can fill in and submit. The managed local launcher applies migrations and loads the fixtures before starting either app:

```bash
bun run dev --app admin --port 3003
bun run dev --app portal --port 3004
```

For manually configured databases, export the selected app’s runtime database URL before launching. When it points to the loopback seed database, both apps show a **Demo persona** picker, including with `--public`. Choose a persona and select **Sign in**. Administration defaults to root and the other Admin personas work in Community Access Agency. Portal defaults to the Community Access Society owner. Production builds require manual sign-in.

## Build and verify

- Run `bun run build` for both Nuxt servers, or `bun run --cwd admin build` or `bun run --cwd portal build` for one.
- Run `bun run typecheck`, `bun run test`, `bun run lint` and `bun run test:coverage`.
- After building both servers, run `bun run test:production` and `bun run test:e2e`. The suites provision disposable PostgreSQL instances through Docker. Install Chromium with `bun x playwright install chromium`.
