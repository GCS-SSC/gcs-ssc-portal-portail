# Administration funding

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

## Catalogue and records

- The Admin shell opens `/funding` for the active agency. Root sees guidance to choose an agency administrator. The catalogue nests streams under their program and groups agreements and opportunities within each stream. Select a record to drill into its child records and setup actions. The `record` query selects a record within the active agency and survives a language change.
- Programs have bilingual names and descriptions and contain bilingual streams. Streams define cost categories, line items, and bilingual outcomes. Agreement activities reference outcomes by ID from the agreement’s stream. Streams contain opportunities and agreements independently. Agreement details lead to budgets, cost categories, subsections, and line items. Each detail shows its parent, source, and record reference. Line items display a localized Canadian-dollar amount.
- Opportunity details link to `/forms?opportunity=<id>`. Agreement details link to `/forms?stream=<id>` for the owning stream's bilingual sections and forms. Both pass the current interface language.
- [Fictional funding fixtures](../admin/app/data/agencyFunding.ts) seed both agencies. All extension records, including opportunities, are read-only and show fictional GCS source references. The Forms links remain available for both sources.

## Editing and recovery

- Manual records use the same add and edit dialog. New records inherit the current parent. Each save requires an English and French title. Programs also require both descriptions. Existing program records can load without descriptions until edited. Line items also require a non-negative Canadian-dollar amount with up to two decimal places.
- The native dialog uses the shared Admin sizing and scrolling rules. It focuses the first title field and restores focus to the action on close. Cancel and Escape discard the draft. The shared discard confirmation covers dirty navigation, including changes to the selected record.
- Save feedback appears on the catalogue or current record. Invalid inputs keep their values and show field messages. Storage read errors require Reset demo before editing. Failed writes retain session data and show a storage warning.
- Funding state persists local records in `gcs-ssc-admin-funding-demo-v2`. The stored data contains records from manual agencies. Source fixtures stay outside local storage. The shared Reset demo generation restores the seeds.
- The composable exposes `activeAgency`, `opportunities`, and `streams`. Each collection is computed from the active agency and contains records with `id`, `kind`, `parentId`, `title.en`, `title.fr`, and `amountCents`. Both collections are empty at root scope.

## Verification

- Funding domain tests cover stream ownership of agreements, required financial ancestry, and exact cents in English and French input. The Admin GCDS checker covers the component tags, events, and literal options on the page.
- [Delivery status](delivery-status.md#administration-tenant-demo-verification) records static browser coverage for manual record creation, read-only extension records, navigation, and responsive layouts.
