# Admin workflow audit and delivery plan

The December 2026 Admin workflow request covers missing functionality and new staff stories while preserving the designed screens. The audit compares the app at `2cb5e7e` with [Admin scope](admin-scope.md), [funding](admin-funding.md), [forms](admin-forms.md), [audit](audit.md) and the [production plan](implementation-plan.md). The tables record the starting gaps and planned outcomes. Each delivered change owns its detailed acceptance cases in the linked contract. New stories are design choices made for this request.

All 19 stories are implemented on `feat/admin-workflows`. The [delivery and rollback map](#delivery-and-rollback-map) groups the original changes with the fixes found during integration. The [first-agency journey](verification.md#first-agency-through-receipt-review) exercises the path from an empty agency through publication, Portal submission and staff review.

## How work moves through Admin

- Root creates agencies, staff accounts and grants. Staff sign in through Better Auth and choose an authorized agency on Home. The agency in the URL scopes each task. Viewers inspect records and totals. Editors, administrators and root can write. Only root manages access and reads logs.
- Funding starts with a program and stream. An agreement can have activities linked to stream outcomes, budgets assigned to agency fiscal years and lines drawn from stream cost categories. Staff save terms in Profile, then open Forms to publish ordered questionnaire revisions and financial work to a Portal organization.
- Opportunities can span streams. Staff save the listing and application separately. They release the application, then confirm publication for each organization. A listing or budget edit can be newer than the version available to applicants.
- The Portal checks organization membership, subject grants and availability. Submitted evidence remains immutable. Admin writers review submissions, assign business status and inspect application reports. Published versions and staff edits have separate histories.

## Delivery order and acceptance

### Protect publication and saved work

| Story and basis | Starting gap | Staff action and expected outcome |
| --- | --- | --- |
| P1 · [Other forms](admin-forms.md#other-forms-distribution-journey) | Distribution can combine each recipient’s forms with unpublished dates and budgets. | A writer distributes a new questionnaire. Keep each recipient’s published agreement revision and unrelated pins, including financial terms. Reject collisions atomically. |
| P2 · New audience review | Commas split valid business numbers. An unnumbered agreement requires a hidden database ID. The first submit publishes immediately. | Enter one exact number per line or use the displayed agreement record reference. Review the resolved recipients, correct or cancel, then confirm. Reject changed audiences and retry an uncertain save once with the same command. |
| P3 · [Agreement forms](admin-forms.md#publication-and-recovery) | Switching recipients carries ordinary pins across organizations. Revisiting a recipient can omit their existing pins. | Select, clear and reselect organizations. Restore that recipient’s exact ordinary and financial selections. Review changes, cancel or confirm against the reviewed publication. |
| P4 · [Budget configuration](admin-funding.md#agreement-financial-workflow-setup) | A selected budget can change between reading lines and saving terms. | Check submitted allocations and mappings against current records under the agency lock. Reject stale changes, reload and retry. Preserve issued terms. |
| P5 · [Intake pause](admin-state.md#application-setup-and-release) | Portal may pause one recipient before the Admin commit fails. Reload hides the original retry. | Complete the interrupted pause for that recipient only. Block reopening on the same release, then release and republish deliberately. |
| P6 · [Application recovery](admin-forms.md#application-draft-recovery) | A newer library head can hide an already saved questionnaire awaiting attachment. | Resume the exact matching successor after reload without resaving it or substituting a newer version. Keep mismatches editable or discard explicitly. |
| P7 · [Listing changes](admin-funding.md#workspace-opportunities) | Reloading after a conflict can silently overwrite fields changed by a colleague. | Preserve independent edits. Surface overlapping changes for a choice. Cancel or revalidate and save against the latest revision. |

### Complete staff tasks in the existing screens

| Story and basis | Starting gap | Staff action and expected outcome |
| --- | --- | --- |
| A1 · New agency correction | The authorized rename endpoint has no Access action. | Root corrects the acronym or either name with the existing focused form. Keep identity, source, grants and published snapshots. Cancel restores the agency row. |
| A2 · New delegation path | Opening agency roles from an opportunity drops the agency. Creating staff can lose the intended scope. | Carry the agency through Access and preselect the new staff member. Review and update the intended grant, or leave without changing it. |
| A3 · [Access](admin-scope.md#production-access-workspace) | A refresh failure after a write can leave stale grants, accounts or keys without recovery. | Preserve successful writes and one-time secret handling. Retry only the failed read before allowing another change. |
| F1 · [Budget setup](admin-funding.md#agency-fiscal-years) | Failed year reads look like empty years. Disabled actions give no route to prerequisites. | Recover a failed read. Identify missing or exhausted years and missing cost categories, complete setup, and return to the budget. |
| F2 · [Financial authoring](admin-forms.md#claim-and-forecast-questionnaires) | Saved definitions with financial questions disappear from the editing choices. | Reopen, preview and revise from agreement Forms while keeping incompatible supplements out of publication. |
| F3 · New correction path | Outcomes and activities have no usable correction action. | Edit their bilingual names and valid outcome associations in their parent tables. Preserve identity, parent scope and retired detail routes. |
| F4 · [Catalogue retry](admin-state.md#funding-and-forms) | A lost response to a create can trigger another ID allocation. | Retry the same command, confirm one saved record, or reload after a genuine conflict. |
| R1 · New whole-receipt review | The queue shows one item while a status edit affects the entire receipt. Two reviewers can overwrite each other. | Open one submission with its organization and all ordered items. Review before setting status. On conflict, reload and reconsider. Keep evidence unchanged. |
| R2 · [Resumable reports](audit.md#resuming-submitted-applications) | Submitted application detail and list page are local state. Denied reads offer indefinite retry. | Return to the same receipt or page after reload or Back. Distinguish denied, empty and transient errors, and preserve the catalogue position. |
| R3 · [Audit](audit.md#acceptance-cases) | Fiscal-year changes lack row evidence. Several staff action targets use generic references. | Root can identify the correct record in change history and inspect committed year changes without exposing answers or credentials. |
| N1 · [Navigation and interaction](ui-conventions.md#interaction-plan) | Language switching can turn invalid references into valid ones. Search Enter, lost edits, preview returns and focus need browser checks. | Preserve the requested record through language changes. Keep searches local, protect unsaved work and return to the originating task. |
| N2 · New opportunity lookup | Search omits the agency’s unique business reference. | Find a current opportunity by reference in the existing agency catalogue, open it and return to the same search. |

## Implementation and verification

- Keep the [Admin composition](ui-conventions.md) and [record references](adr-0004-record-identifiers.md). Use existing links, section actions, GCDS controls, labelled dialogs and localized feedback. Preserve the header, menus, spacing, layout, approved sign-in and Portal UI.
- Resolve audiences on the server. The current agreement Profile identifies a target. Each locked publication supplies the terms to retain. Compare the reviewed identities and revisions on confirmation, including a recipient replacement at the same count. Reuse existing revisions and command replay. A client-only review could miss a newly eligible recipient. Stored review sessions would need additional expiry and cleanup.
- Keep each change independently reviewable with its cases, callers and tests. Check denial, stale or lost writes, retry, cancellation, direct links, reload, keyboard focus, English and French on narrow and wide screens. Compare the assembled UI against the same fictional baseline. Run [verification](verification.md#automated-journey-gates) with disposable PostgreSQL and the configured roles.

## Delivery and rollback map

The code and test snapshot is `98324d8`. The earlier package fix `164fffe` and its parent pin `2cb5e7e` form the baseline. Keep them outside an Admin feature rollback.

Read a row from newest to oldest. Each hash identifies a separate commit. A trial three-way reversal in an isolated Git object store checked every group against that snapshot. **Applied** means Git could reverse the group without textual conflicts. **Overlap** means a later change touched the same lines or files. Neither result verifies the behavior of a partial rollback. Reversing the full sequence in order reproduced the baseline Git tree exactly.

| Story | Commits in undo order | Trial | What to check |
| --- | --- | --- | --- |
| P1 · Retain the issued agreement terms | `5e6e79b` | Overlap | The distributor shares the publication path with P2 and the audit repair. |
| P2 · Review exact recipients and distribute Other forms | `98324d8`, `540707f`, `f12528b`, `dc5c37f`, `3389f86` | Overlap | Keep P1’s protection of issued terms. Review the audience endpoint, callers, disclosure and retry tests together. |
| P3 · Restore pins and confirm changes for each recipient | `2b88dc2`, `7037233`, `b9fec81`, `327c582` | Overlap | Keep explicit head checks and the corresponding command fixtures in sync. F2 and N1 also use this screen. |
| P4 · Check the live budget and currency | `28bd63e`, `b25f73b` | Overlap | Keep the context API, Profile, selected budget and budget fixtures in sync. |
| P5 · Recover a pause and bound the confirmation | `0475f62`, `89b0657` | Overlap | The UI and server enforce the same release policy. Keep the corresponding replay tests. |
| P6 · Reattach the exact questionnaire revision | `631abaa` | Overlap | Check the shared agency readback. Other publication changes also edit the authoring service. |
| P7 · Merge listing edits and protect pending fields | `5eb6732`, `b1906b5` | Overlap | Listing recovery and the language guard share the editor. Keep both writers’ tests. |
| A1 · Correct agency names, validation and wrapping | `bc39447`, `a237c6d`, `8794492` | Overlap | Agency correction uses the Access workspace and the expected prior names. Retain other Access actions. |
| A2 · Keep the agency through delegation | `172e54a` | Overlap | Check links from Workspace and Opportunities, account creation and role changes. |
| A3 · Retry Access reads and protect unfinished entries | `4948455`, `b444dfd`, `0532876` | Overlap | Account and key drafts share the guard with role proposals. R2 also checks the current profile. |
| F1 · Guide budget setup and verify assigned years | `8e9fd85`, `f59e19e`, `3643cc4`, `054f0e6`, `0d9a1d2`, `e09bacd` | Applied | Check the budget URL, setup links, catalogue command and assignment tests together. |
| F2 · Reopen financial questionnaires | `0f6b9fe` | Overlap | Keep the distinction between editing a financial field and publishing generated amounts. |
| F3 · Correct outcomes and activities | `d987443` | Overlap | Keep the existing parent lists and retired record routes. F4 also changes the save handler. |
| F4 · Repeat catalogue creates safely and detect deleted rows | `11a30f2`, `07629d0` | Overlap | F1 reuses the prepared catalogue command. Check assigned years and retry IDs together. |
| R1 · Read complete receipts and check status changes | `d805eab`, `3f69b95` | Overlap | Status commands and review detail must agree on the revision, sequence and previous status. |
| R2 · Resume report navigation and inspect submitted evidence | `fb7b11a`, `790d1b0`, `beae3b2`, `f6d611c` | Overlap | Check reader totals, denied writes, native report links and the evidence renderer also used by R1. |
| R3 · Audit fiscal years and label staff targets | `24c2fe3`, `6b1ad88` | Overlap | Leave migration 010 applied. Audit evidence and staff reference formatting can be considered separately. |
| P2/P3 · Recover publication audit actions | `65bb964`, `cee979b` | Overlap | Also covers opportunity publication. Leave migration 011 applied. Check exact retries with original and different writers. |
| N1a · Preserve references, mobile navigation, focus and sign-out | `36df93c`, `2417389`, `703a1f1`, `6fb4db8` | Overlap | Sign-out, menu closure, reference handling and focus are separate changes in this group. |
| N1b · Protect agreement, opportunity and translated drafts | `37fbc46`, `c6e9ac2`, `35d1dd0` | Overlap | Access, listing, application and form editing share discard handling. |
| N1c · Separate recipient, stream and Audit search actions | `7fff86b`, `538a3d5`, `9ccb695`, `e453fb2` | Overlap | Preserve the form boundaries around searches, keyboard validation and input method composition. |
| N1d · Restore nested preview exits | `b0134ee` | Overlap | Retain report query cleanup and the selected catalogue filters. |
| N1e · Translate and clear reorder feedback | `7d9509b` | Applied | No change to questionnaire definitions, answers or persistence. |
| N2 · Search by business reference | `e567157` | Applied | Only the Admin opportunity list supplies the business reference to search. |
| Tests · First agency, navigation and compact fixtures | `ad9aa83`, `9a64858`, `0f6ce22` | Applied | Keep behavioral coverage aligned with any retained changes. |
| Plan · Audit and story definitions | `2ad8f8e` | Overlap | The starting plan and index entry predate implementation. |

For a single change, start from a clean review branch. For example, to remove the business-reference lookup, run `git revert --no-commit e567157` and review `git diff --cached`. For a multi-commit change, select the related commits in the order shown. Preserve unrelated changes when resolving overlaps. Check the affected acceptance cases and the [repository gates](verification.md#automated-journey-gates) before committing a reversal. A code reversal does not retract issued publications, undo staff decisions or change submitted receipts.

### Release checks and limits

- Apply [Admin migration 010](../admin/server/database/migrations/010_agency_fiscal_year_audit.sql) and [011](../admin/server/database/migrations/011_publication_audit.sql) with `bun run migrate:admin` before deploying the application. Check for duplicate staff publication action keys first. Fiscal change history starts with installation. There is no backfill.
- [Publication audit recovery](audit.md#publication-evidence-and-limits) needs an authorized exact retry and matching Portal audit evidence. Missing provenance needs operator review. Refreshing the page loses an unconfirmed client command. Use fresh disposable fixtures for the upgrade.
- A draft that differs from an updated ordered list needs a whole-list choice because rows have no stable editing identity. The budget setup return uses same-tab history. New tabs still offer the normal workspace exits.
- Receipt status updates check the current revision, lifecycle sequence and prior status. A status changed and then restored to its prior value without a sequence change is indistinguishable from an unchanged status.
- The assembled UI comparison used 48 pairs at 1366 pixels in English and 375 pixels in French. Half were identical. The observed differences were 12 focus outlines, four timestamps, two negligible rendering differences and six intentional content changes. Separate checks at 320 and 375 pixels covered the populated roles, discard prompts, full recipient identity and both publication confirmations. Browser tests checked keyboard operation and live-region text. They did not evaluate screen-reader speech.

## Decisions still needed

- Who can initiate a financial information request, confirm a return or close an unanswered thread? Current staff grants permit status updates. The [restricted publisher](implementation-plan.md#data-ownership-and-access) lacks authority to append those events. Define the reviewer identity and rules for pending and terminal submissions first.
- Should authored Claim or Forecast fields replace generated financial entries? Which staff can adjust previously claimed balances? Keep existing financial publication and balance rules pending those decisions.
- [Opportunity release decisions](funding-opportunity-setup.md#decisions-before-release), [organization prerequisites](organization-form-publication.md), production attachment storage and [deferred work](../deferred.md) remain separate. Keep Portal setup unavailable, organization linking removed and API keys limited to the connection check.
