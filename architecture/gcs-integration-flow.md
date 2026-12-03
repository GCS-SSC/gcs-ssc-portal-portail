# GCS-SSC integration flow

Approved initial scope, 2026-12-03. This document specifies the target behavior. Implementation and verification are tracked in the [production plan](implementation-plan.md) and [delivery status](delivery-status.md).

## Ownership

| Component | Responsibility |
| --- | --- |
| GCS-SSC host | Authorize source reads and casework writes through the public SDK. Own native records, status, assignments, requests, and casework history. |
| New GCS extension | Send authorized context to Admin, pull and stage submissions, invoke host operations, and report committed receipts. Provide staff controls for sync and organization verification. |
| Portal Admin | Own the scoped integration API, store source revisions and verified organization links, and publish eligible context to Portal. |
| Portal | Own applicant drafts and immutable submitted definitions, answers, and attachment metadata. Display authorized context, requests, and submission history. |

The extension exchanges data through the Admin API. Admin and Portal retain their documented database access. The existing connector is a reference for verification, delivery, and Intake import behavior. See the [application boundaries](app-boundaries.md).

## First enablement and recovery

1. On first enablement, the extension sends a paged agency snapshot of Portal-eligible programs, streams, agreements, proponents, budgets and balances, Stream field definitions, and funding opportunities. Include eligible records created before enablement and their applicable older fiscal-year data. The host applies visibility rules and supplies stable source IDs, revisions, and retirement information.
2. Admin applies updates by source identity and revision. Keep the last valid publication readable during an interrupted refresh. Apply absence-based retirement only after a complete authorized scan confirms that records are gone or ineligible. Use live updates for subsequent changes and prevent stale work from overwriting newer revisions.
3. On re-enable, automatically reconcile current GCS state and resume the Admin submission feed. If the saved feed position has expired, recover outstanding submissions by stable ID and reuse existing receipts. A staff **Sync current state** action can run reconciliation again and shows progress, errors, and the last successful sync.
4. Stage each submission before processing it. Send Admin the native reference after GCS commits. Retry lost acknowledgments without duplicating a native record. Keep blocked items visible with their reason and preserve submitted evidence during recovery.

The initial sync restores eligible context. Bulk import of old GCS Claims, Forecasts, and payments into Portal history is outside the initial scope. See [ADR 0001](adr-0001-gcs-sync-and-identity.md).

## Verify organization links

Authorized staff open a GCS Proponent in the new extension, search for the Portal organization, and confirm the link with a note. GCS checks the staff member's authority on the Proponent. Admin stores the verified agency link, including who verified it, when, and why. Verification queues the Proponent's eligible agreements for sync and enables publication to the linked organization.

