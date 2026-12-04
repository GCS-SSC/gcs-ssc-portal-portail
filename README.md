# GCS-SSC Administration and Portal

Administration and Portal are independent Nuxt apps. The [GCS-SSC extension](extensions/gcs-ssc-portal/README.md) runs inside the GCS-SSC host.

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
bun run dev --app admin --port 3003 --clean --public
bun run dev --app portal --port 3004 --public
```

Run each app in its own terminal. `--public` binds to all network interfaces. `--clean` clears only the selected app's Nuxt cache. Without `--app`, the root command selects Admin. Admin defaults to port 3001 and Portal to 3000, both on loopback.

You can also run the same launcher from an app workspace.

```bash
bun run --cwd admin dev --host 0.0.0.0 --public --port 3003
```

## Seed local sign-in accounts
With Docker running, `bun run dev --app admin --port 3003 --seed` provisions and migrates both local databases automatically when database URLs are unset. A later Portal dev launch reuses the same container. For a custom hostname or proxy, set the app’s auth URL to the exact browser origin. For manually configured databases, use the workflow below.

Use dedicated local PostgreSQL databases named `gcs_admin_dev` and `gcs_portal_dev`. Configure both migration URLs, run `bun run migrate:admin` and `bun run migrate:portal`. Start either app with `dev --seed`.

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

The seed links Community Access Agency in Admin to Community Access Society in Portal. It publishes a bilingual agreement and progress report the Portal owner can fill in and submit. You can seed and start a migrated local setup together:

```bash
bun run dev --app admin --port 3003 --seed
bun run dev --app portal --port 3004 --seed
```

For manually configured databases, export the selected app’s runtime database URL before launching. When it points to the loopback seed database, both apps show a **Demo persona** picker, including with `--public`. Choose a persona and select **Sign in**. Administration defaults to root and the other Admin personas work in Community Access Agency. Portal defaults to the Community Access Society owner. For an existing local database, run once with `--seed` to add the staff and member accounts. Production builds require manual sign-in.

## Build and verify

- Run `bun run build` for both Nuxt servers, or `bun run --cwd admin build` or `bun run --cwd portal build` for one.
- Run `bun run typecheck`, `bun run test`, `bun run lint` and `bun run test:coverage`.
- After building both servers, run `bun run test:production` and `bun run test:e2e`. The suites provision disposable PostgreSQL instances through Docker. Install Chromium with `bun x playwright install chromium`.
- Run the extension's `typecheck` and `test` with the public SDK available. [Extension verification](extensions/gcs-ssc-portal/README.md)
