# Funding opportunity and application setup

**Proposed requirements for review.** These requirements draw on the [EMERGI_1.MP4 walkthrough](https://drive.google.com/file/d/1nvVwN09Yn10yKwYOp0DlC46IneIoyVS8/view) from 22:00 through 27:50. Times below refer to the original recording. See the current contracts for [Admin funding](admin-funding.md#workspace-opportunities), [Admin forms](admin-forms.md), [Portal navigation](portal-navigation.md#production-ui-reference) and [submission lifecycle](portal-state.md#production-submission-lifecycle).

An agency editor should be able to open **one opportunity**, see what applicants can currently access, finish its listing and application in either order, test the journey, publish to a chosen audience and return to monitor applications. Staff should be able to do this without a separate guide or help from a central administrator.

The most important distinction appears at 22:25. The listing is off the catalogue while the application form is published. Staff need separate answers to three questions on the same page.

- **Is the listing ready and visible?** Show outstanding content, the published version and its schedule.
- **Which application will people complete?** Show the exact form revisions, their order and whether intake is paused.
- **Who can apply now?** Show the selected organization, dates and any remaining access or setup blockers.

## Current implementation

The [Admin scope](admin-scope.md) and [Portal scope](portal-scope.md) govern approved journeys. The following describes code in this checkout. The [policy decisions](#decisions-before-release) remain open. The timed evidence and numbered requirements below retain their original intent.

- OP-1’s localized URLs open the [tabbed overview](admin-funding.md#opportunity-overview-tabs). [Navigation](../admin/app/domain/opportunityNavigation.ts) uses `section=listing|application|preview|publish|submissions` and `task` for listing steps. The [workspace](admin-funding.md#workspace-opportunities) uses agency grants, a unique manual reference and a support email.
- Staff can save unfinished setup, preview and release independently of the listing. [Publication and pause](implementation-plan.md#opportunity-intake) target a Portal organization directly. Portal uses internal intake, eligibility confirmation and application checks. Canadian check fields, file policy and interaction changes still need product review.
- [Reports](app-boundaries.md#production-runtime) separate successful new application ID allocations from persisted starts. Completion divides distinct submitted applications by original drafts plus historical submissions lacking an original draft, across the agency and opportunity. Cancelled starts remain in the denominator. Corrections and replay add no starts. Zero starts has no percentage. The checks and answers exports and their permission model are provisional.
- See [verification](verification.md#opportunity-setup-checks) for available cases. The acceptance matrix remains a target, independent of test results.

## Evidence from the recording

| Time | What the presenter shows or explains |
| --- | --- |
| 22:00–23:17 | The presenter moves from grant search to a named grant. Departments manage their own approvals. The presenter describes creating a scheme using a pre-existing GGIS reference, name and applicant-facing support email. The summary offers Change links, editor management, an advert, a linked application form and counts. |
| 23:18–23:43 | The advert has five numbered groups of linked tasks with completion labels. Staff can save, return, preview or exit. Review and publish follows completion. |
| 23:44–24:15 | Review shows each value, separate total, maximum and minimum amounts, opening and closing times, the destination of Start new application, and further information. Populated rows offer Change. Blank supporting information offers Add. The presenter goes back before confirming. |
| 24:16–25:14 | The published application shows numbered sections and View actions. The presenter explains that the listing's eligibility criteria appear first as a Yes/No question. No stops the applicant. Yes allows them to proceed. |
| 25:15–25:50 | Required checks explains standard information collected from every applicant. The screen shows an acknowledged checkbox and a return link. The presenter describes automated UK due diligence on receipt. |
| 25:50–26:06 | The form offers applicant preview, an ODT overview and an application URL to put in the advert. Unpublish warns that applications will stop. The presenter selects Yes and confirms. Editing controls appear for custom sections. |
| 26:06–26:38 | The presenter opens Financials, adds a question, makes it optional, chooses Document upload from seven illustrated answer types and saves. The new question appears at the bottom of that section. |
| 26:38–27:09 | The section shows question order, Edit, Add, Delete section and Save and go back. The overview shows the added question, movable custom sections and two fixed sections. Back returns to the grant. |
| 27:10–27:50 | The summary now shows Last edited. In progress and Submitted are zero and View submitted applications is disabled. The presenter describes starts, completion and bulk spreadsheet download. A separate due-diligence download is mentioned on screen. The segment ends with a handoff. |

The clip shows an existing example. It describes initial creation, applicant decisions and reporting without demonstrating those entire journeys. The requirements below propose how those parts should work here. The [decisions at the end](#decisions-before-release) identify policy choices the recording leaves open.

## 1. Open and manage an opportunity

**OP-1 · Entry and identity.** An authorized staff member enters through Workspace → Opportunities or Funding → Opportunities. Keep the [agency catalogue and filters](admin-funding.md#workspace-opportunities). Make the title open an overview. Proposed deep links are `/en/opportunities?agency=<Sqid>&opportunity=<Sqid>` and `/fr/appels-de-propositions?agency=<Sqid>&opportunity=<Sqid>`. Use a `section` selection for listing, application and submissions. Return to the same list, filters, page and result. Keep the retired generic funding-record route closed.

**OP-2 · Create.** An editor chooses Add opportunity, enters English and French names, selects one or more agency streams grouped by program, enters the agency's business reference and supplies a valid support email. Explain that applicants will see this address. Permit an unscheduled save. If no streams exist, offer a return path through Funding to create one. Cancel returns to the list. Save opens the new overview and allocates one opportunity identity across all selected streams.

Use the [PostgreSQL ID and shared Sqid](adr-0004-record-identifiers.md) for links and history. Keep the editable business reference separate. The proposed Canadian equivalent of the GGIS number is a manually entered reference unique within the agency. Check duplicates after trimming and case normalization. Changing it preserves all relationships. Staff may correct the reference and contact separately. Display the published contact in Portal. Keep staff attribution in Admin.

**OP-3 · Overview.** Use the localized opportunity title as H1, with agency and opportunity breadcrumbs. Show these groups in order.

| Group | Staff can see and do |
| --- | --- |
| Opportunity summary | Identify the reference, support email and applicable programs and streams. Change individual values. Show who can edit and a permission-appropriate route to manage access. |
| Listing | Show Create listing when empty. Otherwise show completed tasks, the next incomplete task, last editor and time, publication status and dates. Offer Continue, View or change, and Preview as applicable. |
| Application | Show Create application or Choose saved form when empty. Otherwise show the linked name, creation date, published date and publisher or last edit and editor, current revision and draft changes. Open the selected version. |
| Audience and publication | Choose from the shared Portal directory. For each recipient, show the actual listing and form versions in effect, scheduled, accepting, paused or closed status, and a reason when intake is unavailable. Offer review and publication for that organization. |
| Applications | Show counts, access to submitted records and permitted downloads. Keep zero, loading, unavailable and failed results distinct. |

Reuse [agency roles](admin-scope.md#seeded-development-sign-in). Readers can inspect authorized setup. Editors can change and publish it. Only authorized access administrators may manage grants. The demo's Add an editor action is a request for collaboration. Giving someone access to the entire agency must be explicit. Per-opportunity delegation needs a separate permission decision.

## 2. Build the listing

**LS-1 · Checklist.** Open on the opportunity name, a short explanation of saving and publication, five numbered groups, and a separate Preview listing action. Each task link opens one focused edit screen. Show **Not started** for untouched tasks, **In progress** for partial or invalidated answers and **Complete** for a valid saved answer or an explicit permitted skip. Derive status from saved values and validation. Staff can revisit tasks in any order. Save and return updates the row and restores focus. Exit returns to the overview. Reload restores saved progress.

**LS-2 · Content and destination.** The following mapping uses the existing six Portal tabs. Require both languages for authored text and labels. Store dates, money, selections and references once. For this proposal all tasks require a valid answer except Supporting information, which can be explicitly skipped.

| Group and task | What staff provide | What applicants see |
| --- | --- | --- |
| 1. Opportunity details | Short description, eligible locations, funding organization and who can apply. Reuse the current filter values and limits. | Description and funder in Summary, applicant types and locations in Eligibility, matching catalogue filters and result details. |
| 2. Award amounts | Total funding available, minimum and maximum per application in CAD. Distinguish zero from blank. Require nonnegative values, at most two decimal places and minimum ≤ maximum ≤ total. | All three amounts with distinct labels in Summary. Use the per-application maximum for the existing filter and at-a-glance amount. |
| 3. Application dates | Opening and closing dates and times with a visible time zone. Persist UTC instants. Require opening before closing. | Show the same instants in the header and Dates. Open at the first instant and close at the second. |
| 4. How to apply | Select the application for this opportunity. Show the exact destination, resolved form names and revisions. Offer Create application if missing and a return to this task. | A single primary application action and the same destination under How to apply. Resolve the signed-in organization's authorized route at use time. |
| 5. Further information | Separate tasks for eligibility statement, long description, relevant dates, objectives, how-to-apply instructions and optional supporting information. Support labelled links within guidance. | Put each item in its matching tab, the long description in Summary and additional milestones in Dates. Show the support email with the application guidance. |

The application destination controls navigation. Instructions explain how to apply. The demo copies a URL between two screens. Resolve the local application by identity and show the resulting link for verification. Keep informational links separate from the action. Editing milestone prose must never change the submission deadline.

**LS-3 · Preview and review.** Preview the working listing in English or French using the applicant layout, including the catalogue result, tabs, contact, dates and action. Show missing content in preview. Following the action opens a test application. Preview creates no publication, draft, analytics event or receipt.

Review and publish opens a summary in checklist order. Provide Change for each supplied answer and Add for an omitted optional answer. Return from an edit to the same review row. Show missing requirements with links to correct them. Explain exactly when and to whom the listing will appear. Confirm and publish is the only publishing action. Cancel and Back retain saved work. A successful confirmation returns to the overview with the audience, versions and effective time.

## 3. Build the application

**AP-1 · One applicant journey.** Open the builder in the opportunity context. Start from a new bilingual definition or select an agency library revision. Treat the existing ordered `application` bundle as one application, even where it contains several questionnaires. Display the two fixed sections once at the beginning, then the custom sections in applicant order. Identify each contributing form and revision. A change to a reusable form creates a new revision. Other publications continue to use their selected revisions.

**AP-2 · Eligibility.** The first section displays the listing's exact bilingual eligibility statement. Provide View and a link back to the source task for corrections. Mark it complete when both translations exist. Pin the statement with the application so the published listing, question, preview and receipt agree. A change to either translation requires renewed review of the pairing.

Applicants enter through the [opportunity detail and application routes](portal-navigation.md#routes) at `/en/funding/<opportunity>/apply` or `/fr/financement/<opportunity>/presenter-une-demande` with the authorized agency and organization references. Enforce [application grants](portal-permissions.md#business-grants) at every step. Viewers can read published details and submitted history. Contributors can start, edit and cancel drafts. Managers can also submit.

- At Start application, repeat the criteria and require an explicit Yes or No to meeting them. Leave both choices initially empty. Missing answers keep focus on the question with a correction message.
- Yes opens Required checks. No explains that the applicant cannot proceed and offers Change answer, Return to opportunity and Back to funding opportunities. Keep this exit free of a submission or active draft reservation for a first-time visitor.
- For a resumed draft, preserve the saved answers if the applicant changes to No. Block forward progress, review and submission until Yes is confirmed again. Allow cancellation. Enforce the answer on the server for direct requests and after a prior review.

**AP-3 · Required checks.** Show a fixed explanation of what will be collected and why, the field list, an acknowledgement for the editor and Return to application. Record the editor, time and acknowledged field-set version. Changing the required fields invalidates that acknowledgement. Staff cannot reorder, remove or bypass either fixed section through imports or branching.

| Data shown in the demo | Proposed Canadian treatment |
| --- | --- |
| Legal name, organization type, registered address | Prefill available authorized organization data, show its source and require confirmation. Keep application-specific corrections with the application. |
| Charity Commission and Companies House numbers, where applicable | Collect only approved Canadian identifiers when applicable to that organization type. Resolve the exact identifiers and validation rules before activating these fields. |
| Amount requested and where funding will be spent | Collect the requested CAD amount and spending location. Check the amount against the published per-application range. Keep the spending location distinct from the registered address. |

Missing required values block completion. Allow an incomplete draft and identify outstanding fields on return. Snapshot the confirmed values on submission. Provide staff with the approved information for manual review under the [manual funding boundary](implementation-plan.md#data-ownership-and-access). The UK platform's GGIS and Spotlight integrations are outside that boundary.

**AP-4 · Custom sections.** In the editable overview show each numbered section title, Up, Down and Edit section. Per the request to consolidate question editing, show each question’s prompt, answer type and required status as a read-only summary. Use Edit section as the single entry for changing its questions. Add a new section appends a bilingual title after the fixed pair. The first custom section cannot move above Required checks. Disable impossible moves at both ends. Update visible numbering and announce the new position. Preserve stable question IDs, logic and answers through moves and renames.

Edit section opens its title, ordered questions, Up, Down, Edit question, Add a new question and Save and go back. Delete section names the section and warns how many questions will be removed. Confirm removes it from the working definition only. Cancel restores focus. Block removals or moves that break references or forward branching and identify the dependency. Empty sections may be saved as work in progress and must be completed or removed before publication.

**AP-5 · Add or edit a question.** Keep the section name visible throughout.

1. Enter the bilingual question and optional description. Show a remaining-character count against 1,000 characters per description. Require an explicit answer to “Make this question optional?” Yes permits omission. No makes the answer required.
2. Save and continue opens a single-choice answer-type list. Explain each type and provide an expandable applicant example. Opening an example preserves the selection. Back restores the prompt and optionality.
3. Collect type-specific settings where needed. Save and continue returns to the section, focuses the saved row and shows its type. Append a new question once. Editing preserves its position. Cancelling a new question leaves no empty row. Warn before discarding incompatible settings on a type change.

| Type in the recording | Required behaviour |
| --- | --- |
| Short answer | Up to 300 words. |
| Long answer | Up to 5,000 words with a smaller positive whole-word limit configurable by the author. |
| Yes/No | One explicit answer. Preserve No as a valid answer to an ordinary required question. |
| Multiple choice | Exactly one selection when required. Configure at least two distinct bilingual choices with stable values. |
| Multiple select | Allow several choices. Require at least one when mandatory. Preserve configured order in review. |
| Document upload | Show allowed types, count and size. The reference lists DOC, DOCX, ODT, PDF, XLS, XLSX and ZIP. Apply the approved local policy and identify the current metadata-only capability in preview and Portal. |
| Date | Collect a valid calendar date using the localized date control and persist an ISO date. The demo uses day/month/year. |

Use the [forms package](../packages/portal-portail-forms/README.md) for a common word-count rule in preview, Portal and server validation. Show the counter in the [shared renderer](../shared/forms/components/SurveyRenderer.vue). A 300-character limit would reject valid answers to a 300-word question. Use the [full application catalogue and rule editor](admin-forms.md#designer-restoration-acceptance-cases) in every application questionnaire. The recording illustrates seven choices. An application section named Financials can contain Budget, Currency, ordinary questions and uploads. Claim and Forecast require agreement context.

**AP-6 · Preview.** Allow a full applicant rehearsal from Eligibility through review, including the ineligible exit, conditionals, validation and restart. Follow [independent preview language and reset rules](admin-forms.md#preview-and-independent-language). The requested removal of the ODT export applies to the builder and rehearsal in both languages. Show the language selector only during rehearsal. Keep the displayed revision numbers, return paths and draft state unchanged.

## 4. Publish, pause and resume

**PB-1 · Publish the form.** From the application overview, Review application shows both fixed sections, the ordered questionnaires and their revisions. Require the eligibility statement, acknowledgement and valid definitions. Cancel returns to the builder. Confirm freezes that version, supplies the listing destination and offers Return to listing. Staff can prepare either part first. If eligibility is missing, link directly to the listing task and return to the application after save. The overview must distinguish “Form published, listing not live” from “Accepting applications.”

| Situation | Staff experience | Applicant experience |
| --- | --- | --- |
| Incomplete listing or application | Save, exit, resume and preview. Show exactly which tasks prevent publication. | Only an earlier confirmed publication can be visible. |
| Form published, listing unpublished | View fixed and custom questions, preview, use the destination or unpublish. | A copied link alone gives no access. |
| Confirmed for a link before opening | Show Scheduled and the opening time. | Authorized members can see the listing in All opportunities. Starts and submissions are blocked. |
| Confirmed and within the window | Show Accepting applications for that link. | Authorized applicants can start or continue, review and submit according to their grants. |
| Form unpublished while listing is live | Show Applications paused and editing controls. Identify affected audiences. | Keep the listing readable, explain the pause and block starts, edits, review and new submissions. Preserve saved work and receipt access. |
| At or after closing | Show Closed and retain reporting. | Preserve authorized history and block new intake. Exclude from Open now. |

**PB-2 · Publish the listing to an organization.** Require complete bilingual tasks, valid amounts and dates, a published application matching the eligibility statement and required checks, a selected Portal organization and publish authority. Show the opportunity, organization, destination, form order, versions and schedule before confirmation. Recheck them under the publication lock. A stale review returns to the changed item. An uncertain result offers Check publication and Retry with the original command ID. A successful retry resolves to one publication and one history entry.

**PB-3 · Unpublish to edit.** Published versions show View actions. Unpublish opens a separate confirmation naming the opportunity, affected recipients and consequence for applicants. Require Yes and Confirm. No, Cancel, Back and Escape preserve availability. After confirmation, retain the published snapshot, open an editable working version and show Last edited on the overview. If the form has yet to reach an audience, return directly to editing. Otherwise pause the selected organization's intake. Other organizations keep their pinned versions and the organization stays linked. Repeat the form and listing confirmations to reopen intake.

**PB-4 · Existing work.** Recheck availability for direct links and writes, including a submission racing with a pause. Resume compatible drafts against their pins after reopening. When the bundle, eligibility, stream scope or recipient is incompatible, explain the conflict and offer a return to saved work or an explicit restart once authorized. Preserve old answers until the applicant confirms cancellation. Require a fresh review after material changes. Prior receipts and exact submission replay retain their original evidence under [ADR 0005](adr-0005-unified-portal-submission.md).

## 5. Monitor applications

**RP-1 · Activity.** Return to the opportunity overview for In progress and Submitted counts. Show zero and an explanation when empty. Enable View submitted applications when the authorized scope has results. Open a scoped list, then the immutable submission. Back restores the list and overview. Keep the reporting scope visible across organizations and versions. A failed query offers Retry and must never display a misleading zero.

The presenter describes clicks and completion without defining the denominator. Proposed measurements are Start activations, distinct persisted application starts, currently active drafts, and distinct applications ever submitted. Show completion as distinct submitted applications divided by distinct persisted starts for the same cohort. Show “No starts” for a zero denominator. Count a correction or replay once. Identify cancellations and withdrawals separately. Exclude staff previews and avoid exposing unfinished answers.

**RP-2 · Downloads.** Permit authorized staff to export all matching submissions in one spreadsheet across pages. Include stable application and question references, submitted version, organization, timestamps, status and answers from the submitted snapshot. Preserve repeated answers and distinguish identically named questions across revisions. Provide a separate download limited to the approved due-diligence fields. Check permission at download time, record the export in audit history and allow retry without changing records. The clip establishes the actions. Column definitions and access policy remain proposals.

## Implementation boundaries and sequence

| Deliver in this order | Reuse | Required change |
| --- | --- | --- |
| 1. Overview and listing | [Admin opportunities](../admin/app/components/production/AdminOpportunities.vue), [opportunity writes](../admin/server/domain/opportunities.ts) and [Portal tabs](../portal/app/components/production/ApplicantCatalogue.vue) | Add the overview and resumable tasks. Expose summary, objectives and support for editing. Add reference, contact, additional prose and amounts to validated revisions. Preserve deliberate clears and distinguish omitted values from zero. |
| 2. Application setup | [Designer](admin-forms.md#implemented-editor-catalogue), [builder](../packages/portal-portail-forms/src/builder.ts) and [publication selections](../admin/app/components/production/AdminPublishForms.vue) | Save the working selection before publication. Support unfinished authoring steps separately from valid publishable revisions. Compose the fixed pair once, add question steps, word limits and whole-application preview. |
| 3. Release and intake | [Publication transaction](../admin/server/domain/authoring.ts), [Portal validation](../portal/server/domain/applicant.ts) and [receipt contract](implementation-plan.md#submission-receipts) | Add an explicit form release and per-organization intake pause. Require an application bundle for the selected organization. Enforce eligibility, checks and availability atomically at the relevant writes. |
| 4. Operations | [Audit](audit.md) and immutable submission records | Add scoped aggregate queries, events for starts, staff readback, spreadsheet and due-diligence downloads. Verify each new read permission before enabling it. |

Keep shared business revisions and publication history in Portal PostgreSQL through Admin's restricted role. Keep staff grants and staff-only setup in Admin. Portal reads only authorized published data and its own applicant records. Follow the [ownership and authorization plan](implementation-plan.md). Require expected revisions on saves. Keep edits on validation or network failures. On conflict, offer reload and reapplication. A failed refresh after a committed write retries the read. Switching agency, opportunity or form resets dependent state and ignores late responses.

Use the [existing shells and UI conventions](ui-conventions.md), shared tables and grouped rows. Keep titles, actions and task statuses together at narrow widths. Use labelled [GCDS radios](https://design-system.canada.ca/en/components/radios/design/) for exclusive choices, [textareas](https://design-system.canada.ca/en/components/textarea/code/) for guidance and [Details](https://design-system.canada.ca/en/components/details/) for optional examples. Keep consequences visible before confirmation. Localize controls, errors, status and action names. Name repeated actions by their object. On validation failure, focus the error summary and link to the actual control. On cancel, restore the opener. Guard unsaved navigation and provide Stay and Discard exits.

## Acceptance cases

These are proposed tests derived from the timed evidence above and the linked local contracts. Use fictional opportunities and organizations. Exercise every screen in English and French, with keyboard-only operation, narrow layouts, direct entry, reload, Back, breadcrumbs and language changes. Check that browsing, previewing and cancelling produce no business writes.

| Case | Actor, starting point and action | Observable result and alternate exits |
| --- | --- | --- |
| OP-1–3 | Agency editor opens Opportunities, creates one opportunity across two programs, changes its contact, reloads and returns. | One stable reference and two assignments. Cancel creates nothing. Duplicate reference, missing title, foreign stream or invalid email keeps the editor open. A viewer has read access only. Raw, wrong-kind and out-of-scope links expose no record. |
| LS-1–3 | Editor saves two tasks, exits, resumes from the overview, completes the remaining groups, skips support, previews both languages and changes a value from review. | Progress survives reload. Blank support offers Add. Invalid ranges, missing translations and reversed dates block publication. Back retains saved work. Preview and review show the corrected amount and destination. |
| AP-1–3 | Editor selects two questionnaires. Applicant enters through Funding → opportunity → application, answers No, then changes to Yes and saves checks. | One fixed pair. The same criteria appear on both screens. No blocks direct continuation and submission. Yes permits checks. Missing conditional identifiers block completion only when applicable. Save, reload and cancel follow the draft contract. |
| AP-2–3, PB-4 | Contributor resumes an eligible draft, completes both questionnaires and opens review. A manager corrects an answer, reviews again and submits. | A viewer cannot edit and a contributor cannot submit. The receipt contains both questionnaires in order, the confirmed criteria and checks. Back from review preserves answers. A changed answer invalidates the earlier review. A lost response resolves to the same receipt. |
| AP-4–5 | Editor opens Financials, adds an optional document question, moves it, renames the section, saves and returns. | The row appears once in the new position after reload. The applicant can omit it. Changing it to required triggers a correction. Boundary moves are unavailable. Cancel deletion preserves rows. Confirm removes only the selected working section. |
| AP-5–6 | Editor previews the full application catalogue, changes preview language, tests limits and restarts. | Verify 1,000/1,001 description characters, 300/301 and 5,000/5,001 words, custom limits, invalid dates, choice cardinality and disallowed files. Language preserves answers. Restart clears them. Only the preview offers a language selector. Neither screen offers a document download. |
| PB-1–2 | Publisher releases a form before its listing, then confirms the listing for organization A. Organization B has no publication. | Form release alone grants no access. Only A sees the configured listing. Test immediately before opening, at opening, just before closing and at closing. Stale pins, revoked access and failed confirmation preserve the last publication. Lost-response retry produces one result. |
| PB-3–4 | Editor cancels unpublish, then confirms while an applicant has a reviewed draft. Editor revises and republishes. | Cancel keeps intake open. Confirm blocks a pending new submission. Other recipients retain access. Compatible drafts resume. Incompatible drafts offer explicit recovery. An earlier receipt and its replay retain the original answers, definitions and attachment metadata. |
| RP-1–2 | Authorized staff open an empty summary, then return after starts, cancellation, submission, correction and withdrawal. Open a record, return and export across pages. | Verify counts and denominator against persisted records. No duplicate corrections or retries. Check download contents against each version, denied exports, empty results and failed download recovery. |

Use unit tests for completion, amount and time boundaries, ordering, word counting and eligibility. Use disposable PostgreSQL with both runtime roles for authorization, concurrency, publication, paused intake, exports and receipt invariants. Use built-app browser journeys for the table above, including a real Admin-to-Portal publication. Apply the [journey and coverage gates](verification.md#automated-journey-gates) when implementing.

## Implementation acceptance matrix

Each row traces an [acceptance case](#acceptance-cases) to the numbered proposal above. The recording supplies the examples. The [production plan](implementation-plan.md) governs authorization, storage and replay. These are test targets. Coverage and delivery must be verified separately. The [open decisions](#decisions-before-release) still apply, including reference policy, delegation, Portal interaction changes, Canadian checks, pause scope, file handling and reporting permissions.

Use the bilingual Admin list and overview URLs in OP-1 and the organization-scoped Portal application URLs in AP-2. Exercise each transition and exit in the built apps, including direct entry and reload. The final column names additional unit decisions and PostgreSQL integration checks. Apply the [journey gates](verification.md#automated-journey-gates) across both apps.

| Source | Actor, initial state and entry | Browser transitions and persisted result | Alternate exits and recovery | Unit / integration |
| --- | --- | --- | --- | --- |
| OP-1–3 | Agency editor at filtered Opportunities with streams in two programs | Add, save unscheduled, change contact and reference separately, reopen one Sqid with both assignments. | Cancel or return restores the list position. With no streams, return through Funding. Correct invalid or duplicate input in place. Readers can inspect only. Deny invalid or foreign links. | Normalize references and validate contact / check allocation, uniqueness, stream scope and grants. |
| LS-1–3 | Editor at an empty overview → Listing | Save two tasks, exit, resume, finish or explicitly skip support, preview, change a review row and return to it. Reload shows corrected values and progress. | Create a missing application and return. Add skipped content or correct blockers. Back and Cancel retain saves. Preview leaves no applicant activity. | Derive task status, validate bilingual text, cents and instants / verify deliberate clears, stale saves and unchanged live versions. |
| AP-1–3 | Editor at Application → new or saved forms, then first-time contributor at Start application | Order two revisions, acknowledge checks, verify one fixed pair and matching criteria. Answer Yes, save checks and resume. | Return to eligibility for edits. Missing choice focuses the error. No allows Change, opportunity or catalogue without a reservation. Cancel a saved draft explicitly. | Check fixed order and applicable fields / invalidate stale acknowledgement and deny direct bypass. |
| AP-2–3, PB-4 | Contributor at Your applications → saved draft, then manager at review | Complete both forms, correct an answer, review again and submit. Reload the receipt with ordered answers, criteria and checks. | Back retains edits. Changing to No preserves work but blocks review until Yes. Deny viewer edits and contributor submission. Retry a lost response. | Validate eligibility and review freshness / enforce grants and one immutable receipt on replay. |
| AP-4–5 | Editor at editable Application → Financials | Add optional upload, reorder, rename, save and reopen one stable question. Verify omission and required validation. | Back preserves settings. Cancel adds nothing. Warn on incompatible changes. Block invalid moves. Cancel deletion restores focus. Confirm affects only the working section. | Check branching, order and optionality / verify revision isolation and stable IDs. |
| AP-5–6 | Editor at Application → Preview | Exercise the limits above, both eligibility paths and review. Switch language, check displayed revisions and restart with empty answers. | Correct errors or return to the builder. No test answers enter applicant records. | Check word limits, dates and choices / compare preview with the selected revision and verify no draft or receipt. |
| PB-1–2 | Publisher at Application review with two Portal organizations and no live listing | Release form, return to listing, confirm for A only. Verify A’s scheduled, accepting and closed states in Portal and B’s denial. | Cancel to builder or overview. Fix missing criteria or stale revisions. Revocation or failure preserves prior publication. Check uncertain outcome and retry the same command. | Check opening inclusive and closing exclusive / verify locked pins, audience and single history entry. |
| PB-3–4 | Editor at published Application while applicant has a reviewed draft | Confirm unpublish, revise, release and reconfirm listing. Check readable listing, paused writes, unaffected recipients and compatible resume under the proposed pause policy. | No, Cancel, Back or Escape leaves intake open. With no audience return to editing. For incompatible work, return or explicitly cancel before restart and fresh review. | Check compatibility / race pause against submission and replay original evidence including attachment metadata. |
| RP-1–2 | Authorized staff at Applications with no starts, then activity across versions | Reconcile counts after cancellation, submission, correction and withdrawal. Open immutable detail, return through list to overview and verify permitted exports across pages and audit history. | Distinguish loading, unavailable, zero and failure. Disable empty results, retry failed reads or downloads, deny revoked access and exclude unfinished answers. | Check cohort deduplication and zero denominator / compare approved columns and separate checks export with scoped snapshots. |

On every edit, test Stay and Discard before leaving, retain input on failed saves, reload and reapply after conflicts, and retry only the read after a committed save. Switch records during a pending request and verify the new record keeps its own state.

## Decisions before release

1. **Reference and access.** Confirm whether agencies already have a mandatory reference and whether editors need opportunity-only grants. Proposed defaults are a unique manual reference and existing agency permissions.
2. **Applicant access.** Keep organization-scoped publication, the current six tabs and an internal application destination. The recording also shows a public advert and a configurable URL. Public discovery, external intake and changed Portal interactions need explicit product approval under [ADR 0003](adr-0003-portal-ui-and-shared-composition.md).
3. **Required checks.** Approve Canadian identifiers, conditions, prefill sources, permissible corrections and download access. Confirm whether the amount range is binding. The seven UK fields establish the purpose of the step.
4. **Unpublishing.** Confirm per-organization pause versus a coordinated pause across every recipient organization, plus recovery for changed definitions. The proposed default limits disruption to the selected publication.
5. **Evidence and reporting.** Approve file storage, scanning, retention and access before promising delivery of document contents. Current uploads preserve [metadata only](portal-forms.md#attachments-and-snapshots). Confirm download roles, spreadsheet columns and completion-rate definition before reporting goes live.
