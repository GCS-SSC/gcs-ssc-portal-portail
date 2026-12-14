# Portal and Administration production implementation plan

Staff manage funding manually. The two independently deployed Nuxt apps use [fresh PostgreSQL baselines](production-runtime.md#database-setup). Each browser calls its own server. The manual funding decision supersedes the external exchange in the [earlier requirements](implementation-evidence.md). See [deferred work](../deferred.md).

## Data ownership and access

The single-location requirement places every shared business record in the Portal database. Staff manage those records through Admin. The Admin database holds only staff identity, agency administration and setup data that applicants never use directly.

| Database | Data | Access |
| --- | --- | --- |
| Admin | Better Auth, root, agencies, staff grants, connection keys and staff action history | Admin only. A database administrator [provisions root](production-runtime.md#database-setup). Root manages agencies, accounts and [connection keys](app-boundaries.md#http-api-v1). |
| Admin | `business.agency_fiscal_years` and `business.manual_funding` for budgets, cost categories, subsections, line items, outcomes and activities | Admin configures these inputs. A database constraint limits the allowed record kinds. |
| Admin | `business.application_setups` stores staff-only working definitions, ordered form pins, checks acknowledgement, release history and replay commands | Agency readers inspect setup. Writers save, release and unpublish. Portal receives published pins only. |
| Portal | `business.funding_records` for programs, streams and agreements, `contexts` for agreement schedules and financial terms, `funding_agency_revisions`, `opportunities`, `forms`, `other_form_categories` and `publications` | Admin’s restricted `portal_publisher` role reads and appends revisions. The Portal runtime reads published content through `business.resolved_publications`. |
| Portal | Applicant identities, organizations, invitations, memberships, subject grants, drafts, submissions and immutable evidence | Portal runtime. Admin can read organization IDs and names, read permitted submissions and update business status. |
| Each owning database | Change events | [Audit](audit.md) uses separate reader permissions and stores access history independently. |

Each app authenticates through its own Better Auth session and evaluates grants through the [shared authorization service](adr-0007-common-authorization.md). Portal has no Admin database credential. Organization owners need an explicit grant for business access. Connection keys have no business permissions.

### Business data stored as JSON

The opportunity listing tables have no JSON columns. The following inventory covers the remaining JSON columns in each app’s `business` schema.

| Area | Current storage |
| --- | --- |
| Admin funding | `manual_funding.records` contains budgets, cost structures, outcomes and activities. |
| Admin application authoring | `application_setups.setup` and `command` carry questionnaire work, selection, release state, the released eligibility snapshot and replay data. |
| Portal funding | `funding_records.record` holds program, stream and agreement details. `contexts.context` holds agreement terms and pins. The listing references each stream by foreign key. |
| Portal form delivery | `forms.definition`, `other_form_categories.title`, `publications.payload` and `publications.request` hold definitions, labels, publication pins and replay data. Publication references the listing revision. |
| Portal applicant work | `drafts.answers`, `drafts.application_checks`, `submissions.business_status`, `submission_evidence.payload` and `follow_ups.payload` contain draft inputs, status, immutable receipts and subsequent events. |

## Edit shared funding

- The requested [relational listing](../portal/server/database/migrations/013_opportunity_listings.sql) stores one row per agency, opportunity and revision. Columns hold bilingual names and prose, reference, contact, UTC instants, CAD cents, support choice and funding agency reference. Ordered child rows hold stream pins, applicant types, locations, objectives and guidance links. The application destination still follows the selected application and publication pins. Form definitions, responses and submitted evidence retain their own JSON contracts.
- The restricted publisher calls `business.append_opportunity` to insert the whole revision atomically. It cannot add children to an existing revision. `business.resolved_opportunities` assembles the API response for both apps. JSON is a transport and view format for listings. Verify that no listing table has document columns, missing or wrong-kind streams and invalid awards fail, repeated rows keep their order, and later edits cannot change previously published data.
- The [funding agency selection](admin-funding.md#funding-agency-selection) is independent of opportunity ownership. Admin verifies a new selection against its own agency directory. PostgreSQL foreign keys stay within one database, so the restricted publisher records the selected agency ID and bilingual name in Portal’s append-only `business.funding_agency_revisions`. The opportunity’s `funding_agency_id` and `funding_agency_revision` reference that row together. Both can be null for unfinished listings. Reject missing references and partial keys. Resolve the bilingual selection in `business.resolved_opportunities`. Existing publications and receipts keep their pinned names.
- Authorized staff open the [manual catalogue](admin-funding.md). Admin reads the latest shared records and staff configuration for that agency. The catalogue revision is the greatest revision across both sets. Opportunities have their own revisions.
- A write locks the agency and rechecks identity and scope in Admin. The restricted Portal transaction carries the same actor and request ID. A catalogue edit changes either shared records or staff configuration. Reject mixed edits and stale revisions. A no-op preserves the revision. Cancellation leaves the last saved state intact.
- Admin allocates staff-created record IDs using its PostgreSQL sequence. Portal allocates applicant-created records and publication order. The agency ID scopes all staff-managed data. Each publication references the Portal organization row by foreign key.
- A successful save is visible on reload in Admin. Portal applicants see only revisions selected by a publication. Setup data stays in Admin. The agreement's financial terms define the fields and amounts an applicant can use.

## Publish context to Portal

1. Authorized staff choose a configured agreement or opportunity and one [Portal organization](admin-funding.md#direct-publication-to-portal-organizations). Each bundle selects a subject and ordered form revisions. Claim and Forecast remain configurable financial fields within forms. See [financial setup](admin-funding.md#agreement-financial-workflow-setup).
2. Admin writes the publication directly to Portal under the publication lock. Its agency, organization, context and revision references identify the exact shared records. The database view resolves those references and the ordered form definitions on read. Generated financial forms belong to their publication. The sequence orders publications per agency, context and recipient.
3. Replaying an identical command returns the committed result. Reusing its key with different inputs fails. A failed Portal transaction preserves the previous publication. Selecting a different organization does not change an existing recipient’s publication.
4. Portal checks membership, subject, publication, schedule and audience. Draft creation pins the applicable publication. Review and submit recheck permissions and publication or balance revisions. Stale context has an explicit recovery path. Submitted records resolve their own immutable evidence.

### Opportunity intake

- [Release](../admin/server/domain/application-release.ts) checks the setup and opportunity revisions, bilingual eligibility, versioned acknowledgement and ready questionnaires. Release alone gives applicants no access. Listing publication must match the released revision, criteria and ordered form pins. Applicants still need membership and the scoped application grant.
- Unpublishing returns the setup to editing. With an active audience for that release, select one recipient and the current publication ID. Under the publication lock, [pause](../admin/server/domain/authoring.ts) appends a readable listing with intake disabled. Other recipients retain their publications. Without an audience, staff can return directly to editing.
- The [nested transactions](../admin/server/database/portal.ts) commit Portal first. If Admin then fails, intake stays paused. Retry the identical command against unchanged revisions. An already paused head needs no second insert. After Admin commits, the same actor can replay the latest command. Reload on conflicting revisions.
- Release again and republish to reopen intake for that recipient. Require fresh review for compatible work. Changed recipient, streams, eligibility or questionnaire pins require [explicit recovery](portal-state.md#production-submission-lifecycle).

## Submission receipts

[Final submission](adr-0005-unified-portal-submission.md) validates the reviewed draft and commits the receipt, definitions, answers and attachment metadata in Portal. Exact replay returns the existing receipt. Later edits, publications and corrections preserve earlier evidence. The receipt confirms Portal submission only. File storage policy remains [deferred](../deferred.md).

For applications, `originatingPublicationId` pins the draft’s questionnaire source. The effective publication at fresh review and submission supplies `publicationId`, `applicationRevision`, `contextRevision`, recipient and context IDs, visible context and eligibility. Portal preserves these alongside the confirmed checks and ordered items. Exact replay returns the original evidence even during a pause.

Use the [verification gates](verification.md) for role isolation, denial, publication recovery, immutable evidence and bilingual browser journeys. The disposable production harness checks the [Admin table boundary](../scripts/testing/check-admin-ownership.sql) and [Portal role grants](../scripts/testing/check-portal-ownership.sql) before starting the servers.
