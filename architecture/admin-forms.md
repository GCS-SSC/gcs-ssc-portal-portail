# Administration forms

Static-demo descriptions below are historical. The current server-only runtime and commands are documented in [Production runtime](production-runtime.md).

The [Administration scope](admin-scope.md) approves local form development and records verification status. [Form domain](../admin/app/domain/forms.ts), [fixtures](../admin/app/data/forms.ts), and form state own the implemented contracts below.

## Agency and funding context

- Forms runs in the existing Administration shell. The catalogue and detail routes resolve records only for the active agency administrator. Root and users without an active agency receive a Workspace link. An inaccessible record gets the same recovery as a missing record.
- An agreement's Forms link opens `/forms?stream=<id>` using the agreement's parent stream. The page resolves the stream against the active agency's funding catalogue, displays its bilingual title, and lists the stream's named sections. Each section has its own form list and Create form action. The inline Create section form requires both languages and focuses the new section heading on success.
- `/forms?opportunity=<id>` validates the ID against `useAgencyFunding().opportunities`, shows the opportunity title, and lists and creates forms associated with that opportunity. A missing or inaccessible filter returns guidance and an All forms link. Form details link back to the associated section or opportunity when available.
- Sections store an agency-local sequential ID, stream ID, and English and French names inside the agency catalogue. Section creation works on HTTP without a secure-context API. Heading IDs remain stable across language changes. A form belongs to one section or one opportunity. Section names and funding titles follow interface language. Locale changes preserve section drafts and editor state. Actor changes clear transient selections, editors, previews, and dialogs after the shell's discard flow.
- Seeded manual forms and earlier browser-saved forms keep their IDs and existing routes under Agreement reporting on `1102`. The extension seed contains Project reporting on `1202` and a separate application form for `1203`. Section creation uses official GCDS Input and Button, with inline validation. Existing publish and recovery confirmations retain their native dialogs.

## Form identity and versions

- A form record contains `id`, read-only `financialSourceId`, `nextQuestionSequence`, one saved `draft`, and ordered `published` revisions. The draft contains `sequence`, `savedAt`, and a detached definition. A published revision contains `number`, `publishedAt`, and its detached, deeply frozen definition.
- Save draft validates the complete definition, advances its sequence, and replaces the saved draft. Publish performs that save and appends the next numbered immutable revision. Invalid editor values remain unsaved with recoverable errors; they do not replace saved definitions.
- Question IDs remain stable through label changes and reordering. New fields receive IDs once; allocation advances beyond current and published IDs. Removal blocks referenced fields and the last required structural field. Move controls prevent a valid definition from becoming invalid through a forward-reference violation.
- Published definitions remain unchanged when draft work changes. Publication history can preview a pinned revision. Preview selection is local to the form workspace, with no separate version route.
- Forms have no subject. Bundles, subject assignment, and multi-form publication are not exposed. If added, their owning bundle/template must assign one subject and ordered pinned form revisions; Claim/Forecast fields never infer that subject.

## Implemented editor catalogue

- The editor uses ordered questions and a focused inspector. It supports short and long text, single choice with dropdown or radio presentation, multi-select, checkbox groups, date, currency, address, contact, attestation, per-field upload, repeat, Claim, and Forecast. Older definitions retain their form-level attachment policy.
- Configure pages, sections and subsections, field placement, ordered forward branches, and exits with bilingual messages. Field and section visibility, branches, and conditional required rules support nested all-or-any groups. Field rules reuse the survey validator and accept optional author-written error messages in English and French. They combine with existing required and financial checks. Existing repeats can contain upload fields. Nested repeats and dependent choices remain deferred.
- Configurable respondent settings include bilingual introduction, privacy and confirmation, save-and-resume, a UTC submission window, and audience filters for organizations, types, programs, streams, and agreement context. Manual agencies can add bilingual organization types to their local catalogue. Extension agencies use fictional read-only options.
- JSON export contains only the definition. JSON import validates the designer catalogue and creates a separate draft in the current funding context. The sharing panel simulates handing the editor role to another agency administrator, releasing it, and taking it up again. Forms storage and Reset demo own the simulation.
- Current demo bounds are 12 forms, 50 fields per form, and 50 published revisions. These are source-enforced demonstration limits, not approved production cardinalities.
- Form titles, prompts, hints, and choice labels have English and French values. IDs and choice values remain language-independent. Optional hints can be deliberately removed; Save and Publish require valid bilingual configuration.
- A meaningful native form and one submit owner handle each task. Public GCDS `validate-on="other"`, labels, required state, inline errors, and the local error summary share the editor's validation timing. Success, invalid configuration, removal, and recovery retain task context and use explicit focus targets.
- Configuration-summary activation uses native click capture as the single focus owner. A recognized, unmodified primary activation selects its inspector, waits for Vue rendering and two animation frames, then focuses the current visible enabled control inside the same editor. The SDK does not receive a competing focus action. Modified activations retain native default handling; an already-cancelled activation remains cancelled.
- This is an eager render handoff, not a general readiness guarantee. Definition, issue-list, interface-language or selected-inspector changes, supersession, user focus/pointer/key departure, window blur, pagehide, and unmount abort the pending handoff. After SDK or renderer changes, recheck warm and cold pointer/Enter activation, modified defaults, context/user-departure cancellation, pagehide, and native focus against the current copied build.

## App-owned runtime and financial fields

