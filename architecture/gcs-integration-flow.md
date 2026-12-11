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

### Portal Intake acknowledgment

The Admin receipt envelope uses the export's decimal `sequence`, numeric `revision`, `linkId` and numeric `linkRevision`. For an application export, `itemId: "application"` is reserved for the whole application. Post `{ "status": "staged", "reason": "…" }` or `{ "status": "blocked", "reason": "…" }` for delivery progress. After the host commits, post `{ "status": "imported", "kind": "intake", "nativeId": "703" }`, with the actual positive decimal Intake ID as a string. Admin checks the pinned opportunity, organization and proponent against the active link and the submission. An exact stored receipt can be replayed after the link or submission revision changes, subject to current integration authorization.

Admin stores both Portal native references in one transaction. The Intake ID serves as both references in later scoped commands, so an Intake can receive those commands immediately after acknowledgment. The applicant receipt exposes the aggregate reference as `nativeId`. It is null before import and also appears when an authorized applicant reads an earlier revision.

## Review and revise a Funding Application

Use Claims as the navigation reference. Under **Submission**, provide **Profile** for the existing Intake details, identifiers, status, and assignment, **Application** for the submitted answers, and **Requests** for questions, replies, and eligible files. Provide **History** for the case timeline.

Move the Claims Additional Vue component into Common and migrate its callers. Render working answers from the field definitions pinned to the submitted application. Add view and edit components for Portal field types that lack a GCS Custom Field equivalent. These components do not extend the host field authoring catalogue. Keep the original export accessible using the app's read-only presentation.

Submitted and terminal states are read-only for working answers. Staff edits require a writable state and existing Intake authorization and assignment. Staff with the relevant authority may issue requests or return a Submitted application through explicit workflow actions. A Portal revision updates the same Intake and returns it to Submitted. The original export and prior versions remain readable.

Reuse the shared Requests and History facilities across Claims, Forecasts, applications, and other forms. Scope Intake threads, individual replies, and file access to the exact Intake and linked applicant. Keep internal notes and files private. Record submissions, requests and replies, returns, revisions, and status changes in History. The extension relays that exchange through Admin. When the host supplies an applicant-visible reviewer display name on an information request or return offer, Admin stores it with that event and Portal displays it on the corresponding request. Missing names leave the generic reviewer label. Portal does not read host accounts or expose internal actor identifiers. The general agreement form staff view remains follow-up work.

## Acceptance and verification

