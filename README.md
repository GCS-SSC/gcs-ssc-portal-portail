# GCS-SSC Administration and Portal

Administration and Portal are independent Nuxt apps. The [GCS-SSC extension](extensions/gcs-ssc-portal/README.md) runs inside the GCS-SSC host.

## Develop locally

Install Bun 1.3.13 or later and Node.js 24, then run `bun install`. Provision the databases, apply migrations, and configure Better Auth for each app. Use the origin you will open in your browser, including the port. [Database and environment setup](architecture/production-runtime.md)

```bash
bun run dev --app admin --port 3003 --clean --public
bun run dev --app portal --port 3004 --public
```

Run each app in its own terminal. `--public` binds to all network interfaces. `--clean` clears only the selected app's Nuxt cache. Without `--app`, the root command selects Admin. Admin defaults to port 3001 and Portal to 3000, both on loopback.

You can also run the same launcher from an app workspace.

```bash
bun run --cwd admin dev --host 0.0.0.0 --public --port 3003
```

## Build and verify

- Run `bun run build` for both Nuxt servers, or `bun run --cwd admin build` or `bun run --cwd portal build` for one.
- Run `bun run typecheck`, `bun run test`, `bun run lint` and `bun run test:coverage`.
- After building both servers, run `bun run test:production` and `bun run test:e2e`. The suites provision disposable PostgreSQL instances through Docker. Install Chromium with `bun x playwright install chromium`.
- Run the extension's `typecheck` and `test` with the public SDK available. [Extension verification](extensions/gcs-ssc-portal/README.md)