- The [forms package](../packages/portal-portail-forms/README.md) owns the captured schema-v6 runtime, authoring controls and respondent renderer. Admin supplies the current locale, audience choices and financial fixtures through its editor adapter. The package retains the upstream MIT license and provenance.
- Admin independently declares official `@gcds-core/components` 1.7.0 and Zod 4.6.7. The local GCDS renderer, form state, publication, and permissions remain outside the headless library.
- `designerSurveySchema.safeParse` validates structure and references. Domain validation also checks the supported catalogue, source consistency, stable identity allocation, and `financialConfigurationReady`; the definition schema alone permits incomplete financial categories.
- Claim configures allowed budget combinations, reporting periods, final-claim status, and repeatable expense rows. Forecast configuration chooses 12 monthly or four quarterly periods. Cadence changes the blank answer shape, periods, labels, answer-length validation, and preview together.
- The editor selects all/staff/supplies budget scope and mandatory/advisory balance enforcement. Currency, allocation, prior claims, source identity, and source timestamp remain the captured read-only fictional GCS values.
- The manual financial fixture is a detached immutable capture of `908` for `904`. Other agencies use a separately identified, deterministic fictional financial capture. Forms imports no linking state. Changing an organization link never rewrites a form's financial snapshot.
- Exact BigInt minor-unit arithmetic distinguishes blank, invalid, and explicit zero. Recipient answer strings accept a comma or period decimal marker, at most two fractional digits, and no thousands separators. Canonical financial configuration retains dot-only parsing.
- [Financial presentation](../packages/portal-portail-forms/src/preview-presentation.ts) formats limit messages for Preview language and each field's configured currency. It adapts display text only; canonical issues, raw answer strings, definitions, and published snapshots remain unchanged.
- The earlier temporary browser prototype's monthly/dot-only limitation is historical. It is not the current TypeScript runtime's support contract.

## Preview and independent language

- `/forms/:id` retains form identity beside Configure, Preview, Save, Publish, and revision history. Configure and Preview preserve the working definition; changing the definition invalidates its previous preview session.
- An explicit Preview language choice starts from the header language when a form opens, then remains independent. The respondent subtree uses that choice for authored title/prompts, native control text, validation, dates, amounts, and financial messages. Header-language and same-record mode changes retain the choice and answers.
- [Preview](../packages/portal-portail-forms/src/components/FormPreview.vue) steps through designed pages, exits, and confirmation. It uses the actual resolver and answer validator for the selected working definition or pinned revision. Hidden required fields do not produce visible required errors. Test answers are local and are never saved as recipient submissions or sent.
- Restart, a different form/revision, or a changed definition clears preview answers and selected attachment metadata. Changing only Preview language preserves them. Attachment selection keeps name, size, media type, and local ID temporarily, clears the transient file selection, and retains no file bytes or upload.
- Publication captures definitions and attachment policy, not Preview answers or metadata. Existing submitted definition/answer/attachment snapshots in the separate Portal remain independent.

## Verification and remaining limits

- App-owned domain tests cover identity/reference rules, immutable revisions, exact financial cadence/parsing, storage boundaries, and display-only financial formatting. Configured checks and required built journeys are in [Administration scope](admin-scope.md) and [Verification](verification.md); this document records no ephemeral pass count or acceptance verdict.
- Built-static proof must exercise every exposed field, Save/Cancel/Publish/history, invalid configuration, conditional/repeated fields, both forecast cadences, blank/invalid/zero, both Preview languages, header-language retention, storage recovery, keyboard/focus, and narrow layouts.
- The editor implements the simulated designer scope. [Form designer proposals](admin-form-designer-proposals.md) retains the decisions and deferred backlog.

## Claim and Forecast questionnaires

Create and save a bilingual form using the Forms designer. On the agreement’s Publish view, choose a linked organization and a fiscal year for Claim or Forecast, then add the saved questionnaire to that subject. Choose Before amounts or After amounts on each questionnaire. Use the order controls to arrange questionnaires within their position. The publication pins the selected revisions and placement, and reopening it restores the configuration. Connected Stream assignments follow the placement supplied by GCS. The Portal uses the same ordered publication for both sources.

## Other forms distribution journey

The requested Other forms workflow starts in the agency Forms library. Agency editors create reusable bilingual categories, select a saved form revision and either unlimited runs or a positive whole-number run limit, then publish to all linked agreements, a program or stream, or a list of agreement numbers. Publishing queues one immutable publication for each matching organization link. Unknown or ambiguous agreement numbers and empty audiences return an error before any jobs are recorded. Retry the same command after a lost response. Leaving the library before publishing discards the selections.

Portal members open Other forms from the agreement sidebar and enter a form's draft and submission history. Each saved draft or submitted record occupies one slot, including when its business status is terminal. Reaching the limit blocks starting a new draft. Existing drafts can be resumed and submitted, and receipts remain reachable. Cancelling a draft or withdrawing a submission frees its slot. See [production submission lifecycle](portal-state.md#production-submission-lifecycle) for the shared status and verification contract.

Distribution uses linked agreements at publication time. Manual agreement contexts can store a business agreement number. Contexts without one use their source agreement ID. Imported context can supply the agreement number in its projection. When several organization links share an agreement, each receives the form and active runs count across those links.

The production Forms workspace separates the library, publication to a selected funding record, and Other forms and submissions. The [funding workspace task contract](admin-funding.md#production-funding-workspace-tasks) owns entry, navigation, and exits.

- In the live Admin form editor, Claim and Forecast appear in the field picker when the selected agreement has a published fiscal-year budget. An author opening the editor without that budget sees the prerequisite and a link to choose a funding record. The link uses the existing unsaved-edit confirmation. The hint creates no saved state or API changes.
