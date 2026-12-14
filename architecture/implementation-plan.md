# Portal and Administration production implementation plan

Staff manage funding manually. The two independently deployed Nuxt apps use [fresh PostgreSQL baselines](production-runtime.md#database-setup). Each browser calls its own server. The manual funding decision supersedes the external exchange in the [earlier requirements](implementation-evidence.md). See [deferred work](../deferred.md).

## Data ownership and access

The single-location requirement places every shared business record in the Portal database. Staff manage those records through Admin. The Admin database holds only staff identity, agency administration and setup data that applicants never use directly.

| Database | Data | Access |
| --- | --- | --- |
| Admin | Better Auth, root, agencies, staff grants, connection keys and staff action history | Admin only. A database administrator [provisions root](production-runtime.md#database-setup). Root manages agencies, accounts and [connection keys](app-boundaries.md#http-api-v1). |
| Admin | `business.agency_fiscal_years` and `business.manual_funding` for budgets, cost categories, subsections, line items, outcomes and activities | Admin configures these inputs. A database constraint limits the allowed record kinds. |
| Portal | `business.funding_records` for programs, streams and agreements, `contexts` for agreement schedules and financial terms, `opportunities`, `links`, `forms`, `other_form_categories` and `publications` | Admin’s restricted `portal_publisher` role reads and appends revisions. The Portal runtime reads published content through `business.resolved_publications`. |
| Portal | Applicant identities, organizations, invitations, memberships, subject grants, drafts, submissions and immutable evidence | Portal runtime. Admin can look up organization candidates, read permitted submissions and update business status. |
| Each owning database | Change events | [Audit](audit.md) uses separate reader permissions and stores access history independently. |

Each app authenticates through its own Better Auth session and evaluates grants through the [shared authorization service](adr-0007-common-authorization.md). Portal has no Admin database credential. Organization owners need an explicit grant for business access. Connection keys have no business permissions.

## Edit shared funding

- Authorized staff open the [manual catalogue](admin-funding.md). Admin reads the latest shared records and staff configuration for that agency. The catalogue revision is the greatest revision across both sets. Opportunities have their own revisions.
- A write locks the agency and rechecks identity and scope in Admin. The restricted Portal transaction carries the same actor and request ID. A catalogue edit changes either shared records or staff configuration. Reject mixed edits and stale revisions. A no-op preserves the revision. Cancellation leaves the last saved state intact.
- Admin allocates staff-created record IDs using its PostgreSQL sequence. Portal allocates applicant-created records and publication order. The agency ID scopes all staff-managed data. Portal organization links reference the actual organization row.
- A successful save is visible on reload in Admin. Portal applicants see only revisions selected by a publication. Setup data stays in Admin. The agreement's financial terms define the fields and amounts an applicant can use.

## Publish context to Portal

1. Authorized staff choose a configured agreement or opportunity and an explicit organization link. A name match never creates a link. Each bundle selects a subject and ordered form revisions. Claim and Forecast remain configurable financial fields within forms. See [financial setup](admin-funding.md#agreement-financial-workflow-setup).
2. Admin writes the publication directly to Portal under the publication lock. Its agency, organization, context, link and revision references identify the exact shared records. The database view resolves those references and the ordered form definitions on read. Generated financial forms belong to their publication. The sequence orders publications for a linked context.
3. Replaying an identical command returns the committed result. Reusing its key with different inputs fails. A failed Portal transaction preserves the previous publication. A link change retires the previous publication in the same Portal transaction. Staff can publish again with the new link.
4. Portal checks membership, subject, publication, schedule and audience. Draft creation pins the applicable publication. Review and submit recheck permissions and publication or balance revisions. Stale context has an explicit recovery path. Submitted records resolve their own immutable evidence.

## Submission receipts

[Final submission](adr-0005-unified-portal-submission.md) validates the reviewed draft and commits the receipt, definitions, answers and attachment metadata in Portal. Exact replay returns the existing receipt. Later edits, link changes and corrections preserve earlier evidence. The receipt confirms Portal submission only. File storage policy remains [deferred](../deferred.md).

Use the [verification gates](verification.md) for role isolation, denial, publication recovery, immutable evidence and bilingual browser journeys. The disposable production harness checks the [Admin table boundary](../scripts/testing/check-admin-ownership.sql) and [Portal role grants](../scripts/testing/check-portal-ownership.sql) before starting the servers.