Each Portal organization has at most one active Proponent link per agency. Authorized corrections require a reason and preserve the identities pinned to earlier submissions. Check the verified identity and the applicable agreement or opportunity at import. Keep an import pending when its mapping is missing or conflicts with submitted evidence. See [Admin organization links](admin-state.md#explicit-organization-links).

## Import native casework

- **Claims and Forecasts.** The host checks the caller, agreement, proponent, Stream, and active assignment in the write transaction. The first receipt and native draft commit together. An exact replay returns the stored result. Corrections update the same draft and preserve earlier evidence.
- **Funding Applications.** Reuse the host Opportunity projection and Intake import operations. One complete submitted application, including all its forms, creates one Intake. The extension resolves the Opportunity and verified Proponent and supplies the configured owning-agency group. The host independently checks Opportunity eligibility, Proponent access, and group eligibility. Keep blocked mappings or configuration visible for recovery.

| Intake field | Initial import |
| --- | --- |
| `id` | GCS allocates the Common Entity ID and displays it as the Application ID. |
| `egcs_fi_applicationid` | The extension supplies the stable positive numeric import reference required by the current import contract. A collision needs staff review. |
| `egcs_fi_application` | Working application JSON from the submitted answers. |
| `egcs_fi_fundingopportunity` | Mapped GCS Opportunity. Its selected Streams and linked setups govern eligibility for review and workflow. |
| `egcs_fi_applicantrecipient` | Verified GCS Proponent. |
| `egcs_fi_status` | Protected, read-only **Submitted** status owned by the agency. Manual creation uses **Draft**. |
| `_deleted` | False at creation. A retry preserves any later retirement. |
| `egcs_fi_sourcesystem`, `egcs_fi_externalsourceid` | Immutable source identity and external submission reference for deduplication. Display the external submission reference separately from the internal ID. |
| `egcs_fi_sourceexport` | Complete, immutable original submission export. |
| `egcs_fi_group`, `egcs_fi_groupclaimedby` | Configured administrative group and an empty claimant until an eligible staff member claims the Intake and receives an exact assignment. |

An exact retry returns the same Intake. Changed evidence for the same source identity, conflicting mappings, and numeric collisions produce explicit conflicts. An authorized resubmission is a new revision of the same Intake. See [ADR 0002](adr-0002-funding-intake-lifecycle.md).

## Review and revise a Funding Application

Use Claims as the navigation reference. Under **Submission**, provide **Profile** for the existing Intake details, identifiers, status, and assignment, **Application** for the submitted answers, and **Requests** for questions, replies, and eligible files. Provide **History** for the case timeline.

Move the Claims Additional Vue component into Common and migrate its callers. Render working answers from the field definitions pinned to the submitted application. Add view and edit components for Portal field types that lack a GCS Custom Field equivalent. These components do not extend the host field authoring catalogue. Keep the original export accessible using the app's read-only presentation.

Submitted and terminal states are read-only for working answers. Staff edits require a writable state and existing Intake authorization and assignment. Staff with the relevant authority may issue requests or return a Submitted application through explicit workflow actions. A Portal revision updates the same Intake and returns it to Submitted. The original export and prior versions remain readable.

Reuse the shared Requests and History facilities across Claims, Forecasts, applications, and other forms. Scope Intake threads, individual replies, and file access to the exact Intake and linked applicant. Keep internal notes and files private. Record submissions, requests and replies, returns, revisions, and status changes in History. The extension relays that exchange through Admin. Financial returns and the general agreement form staff view are follow-up work.

## Acceptance and verification

Record cases against the approved requirements and run the applicable [verification gates](verification.md#automated-journey-gates). Cover these journeys with unit tests, PostgreSQL and API integration tests, SDK contract tests, and built browser tests where applicable.

| Journey | Entry and expected outcomes |
| --- | --- |
| Enable or recover sync | An agency operator connects an existing GCS agency or re-enables its connection. Show eligible pre-existing data after the completed sync. Exercise partial scans, stale updates, retirement, missed events, expired positions, and durable replay. Verify interruption keeps the prior publication and authorized retry converges. |
| Verify an organization | Authorized staff enter from a GCS Proponent, search, cancel or confirm, and correct a link with a reason. Verify scope denial, stale conflicts, agreement visibility, and unchanged earlier identity evidence. |
| Deliver financial submissions | An authorized Portal user submits a Claim or Forecast against a published agreement. Verify native draft creation, duplicate pulls, lost acknowledgment, denied identity, and same-record corrections. |
| Deliver a Funding Application | A linked Portal applicant submits against a published Opportunity. Verify field mapping, protected status, group claim, complete evidence, concurrent retries, conflict outcomes, and recovery after fixing mappings. |
| Review and revise an Intake | Staff open Profile, Application, Requests, and History directly or through navigation. Verify read-only and authorized edit states, shared-file access, denied private files, reply, return, resubmit, and prior revisions remaining visible. |

Exercise both languages, keyboard and focus, narrow layouts, direct entry and reload, cancellation, and recovery where the journey exposes them. Use disposable databases, configured runtime roles, and fictional evidence.