Record cases against the approved requirements and run the applicable [verification gates](verification.md#automated-journey-gates). Cover these journeys with unit tests, PostgreSQL and API integration tests, SDK contract tests, and built browser tests where applicable.

| Journey | Entry and expected outcomes |
| --- | --- |
| Enable or recover sync | An agency operator connects an existing GCS agency or re-enables its connection. Show eligible pre-existing data after the completed sync. Exercise partial scans, stale updates, retirement, missed events, expired positions, and durable replay. Verify interruption keeps the prior publication and authorized retry converges. |
| Verify an organization | Authorized staff enter from a GCS Proponent, search, cancel or confirm, and correct a link with a reason. Verify scope denial, stale conflicts, agreement visibility, and unchanged earlier identity evidence. |
| Deliver financial submissions | An authorized Portal user submits a Claim or Forecast against a published agreement. Verify native draft creation, duplicate pulls, lost acknowledgment, denied identity, and same-record corrections. |
| Deliver a Funding Application | A linked Portal applicant submits against a published Opportunity. Verify field mapping, protected status, group claim, complete evidence, concurrent retries, conflict outcomes, and recovery after fixing mappings. |
| Review and revise an Intake | Staff open Profile, Application, Requests, and History directly or through navigation. Verify read-only and authorized edit states, shared-file access, denied private files, reply, return, resubmit, and prior revisions remaining visible. |
| Acknowledge a Portal application Intake | After a linked applicant submits all forms, the agency connector posts to `/v1/integration/submissions/:id/receipts` with the exact export sequence, revision and pinned link. Stage or block the aggregate under item ID `application`, then acknowledge the committed Intake. An acknowledgment sets both Portal native references in one transaction. Exact retries return the same receipt, and a resubmission targets the same Intake. An invalid outcome, mismatched export or link, inactive application, changed native target, unauthorized agency or connection, or backward transition leaves the native references untouched. Form-level receipts retain their own item IDs. |
| View an application receipt | A Portal applicant with opportunity view access opens the submission receipt directly or from history. Before import the reference is absent. After import, reload shows the committed Intake ID as an `I-` Sqid in the receipt header in either language. Historical revisions keep their evidence and read the same reference. A user without subject access cannot read it. There is no additional control or cancellation on the receipt header. |

Exercise both languages, keyboard and focus, narrow layouts, direct entry and reload, cancellation, and recovery where the journey exposes them. Use disposable databases, configured runtime roles, and fictional evidence.

### Agency-shared Intake acceptance

The December 3 outbound Intake requirement extends complete opportunity snapshots with optional `nativeApplications` metadata. A scoped connector sends only explicitly shared Intake records. Each opportunity accepts up to 250 distinct positive native decimal IDs with a proponent ID, UTC sharing timestamp and a nullable status with a bilingual label, supported colour and terminal flag. Manual Admin context cannot attach this metadata. Admin keeps the source list in its connection snapshot and writes only the matching entries to the scoped Portal publication. Portal returns the reference, status and UTC sharing date to an applicant with an explicit Application view grant. The catalogue reports availability and the workspace reads the current publication. Applicant exports use their existing context projection, which excludes the shared list.

| Actor and entry | Expected outcome |
| --- | --- |
| Connector submits a complete snapshot and staff publishes an opportunity to an active verified link | Persist the validated source revision. Publish only Intake records for that exact agency, connection, opportunity and linked Proponent into the linked organization. Reject invalid or duplicate records without changing the last good publication. Refreshes replace the complete shared set. |
| Applicant with Application view access opens Funding, selects the opportunity and opens Applications | The workspace shows agency-shared reference, status and sharing date separately from drafts and submitted forms, including when no applicant form is published. Direct entry and reload work in either language. The shared row has no editor, submission receipt, workflow action or cancellation. |
| Other organization or applicant without the subject grant requests the opportunity directly | The API returns no shared metadata. Withdrawing a share, retiring the opportunity or removing/remapping the link removes the former projection when the replacement publication takes effect. Failed delivery keeps the last good publication and a retry cannot restore a superseded mapping. |
| Linked applicant submits their own application | Persist the usual immutable form evidence and export. Agency-shared Intake metadata never enters the applicant export or creates a draft, submission or export of its own. |

### Synced submission badge acceptance

The December 3 default-private visibility authorization adds GET and PUT at `/v1/integration/submissions/:id/status-badge` for connectors with `submissions:ack`. A submitted record with both native references and its exact active verified link starts at badge revision zero with a null status. GET returns the current revision, link and native identity with the badge revision and status. PUT supplies that identity, the expected badge revision and the desired nullable status.

| Actor and entry | Expected outcome |
| --- | --- |
| Connector reads a linked submission and sets or clears its badge | Persist the bilingual display badge and advance its independent revision. A retry with the exact current identity and desired state returns the current value. GET allows recovery after a lost response. |
| Connector sends a stale revision, mismatched identity or request after link revocation, or uses another connection or an insufficient scope | Deny the operation before replay. A stale badge revision with a different desired value conflicts. No badge, sequence or lifecycle state changes. |
| Applicant opens submission history or a receipt | Show the current authorized badge above the system indicators in English or French, including on narrow screens. The system indicators, withdrawal, correction and requests continue to use lifecycle state. Clearing, replacing the submitted revision, revoking or remapping the link removes the display while retaining audit evidence. No new applicant action or cancellation is introduced. |
| Applicant with Application view access opens an opportunity with an agency-shared Intake | A shared record with null status still shows its reference, sharing date and shared state. Record sharing and status visibility have independent controls. |

PUT returns the same snapshot shape as GET. Both native IDs must be present. Replacing a submission revision hides its previous badge and keeps the badge counter monotonic. Changing an active verified link clears its former badge values in Portal before the Admin link change commits. If Portal cannot clear the badge, the link change rolls back and can be retried. Portal also checks its current publication for the exact active link before projecting a badge. The submission audit tracks badge values and revision changes under the existing organization audience.


### Financial Requests and Revisions

An assigned GCS reviewer creates an external question on a Portal-linked Claim or Forecast or returns the financial submission. The connector reads the exact current native receipt and publishes scoped text events to the existing Portal Communications and Revisions views. Private threads, notes and file contents stay in GCS. An applicant Manager can reply or accept an open return. The connector applies a reply in the existing native thread with a stable command identity. Pickup locks the return and moves it to Proponent Editing. The connector confirms pickup only after that reservation commits, and Portal opens the correction draft against the same source submission. A racing staff withdrawal or a revoked link prevents pickup. Repeated delivery preserves a single reply or reservation, and a corrected receipt updates the same financial target with earlier evidence retained.

### Connected Claim and Forecast fields

The GCS projection carries active financial Stream assignments with the agreement context. Admin publishes each target separately and places sections flagged before the financial form ahead of that form. Admin rejects publication when a mapped definition exceeds the shared form controls’ supported limits, such as precision above 20 decimal places. The Portal uses the pinned publication for draft resume and corrections. The financial delivery carries the pinned native field definitions and answers keyed by Agency field ID. Table and repeat cells retain their native keys and row IDs.

The connector submits the delivery through its authorized receipt capability. GCS checks the payload shape and preserves the Portal definitions and answers. It trusts the Portal’s publication-time validation for additional answers, including omissions. GCS continues enforcing linked scope, budget, currency and receipt revision rules. The ordinary GCS submission API still validates required fields against the host definitions.
