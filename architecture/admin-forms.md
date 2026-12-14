# Administration forms

The [Administration scope](admin-scope.md) records approved journeys. The [editor](../admin/app/components/production/AdminFormAuthoring.vue) and [server](../admin/server/domain/authoring.ts) both validate definitions with the [shared builder](../packages/portal-portail-forms/src/builder.ts). Fictional definitions live in [test fixtures](../admin/tests/fixtures/forms.ts).

## Agency and funding context

Open Forms for an authorized agency to manage the library. Choose Publish and select a configured agreement or opportunity. [Workspace Opportunities](admin-funding.md#workspace-opportunities) links directly to publication using the agency and context references with `view=publish`. One opportunity has one publishing context across all assigned streams. See [workspace tasks](admin-funding.md#production-funding-workspace-tasks) for exits and recovery.

## Form identity and versions

- Saving a valid definition appends an agency-scoped PostgreSQL revision. The server rejects a stale expected revision with HTTP 409 and an invalid definition with HTTP 422. Neither replaces the saved definition.
- The editor generates question IDs once and preserves them through label edits and reordering. Removal blocks referenced fields and the last required structural field.
- Publication assigns subjects and pins saved form revisions. Later edits leave those pins unchanged.

## Implemented editor catalogue

- The editor uses ordered questions and a focused inspector. It supports short and long text, single choice with dropdown or radio presentation, multi-select, checkbox groups, date, currency, address, contact, attestation, per-field upload, repeat, Claim, and Forecast. Older definitions retain their form-level attachment policy.
- Configure pages, sections and subsections, field placement, ordered forward branches, and exits with bilingual messages. Field and section visibility, branches, and conditional required rules support nested all-or-any groups. Field rules reuse the survey validator and accept optional author-written error messages in English and French. They combine with existing required and financial checks. Existing repeats can contain upload fields. Nested repeats and dependent choices remain deferred.
- Configurable respondent settings include bilingual introduction, privacy and confirmation, save-and-resume, a UTC submission window, and audience filters for organizations, types, programs, streams, and agreement context. All agencies can add bilingual organization types to their local catalogue.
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

- `/forms/:id` retains form identity beside Configure, Preview, Save, Publish, and revision history. Configure and Preview preserve the working definition; changing the definition invalidates its previous preview session.
- An explicit Preview language choice starts from the header language when a form opens, then remains independent. The respondent subtree uses that choice for authored title/prompts, native control text, validation, dates, amounts, and financial messages. Header-language and same-record mode changes retain the choice and answers.
- [Preview](../packages/portal-portail-forms/src/components/FormPreview.vue) steps through designed pages, exits, and confirmation. It uses the actual resolver and answer validator for the selected working definition or pinned revision. Hidden required fields do not produce visible required errors. Test answers are local and are never saved as recipient submissions or sent.
- Restart, a different form/revision, or a changed definition clears preview answers and selected attachment metadata. Changing only Preview language preserves them. Attachment selection keeps name, size, media type, and local ID temporarily, clears the transient file selection, and retains no file bytes or upload.
- Publication captures definitions and attachment policy, not Preview answers or metadata. Existing submitted definition/answer/attachment snapshots in the separate Portal remain independent.

## Verification and remaining limits

- App-owned domain tests cover identity/reference rules, publication pins, exact financial cadence/parsing, and display-only financial formatting. Configured checks and required built journeys are in [Administration scope](admin-scope.md) and [Verification](verification.md); this document records no ephemeral pass count or acceptance verdict.
- Built-app verification must exercise every exposed field, saving and publication, invalid configuration, conditional/repeated fields, both forecast cadences, blank/invalid/zero, both Preview languages, header-language retention, save error recovery, keyboard/focus, and narrow layouts.

## Claim and Forecast questionnaires

Create and save a bilingual form using the Forms designer. On the agreement’s Publish view, choose a linked organization and a fiscal year for Claim or Forecast, then add the saved questionnaire to that subject. Choose Before amounts or After amounts on each questionnaire. Use the order controls to arrange questionnaires within their position. The publication pins the selected revisions and placement, and reopening it restores the configuration.

## Publication and recovery

An authorized agency writer chooses a configured record, an active organization link and the form revisions, then opens the confirmation dialog. Cancel or Escape returns to the selections. Confirming publishes their references in the shared Portal database in one transaction. The history shows the publication time and the pinned revisions. An unconfirmed response offers Check publication by reference, Retry publication with the original command and ID, or Prepare another publication. A repeated command returns the existing publication. A rejected command keeps the previous publication in force.

## Other forms distribution journey

The requested Other forms workflow starts in the agency Forms library. Agency editors create reusable bilingual categories, select a saved form revision and either unlimited runs or a positive whole-number run limit, then publish to all linked agreements, a program or stream, or a list of agreement numbers. Publishing commits the pinned references for all matching organization links together and reports the number published. Unknown or ambiguous agreement numbers and empty audiences return an error before any publication is recorded. Retry the same command after a lost response. Leaving the library before publishing discards the selections.

Portal members open Other forms from the agreement sidebar and enter a form's draft and submission history. Each saved draft or submitted record occupies one slot, including when its business status is terminal. Reaching the limit blocks starting a new draft. Existing drafts can be resumed and submitted, and receipts remain reachable. Cancelling a draft or withdrawing a submission frees its slot. See [production submission lifecycle](portal-state.md#production-submission-lifecycle) for the shared status and verification contract.

Distribution uses linked agreements at publication time. Manual agreement contexts can store a business agreement number. Contexts without one use their source agreement ID. When several organization links share an agreement, each receives the form and active runs count across those links.

The production Forms workspace separates the library, publication to a selected funding record, and Other forms and submissions. The [funding workspace task contract](admin-funding.md#production-funding-workspace-tasks) owns entry, navigation, and exits.

- In the live Admin form editor, Claim and Forecast appear in the field picker when the selected agreement has a published fiscal-year budget. An author opening the editor without that budget sees the prerequisite and a link to choose a funding record. The link uses the existing unsaved-edit confirmation. The hint creates no saved state or API changes.
