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

## Production catalogue navigation

- The requested Admin journey begins at Funding for an authorized agency. The program catalogue uses the same search, result rows and pagination as agreement and opportunity browsing. The initial result list includes manually entered and synchronized programs. Opening a program shows its stream list on the detail page. Opening a stream shows searchable agreements and opportunities, with separate headings and add actions for manual records.
- The header breadcrumbs carry agency and parent context. A manual record keeps its ancestor titles in the trail, and a form detail links back to its context in Forms. Search and paging leave the underlying records unchanged. Returning up a level restores the catalogue state in the same session.
- Verify direct entry, bilingual search, empty results, paging focus, keyboard operation, breadcrumb navigation, narrow layouts and retry. Existing API coverage owns agency authorization and the records returned for each parent.

An authorized agency administrator opens Funding and chooses a program, then a stream. Each stream exposes its own agreements and opportunities. Manual records use separate sections under a shared search and record type selector. Program search matches bilingual program titles and record references. Stream and record searches stay within their parent. Lists display up to 25 results per page. Breadcrumbs go up a level. Program search and paging survive a return to the catalogue. Returning to a stream in the same Funding session restores its filters and pages. Paging inside a stream focuses the updated section. Record URLs survive reload and language changes. Opening a missing manual record shows a breadcrumb back to Funding. Browsing leaves all stored records unchanged.

Imported records use the same progression when the source publishes program and stream metadata. Older records with missing program metadata are grouped under “Program information unavailable” and still open through their stream. A separate stream search and record type filter narrow imported results before pagination. Forms and Organizations keep direct record links and their own context search.

The disposable browser catalogue exercise covers a program after the first page, bilingual search, stream-scoped agreement and opportunity navigation, opening a stream again from its URL, and searching organizations beyond the first page. The large fixture runs only in the browser test databases.

An authorized organization-link editor searches Portal organizations by name or ID. Candidates are paged independently of linked organizations. Admin can search and page through existing links for the selected record. Existing links display their organization names even when those organizations are outside the current candidate page. Cancelling an edit preserves the mapping.

The agency-scoped funding folders endpoint searches and pages both manual program records and synchronized program groups. The manual browse response supports editing and contains programs or the selected record, its ancestors, its immediate children, and any stream outcomes required for editing. PostgreSQL still stores the revisioned catalogue as a snapshot. Admin fetches the complete snapshot when saving and checks the revision from the browse response.

Admin funding and Portal opportunities use the same shared catalogue grid, search field, filter sidebar and result cards. On Funding, an authorized agency user can search the program list, open a program and then open a stream. The stream catalogue can narrow to agreements or opportunities. Verify the journey by keyboard and at narrow widths, including loading, no matches, retry, paging, direct entry, and breadcrumb return. Browsing makes no persisted changes. Existing route and database authorization checks apply independently of the shared presentation.

## Production funding workspace tasks

The redesign requested for the three Funding destinations uses the existing Portal sidebar in an agency-scoped workspace. The sidebar sits beside content on wide screens and above it on narrow screens. Forms tasks appear in a second group in the same sidebar. Root and agency staff enter through the Home agency picker or a direct scoped link. The header search slot displays the selected agency’s full name on desktop and acronym on mobile in a bordered label beside a Change link to Home. The side navigation indicates the current destination. Moving between destinations keeps the agency in the URL. A missing or inaccessible agency offers a link to the Home picker.

- **Funding catalogue** lists programs and opens streams immediately after a program is selected. Streams list agreements and opportunities. Existing add and edit dialogs retain their fields, validation, saves, cancellation, and retry. Return through the breadcrumbs or the workspace navigation.
- **Organization links** starts with searchable agreements and opportunities when no record is selected. Opening a result shows its name and the linked organizations. Change funding record returns to the chooser. Direct entry and reload restore the selected record. An invalid selection shows the existing error and the chooser link. Searching and moving between records makes no writes. Link an organization opens a focused editor. Cancel and a successful save close it and restore focus to the action. Edit and unlink retain their permissions, validation, and confirmation exits.
- **Forms** opens the library by default. Staff can select Publish to a funding record or Other forms and submissions. Publication uses the same funding-record chooser as Organization links. Direct links from a funding record open publication for that record. The publication and history stay together. The library retains form creation and editing. Publication also offers Create form with the selected record available to the editor. Other forms retains categories, publication, and submission review.
- Browser verification covers the three destinations, keyboard access, explicit record selection, no matches and recovery, direct entry and reload, and the existing write and cancel journeys. Existing API integration and domain suites own persistence and authorization decisions. The redesign adds no API or database contract.

### Agreement financial workflow setup

For a manual agreement, build the budget in the Funding catalogue, then open Configure funding context. Select the budget and enter the fiscal start month. The saved context takes eligible combinations and allocations from the budget categories, subsections, and line items. Connected agreements use fiscal budgets supplied by their source.

From the agreement’s publication screen, select the organization link and enable Claims and Forecasts separately by choosing a fiscal year. Forecasts can use monthly or quarterly entry. Supplemental questionnaires are optional and pin their published revisions. Confirm publication to make the resulting workspaces available to authorized applicants. [Portal financial submission contract](portal-forms.md#agreement-financial-submissions)
