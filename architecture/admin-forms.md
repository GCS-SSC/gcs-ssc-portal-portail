# Administration forms

The [Administration scope](admin-scope.md) approves local form development and records current verification status and its limits. App-owned source implements a bounded editor and preview. [Form domain](../admin/app/domain/forms.ts), [fixtures](../admin/app/data/forms.ts), and [form state](../admin/app/composables/useForms.ts) own the contracts below.

## Form identity and versions

- A form record contains `id`, read-only `financialSourceId`, `nextQuestionSequence`, one saved `draft`, and ordered `published` revisions. The draft contains `sequence`, `savedAt`, and a detached definition. A published revision contains `number`, `publishedAt`, and its detached, deeply frozen definition.
- Save draft validates the complete definition, advances its sequence, and replaces the saved draft. Publish performs that save and appends the next numbered immutable revision. Invalid editor values remain unsaved with recoverable errors; they do not replace saved definitions.
- Question IDs remain stable through label changes and reordering. New fields receive IDs once; allocation advances beyond current and published IDs. Removal blocks referenced fields and the last required structural field. Move controls prevent a valid definition from becoming invalid through a forward-reference violation.
- Published definitions remain unchanged when draft work changes. Publication history can preview a pinned revision. Preview selection is local to the form workspace, with no separate version route.
- Forms have no subject. Bundles, subject assignment, and multi-form publication are not exposed. If added, their owning bundle/template must assign one subject and ordered pinned form revisions; Claim/Forecast fields never infer that subject.

## Implemented editor catalogue

- The [editor](../admin/app/components/forms/FormEditor.vue) uses ordered questions and one focused inspector. It exposes text, long text, single choice, repeat, Claim, and Forecast, plus form-level attachment policy.
- The domain accepts one page without page branches, earlier single-choice equality conditions, and top-level repeating groups with ordinary text/choice children. Nested groups, arbitrary schema-v6 imports, other field kinds, dependent choices, and authored field rules are outside this editor.
- Current demo bounds are 12 forms, 50 fields per form, and 50 published revisions. These are source-enforced demonstration limits, not approved production cardinalities.
- Form titles, prompts, hints, and choice labels have English and French values. IDs and choice values remain language-independent. Optional hints can be deliberately removed; Save and Publish require valid bilingual configuration.
- A meaningful native form and one submit owner handle each task. Public GCDS `validate-on="other"`, labels, required state, inline errors, and the local error summary share the editor's validation timing. Success, invalid configuration, removal, and recovery retain task context and use explicit focus targets.
- Configuration-summary activation uses native click capture as the single focus owner. A recognized, unmodified primary activation selects its inspector, waits for Vue rendering and two animation frames, then focuses the current visible enabled control inside the same editor. The SDK does not receive a competing focus action. Modified activations retain native default handling; an already-cancelled activation remains cancelled.
- This is an eager render handoff, not a general readiness guarantee. Definition, issue-list, interface-language or selected-inspector changes, supersession, user focus/pointer/key departure, window blur, pagehide, and unmount abort the pending handoff. After SDK or renderer changes, recheck warm and cold pointer/Enter activation, modified defaults, context/user-departure cancellation, pagehide, and native focus against the current copied build.

## App-owned runtime and financial fields

- [Survey runtime](../admin/app/survey/README.md) owns the captured browser-safe schema-v6 TypeScript headless unit. [Provenance](../admin/app/survey/source-provenance.json) records the upstream capture and local changes; [MIT license](../admin/app/survey/vendor/LICENSE) remains with it. Imports stay within Admin; no Portal/sibling import, generated-build dependency, shared extraction, or Portal error-index/UI adapter is included.
- Admin independently declares official `@gcds-core/components` 1.7.0 and Zod 4.6.7. The local GCDS renderer, form state, publication, and permissions remain outside the headless library.
- `designerSurveySchema.safeParse` validates structure and references. Domain validation also checks the supported catalogue, source consistency, stable identity allocation, and `financialConfigurationReady`; the definition schema alone permits incomplete financial categories.
- Claim configures allowed budget combinations, reporting periods, final-claim status, and repeatable expense rows. Forecast configuration chooses 12 monthly or four quarterly periods. Cadence changes the blank answer shape, periods, labels, answer-length validation, and preview together.
- The editor selects all/staff/supplies budget scope and mandatory/advisory balance enforcement. Currency, allocation, prior claims, source identity, and source timestamp remain the captured read-only fictional GCS values.
- The financial fixture is a detached immutable capture of `gcs-agreement-2026-001` for `gcs-org-1001`. Its fictional identity matches organization context, but Forms imports no linking state. Changing an organization link never rewrites a form's financial snapshot.
- Exact BigInt minor-unit arithmetic distinguishes blank, invalid, and explicit zero. Recipient answer strings accept a comma or period decimal marker, at most two fractional digits, and no thousands separators. Canonical financial configuration retains dot-only parsing.
- [Financial presentation](../admin/app/survey/presentation.ts) formats limit messages for Preview language and each field's configured currency. It adapts display text only; canonical issues, raw answer strings, definitions, and published snapshots remain unchanged.
- The earlier temporary browser prototype's monthly/dot-only limitation is historical. It is not the current TypeScript runtime's support contract.

## Preview and independent language

- `/forms/:id` retains form identity beside Configure, Preview, Save, Publish, and revision history. Configure/Preview preserve the current editor; changing the definition invalidates its previous preview session.
- An explicit Preview language choice starts from the header language when a form opens, then remains independent. The respondent subtree uses that choice for authored title/prompts, native control text, validation, dates, amounts, and financial messages. Header-language and same-record mode changes retain the choice and answers.
- [Preview](../admin/app/components/forms/FormPreview.vue) uses the actual resolver and answer validator for the selected working definition or pinned revision. Hidden required fields do not produce visible required errors. Test answers are local and are never saved as recipient submissions or sent.
- Restart, a different form/revision, or a changed definition clears preview answers and selected attachment metadata. Changing only Preview language preserves them. Attachment selection keeps name, size, media type, and local ID temporarily, clears the transient file selection, and retains no file bytes or upload.
- Publication captures definitions and attachment policy, not Preview answers or metadata. Existing submitted definition/answer/attachment snapshots in the separate Portal remain independent.

## Verification and remaining limits

- App-owned domain tests cover identity/reference rules, immutable revisions, exact financial cadence/parsing, storage boundaries, and display-only financial formatting. Configured checks and required built journeys are in [Administration scope](admin-scope.md) and [Verification](verification.md); this document records no ephemeral pass count or acceptance verdict.
- Built-static proof must exercise every exposed field, Save/Cancel/Publish/history, invalid configuration, conditional/repeated fields, both forecast cadences, blank/invalid/zero, both Preview languages, header-language retention, storage recovery, keyboard/focus, and narrow layouts.
- The bounded editor is not a full schema-v6 designer or publication service. Scope expansion requires its own approval; source support and temporary prototype proof do not establish generated-app behavior.
