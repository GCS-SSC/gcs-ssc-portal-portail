# UI conventions

The Claim workspace follows the Figma record header, step headings, form and table layout, conversation, and version cards in the shared Portal layout. It uses GCDS Select, Textarea, Input, Table, File Uploader, Details, Notice, and Button with locally scoped spacing. The claim header shows the agreement, access role, and status. Status history uses the GCDS Details disclosure. The expense correction index uses local links to move to the corresponding editable row before focusing its heading. The request correction uses GCDS Error Summary for its mounted response field. The native withdrawal dialog confirms the selected record.

The Forecast workspace shares submission typography, the message conversation, and the Portal shell. The quarterly GCDS Table uses the same Category and Subsection / line item columns as Claim. A separate table shows the captured monthly breakdown. The correction index opens the corresponding line and quarter before focusing the amount field. A native dialog confirms withdrawal.

Agreement detail uses a reusable work navigation and claim-history row. The work navigation uses GCDS side navigation typography and spacing. Profile uses the GCDS Table for fiscal-year totals. The Work panel aligns its navigation and content headings and uses compact headings and link-style buttons for simulated actions. GCDS Button 1.7.0 lacks a link-style button role. These native buttons keep keyboard activation and open a labelled dialog. The primary Start a claim action uses GCDS Button.

