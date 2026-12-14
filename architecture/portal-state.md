# Portal lifecycle and state

The Portal database holds shared funding records, forms and publication references alongside memberships, grants, drafts and receipts. The Portal runtime reads published revisions through the database view. Better Auth identifies the applicant. Open an organization from [Home](portal-navigation.md#choose-an-organization) and resume a saved draft from its overview or the relevant workspace. Reload resolves the scoped URL and checks access again.

- Starting a draft pins its published definition and financial context. Incomplete financial answers remain draft strings. Review checks the active answers before submission.
- Keep unsaved answers and prepared responses across language changes. Reset record-dependent edits when the organization or record changes. A failed save does not establish a resumable revision.
- Submitted definitions, answers and attachment metadata remain immutable. [Agreement follow-ups](portal-navigation.md#live-agreement-follow-ups) preserve the original evidence.

## Funding applications

[AP-2–3 and PB-3–4](funding-opportunity-setup.md#acceptance-cases) define the fixed steps. A contributor opens [the application route](portal-navigation.md#routes) for a recipient organization. A viewer cannot edit. Only a manager can submit.

- Start with the published bilingual eligibility statement. No lets the applicant change the answer or return to the opportunity or catalogue without saving. Yes opens Required checks. An authorized new application ID allocation records one activation in `business.application_starts` with its publication and audience. It creates no draft. Corrections and previews do not count as activations. The publisher reads aggregate activity through `business.application_activity`.
- The first save requires `applicationChecks.eligible` to be true. Drafts may omit the other checks. Changing to No on an existing draft persists the choice, retains its saved checks and questionnaire answers and clears review. Resume with Yes or cancel explicitly. Review and submission require a legal name, organization type, registered address, confirmation, spending location and integer CAD cents within the current inclusive award range.
- Allocation, save, review and new submission recheck the latest publication under the same organization and opportunity lock as Admin. Opening is inclusive and closing exclusive. Pausing leaves the listing, compatible saved work, cancellation, history and exact replay accessible. Reopening requires fresh review. A changed recipient, stream scope, eligibility translation or ordered form bundle blocks resumption. Return to saved work or explicitly cancel before restarting.
- Application access review requires edit permission for both the draft list and direct draft URL. Viewers can read the listing and submitted history. Contributors and managers can reload compatible paused work, leave it saved or cancel it, then restart when intake opens. The publication returns the subject role so only managers see Submit.
- After compatible reopening, fresh review determines the receipt’s `publicationId`, `applicationRevision` when published, `contextRevision`, visible `context` and bilingual `eligibility`. The receipt keeps the questionnaire pin as `originatingPublicationId`, with the saved `applicationChecks` and ordered immutable items. A changed publication invalidates an outstanding review token. Exact replay returns the original evidence before testing availability.

## Production submission lifecycle

Final submission uses `POST /v1/business/organizations/:organizationId/submissions/:draftId` for claims, forecasts, funding applications, and other forms. The request carries the context ID and subject in the query, with optional agency and individual form selectors. The JSON body carries the reviewed draft revision and review token. Portal resolves and authorizes the scope, checks it against the saved draft, and creates the receipt and immutable export in the same transaction. See [ADR 0005](adr-0005-unified-portal-submission.md) for the prerequisite enforcement point and replay order.

- Acceptance source is the unified submission request. An authorized manager opens or resumes a saved draft from its existing workspace, reviews it, and sends it through the common endpoint. Success opens the receipt and replaces the draft reservation with a submitted reservation.
- A stale or invalid review leaves the draft available for review again. A denied scope or mismatched draft leaves evidence untouched. A lost response can be retried with the same token and revision to retrieve the same receipt. Cancelling or leaving review uses the existing draft controls.
- Built-app API verification exercises all four subjects, denied access, stale review, and receipt replay. Browser verification uses the existing workspace entry and receipt journeys. Keyboard, narrow layout, and language coverage belong to those browser journeys.

Leaving the workspace or changing the organization, target, form, draft or publication invalidates a pending start. A late allocation, save or conflict recovery cannot trigger another request, navigate or update the replacement workspace. Requests already sent may still commit. Within the same workspace, retry reuses the allocated ID and a save conflict reads the existing draft before opening it.

Starting a draft reserves capacity and gives the applicant a URL for resuming it. Cancelling a draft or withdrawing a submitted record releases its reservation. A submitted receipt remains readable after withdrawal. Direct entry, reload, denied writes, stale revisions, retries and concurrent starts must preserve these results.

Admin can assign a bilingual status with a badge colour and a terminal indicator. Portal shows lifecycle and status separately. Terminal is true for cancellation, withdrawal or a terminal status. Requests pending reflects outstanding information requests. Test the status update and lifecycle actions with both languages, keyboard access and narrow layouts.

The earlier external agency badge requirement is [deferred](../deferred.md).

## Earlier design requirements

The earlier lifecycle and designer requirements below record design intent. Use the production contract above for current status and reservation behavior.

The approved lifecycle is Draft → Submitted → Under review ↔ Information requested → Completed. Withdrawn is terminal.

- Contributors can save or delete drafts. Draft deletion removes the draft and differs from withdrawal.
- Managers submit after validation and review. New submissions remain Submitted; no background processing or automatic approval runs.
- Managers can withdraw only from Submitted, before review starts. Confirmation names the record and consequence. Withdrawal retains submitted answers, attachment metadata, outcome, and history.
- Review belongs outside the applicant Portal.
- Information requests contain a message and response area. Contributors prepare a response; Managers send it. Sending returns the bundle to Under review and appends response history without changing the original submitted answers.
- Outcomes are optional and independent of lifecycle. An assigned outcome always displays its bilingual label and `successful`, `unsuccessful`, or `undecided` classification. No visibility flag or inferred outcome exists.

The designer proposal allowed per-form save and resume, restored the saved page within the pinned active route and checked eligibility at entry, save and submission. Opening and closing dates were inclusive. Audience rules matched any value within each category and required all configured categories. Agreement matching considered program, stream, counterpart organization, counterpart type and status, distinguishing an inactive match from no match.
