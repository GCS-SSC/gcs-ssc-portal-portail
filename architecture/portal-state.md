# Portal lifecycle and state

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

The rebuilt Portal shares the selected demo identity across page navigation in memory. Reloading starts a new session. Reset demo restores the default alias. Agreement records are read-only fixtures owned by the Agreements page. The Funding mockup uses the application state below. The lifecycle and local state sections retain the approved contract for the full Portal.

## Funding mockup

- `useFundingApplications` keys applications by demo person and opportunity. The mockup supports one application per pair and uses the default demo person on a fresh session.
- Save draft stores the schema-v6 definition, answers and attachment metadata in Portal’s local storage. Submission validates the captured definition before saving the record with a receipt timestamp. Submitted records open read-only.
- Closed opportunities block new drafts and submission. A fictional submitted record demonstrates read-only history after closing.
- Invalid storage restores the seed records. When browser storage is unavailable, saves work for the current session and show a status message. **Reset demo** clears saved funding changes and restores the seed records.

## Lifecycle

The approved lifecycle is Draft → Submitted → Under review ↔ Information requested → Completed. Withdrawn is terminal.

- Contributors can save or delete drafts. Draft deletion removes the draft and differs from withdrawal.
- Managers submit after validation and review. New submissions remain Submitted; no background processing or automatic approval runs.
- Managers can withdraw only from Submitted, before review starts. Confirmation names the record and consequence. Withdrawal retains submitted answers, attachment metadata, outcome, and history.
- Review states are seeded fixtures. The Portal exposes no reviewer controls.
- Information requests contain a message and response area. Contributors prepare a response; Managers send it. Sending returns the bundle to Under review and appends response history without changing the original submitted answers.
- Outcomes are optional and independent of lifecycle. An assigned outcome always displays its bilingual label and `successful`, `unsuccessful`, or `undecided` classification. No visibility flag or inferred outcome exists.

## Local state

- `portal/app/domain/` owns browser-safe models for organizations, people, memberships, grants, agreements, opportunities, forms, bundles, lifecycle events, requests, and outcomes.
- `usePortal()` owns shared reactive state and permission-checked commands. Components hold unsaved edits and invoke commands; they do not write storage directly.
- Deterministic fixtures start the demo. Browser-created records use stable identifiers and remain within their organization.
- Local persistence supports draft/resume, simulated membership changes, and organization switching. Locale changes preserve organization and record identity. Unsaved ordinary and financial answers and prepared responses survive the header language toggle; workspace drafts reinitialize only when the watched record, organization, persona, or saved-record timestamp changes.
- Persisted input is untrusted. Schema validation checks version, structures, identifiers, and relationships before restoring state.
- Identity models persist only IDs and fictional names. Generated login aliases are derived at runtime and are not serialized. Invitations reference a person ID and local link, never an address. Names cannot be email addresses. Form answers and submitted snapshots remain their separate recipient-authored records; this identity rule does not rewrite their content.
- Stored dates must be valid ISO calendar dates or timestamps with an offset. Committed funding amounts use nonnegative decimal strings with at most two fractional digits.
- Financial draft answers remain strings. Blank and invalid draft amounts remain saveable so recipients can resume incomplete work; submission validation rejects incomplete or invalid amounts.
- Unavailable storage allows temporary in-memory use with a clear notice. Corrupt storage presents explicit recovery rather than silently overwriting the stored value.
- Persistence envelope version 2 reuses the owned `gcs-ssc-portal-demo-v1` key. Valid previous identity records migrate immediately to names and IDs; invitation addresses map to recipient IDs and previously unregistered recipients become named demo people. The result must pass the authoritative current schema before replacing the same key. Business records and submitted snapshots remain unchanged; no second key hides the earlier value.
- If a migration cannot write storage, a bilingual notice explains that older addresses may remain until storage is available and the demo is reloaded or reset. Truly corrupt records keep explicit Reset recovery. Reset restores fictional seed state and replaces only the owned key, leaving unrelated browser storage intact.

