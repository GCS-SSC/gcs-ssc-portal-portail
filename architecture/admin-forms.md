# Administration forms

The [Administration scope](admin-scope.md) records approved journeys. The [form editor](../admin/app/components/production/AdminFormAuthoring.vue) and [server](../admin/server/domain/authoring.ts) both validate definitions with the [shared builder](../packages/portal-portail-forms/src/builder.ts). Fictional definitions live in [test fixtures](../admin/tests/fixtures/forms.ts).

## Agency and funding context

Open a configured agreement’s Forms tab to publish for that record. For an opportunity, open Application or Audience and publication from [Workspace Opportunities](admin-funding.md#workspace-opportunities). One opportunity has one publishing context across all assigned streams. See [workspace tasks](admin-funding.md#production-funding-workspace-tasks) for exits and recovery.

## Form identity and versions

- Saving a valid definition appends an agency-scoped PostgreSQL revision. The server rejects a stale expected revision with HTTP 409 and an invalid definition with HTTP 422. Neither replaces the saved definition.
- The editor generates question IDs once and preserves them through label edits and reordering. Removal blocks referenced fields and the last required structural field.
- Publication assigns subjects and pins saved form revisions. Later edits leave those pins unchanged.

## Shared builder acceptance cases

The requested single builder follows the [recording at 24:16–27:09](funding-opportunity-setup.md#evidence-from-the-recording) within the Admin shell.

- A writer enters through an agreement or Other forms → Create form or Edit selected form, or through an opportunity’s Application → Create a new form or Edit section. Show numbered sections in applicant order with prompt, answer type, optionality and edit actions. Individual forms start at section one. Opportunity numbering follows eligibility, checks and preceding questionnaires.
- Start a blank form without sample questions. Name a section in both languages, add a bilingual question, choose optionality, answer type and applicable settings. Back retains inputs. Cancel restores the previous draft. Return to the outline after editing or confirming deletion. Refuse invalid references and keep the draft available for correction.
- In the individual editor, expand Form messages below the titles for bilingual introduction, privacy and preview confirmation. Edit section offers question groups, placement and routing for that section. Cancel restores the original section. Verify message persistence across Save draft, preview, language changes and reload. Writers can configure rules and additional field types, including financial fields with agreement context. Preview returns without writing. Save draft validates and appends a revision. Reload shows that revision. Opportunity writers can save incomplete work, resume, discard or commit a library revision, then review, preview or return to the listing. Published forms and readers retain inspection only. Leaving with changes offers discard or stay.
- Verify both entries with keyboard focus, narrow layouts, English and French, cancellation, reload, invalid inputs and recovery. Existing persistence and authorization contracts apply.

The [shared builder](../admin/app/components/production/AdminFormBuilder.vue) owns section order, names and the [question steps](../admin/app/components/production/AdminFormQuestion.vue). Each top-level section is a survey page. The [inspector](../packages/portal-portail-forms/src/components/FormInspector.vue) handles rules, specialized fields and validation recovery. As requested, the application and form outlines show read-only question summaries. Staff add, move or edit sections from the outline. Only the active section offers question changes, including answer settings and reordering. Edit section opens it directly, without an intermediate questionnaire Edit action. Cancelling a question restores its button. Returning to the outline hides all question controls again. Changes remain local until the appropriate save action.

## Implemented editor catalogue

- The editor uses a numbered section outline, a question wizard and focused advanced settings. It supports short and long text, single choice with dropdown or radio presentation, multi-select, checkbox groups, date, currency, address, contact, attestation, per-field upload, repeat, Claim, and Forecast. Older definitions retain their form-level attachment policy.
- Configure sections, question groups and subgroups, field placement, ordered forward branches, and exits with bilingual messages. Field and section visibility, branches, and conditional required rules support nested all-or-any groups. Field rules reuse the survey validator and accept optional author-written error messages in English and French. They combine with existing required and financial checks. Existing repeats can contain upload fields. Nested repeats and dependent choices remain deferred.
- The editor omits the generic Form settings screen. The schema retains saved availability, save-and-resume and audience values. Portal does not enforce those designer fields. Use publication for recipient selection and the opportunity listing for intake dates. Confirmation text is used in form preview. All agencies can add bilingual organization types to their local catalogue.
- Form titles, prompts, hints, and choice labels have English and French values. IDs and choice values remain language-independent. Optional hints can be deliberately removed; Save and Publish require valid bilingual configuration.
- A meaningful native form and one submit owner handle each task. Public GCDS `validate-on="other"`, labels, required state, inline errors, and the local error summary share the editor's validation timing. Success, invalid configuration, removal, and recovery retain task context and use explicit focus targets.
- Configuration-summary activation uses native click capture as the single focus owner. A recognized, unmodified primary activation selects its inspector, waits for Vue rendering and two animation frames, then focuses the current visible enabled control inside the same editor. The SDK does not receive a competing focus action. Modified activations retain native default handling; an already-cancelled activation remains cancelled.
- This is an eager render handoff, not a general readiness guarantee. Definition, issue-list, interface-language or selected-inspector changes, supersession, user focus/pointer/key departure, window blur, pagehide, and unmount abort the pending handoff. After SDK or renderer changes, recheck warm and cold pointer/Enter activation, modified defaults, context/user-departure cancellation, pagehide, and native focus against the current copied build.

## App-owned runtime and financial fields

- The [forms package](../packages/portal-portail-forms/README.md) owns the captured schema-v6 runtime, authoring controls and respondent renderer. Admin supplies the current locale and selected agreement’s fiscal-year balance through its editor adapter. The package retains the upstream MIT license and provenance.
- Admin independently declares official `@gcds-core/components` 1.7.0 and Zod 4.6.7. The local GCDS renderer, form state, publication, and permissions remain outside the headless library.
- `designerSurveySchema.safeParse` validates structure and references. Shared validation also checks the supported catalogue, field count, question identity bounds and `financialConfigurationReady`; the definition schema alone permits incomplete financial categories.
- Claim configures allowed budget combinations, reporting periods, final-claim status, and repeatable expense rows. Forecast configuration chooses 12 monthly or four quarterly periods. Cadence changes the blank answer shape, periods, labels, answer-length validation, and preview together.
- Claim and Forecast fields capture their financial configuration from the selected agreement budget. The editor supports mandatory and advisory balance enforcement.
- Exact BigInt minor-unit arithmetic distinguishes blank, invalid, and explicit zero. Recipient answer strings accept a comma or period decimal marker, at most two fractional digits, and no thousands separators. Canonical financial configuration retains dot-only parsing.
- [Financial presentation](../packages/portal-portail-forms/src/preview-presentation.ts) formats limit messages for Preview language and each field's configured currency. It adapts display text only; canonical issues, raw answer strings, definitions, and published snapshots remain unchanged.

## Preview and independent language

- `/forms/:id` shows the form reference, saved revision, Configure, Preview and Save draft. Publication stays under Publish to a funding record. Configure and Preview preserve the working definition. Changing the definition invalidates its previous preview session.
- An explicit Preview language choice starts from the header language when a form opens, then remains independent. The respondent subtree uses that choice for authored title/prompts, native control text, validation, dates, amounts, and financial messages. Header-language and same-record mode changes retain the choice and answers.
- [Preview](../packages/portal-portail-forms/src/components/FormPreview.vue) steps through designed pages, exits, and confirmation. It uses the actual resolver and answer validator for the selected working definition or pinned revision. Hidden required fields do not produce visible required errors. Test answers are local and are never saved as recipient submissions or sent.
- Restart, a different form/revision, or a changed definition clears preview answers and selected attachment metadata. Changing only Preview language preserves them. Attachment selection keeps name, size, media type, and local ID temporarily, clears the transient file selection, and retains no file bytes or upload.
- Publication captures definitions and attachment policy, not Preview answers or metadata. Existing submitted definition/answer/attachment snapshots in the separate Portal remain independent.

## Verification and remaining limits

- App-owned domain tests cover identity/reference rules, publication pins, exact financial cadence/parsing, and display-only financial formatting. Configured checks and required built journeys are in [Administration scope](admin-scope.md) and [Verification](verification.md); this document records no ephemeral pass count or acceptance verdict.
- Built-app verification must exercise every exposed field, saving and publication, invalid configuration, conditional/repeated fields, both forecast cadences, blank/invalid/zero, both Preview languages, header-language retention, save error recovery, keyboard/focus, and narrow layouts.

## Claim and Forecast questionnaires

Create and save a bilingual form using the Forms designer. On the agreement’s Publish view, choose a Portal organization and a fiscal year for Claim or Forecast, then add the saved questionnaire to that subject. Choose Before amounts or After amounts on each questionnaire. Use the order controls to arrange questionnaires within their position. The publication pins the selected revisions and placement, and reopening it restores the configuration.

## Publication and recovery

An authorized agency writer chooses a configured record, a Portal organization and the form revisions, then opens the confirmation dialog. Cancel or Escape returns to the selections. Confirming publishes their references in the shared Portal database in one transaction. The history shows the publication time and the pinned revisions. An unconfirmed response offers Check publication by reference, Retry publication with the original command and ID, or Prepare another publication. A repeated command returns the existing publication. A rejected command keeps the previous publication in force.

## Other forms distribution journey

Open an agreement’s Forms tab → Other forms and submissions to manage agency-wide distribution. Agency editors create reusable bilingual categories, select a saved form revision and either unlimited runs or a positive whole-number run limit, then publish to all published agreements, a program or stream, or a list of agreement numbers. Publishing commits the pinned references for all matching agreement recipients together and reports the number published. Unknown or ambiguous agreement numbers and empty audiences return an error before any publication is recorded. Retry the same command after a lost response. Leaving Other forms before publishing discards the selections.

Portal members open Other forms from the agreement sidebar and enter a form's draft and submission history. Each saved draft or submitted record occupies one slot, including when its business status is terminal. Reaching the limit blocks starting a new draft. Existing drafts can be resumed and submitted, and receipts remain reachable. Cancelling a draft or withdrawing a submission frees its slot. See [production submission lifecycle](portal-state.md#production-submission-lifecycle) for the shared status and verification contract.

Distribution targets each current recipient of a published agreement. Manual agreement contexts can store a business agreement number. Contexts without one use their source agreement ID. When several organizations have received an agreement, each receives the form and active runs count across those organizations.

The production Forms workspace separates publication to a selected funding record from Other forms and submissions. The [funding workspace task contract](admin-funding.md#production-funding-workspace-tasks) owns entry, navigation, and exits.

- In the live Admin form editor, Claim and Forecast appear in the field picker when the selected agreement has a published fiscal-year budget. In a section, More field types shows authors without a budget the prerequisite and a link to the funding catalogue. The link uses the existing unsaved-edit confirmation. The hint creates no saved state or API changes.

## Opportunity application builder

- [AP-1–3 and PB-1, PB-3 acceptance cases](funding-opportunity-setup.md#implementation-acceptance-matrix) start in the agency opportunity’s Application task. Editors select ordered library revisions or name a bilingual questionnaire. Save unfinished sections on the setup separately from library revisions. Cancel leaves the previous saved state intact. Resume the working questionnaire or discard it before release.
- The library picker shows current revisions that meet the application question rules. Resolve each selected ID and revision against the library, the opportunity’s pinned forms and its publication history. An unavailable revision blocks review and preview. Saving to the library uses the selected revision for concurrency control. If attaching the saved revision fails, retry the setup write without creating another library revision.
- Eligibility comes from the listing task. Review displays both translations and the required checks once before the ordered forms. Acknowledge the checks, review and confirm to pin the application. Cancel returns to editing. Preview uses resolved revisions and offers language switching within the rehearsal. Return to listing to publish to an organization.
- Published forms are read-only. Select an affected organization and explicitly confirm a pause to edit. Cancel, No and Escape preserve intake. With no audience, unpublish directly. The server checks the setup and opportunity revisions and the current recipient publication ID. Reload after a conflict.

### Application draft recovery

- Under AP-1–3, an agency editor opening Application can select a library form, name a new form, change checks or edit sections and questions. Stay or Escape retains the current inputs and focus. Discard leaves the affected edit and restores its opener on cancellation. Browser reload uses the native unsaved changes warning. Successful setup saves clear the warning.
- Allocate the form ID before storing the working questionnaire. After a lost library response or failed attachment, reload Application. Retry attachment only for the same ID, the next revision after the setup pin (1 for a new form), and identical validated content. Otherwise retain the original expected revision. A conflict requires reloading and reconciling the draft. Attaching updates the setup pin and removes the working copy in one setup save.
