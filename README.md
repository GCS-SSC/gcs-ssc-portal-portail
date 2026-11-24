# GCS Portal Design

Private repository: [GCS-SSC/gcs-ssc-portal-portail](https://github.com/GCS-SSC/gcs-ssc-portal-portail).

Administration (`admin/`) and Portal (`portal/`) are independent static Nuxt 4 and Vue 3 demos. The Portal rebuild includes simulated sign-in, Home, and Agreements mockups. The [approved Portal scope](architecture/portal-scope.md) and [delivery history](architecture/delivery-status.md) remain available.

## Run

- Install Bun 1.3.13 or later and Node.js 24 LTS.
- Run `bun install`.
- For Portal, run `bun run dev:portal` and open `http://localhost:3000`.
- For Administration, run `bun run dev` and open `http://localhost:3001`.

## Verify and generate

- Type check with `bun run typecheck`.
- Run behavior tests with `bun run --cwd admin test`.
- Check GCDS component usage with `bun run --cwd admin check:gcds`.
- Generate static files with `bun run build`. Each app writes its own `.output/public/` directory for static hosting.
- Preview locally with `bun run preview:admin` or `bun run preview:portal`. See [verification](architecture/verification.md) for static-host checks.

Administration uses fictional data and local simulations for forms and organization links. See the [approved Administration scope](architecture/admin-scope.md), [architecture index](architecture/README.md), and [agent guide](AGENTS.md).