Unit verification covers lifecycle restrictions, outcome independence, snapshot preservation, follow-up history, storage corruption, and unavailable storage. Browser verification must also exercise recovery and reload against generated static output.

## Designer-authored form examples

- The normal Funding application store holds designer-authored funding and agreement drafts and submitted snapshots using the existing browser key. A draft may include its current page ID. Load resolves that ID within the pinned definition's active route. Reset demo restores seeded drafts and closed history. Per-form Save and resume can disable draft saves.
- Application entry and save or submit commands check the dates and audience. The demo uses December 1, 2026 in UTC. Opening and closing dates are inclusive. Audience selections match any value within a category and all configured categories. Agreement matching combines the applicable program, stream, counterpart organization, counterpart type, and status. No matching agreement is distinct from a matching inactive agreement.
- Alex and Taylor represent Maple Community Collective for Community access project. Alex starts with an online delivery draft on Budget and documents. Taylor starts on the in-person path. Sam represents Harbour Township and can start Harbour service renewal with its inactive agreement and disabled save-and-resume option. Jules represents Cedar Learning Council and sees the upcoming Cedar example. Alex can view the closed Community outreach receipt and resume the Community connections progress check-in under the agreement.

The designed-form demo uses a fixed clock so open, closed, and upcoming examples remain reproducible. Display references for demo applications derive from their fixture record keys.

## Production submission lifecycle

Final submission uses `POST /v1/business/organizations/:organizationId/submissions/:draftId` for claims, forecasts, funding applications, and other forms. The request carries the context ID and subject in the query, with optional agency and individual form selectors. The JSON body carries the reviewed draft revision and review token. Portal resolves and authorizes the scope, checks it against the saved draft, and creates the receipt and immutable export in the same transaction. See [ADR 0005](adr-0005-unified-portal-submission.md) for the prerequisite enforcement point and replay order.

- Acceptance source is the unified submission request. An authorized manager opens or resumes a saved draft from its existing workspace, reviews it, and sends it through the common endpoint. Success opens the receipt and replaces the draft reservation with a submitted reservation.
- A stale or invalid review leaves the draft available for review again. A denied scope or mismatched draft leaves evidence untouched. A lost response can be retried with the same token and revision to retrieve the same receipt. Cancelling or leaving review uses the existing draft controls.
- Built-app API verification exercises all four subjects, denied access, stale review, and receipt replay. Browser verification uses the existing workspace entry and receipt journeys. Keyboard, narrow layout, and language coverage belong to those browser journeys.

Starting a draft reserves capacity and gives the applicant a URL for resuming it. Cancelling a draft or withdrawing a submitted record releases its reservation. A submitted receipt remains readable after withdrawal. The export remains available as evidence and its live delivery check blocks further host writes. Withdrawal in Portal does not roll back a native record already committed in GCS. Direct entry, reload, denied writes, stale revisions, retries and concurrent starts must preserve these results.

Admin can assign a bilingual status with a badge colour and a terminal indicator. The extension may project the same status through the scoped integration API. Portal shows lifecycle and status separately. Terminal is true for cancellation, withdrawal or a terminal status. Requests pending reflects outstanding information requests. Test the status update and lifecycle actions with both languages, keyboard access and narrow layouts.

An authorized applicant opening a submission list or receipt sees the authorized integration badge above the lifecycle indicators. The badge carries the caption “Agency status” or “Statut de l’organisme” in the active language. The value and caption appear together only while the badge exists. Opening a receipt from the list, returning to the list, switching languages and reloading preserve the visible lifecycle and reflect the current badge without changing persisted state. A badge's terminal flag is display metadata. Withdrawal, corrections, capacity and pending requests use the submission lifecycle and workflow status. See [synced submission badge acceptance](gcs-integration-flow.md#synced-submission-badge-acceptance).
