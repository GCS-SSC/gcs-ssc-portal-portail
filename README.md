# GCS-SSC Administration and Portal

Private repository: [GCS-SSC/gcs-ssc-portal-portail](https://github.com/GCS-SSC/gcs-ssc-portal-portail).

Administration (`admin/`) and Portal (`portal/`) are independent Nuxt 4 and Vue 3 apps. Each app has a static demo and a separate server build. See [production runtime setup](architecture/production-runtime.md) for identity, databases, migrations and GCS integration.

## Run the demos

- Install Bun 1.3.13 or later and Node.js 24 LTS.
- Run `bun install`.
- For Portal, run `bun run dev:portal` and open `http://localhost:3000`.
- For Administration, run `bun run dev` and open `http://localhost:3001`.

## Run the database-backed demo

Start Docker and run these commands from the repository root.

```bash
bun run build:admin:server
bun run build:portal:server
bun run demo:postgres
```

The launcher starts disposable PostgreSQL databases and prints the URLs and demo credentials. Sign in as `demo-admin@example.test` on port 3181 or `demo-applicant@example.test` on port 3180. In Portal, open the Community access agreement and complete its published Project progress report. Press Ctrl-C to discard the demo databases.

To keep the seeded records across restarts, provision persistent PostgreSQL databases and run `bun run seed:postgres` once with both migration URLs and a password supplied through `DEMO_PASSWORD`. Then launch the regular server builds with their runtime credentials. [Persistent seeded setup](architecture/production-runtime.md#persistent-seeded-databases)

## Verify and generate

- Type check with `bun run typecheck`.
- Run both app test suites with `bun run test`.
- Run `bun run test:coverage` to enforce 80% in each coverage metric.
- After building both servers, run `bun run test:production` for PostgreSQL integration and `bun run test:e2e` for Chromium journeys. Install the browser with `bun x playwright install chromium`. Both suites start disposable databases through Docker.
- Run the shared authorization and app boundary lint gates with `bun run lint`.
- Check server types with `bun run typecheck:server`. Build them separately with `bun run build:admin:server` and `bun run build:portal:server`.
- Generate static files with `bun run build`. Each app writes its own `.output/public/` directory for static hosting.
- Preview locally with `bun run preview:admin` or `bun run preview:portal`. See [verification](architecture/verification.md) for static-host checks.

In the Administration demo, switch personas in Workspace to open the tasks available to each agency. Agreements lead to bilingual form sections for their streams. Opportunities have a separate form entry. See the [Administration scope](architecture/admin-scope.md) and [delivery evidence](architecture/delivery-status.md).
