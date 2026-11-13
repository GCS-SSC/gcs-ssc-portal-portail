# GCS Portal Design

Private repository: [GCS-SSC/gcs-ssc-portal-portail](https://github.com/GCS-SSC/gcs-ssc-portal-portail).

- `gcs-ssc-portal-portail`: static Nuxt 4/Vue 3 UX demo; independent Administration (`admin/`) and Portal (`portal/`) apps.
- Portal follows the approved [Portal UX scope](architecture/portal-scope.md). The later [Administration scope](architecture/admin-scope.md) approves form development and links between Portal organizations and internal GCS organizations. See [delivery status](architecture/delivery-status.md) for verified results and unfinished coverage, [architecture](architecture/README.md) for contracts, and the [agent guide](AGENTS.md) for development rules.

## Run

- Prerequisites: Bun 1.3.13+ and Node.js 24 LTS.
- Install: `bun install`.
- Portal: `bun run dev:portal` at `http://localhost:3000`.
- Administration: `bun run dev:admin` at `http://localhost:3001`; use a separate terminal for concurrent development.

## Verify and generate

- Type checks: `bun run typecheck`.
- Static generation: `bun run build`; each app uses `nuxt generate`, producing its own `.output/public/`. No production Nuxt server required.
- Local generated-site preview: `bun run preview:portal` or `bun run preview:admin`.
- Behavior tests: `bun run --cwd portal test` and `bun run --cwd admin test`. GCDS component contract checks: `bun run --cwd portal check:gcds` and `bun run --cwd admin check:gcds`; no general lint command is configured. See [Verification](architecture/verification.md) for static-host checks and required browser journeys.
- Publish each app's `.output/public/` independently. Portal hosting needs an SPA fallback for browser-created records; see [static routing](architecture/portal-navigation.md).

## Demo boundaries

- Sign-in, permissions, invitations, saves, and submissions are local simulations with fictional fixtures. People and invitations retain IDs and names; sign-in aliases are derived at runtime. No identity addresses or passwords are collected for persistence, and no email is sent. [Portal state](architecture/portal-state.md) describes legacy migration and storage recovery.
- Browser persistence supports drafts and organization changes. **Reset demo** restores seeded data. Unavailable or corrupt storage has an explicit recovery path.
- Attachments retain metadata only. Files are never uploaded or retained.
- Portal and Administration have no runtime dependency on each other or sibling applications. The approved Administration scope uses [read-only simulated upstream GCS records](architecture/app-boundaries.md#simulated-upstream-gcs-relationship). Organization links and form changes remain app-local; no connector or real database access is added. The production relationship is [documentation only](architecture/app-boundaries.md#future-gcs-database-relationship).
