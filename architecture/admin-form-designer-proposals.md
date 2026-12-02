# Portal form designer proposals

This records the approved direction for the simulated forms. See the [current Admin implementation](admin-forms.md#implemented-editor-catalogue) and [Portal test fixtures](portal-forms.md#simulated-designer-authored-forms) for the shipped simulation. They apply to forms authored in the Admin designer and their corresponding Portal respondent journey. The dedicated Claim and Forecast submission workflows are outside this scope. Claim and Forecast remain configurable fields with their current behavior when included in a designed form. The demo uses fictional fixtures, app-owned local state, and simulated publication and access. See [current Admin form behavior](admin-forms.md) and [app boundaries](app-boundaries.md).

## Fields and layout

| Design decision | What it means and how it could work |
| --- | --- |
| Keep text fields | Keep short and long answers, existing hints, required settings, and length limits. Use sections and subsections to group text questions and guide respondents. |
| Add choice presentations | A single-choice answer stores one stable option ID and can appear as a dropdown or radio group. A multi-select answer stores multiple option IDs and can appear as a multi-select control or checkbox group. A checkbox group shows all choices inline. Keep bilingual labels separate from stored IDs. |
| Add date | A calendar date for a proposed start date or similar question. Use localized entry and display with a stable date-only value such as `2026-12-01`. Support optional minimum and maximum dates. |
| Add currency | A monetary amount such as requested funding. Reuse the Portal currency control and store the configured currency with a normalized decimal amount. Support English and French number entry and preserve zero as a valid amount. |
| Add address | A structured address that maps to the sibling GCS common address model. Include street lines 1–3, city, country, subdivision, postal or ZIP code, main phone, and extension. Match the country-dependent subdivision rules. The simulation accepts a fictional federal riding ID by manual entry. The upstream lookup and production mapping remain future work. |
| Add contact | A structured contact that maps to the sibling GCS common contact model. Include name, optional title, business phone and extension, preferred language, English and French job titles, primary account flag, and email. Match the upstream value conventions at the mapping boundary. |
| Add attestation | A respondent explicitly confirms a bilingual statement. Use an unchecked acknowledgement control with a required affirmative response when configured. Keep the exact statement in the published revision and capture the affirmative answer in the submission snapshot. |
| Add upload field | A field represents a requested document and has its own bilingual label, required setting, and attachment rules. Allow placement wherever ordinary fields are supported, including existing repeating sets. Give each repeated upload its own instance identity. Simulate selection and validation with file metadata. |
| Keep funding fields | Preserve current Claim and Forecast configuration and answer behavior. |
| Add pages, sections, and subsections | A page is a respondent navigation step. Sections and subsections are named groups within a page. Give each stable IDs and bilingual headings, and allow authors to order groups and place fields within them. |
| Add intro, privacy, and GC branding | Provide bilingual introduction and privacy content for each form and use the existing GC design conventions for branding. Render them in the author preview and at the start of the respondent journey. |

The GCS development reference is `shared/types/schemas/admin-common.ts` in the sibling `gcs-ssc` checkout, specifically `CommonAddressCreateSchema` and `CommonContactCreateSchema`. Use local definitions and fixtures in the demo.

## Rules and validation

| Design decision | What it means and how it could work |
| --- | --- |
| Add conditional visibility | Use a Qualtrics-style rule editor to show fields or groups based on answers. An author picks a source field, a type-appropriate operator, and a value. Preview and respondent rendering use the same evaluation. |
| Add branching and exits | On leaving a page, evaluate rules in the author's displayed order and go to the first matching destination. Include a default next step and allow an explicit early ending with a bilingual message. An ineligible exit can end without submitting. |
| Add compound rules | Each group chooses AND or OR and can contain predicates or other groups. For example, request a detailed budget when the amount is over CAD 5,000 AND (physical space is selected OR delivery is in person). The simulator accepts three group levels, including the root, and up to 20 entries per group. Check condition references and branch destinations before publication. |
| Extend validation | Preserve required, length, repeat, and financial checks. Add typed rules such as date ranges, amount ranges, selection counts, and comparisons between answers, with optional author-written messages in both official languages. Leave both blank to use the existing localized message. Validate questions on the active route and focus the affected control from the error summary. |
| Keep randomization, quizzes, and scoring | Retain the current behavior. |

The interaction references are [Qualtrics Survey Flow](https://www.qualtrics.com/support/survey-platform/survey-module/survey-flow/survey-flow-overview/) and [Qualtrics validation](https://www.qualtrics.com/support/survey-platform/survey-module/editing-questions/validation/).

## Authoring and respondent journey

| Design decision | What it means and how it could work |
| --- | --- |
| Add JSON form import and export | Export a versioned form definition with bilingual text, stable field IDs, page structure, and rules. Import into a local draft after validating format, field types, and references. The file contains the definition and configuration. |
| Simulate shared editing | Let an agency share a draft with selected fictional collaborators. Show the active editor and give other collaborators a view-only state while that editor holds the draft. Simulate release and handoff with local state. |
| Add configurable save and resume | Follow the Qualtrics finish-later pattern. When enabled, let the respondent save progress and return to the same published revision and last reachable page. Keep partial answers in local demo state, with recovery and Reset demo. Keep saved drafts distinct from submitted records. |
| Add per-form confirmation | Reuse the Portal review, correction links, and receipt pattern. Let the author provide a bilingual confirmation message for the published form. Show it with the existing receipt after a successful simulated submission. |
| Add submission dates | Configure opening and closing dates per published form. Use a documented time zone and date-boundary rule. Evaluate availability on entry and again at submission. If a window closes while someone is editing, preserve the saved draft and explain that submission is closed. |
| Add audience rules | Choose specific organizations or organization types, optionally constrained by programs, streams, and agreement relationships. Model agreement status explicitly so authors can distinguish an inactive agreement from no matching agreement. Evaluate the rule against the acting organization and the configured organization or type on the agreement. |
| Add organization types | Provide a bilingual type catalogue. Use read-only GCS-aligned fictional fixtures for the extension pathway and Admin-managed entries for the manual pathway. Give types stable IDs for audience rules. The demo uses fictional type IDs. The future GCS mapping needs to account for applicant/recipient types and agency-specific subtypes. |
| Keep existing authoring and operations | Preserve translation, draft and revision handling, preview and testing, simulated publication, distribution, responses and exports, and notifications and integrations. |

[Qualtrics incomplete responses](https://www.qualtrics.com/support/survey-platform/survey-module/survey-options/partial-completion/) is the save-and-resume reference. The [Portal lifecycle](portal-state.md) describes the current review and receipt pattern.

## Production handoff

- Nested conditions and per-rule bilingual error messages are in scope for the production designer. The schema accepts legacy flat groups and rules without message overrides. Validate the tree and all references on save, import, and publication. Rerun the same visibility, route and validation semantics on the server when submitting against a pinned revision.
- Error messages are plain text. For a field with several failing authored rules, use the first failure in rule order. Ordinary format and static required errors take precedence. A matching conditional-required rule can supply its own message when an otherwise optional answer is missing. Keep stable machine-readable errors independent of the message and locale.
- Open service decisions include publication and revision ownership, real user and organization permissions, edit-lock recovery, eligibility data and date boundaries, draft ownership and expiry, submission retries, GCS identity and address mapping, and actual file storage and retention. See [app boundaries](app-boundaries.md).

## Deferred items

| Item | What it is and how it could work later |
| --- | --- |
| Rating, ranking, and scales | **Rating** gives one score on a scale, such as 1–5. Store the chosen scale value. **Ranking** puts options in order of preference. Store an ordered list of option IDs and provide keyboard-accessible move controls. **Likert** asks respondents to apply the same labeled scale to several statements. Store a scale value per statement. **NPS** asks likelihood to recommend on a 0–10 scale. Store the answer and calculate aggregate NPS from completed responses if reporting is added. **Slider** captures a number at a defined step along a range, with keyboard and direct-entry support. **Constant sum** allocates a fixed total across choices, such as 100 points, and validates the sum. |
| Repeat enhancements | A repeat lets a respondent add instances of a group, such as multiple contacts. Future options could include nested groups, minimum instance counts, or repeating a block for each earlier selection. The upload proposal includes placement in the designer's existing repeat model. |
| Dynamic prompts and choices | Insert an earlier answer into a later prompt, or show choices based on earlier selections. Author these using stable question and option references with defined behavior when an earlier answer is empty or changes. |
| Quotas and embedded metadata | Quotas limit submissions in a category, such as a region. A future service could enforce counts atomically. Embedded metadata attaches configured context, such as an invitation cohort, to a response and can serve as a rule input. |
| Templates and duplication | Start from a reusable bilingual form or copy an existing form, page, or field. A copied definition needs its own identity and consistent rule references. |
| Accessibility checker | Add an author-facing scan for issues such as missing accessible labels, missing image descriptions, and hard-to-navigate question designs. Baseline accessible rendering and controls still apply to proposed features. |
| Retention and file storage | Decide later where file bytes and responses live, who can access them, how long they are retained, and how they are deleted and recovered. The current upload design covers simulated selection, validation, and metadata. |


## Try the simulation

- In Administration, sign in as Camille Roy and open **Community access project** in **Forms → Agreement reporting**. Preview in either language, choose **No** for the early exit, or choose **Yes** to continue. A requested amount over CAD 5,000 combined with **Physical space** or **In person** reveals **Detailed budget**. Enter a proposed start date before January 1, 2027 to see the authored validation message in the preview language. Add a **Supporting documents** entry to test an upload in a repeat. Use a fictional PDF. The demo saves metadata only. For the address, try **123 Example Street, Ottawa, CA, ON, K1A 0B1**, phone **613-555-0100**, and fictional riding ID **35001**. For contact, use **Jamie Example**, **Project lead / Responsable du projet**, and **jamie@example.test**.
- Open **Form file and editing access** to export the definition, import it as a new draft, or hand editing to Éloïse Martin. Sign in as Éloïse to test the editor handoff, release, and take-up.
- In Portal, open **Funding** to find **Community access project**, **Harbour service renewal**, **Cedar learning expansion**, and **Community outreach intake**. These cover open and resumable, open with saving disabled, upcoming, and closed examples. Portal fixture availability uses 2026-12-01 UTC.
- In Portal, open **Agreements → Community connections → Other Forms** to resume the fictional progress check-in and submit it for that agreement.
- Portal uses its own published examples. Reset demo restores the seeded scenarios in each app. Admin and Portal save independently.