The Portal uses a default Nuxt layout for its GCDS header, language toggle, footer and Reset demo dialog. Login, Home and Agreements reuse the page heading. Home uses a task panel and reusable record rows with page-owned request, draft, and submission fixtures. Portal uses GCDS Breadcrumbs in the shared layout. Follow the [breadcrumb convention](portal-navigation.md#breadcrumbs) for parent links and Figma placement. Agreements uses GCDS Input and Table with a slotted Vue link for each record. The [Agreements empty state](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3288-35451) uses GCDS Notice and a Clear search button. GCDS Table 1.7.0 provides a built-in empty row with fixed copy, so the mockup’s desktop column labels are rendered as visual text when there are no records. The Figma [Home](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3232-471) and [Agreements list](https://www.figma.com/design/7w4nSPIwdLCUnMn5T6rUnq/Portal?node-id=3288-30945) are the visual references for these views.

- Rules for Portal and Administration features. Sibling component APIs, helpers, and route contracts remain references rather than dependencies.

## Interaction plan

Before feature implementation/review, record in task notes or the feature architecture doc:

- Owning app, route, user, shell, and working reference screen or approved intent.
- Row/section record identity, parent context, and action placement/targets.
- Dialog purpose, size, scrolling, footer actions, and dismissal behavior.
- Success/error locations, simulated failures, and recovery paths.
- Intentional design differences; reasons for inapplicable items. Planning does not authorize new workflows or backend behavior.

## Composition and navigation

- The [official Portal logo](assets/portal-logo-options/README.md) uses the GCDS red palette, with the original blue artwork retained as a blue variant. Both preserve the original GCS–SSC geometry and the user-selected larger-opening O inside the final C; other drafts and judging artifacts were removed.
- Portal's `public/images/gcs-ssc-portal-logo.svg` is the official red logo and favicon through the existing href. `public/images/gcs-ssc-portal-logo-blue.svg` provides the blue variant. Both are exact byte copies of their artwork sources. Preserve the approved Government of Canada header, spacing and page branding. Each app owns its assets independently.

- App layouts own shared structure/defaults; pages/components own domain content and variations through props/slots. Keep headings, spacing, widths, actions, and notices with their owner; avoid route-specific presentation registries and implicit heading detection.
- Use one selected-view heading with logical nested headings; child details identify parent and child. Layout changes preserve fields, drafts, validation, and recovery.
- Follow AGENTS.md's GCDS policy; sibling Nuxt UI, Tailwind, fonts, icons, and private component APIs are not adopted.
- Use links for destinations, buttons for actions. Shareable section selections belong in URLs; preserve unrelated query/hash state. Verify direct entry, reload, Back/Forward against [static-host constraints](app-boundaries.md).
- Create stable record/row keys once, never during render. Record changes reset dependent selections; same-record section changes preserve unrelated drafts unless discard is explicit. Warn before navigation discards unsaved work.
- Keep labels, options, and capabilities reactive to props/locale. Prefer local state/composables; add a global store only for a concrete shared-state need.
- Home leads with actionable requests rather than repeating its purpose and response instructions. The approved signed-out login/header spacing stays separate.
- Home's main sections and Funding's catalogue/history H2s use explicit local official H3 desktop/mobile font tokens. Semantic heading levels, H1s, search labels and native controls stay unchanged; concise destination copy avoids repeating the linked title.
- Submission workspaces keep the record H1 at its existing size. Explicit local heading classes use official H3 tokens for selected-form and section H2s, H5 tokens for subordinate H3s, and H6 tokens for lower attachment/response headings. Semantic levels and focus targets remain unchanged; global and sign-in headings are unaffected.
- Workspace prose and ordinary read-only survey answers use `--gcds-text-character-limit` (65ch). This measure does not constrain entire forms or financial grids.
- Organization settings use local H3 font tokens for section H2s, H5 tokens for member/current-permission H3s, and H6 tokens for permission-row H4s. Explicit guidance uses the 65ch prose measure. The record H1, dialogs, profile controls, shell, and approved login typography remain unchanged.
- Organization settings offer ordinary early People and Permissions links with a 44px minimum clickable height. Permissions appears only with its owner/admin management section. Hash links preserve query context and focus the mounted H2; same-record locale/hash changes retain profile edits and permission selections. The explicit owner/admin business-grant rule precedes Person; scope facts precede Scope and role facts precede Permission level, without changing control order or grant behavior.
- Agreement details use explicit local H3/H5/H6 font tokens for section H2s, subject H3s and template/history H4s. The record H1 retains its size. Description and subject guidance use the 65ch prose measure without constraining financial rows, controls or the page width.
- Submission lists default to H3 record titles; the agreement owner explicitly requests H5 beneath subject history through the finite `headingTag` prop. Both levels retain the same row-title typography. Lists put localized updated dates before muted full record IDs, preserving IDs in routes and accessible link identity. Respond and submission section links retain visible labels and native hrefs with a 44px minimum clickable height.

## Forms and feedback

- Edit local drafts, not displayed fixtures. Save applies the feature's validation contract; draft completeness is checked at Review. Cancel discards edits, and validation failures retain entries. Selection saves only when explicitly designed for immediate application.
- Align validation, visible required indicators, and native/ARIA semantics on actual focusable controls. Associate labels/instructions/errors; distinguish field requirements, group rules, and lookup search text versus selected values.
- Long selected person, grant-scope, and subject choices use the official Select `hint`, associated with the native control. Each hint and its option share the same reactive localized label; placeholders or unavailable choices have no selected-value hint. Selection alone does not save permissions.
- Preserve `0`, `false`, optional values, and deliberate clears. Separate blank/invalid numeric drafts from committed values; disabled/read-only fields do not demand entry.
- Distinguish unlink from delete; destructive confirmations name target and consequence. Dialogs contain keyboard focus and restore it on close. Icon-only actions need localized accessible names and repeated-row context.
- Keep feedback near the task; label simulated outcomes, announce status/errors, retain visible explanations, and provide failure recovery.

## Portal component choices

- Portal uses official `@gcds-core/components` 1.7.0 custom elements, registered client-side with Vue's `gcds-*` compiler support. Installed declarations and browser behavior determine supported attributes and events.
- Contextual warnings, confirmations and receipts use official Notice; blocking single errors use Error message. Dynamic feedback retains explicit live-region semantics because Notice does not add them. Passive simulation/permission guidance and result counts remain ordinary text.
- Official Error summary links target mounted elements within a native form. The Review form supplies ordered, focusable review headings and uses the public `gcdsClick` event to open the corresponding editor. Profile summaries target GCDS input hosts, whose delegated focus reaches the input. Preserve summary, field and receipt focus without private component methods.
- Each editable survey form has a local correction index after Review exposes errors. Native H3/list/anchor composition supplies shared visible question, budget and correction names for every forecast period link. Installed Summary's fixed H2, flat list and immediate selector/focus handling remain appropriate at Review. They cannot supply this compact grouped composition and cancellable native readiness.
- Local correction links retain full English/French text, visible focus and an actual anchor hitbox of at least 44px. All periods remain in normal flow at narrow widths. Equal corrections share context only within the same question/budget; no disclosure, clipping or period navigator is added.
- The Renderer owns one transient registry of the four installed official control types. Public error properties and the authoritative first-failure provenance govern destinations. Ordinary group rules use a genuine existing enclosing labelled group or the current H2, never a healthy owner. Readiness and public-property correlation are separate; only explicit index activation can focus, with bounded cleanup and cancellation through the focus commit. No SDK validation, remount or private method supplies readiness.
- GCDS Input requires a meaningful native form boundary for Enter handling. Search controls use search forms that prevent navigation and keep instant filtering; editable survey steps use local draft forms. Do not add arbitrary whole-page form wrappers.
- The approved sign-in reference is the sibling GCS page's Government of Canada header, language control, blue top navigation, and content spacing. Portal owns its implementation and local assets.
- Top navigation has no public close method in installed 1.7.0. Its supported focus-out behavior closes the mobile menu when internal navigation hands focus to the main landmark. Retain native hrefs; intercept only ordinary unmodified primary clicks for Vue Router navigation and leave modified/new-tab interactions to the browser. Do not remount the shell/page or invoke private component state.
- The [official catalogue](https://design-system.canada.ca/en/components/) has no modal dialog, tab set, Claim editor, Forecast editor, or repeating-group component. Native semantic dialogs fill confirmation needs with focus containment and restoration. Ordinary headings and links provide section navigation.
- Financial and repeating-group controls compose official inputs, selects, fieldsets, and buttons. Decimal money uses text input to retain blank and invalid drafts, following [GCDS input guidance](https://design-system.canada.ca/en/components/input/).
- Portal repeat occurrences use a stable official Fieldset wrapper independent of current visible-leaf count. Its single legend retains the full source/current-row identity and configured group title; exact whole duplicate fragments appear once. Group help remains the hint. The wrapper also holds the one authoritative Remove or a continuation to its labelled light-DOM action group. Eligible ordinary primary continuation activation owns focus and prevents the fragment default; other browser activation defaults remain. Ordinary groups remain transparent, while source-only rows and ordinary lists retain their source actions. This stable entry boundary is the explicit single-field Fieldset exception; native names, slotted association, focus and responsive geometry require built-control verification.
- Correction and continuation links keep full visible and accessible names, normal text flow, and at least 44px native anchor targets. Local correction lists remove outer and inner indentation; the mobile index inset is 8px. Ordinary, Forecast and residual branches share that width change. Official small Add and Remove buttons retain their installed 40px size. No field, font or control size is reduced.

- Funding discovery borrows GOV.UK's visible eligibility, deadline, and single application action. Opportunity details group deadline, the existing application action and secondary maximum funding; the full title identifies the record. Scoped prose uses `--gcds-text-character-limit` (65ch) without reducing controls or changing shared shell typography. Native Continue links retain their text, font and href with a 44px minimum clickable height. It retains Government of Canada branding and the Portal's subject-based navigation.
- Sibling patches are evidence to investigate, not dependencies. Verify affected GCDS behavior before adding a local fix.

## Language and finance

- In Portal's installed GCDS 1.7.0 Input, the native validation title and cached internals message can retain the previous language after a locale-only change until genuine input refreshes them; visible labels and app-owned errors translate. No supported declarative refresh is available under the current contract. Preserve drafts and focus rather than remounting, calling private SDK methods, or forcing input or validation.
- Once localized, match English/French catalog keys/placeholders. Translate reactively: locale changes update dialogs, errors, and notifications without discarding answers or validating untouched fields.
- Required and validation-capable survey, financial, registration, settings, and profile controls bind public GCDS `lang` to the active locale. Installed controls initialize inherited language once; direct reactive language updates required markers without replacing controls or answers.
- App-owned survey and identity/permission forms use public `validate-on="other"` with native `novalidate` and one local submit handler. Existing validators and attempted/review state own localized errors; language changes do not validate untouched fields. Project absent inline errors as an empty string so GCDS clears its error styling and native invalid state after correction. Financial errors retain their composite fieldset description.
- The approved login keeps its composition, aliases, read-only demo password, and reactive action error. Its Email uses public `validate-on="other"`; the existing native form owns submission with `novalidate` and stopped propagation. Exact alias lookup prevents invalid sign-in without duplicate GCDS blur/document validation.
- Set document language to interface locale; tag known authored content languages. Preserve free text verbatim; separate stable identifiers, interface translations, and multilingual content.
- Financial features use explicit currency and exact minor units or exact decimals, not floating-point totals. Format amounts/dates for locale; distinguish blank, invalid, and zero. Add financial dependencies only when needed.

## Browser verification

- Exercise changed journeys in the built static app: relevant links, sections, filtering, paging, dialogs, Save/Cancel, validation, and recovery.
- Cover populated/empty states, implemented locales, keyboard/focus, narrow layouts, and reload when persistence is promised.
- Inspect console errors/failed requests; report unreachable/unchecked states. Type/component tests supplement actual shell, overlay, focus, and navigation checks.
